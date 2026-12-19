import type { ReactNode } from "react";
import { Board } from "@/components/Board";
import { CopyCommand } from "@/components/CopyCommand";
import { DownloadButton } from "@/components/DownloadButton";
import { Apple, GitHub, Linux, Windows } from "@/components/icons";
import { SpeedBlur } from "@/components/SpeedBlur";
import { StarButton } from "@/components/StarButton";
import { OPERA } from "@/lib/opera";
import { download, INSTALL, REPO, repoAtBuild } from "@/lib/site";

// Pixel sizes of docs/screenshots, so lazy images hold their place before they load.
const SIZE: Record<string, [number, number]> = { "register-day": [1600, 1000], "signin-night": [1900, 1060] };
const Shot = ({ src, alt }: { src: string; alt: string }) => {
  const [width, height] = SIZE[src] ?? [1908, 1068];
  return <img className="shot" src={`/screens/${src}.webp`} alt={alt} width={width} height={height} loading="lazy" />;
};
const List = ({ items }: { items: ReactNode[] }) => (
  <ul className="list">
    {items.map((t, i) => (
      <li key={i}>{t}</li>
    ))}
  </ul>
);
const Tiles = ({ items, min }: { items: [string, string, string?][]; min?: number }) => (
  <ul className="tiles" style={min ? ({ "--min": `${min}px` } as React.CSSProperties) : undefined}>
    {items.map(([head, sub, glyph]) => (
      <li key={head}>
        {glyph && <span className="glyph" aria-hidden="true">{glyph}</span>}
        <b>{head}</b>
        <span>{sub}</span>
      </li>
    ))}
  </ul>
);

/** One section: one move of the Opera Game, its board stuck beside the feature. */
function Section(props: { id: string; ply: number; kicker: string; title: ReactNode; lead: string; children: ReactNode }) {
  const m = OPERA[props.ply];
  return (
    <section id={props.id} className="sec wrap">
      <div className="sec-row">
        <aside className="sec-aside">
          <Board placement={m.placement} move={m.move} size={200} label={`The Opera Game after ${m.san}`} />
          <div>
            <p className="sec-move">{m.san}</p>
            <p className="sec-note">{m.note}</p>
          </div>
        </aside>
        <div className="sec-main">
          <p className="kicker">{props.kicker}</p>
          <h2 className="h2">{props.title}</h2>
          <p className="lead">{props.lead}</p>
          {props.children}
        </div>
      </div>
    </section>
  );
}

const It = ({ children }: { children: ReactNode }) => <span style={{ fontStyle: "italic" }}>{children}</span>;

const TICKER = ["Opera Game · Paris 1858", "Stockfish 19 inside", "20 champion bots", "35 lessons", "87 practice puzzles", "179 offline puzzles", "6 coaches", "12 boards", "9 piece sets", "Chess960", "Day and Night Editions"];

export default async function Home() {
  const repo = await repoAtBuild();
  const version = repo.tag ?? "latest";
  const released = repo.date ? new Date(repo.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null;
  const mate = OPERA[OPERA.length - 1];

  return (
    <>
      <SpeedBlur />
      <header className="bar">
        <nav aria-label="Main">
          <a href="#top" className="brand">
            <img src="/logo.png" alt="" width={36} height={34} />
            <b>Royale Gambit</b>
            <span className="pill">{version}</span>
          </a>
          <div className="links">
            {[["champions", "Champions"], ["learn", "Learn"], ["coach", "Coach"], ["review", "Review"], ["puzzles", "Puzzles"], ["library", "Library"], ["download", "Download"]].map(([id, t]) => (
              <a key={id} href={`#${id}`}>{t}</a>
            ))}
          </div>
          <StarButton initial={repo.stars} />
          <a href="#download" className="btn">Download</a>
        </nav>
      </header>

      <main>
        <section id="top" className="hero">
          <div className="floor" aria-hidden="true" />
          <img className="ghost-piece" src="/pieces/wN.png" alt="" />
          <div className="wrap hero-grid">
            <div className="hero-text">
              <p className="kicker" style={{ letterSpacing: "0.18em", marginBottom: 24 }}>Free · Open source · Windows · macOS · Linux</p>
              <h1>
                Stop the
                <br />
                <span className="outline">presses.</span>
              </h1>
              <p className="lead" style={{ marginTop: 40, maxWidth: 540, color: "var(--ink-2)" }}>
                A chess training app for your desktop. Play ten world champions, review your games with a coach beside you, solve puzzles that climb with you, and learn from lessons, YouTube videos and your own books. Stockfish 19 inside. Works offline.
              </p>
              <div style={{ marginTop: 36, display: "flex", gap: 12, flexWrap: "wrap" }}>
                <DownloadButton />
                <a href={REPO} className="btn-ghost"><GitHub /> View on GitHub</a>
              </div>
              <p className="mono" style={{ margin: "16px 0 0", fontSize: 12, color: "var(--ink-3)" }}>
                {version}{released && ` · ${released}`} · for <a href="#download" style={{ color: "var(--ink-2)" }}>Windows, macOS and Linux</a> · GPL-3.0
              </p>
            </div>
            <div className="stage" aria-label="The app's screens">
              <img className="trail l" src="/screens/champions-day.webp" alt="" style={{ left: "-8%", top: "-2%" }} />
              <img className="trail r" src="/screens/review-coach-night.webp" alt="" style={{ left: "30%", top: "56%" }} />
              <img className="main" src="/screens/title-night.webp" alt="The title screen of Royale Gambit, Night Edition" fetchPriority="high" />
            </div>
          </div>
          <p className="opera wrap">This page plays Morphy&rsquo;s Opera Game, Paris 1858. Scroll to make the moves.</p>
        </section>

        <div className="ticker" aria-hidden="true">
          <div>
            {[...TICKER, ...TICKER].map((t, i) => (
              <span key={i}>{t}  ♞</span>
            ))}
          </div>
        </div>

        <Section id="champions" ply={0} kicker="01 · Champions" title={<>Ten world champions. <It>Twice each.</It></>}
          lead="Tal, Fischer, Karpov, Kasparov, Kramnik, Anand, Carlsen, Ding, Gukesh and Sindarov, each as a kid and at his peak: twenty bots, playing on the Stockfish inside the app.">
          <List items={["Each opens with his own repertoire, then takes a moment to think, like a person", "Take back, offer a draw (he judges it with the engine) or resign", "Every game is saved on your computer, and Review opens it in one click", "Plays offline, with no server"]} />
          <div className="stats">
            <div><b>20</b><span>bots, ten champions as kid and peak</span></div>
            <div><b>915</b><span>kid Carlsen, measured Elo</span></div>
            <div><b>2907</b><span>peak Carlsen, measured Elo</span></div>
          </div>
          <div className="pair">
            <Shot src="champions-day" alt="The champions page, Day Edition" />
            <Shot src="champion-game-night" alt="A game against Bobby Fischer at 13, Night Edition" />
          </div>
        </Section>

        <Section id="learn" ply={1} kicker="02 · Learn · The Path" title={<>From the first move <It>to the endgame.</It></>}
          lead="A complete beginner's course: each lesson is a few short steps on the board, then practice puzzles you solve yourself.">
          <ol className="chapters">
            {["The board", "How each piece moves", "Check and mate", "Castling, en passant, promotion", "Stalemate and draws", "Basic mates", "Tactics: forks, pins, skewers", "Opening principles", "Simple endgames"].map((c) => <li key={c}>{c}</li>)}
          </ol>
          <List items={["35 lessons and 87 practice puzzles, all written for the app", "Every puzzle checked with Stockfish, so a good move is never marked wrong", "Hint, retry and show the solution", "Opens where you left off, at the exact step; nothing is locked"]} />
          <div className="pair">
            <Shot src="learn-day" alt="The Path, Day Edition" />
            <Shot src="lesson-night" alt="A lesson on forks, Night Edition" />
          </div>
        </Section>

        <Section id="videos" ply={2} kicker="03 · Learn · Videos" title={<>Watch YouTube <It>with a board.</It></>}
          lead="Paste a chess video or a live stream. It plays in YouTube's own player, with a board of your own beside it.">
          <List items={["Save moments: a time, a note and the board", "The board follows your moments as the video reaches them", "The video can pause when you move a piece", "Controls under the video: ±10 s, speed, live, full screen", "Open any position in Analysis", "Each video's place, board and moments kept on your computer"]} />
          <div className="one"><Shot src="videos-day" alt="A world blitz game on YouTube beside the same position" /></div>
        </Section>

        <Section id="books" ply={3} kicker="04 · Learn · Books" title={<>Your chess books, <It>alive.</It></>}
          lead="Open a chess book you own as a PDF. It reads beside a board you can play on.">
          <List items={["Pages turn with a paper curl, one page or a printed spread", "Save a position to any page; turning to it sets the board", "Zoom from 50 to 200 %, go to a page, turn with the arrow keys", "Drop a PDF on the window, or pick one", "Your books never leave your computer"]} />
          <div className="one"><Shot src="books-day" alt="Capablanca's Chess Fundamentals beside its board" /></div>
        </Section>

        <Section id="coach" ply={4} kicker="05 · Your coach" title={<>Pick a mascot. <It>Name it.</It></>}
          lead="Six coaches, one per piece. On Game Review yours comments on the key moments: praise for good moves, a warning and the better idea for mistakes.">
          <Tiles items={[["King", "a lion in a crown", "♔"], ["Queen", "a cat in a tiara", "♕"], ["Rook", "a bear in a battlement hat", "♖"], ["Bishop", "an elephant in a mitre", "♗"], ["Knight", "a pony", "♘"], ["Pawn", "a mouse with a knob", "♙"]]} />
          <List items={["Every word rests on Stockfish's grades: no AI model, no cost", "A colour, an accessory (glasses, monocle, bow tie, scarf, headphones) and when it speaks", "Hide it in one click, or switch it off"]} />
          <div className="pair">
            <Shot src="review-coach-night" alt="The coach on Game Review, Night Edition" />
            <Shot src="coach-settings-day" alt="Settings, Coach, Day Edition" />
          </div>
        </Section>

        <Section id="review" ply={5} kicker="06 · Game Review" title={<>Every move, <It>graded.</It></>}
          lead="Eleven classes from Brilliant to Blunder, accuracy for each side and a game rating. The moves fill in while the engine works.">
          <div className="chips">
            <span className="bold">!! Brilliant</span><span className="bold">! Great</span><span>★ Best</span><span>Excellent</span><span>Good</span><span>Book</span><span>Forced</span>
            <span className="dash">?! Inaccuracy</span><span className="dash">? Mistake</span><span className="dash">× Miss</span><span className="solid">?? Blunder</span>
          </div>
          <List items={["Accuracy by phase: opening, middlegame, endgame", "The opening reached, and the key moments with the best move", "Offline? The game is reviewed on your computer instead", "Accuracy fitted on 828 rated games of players from 173 to 3483"]} />
          <div className="one"><Shot src="review-day" alt="Game review, Day Edition" /></div>
        </Section>

        <Section id="analysis" ply={6} kicker="07 · Analysis" title={<>Stockfish 19, <It>on your machine.</It></>}
          lead="Paste a game or set up any position. The engine runs on your computer, so it is instant and works offline.">
          <List items={["Best move, the top three lines, an eval bar and arrows", "Infinite search, with a Full or Light load", "Live accuracy: every move graded as it is played or pasted", "Opening explorer: masters, an online database and your own games", "FEN, PGN, a position you set up, and Chess960"]} />
          <div className="one"><Shot src="analysis-day" alt="Analysis, Day Edition" /></div>
        </Section>

        <Section id="puzzles" ply={7} kicker="08 · Puzzles" title={<>Puzzles that <It>climb.</It></>}
          lead="Each puzzle solved first try aims 50 points higher, up to 1000 above your rating. A miss, a hint or the solution takes it back 100.">
          <div className="climb"><b>+50</b><span>per solve</span><b className="o">−100</b><span>per miss</span></div>
          <Tiles min={170} items={[["Daily puzzle", "and a calendar of every day"], ["Storm", "three minutes, as many as you can"], ["Rush", "three strikes and out"], ["Ladder", "twelve levels of 200 points"], ["Themes", "forks, pins, mates and more"], ["Offline", "179 checked puzzles in the app"]]} />
          <div className="one"><Shot src="puzzles-night" alt="Puzzles, Night Edition" /></div>
        </Section>

        <Section id="play" ply={8} kicker="09 · Play" title={<>Two players. <It>One board.</It></>}
          lead="Sit a friend down at your computer, set the clocks and play.">
          <List items={["Clocks from bullet to classical, or your own", "Chess960, odds games, or a position you set up", "Players kept on this computer, each with an Elo; rated games move both", "Take back, offer a draw, rematch; every game saved"]} />
          <div className="one"><Shot src="play-day" alt="Setting up a game, Day Edition" /></div>
        </Section>

        <Section id="library" ply={9} kicker="10 · Library, Profile and Home" title={<>Every game <It>you ever played.</It></>}
          lead="Bring your games in from the sites you play on and over-the-board tournaments, then search them all. The front page opens on your day.">
          <List items={["Import by username from Lichess and Chess.com, or a titled player's tournament games", "PGN files up to 300 MB, filed into databases of their own", "Search by player, opening, result, speed and date", "Player cards: the record, openings with each colour, results by country", "Profile: your ratings, their history, and your reviewed games over time", "Home: the day's champion quote, the daily puzzle and your recent games"]} />
          <div className="pair">
            <Shot src="library-night" alt="The Library, Night Edition" />
            <Shot src="home-night" alt="The front page, Night Edition" />
          </div>
        </Section>

        <Section id="yours" ply={10} kicker="11 · Make it yours" title={<>Day paper. <It>Night ink.</It></>}
          lead="Every screen comes in a Day Edition printed on paper and a warm Night Edition.">
          <List items={["12 boards, 9 piece sets (two in 3D), arrows and highlights in your colours", "Soft board sounds, piece speed, coordinates", "A player card with your country; no email needed to start", "Sign in with an emailed code or Lichess, or stay a guest", "Full screen, page size, every screen from tablet to ultrawide", "Delete your account from every server in one place"]} />
          <div className="trio">
            <Shot src="settings-night" alt="Settings, Night Edition" />
            <Shot src="register-day" alt="The player card, Day Edition" />
            <Shot src="signin-night" alt="Sign in, Night Edition" />
          </div>
        </Section>

        <Section id="source" ply={11} kicker="12 · Open source" title={<>Built <It>in the open.</It></>}
          lead="Free software under the GPL. The app, the server and every decision are on GitHub.">
          <Tiles min={220} items={[["Tauri 2 + Rust", "a small native app, SQLite and the OS keychain"], ["React 19 + TypeScript", "strict, with chess.js and chessops"], ["Stockfish 19", "inside the app on every system"], ["Go · FastAPI · Spring Boot", "six services behind one gateway"], ["PostgreSQL · Redis · RabbitMQ", "one database per service"], ["GPL-3.0", "use it, study it, change it"]]} />
          <a href={REPO} className="btn-ghost" style={{ marginTop: 32 }}><GitHub /> Read the code <span aria-hidden="true">→</span></a>
        </Section>

        <Section id="download" ply={12} kicker={`13 · Download · ${version}`} title={<>Take it <span className="outline">home.</span></>}
          lead="Free, with Stockfish 19 inside. The links always give the newest release from GitHub.">
          <div className="cards">
            <article className="card">
              <img className="bg-piece" src="/pieces/wR.png" alt="" />
              <div className="card-top"><span className="logo-tile"><Windows size={38} /></span><span className="tag" style={{ rotate: "4deg" }}>no admin needed</span></div>
              <h3>Windows</h3>
              <p>Windows 10 and 11, 64-bit. Installs for your user and opens the app.</p>
              <p className="file">setup.exe · 86 MB</p>
              <div className="row"><a className="btn" href={download("RoyaleGambitUltimate-windows-x64-setup.exe")}>Download .exe</a></div>
              <p className="note">Not signed yet: if SmartScreen warns, choose More info, then Run anyway.</p>
            </article>
            <article className="card">
              <img className="bg-piece" src="/pieces/wQ.png" alt="" />
              <div className="card-top"><span className="logo-tile"><Apple size={40} /></span><span className="tag" style={{ rotate: "-3deg" }}>Intel + Apple Silicon</span></div>
              <h3>macOS</h3>
              <p>One universal app. Open the .dmg and drag it to Applications.</p>
              <p className="file">universal.dmg · 108 MB</p>
              <div className="row"><a className="btn" href={download("RoyaleGambitUltimate-macos-universal.dmg")}>Download .dmg</a></div>
              <p className="note">Not signed yet: the first time, open Privacy &amp; Security and choose Open Anyway.</p>
            </article>
            <article className="card">
              <img className="bg-piece" src="/pieces/wN.png" alt="" />
              <div className="card-top"><span className="logo-tile"><Linux size={42} /></span><span className="tag" style={{ rotate: "5deg" }}>any distro</span></div>
              <h3>Linux</h3>
              <p>x86_64. An AppImage for any distribution, or a .deb for Debian and Ubuntu.</p>
              <p className="file">AppImage · 171 MB · .deb · 94 MB</p>
              <div className="row">
                <a className="btn" href={download("RoyaleGambitUltimate-linux-x86_64.AppImage")}>AppImage</a>
                <a className="btn-ghost" href={download("RoyaleGambitUltimate-linux-amd64.deb")}>.deb</a>
              </div>
              <p className="note">Or the one-line install below. AppImages need FUSE 2.</p>
            </article>
          </div>
          <div className="term">
            <div className="term-top"><i /><i /><i /><span>Linux · one line, no root</span></div>
            <CopyCommand command={INSTALL} />
            <p>Downloads the AppImage, checks it against SHA256SUMS and adds the app to your menu. Run it again to update. <a href={`${REPO}/releases/latest`}>Every release and its checksums →</a></p>
          </div>
        </Section>
      </main>

      <footer className="foot">
        <div className="wrap">
          <div className="mate">
            <Board placement={mate.placement} move={mate.move} size={320} label="The final position: 17. Rd8 checkmate" />
            <div style={{ flex: "1 1 420px", minWidth: 0 }}>
              <p className="kicker">Morphy v. Duke Karl and Count Isouard · Paris, 1858</p>
              <p className="mate-move">{mate.san}</p>
              <p className="mate-line">Checkmate. Your move.</p>
              <div style={{ marginTop: 32, display: "flex", gap: 12, flexWrap: "wrap" }}>
                <a href="#download" className="btn">Download Royale Gambit</a>
                <a href={REPO} className="btn-ghost"><GitHub /> Star on GitHub</a>
              </div>
            </div>
          </div>
          <div className="foot-cols">
            <div className="about">
              <a href="#top" className="brand"><img src="/logo.png" alt="" width={44} height={42} /><b style={{ fontSize: 22 }}>Royale Gambit Ultimate</b></a>
              <p>Free software under the GNU GPL v3.0 or later. A test release: the online features run on a test server that may be down at times. Made for training, never for help during a game. Not affiliated with Lichess, Chess.com or the Stockfish team.</p>
            </div>
            <div><h4>APP</h4>{[["Champions", "#champions"], ["Learn", "#learn"], ["Coach", "#coach"], ["Review", "#review"], ["Puzzles", "#puzzles"]].map(([t, h]) => <a key={t} href={h}>{t}</a>)}</div>
            <div><h4>DOWNLOAD</h4>{[["Windows", download("RoyaleGambitUltimate-windows-x64-setup.exe")], ["macOS", download("RoyaleGambitUltimate-macos-universal.dmg")], ["Linux", "#download"], ["All releases", `${REPO}/releases`]].map(([t, h]) => <a key={t} href={h}>{t}</a>)}</div>
            <div><h4>PROJECT</h4>{[["GitHub", REPO], ["Contributing", `${REPO}/blob/main/CONTRIBUTING.md`], ["Security", `${REPO}/blob/main/SECURITY.md`], ["Licence", `${REPO}/blob/main/LICENSE`], ["Disclaimer", `${REPO}#disclaimer`]].map(([t, h]) => <a key={t} href={h}>{t}</a>)}</div>
          </div>
          <div className="foot-meta"><span>Made by Mohamed Amine Ammar</span><span>{version} · the Opera Game, 17 moves from 1. e4 to mate</span></div>
        </div>
        <p className="wordmark" aria-hidden="true">Royale Gambit</p>
      </footer>
    </>
  );
}
