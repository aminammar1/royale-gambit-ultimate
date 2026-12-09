//! The local engine (ADR-05): one Stockfish process, bundled as `bundle.externalBin`, driven by
//! one task that owns its stdin and stdout (ENGINE.md, "Process lifecycle"). A new search stops
//! the one running and waits for its `bestmove` first; lines leave here from White's view,
//! at most about ten a second per line; a process that dies is started again once.

use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{ExitStatus, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines};
use tokio::process::{Child, ChildStdin, ChildStdout, Command};
use tokio::sync::{mpsc, oneshot};
use tokio::time::{Instant, sleep_until, timeout};

use super::uci::{Line, parse_bestmove, parse_info};

/// How hard the engine works: Full takes every core but one and 256 MB of hash, Light one core
/// and 64 MB, for a laptop on battery or a machine that is busy with something else.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Load {
    #[default]
    Full,
    Light,
}

impl Load {
    fn threads(self) -> usize {
        match self {
            Load::Full => {
                std::thread::available_parallelism().map_or(1, |n| n.get().saturating_sub(1).max(1))
            }
            Load::Light => 1,
        }
    }

    fn hash_mb(self) -> u32 {
        match self {
            Load::Full => 256,
            Load::Light => 64,
        }
    }
}

/// What the web layer asks for: a position (a FEN and the moves played from it), how deep
/// (`None` searches until stopped) and how hard.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub fen: String,
    #[serde(default)]
    pub moves: Vec<String>,
    #[serde(default)]
    pub chess960: bool,
    pub depth: Option<u32>,
    #[serde(default)]
    pub load: Load,
    /// How many lines: 3 on the Analysis page, the review's 2 when grading.
    #[serde(default = "three")]
    pub multipv: u32,
}

fn three() -> u32 {
    3
}

const MAX_MOVES: usize = 2000;

impl Request {
    /// The web layer is not trusted to write UCI: anything that is not a FEN, UCI moves and a
    /// sane depth is refused, so no text can add a command of its own.
    pub fn validate(&self) -> Result<(), String> {
        let fields: Vec<&str> = self.fen.split(' ').collect();
        let fen_ok = self.fen.len() <= 120
            && (4..=6).contains(&fields.len())
            && fields.iter().all(|f| !f.is_empty())
            && matches!(fields[1], "w" | "b")
            && self
                .fen
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '/' | ' ' | '-'));
        if !fen_ok {
            return Err("not a FEN".into());
        }
        if self.moves.len() > MAX_MOVES || !self.moves.iter().all(|m| is_uci_move(m)) {
            return Err("not a list of UCI moves".into());
        }
        if self.depth.is_some_and(|d| !(1..=99).contains(&d)) {
            return Err("depth must be from 1 to 99".into());
        }
        if !(1..=5).contains(&self.multipv) {
            return Err("multipv must be from 1 to 5".into());
        }
        Ok(())
    }

    fn black_to_move(&self) -> bool {
        (self.fen.split(' ').nth(1) == Some("b")) ^ (self.moves.len() % 2 == 1)
    }

    fn position(&self) -> String {
        let mut cmd = format!("position fen {}", self.fen);
        if !self.moves.is_empty() {
            cmd.push_str(" moves ");
            cmd.push_str(&self.moves.join(" "));
        }
        cmd
    }

    fn go(&self) -> String {
        match self.depth {
            Some(d) => format!("go depth {d}"),
            None => "go infinite".into(),
        }
    }
}

fn is_uci_move(m: &str) -> bool {
    let b = m.as_bytes();
    let square = |f: u8, r: u8| (b'a'..=b'h').contains(&f) && (b'1'..=b'8').contains(&r);
    matches!(b.len(), 4 | 5)
        && square(b[0], b[1])
        && square(b[2], b[3])
        && (b.len() == 4 || matches!(b[4], b'q' | b'r' | b'b' | b'n'))
}

/// What a search sends back: lines as it deepens, then its best move, or why it could not run.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "event", content = "data", rename_all = "camelCase")]
pub enum EngineEvent {
    Info(Line),
    Done { bestmove: Option<String> },
    Error { message: String },
}

pub type Sink = Box<dyn Fn(EngineEvent) + Send + 'static>;

enum Msg {
    Analyse {
        id: u64,
        request: Request,
        sink: Sink,
    },
    Stop {
        id: u64,
    },
    Quit(oneshot::Sender<()>),
}

/// The handle the app keeps; the process itself lives in the task `start` spawns.
pub struct Engine {
    tx: mpsc::UnboundedSender<Msg>,
    next: AtomicU64,
}

impl Engine {
    /// `binary` is None when no engine is installed: every search then answers an error, and
    /// the web layer falls back to the server engine.
    pub fn start(binary: Option<PathBuf>) -> Self {
        let (tx, rx) = mpsc::unbounded_channel();
        tauri::async_runtime::spawn(run(binary, rx));
        Self {
            tx,
            next: AtomicU64::new(1),
        }
    }

    /// Starts a search in place of any running one; its id stops it.
    pub fn analyse(&self, request: Request, sink: Sink) -> Result<u64, String> {
        request.validate()?;
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        self.tx
            .send(Msg::Analyse { id, request, sink })
            .map_err(|_| "the local engine has shut down".to_string())?;
        Ok(id)
    }

    /// Stops the search `id` if it is still the one running; nothing is sent back for it.
    pub fn stop(&self, id: u64) {
        let _ = self.tx.send(Msg::Stop { id });
    }

    /// Sends `quit`, gives Stockfish about 500 ms, then kills it.
    pub async fn shutdown(&self) {
        let (done, wait) = oneshot::channel();
        if self.tx.send(Msg::Quit(done)).is_ok() {
            let _ = timeout(Duration::from_secs(2), wait).await;
        }
    }
}

/// The engine shipped with the app: Tauri puts it next to the app's executable, in an
/// installed build as in `tauri dev`.
pub fn bundled_binary() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let path = exe
        .parent()?
        .join(format!("stockfish{}", std::env::consts::EXE_SUFFIX));
    path.is_file().then_some(path)
}

const ANSWER: Duration = Duration::from_secs(10);
const STOP: Duration = Duration::from_secs(5);
const QUIT: Duration = Duration::from_millis(500);

struct Process {
    child: Child,
    stdin: ChildStdin,
    out: Lines<BufReader<ChildStdout>>,
    load: Load,
    chess960: bool,
    multipv: u32,
}

impl Process {
    async fn start(path: &Path, r: &Request) -> io::Result<Self> {
        let (load, chess960, multipv) = (r.load, r.chess960, r.multipv);
        let mut cmd = Command::new(path);
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        #[cfg(windows)]
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: no console flashing up
        let mut child = cmd.spawn()?;
        let (Some(stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else {
            return Err(io::Error::other("no pipes to the engine"));
        };
        let mut p = Self {
            child,
            stdin,
            out: BufReader::new(stdout).lines(),
            load,
            chess960,
            multipv,
        };
        p.send("uci").await?;
        p.until(ANSWER, |l| l == "uciok").await?;
        p.send(&format!("setoption name Threads value {}", load.threads()))
            .await?;
        p.send(&format!("setoption name Hash value {}", load.hash_mb()))
            .await?;
        p.send(&format!("setoption name MultiPV value {multipv}"))
            .await?;
        p.send("setoption name UCI_ShowWDL value true").await?;
        p.send(&format!("setoption name UCI_Chess960 value {chess960}"))
            .await?;
        p.ready().await?;
        Ok(p)
    }

    async fn send(&mut self, cmd: &str) -> io::Result<()> {
        self.stdin.write_all(format!("{cmd}\n").as_bytes()).await?;
        self.stdin.flush().await
    }

    /// Reads lines until one passes `done`, dropping the rest.
    async fn until(&mut self, limit: Duration, done: impl Fn(&str) -> bool) -> io::Result<()> {
        let read = async {
            while let Some(line) = self.out.next_line().await? {
                if done(line.trim()) {
                    return Ok(());
                }
            }
            Err(io::Error::new(
                io::ErrorKind::UnexpectedEof,
                "the engine closed",
            ))
        };
        timeout(limit, read)
            .await
            .map_err(|_| io::Error::new(io::ErrorKind::TimedOut, "the engine did not answer"))?
    }

    async fn ready(&mut self) -> io::Result<()> {
        self.send("isready").await?;
        self.until(ANSWER, |l| l == "readyok").await
    }

    /// Sets the options a search needs that differ from the process's, then starts it.
    async fn search(&mut self, r: &Request) -> io::Result<()> {
        let mut changed = false;
        if r.load != self.load {
            self.send(&format!(
                "setoption name Threads value {}",
                r.load.threads()
            ))
            .await?;
            self.send(&format!("setoption name Hash value {}", r.load.hash_mb()))
                .await?;
            self.load = r.load;
            changed = true;
        }
        if r.chess960 != self.chess960 {
            self.send(&format!("setoption name UCI_Chess960 value {}", r.chess960))
                .await?;
            self.chess960 = r.chess960;
            changed = true;
        }
        if r.multipv != self.multipv {
            self.send(&format!("setoption name MultiPV value {}", r.multipv))
                .await?;
            self.multipv = r.multipv;
            changed = true;
        }
        if changed {
            self.ready().await?;
        }
        self.send(&r.position()).await?;
        self.send(&r.go()).await
    }

    /// Stops the running search and waits for its `bestmove`, so no line of it is read later.
    async fn halt(&mut self) -> io::Result<()> {
        self.send("stop").await?;
        self.until(STOP, |l| l.starts_with("bestmove")).await
    }

    async fn quit(mut self) -> Option<ExitStatus> {
        let _ = self.send("quit").await;
        match timeout(QUIT, self.child.wait()).await {
            Ok(status) => status.ok(),
            Err(_) => {
                let _ = self.child.kill().await;
                self.child.try_wait().ok().flatten()
            }
        }
    }
}

/// At most one line per pv every `INTERVAL`, except that a deeper line always goes at once;
/// lines held back go when the interval ends or the search does.
const INTERVAL: Duration = Duration::from_millis(100);

#[derive(Default)]
struct Throttle {
    sent: BTreeMap<u32, (Instant, u32)>,
    held: BTreeMap<u32, Line>,
}

impl Throttle {
    fn offer(&mut self, line: Line, now: Instant) -> Option<Line> {
        let free = self
            .sent
            .get(&line.multipv)
            .is_none_or(|&(at, depth)| line.depth > depth || now >= at + INTERVAL);
        if free {
            self.sent.insert(line.multipv, (now, line.depth));
            self.held.remove(&line.multipv);
            Some(line)
        } else {
            self.held.insert(line.multipv, line);
            None
        }
    }

    fn due(&self) -> Option<Instant> {
        self.held
            .keys()
            .filter_map(|pv| self.sent.get(pv).map(|&(at, _)| at + INTERVAL))
            .min()
    }

    fn release(&mut self, now: Instant) -> Vec<Line> {
        let held = std::mem::take(&mut self.held);
        for line in held.values() {
            self.sent.insert(line.multipv, (now, line.depth));
        }
        held.into_values().collect()
    }
}

struct Search {
    id: u64,
    request: Request,
    sink: Sink,
    black: bool,
    restarted: bool,
    throttle: Throttle,
}

impl Search {
    fn send(&self, event: EngineEvent) {
        (self.sink)(event);
    }
}

async fn begin(
    binary: &Option<PathBuf>,
    process: &mut Option<Process>,
    r: &Request,
) -> Result<(), String> {
    let path = binary.as_ref().ok_or("the local engine is not installed")?;
    let mut p = match process.take() {
        Some(p) => p,
        None => Process::start(path, r)
            .await
            .map_err(|e| format!("the local engine did not start: {e}"))?,
    };
    p.search(r)
        .await
        .map_err(|e| format!("the local engine stopped answering: {e}"))?;
    *process = Some(p);
    Ok(())
}

async fn read(process: &mut Option<Process>) -> Option<String> {
    match process {
        Some(p) => p.out.next_line().await.ok().flatten(),
        None => std::future::pending().await,
    }
}

async fn halt(process: &mut Option<Process>) {
    if let Some(p) = process.as_mut()
        && p.halt().await.is_err()
    {
        *process = None; // killed on drop; the next search starts a new one
    }
}

async fn run(binary: Option<PathBuf>, mut rx: mpsc::UnboundedReceiver<Msg>) {
    let mut process: Option<Process> = None;
    let mut search: Option<Search> = None;
    loop {
        let due = search.as_ref().and_then(|s| s.throttle.due());
        tokio::select! {
            msg = rx.recv() => match msg {
                Some(Msg::Analyse { id, request, sink }) => {
                    if search.take().is_some() {
                        halt(&mut process).await;
                    }
                    let s = Search {
                        id,
                        black: request.black_to_move(),
                        request,
                        sink,
                        restarted: false,
                        throttle: Throttle::default(),
                    };
                    match begin(&binary, &mut process, &s.request).await {
                        Ok(()) => search = Some(s),
                        Err(message) => s.send(EngineEvent::Error { message }),
                    }
                }
                Some(Msg::Stop { id }) => {
                    if search.as_ref().is_some_and(|s| s.id == id) {
                        search = None;
                        halt(&mut process).await;
                    }
                }
                Some(Msg::Quit(done)) => {
                    if let Some(p) = process.take() {
                        p.quit().await;
                    }
                    let _ = done.send(());
                    return;
                }
                None => {
                    if let Some(p) = process.take() {
                        p.quit().await;
                    }
                    return;
                }
            },
            line = read(&mut process) => match line {
                Some(line) => {
                    let Some(s) = search.as_mut() else { continue };
                    if let Some(bestmove) = parse_bestmove(&line) {
                        for l in s.throttle.release(Instant::now()) {
                            s.send(EngineEvent::Info(l));
                        }
                        s.send(EngineEvent::Done { bestmove });
                        search = None;
                    } else if let Some(l) = parse_info(&line)
                        && let Some(l) = s.throttle.offer(l.for_white(s.black), Instant::now())
                    {
                        s.send(EngineEvent::Info(l));
                    }
                }
                None => {
                    // The process died: start it again once for the search it was running.
                    process = None;
                    if let Some(mut s) = search.take() {
                        if s.restarted {
                            s.send(EngineEvent::Error { message: "the local engine stopped".into() });
                        } else {
                            s.restarted = true;
                            s.throttle = Throttle::default(); // the restart begins at depth 1 again
                            match begin(&binary, &mut process, &s.request).await {
                                Ok(()) => search = Some(s),
                                Err(message) => s.send(EngineEvent::Error { message }),
                            }
                        }
                    }
                }
            },
            _ = sleep_until(due.unwrap_or_else(Instant::now)), if due.is_some() => {
                if let Some(s) = search.as_mut() {
                    for l in s.throttle.release(Instant::now()) {
                        s.send(EngineEvent::Info(l));
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::uci::Score;
    use std::sync::mpsc as std_mpsc;

    const START: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    fn request(moves: &[&str], depth: Option<u32>) -> Request {
        Request {
            fen: START.into(),
            moves: moves.iter().map(|m| m.to_string()).collect(),
            chess960: false,
            depth,
            load: Load::Light,
            multipv: 3,
        }
    }

    /// The engine `pnpm engine:fetch` put in `binaries/` for this machine.
    fn binary() -> PathBuf {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("binaries");
        std::fs::read_dir(&dir)
            .ok()
            .and_then(|files| {
                files
                    .filter_map(|f| f.ok().map(|f| f.path()))
                    .find(|p| p.extension().is_none_or(|e| e == "exe"))
            })
            .expect("Stockfish in src-tauri/binaries: run pnpm engine:fetch")
    }

    fn sink() -> (Sink, std_mpsc::Receiver<EngineEvent>) {
        let (tx, rx) = std_mpsc::channel();
        (
            Box::new(move |e| {
                let _ = tx.send(e);
            }),
            rx,
        )
    }

    fn until_done(rx: &std_mpsc::Receiver<EngineEvent>) -> (Vec<Line>, EngineEvent) {
        let mut lines = Vec::new();
        loop {
            match rx.recv_timeout(Duration::from_secs(30)).expect("an event") {
                EngineEvent::Info(l) => lines.push(l),
                other => return (lines, other),
            }
        }
    }

    #[test]
    fn refuses_what_is_not_uci() {
        assert!(request(&["e2e4", "e7e5"], Some(10)).validate().is_ok());
        let mut r = request(&[], Some(10));
        r.fen = format!("{START}\nquit");
        assert!(r.validate().is_err());
        r.fen = "8/8/8 x".into();
        assert!(r.validate().is_err());
        assert!(request(&["e2e4\ngo"], None).validate().is_err());
        assert!(request(&["e2e9"], None).validate().is_err());
        assert!(request(&["e7e8k"], None).validate().is_err());
        assert!(request(&[], Some(0)).validate().is_err());
        assert!(request(&[], Some(100)).validate().is_err());
        let mut many = request(&[], Some(10));
        many.multipv = 6;
        assert!(many.validate().is_err());
        assert!(request(&["e7e8q"], None).validate().is_ok());
    }

    #[test]
    fn side_to_move_counts_the_moves() {
        assert!(!request(&[], None).black_to_move());
        assert!(request(&["e2e4"], None).black_to_move());
        let mut r = request(&["e7e5"], None);
        r.fen = START.replace(" w ", " b ");
        assert!(!r.black_to_move());
    }

    #[test]
    fn throttle_holds_lines_back_and_lets_deeper_ones_through() {
        let line = |depth, pv| Line {
            multipv: pv,
            depth,
            score: Score::Cp(10),
            wdl: None,
            pv: vec!["e2e4".into()],
        };
        let t0 = Instant::now();
        let mut t = Throttle::default();
        assert!(t.offer(line(10, 1), t0).is_some());
        assert!(t.offer(line(10, 1), t0).is_none());
        assert_eq!(t.due(), Some(t0 + INTERVAL));
        assert!(
            t.offer(line(11, 1), t0).is_some(),
            "a deeper line goes at once"
        );
        assert_eq!(t.due(), None);
        assert!(
            t.offer(line(11, 2), t0).is_some(),
            "each pv has its own pace"
        );
        assert!(t.offer(line(11, 2), t0).is_none());
        assert_eq!(t.release(t0).len(), 1);
        assert!(t.offer(line(11, 2), t0 + INTERVAL).is_some());
    }

    #[test]
    fn without_an_engine_a_search_answers_an_error() {
        let engine = Engine::start(None);
        let (s, rx) = sink();
        engine.analyse(request(&[], Some(5)), s).expect("queued");
        assert!(matches!(until_done(&rx).1, EngineEvent::Error { .. }));
    }

    #[test]
    fn finds_a_best_move() {
        let engine = Engine::start(Some(binary()));
        let (s, rx) = sink();
        engine.analyse(request(&[], Some(8)), s).expect("queued");
        let (lines, done) = until_done(&rx);
        assert!(lines.iter().any(|l| l.depth == 8 && l.multipv == 3));
        match done {
            EngineEvent::Done { bestmove: Some(m) } => assert!(is_uci_move(&m), "{m}"),
            other => panic!("{other:?}"),
        }
        tauri::async_runtime::block_on(engine.shutdown());
    }

    #[test]
    fn black_mating_scores_negative_for_white() {
        // 1.f3 e5 2.g4: Black mates with Qh4.
        let engine = Engine::start(Some(binary()));
        let (s, rx) = sink();
        engine
            .analyse(request(&["f2f3", "e7e5", "g2g4"], Some(6)), s)
            .expect("queued");
        let (lines, _) = until_done(&rx);
        let best = lines
            .iter()
            .rev()
            .find(|l| l.multipv == 1)
            .expect("a first line");
        assert_eq!(best.score, Score::Mate(-1));
        assert_eq!(best.pv[0], "d8h4");
        tauri::async_runtime::block_on(engine.shutdown());
    }

    #[test]
    fn a_new_search_replaces_an_infinite_one() {
        let engine = Engine::start(Some(binary()));
        let (first, first_rx) = sink();
        let id = engine.analyse(request(&[], None), first).expect("queued");
        assert!(matches!(
            first_rx.recv_timeout(Duration::from_secs(10)),
            Ok(EngineEvent::Info(_))
        ));
        let (second, second_rx) = sink();
        engine
            .analyse(request(&["e2e4"], Some(6)), second)
            .expect("queued");
        assert!(matches!(until_done(&second_rx).1, EngineEvent::Done { .. }));
        assert!(
            !first_rx
                .try_iter()
                .any(|e| matches!(e, EngineEvent::Done { .. })),
            "a replaced search sends no result"
        );
        engine.stop(id); // an old id stops nothing
        let (third, third_rx) = sink();
        engine
            .analyse(request(&["d2d4"], Some(5)), third)
            .expect("queued");
        assert!(matches!(until_done(&third_rx).1, EngineEvent::Done { .. }));
        tauri::async_runtime::block_on(engine.shutdown());
    }

    #[test]
    fn lines_follow_the_request() {
        let engine = Engine::start(Some(binary()));
        for multipv in [3, 2] {
            let (s, rx) = sink();
            let mut r = request(&[], Some(6));
            r.multipv = multipv;
            engine.analyse(r, s).expect("queued");
            let (lines, _) = until_done(&rx);
            let most = lines.iter().map(|l| l.multipv).max();
            assert_eq!(most, Some(multipv));
        }
        tauri::async_runtime::block_on(engine.shutdown());
    }

    #[test]
    fn quit_leaves_no_process() {
        tauri::async_runtime::block_on(async {
            let p = Process::start(&binary(), &request(&[], None))
                .await
                .expect("starts");
            assert!(p.quit().await.is_some(), "the process has exited");
        });
    }
}
