// Measures the champion bots' strength (M10) by engine matches, with the app's own bot code:
// each bot opens from his book and searches with the request `botRequest` builds, on the
// bundled Stockfish, set as the Rust core sets the `bot` slot (one thread, 64 MB).
//
//   node scripts/bot-strength.mjs --a bot:carlsen-peak --b sf:2700 --games 40 --jobs 6
//
// Players:
//   bot:<id>              a champion bot, as the app plays it
//   sf:<elo>[@<tc>]       Stockfish at UCI_Elo <elo>: the reference levels of Stockfish's own fit
//   uci:<path>[@<tc>]     any UCI engine at full strength
// <tc> is "120+1" (seconds + increment, Stockfish's calibration time control) or "mt<ms>"
// (a fixed time a move); a reference plays at 120+1 unless told otherwise.
// Each game is a line of JSON on stdout (or --out); --summary reads such files and prints the
// score and the Elo difference with its 95% interval.
import { spawn } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const STOCKFISH = `${root}src-tauri/binaries/stockfish-x86_64-unknown-linux-gnu`;

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

/** One UCI process: send a line, wait for a line. */
class Uci {
  constructor(path) {
    this.p = spawn(path, [], { stdio: ["pipe", "pipe", "ignore"] });
    this.buf = "";
    this.waiters = [];
    this.p.stdout.on("data", (d) => {
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf("\n")) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        for (const w of [...this.waiters]) w(line);
      }
    });
  }
  send(cmd) {
    this.p.stdin.write(`${cmd}\n`);
  }
  /** Calls `onLine` with each line until it returns a value, then resolves with it. */
  until(onLine) {
    return new Promise((resolve) => {
      const w = (line) => {
        const v = onLine(line);
        if (v !== undefined) {
          this.waiters = this.waiters.filter((x) => x !== w);
          resolve(v);
        }
      };
      this.waiters.push(w);
    });
  }
  async start(options) {
    this.send("uci");
    await this.until((l) => (l === "uciok" ? true : undefined));
    for (const [k, v] of options) this.send(`setoption name ${k} value ${v}`);
    this.send("isready");
    await this.until((l) => (l === "readyok" ? true : undefined));
  }
  /** Searches and returns the best move, the last score (centipawns from the mover's side) and depth. */
  async go(position, go) {
    this.send(position);
    this.send(go);
    let score,
      depth = 0;
    const best = await this.until((l) => {
      if (l.startsWith("info ") && l.includes(" score ") && !l.includes(" upperbound") && !l.includes(" lowerbound")) {
        const t = l.split(" ");
        const d = Number(t[t.indexOf("depth") + 1]);
        const k = t.indexOf("score");
        // multipv 1 only: the score of the line the engine ranks first.
        const mpv = t.indexOf("multipv");
        if (mpv < 0 || t[mpv + 1] === "1") {
          score = t[k + 1] === "cp" ? Number(t[k + 2]) : Math.sign(Number(t[k + 2])) * 100_000;
          depth = Math.max(depth, d);
        }
      }
      return l.startsWith("bestmove") ? l.split(" ")[1] : undefined;
    });
    return { best, score, depth };
  }
  quit() {
    this.send("quit");
    setTimeout(() => this.p.kill(), 500);
  }
}

const parseTc = (s) => {
  if (!s) return { base: 120_000, inc: 1000 };
  if (s.startsWith("mt")) return { movetime: Number(s.slice(2)) };
  const [b, i] = s.split("+").map(Number);
  return { base: b * 1000, inc: (i ?? 0) * 1000 };
};

/** The app's modules, through Vite, so the runner plays the bots with the app's own code. */
async function appModules() {
  const vite = await createServer({
    root,
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
  });
  const [roster, botMove, game] = await Promise.all([
    vite.ssrLoadModule("/src/features/bots/roster.ts"),
    vite.ssrLoadModule("/src/features/bots/botMove.ts"),
    vite.ssrLoadModule("/src/chess/game.ts"),
  ]);
  return { vite, roster, botMove, game };
}

/** A player for one game: `move(game, clocks)` resolves with { uci, score, depth, book }. */
async function player(spec, app) {
  const [kind, rest] = [spec.slice(0, spec.indexOf(":")), spec.slice(spec.indexOf(":") + 1)];
  if (kind === "bot") {
    const found = app.roster.botOf(rest);
    // --random p: the fit's override of a weak bot's share of random moves.
    const r0 = opt("random");
    const bot =
      r0 === undefined
        ? found
        : { ...found, at: { ...found.at, strength: { ...found.at.strength, random: Number(r0) } } };
    const e = new Uci(STOCKFISH);
    // The Rust core's `bot` slot: Light load, one line; strength options set per request.
    await e.start([
      ["Threads", 1],
      ["Hash", 64],
      ["MultiPV", 1],
    ]);
    let had = { limit: 0, elo: 1320, skill: 20 };
    return {
      name: spec,
      async move(g, side) {
        const fen = g.plies.at(-1)?.fen ?? g.startFen;
        const san = app.botMove.bookMove(bot, g, side);
        const book = san ? app.game.sanToUci(fen, san) : undefined;
        if (book) return { uci: book, book: true };
        const slip = app.botMove.oversight(bot, fen);
        if (slip) return { uci: slip };
        // --think ms: a fixed thinking time in place of the app's 0.4 to 3 s, its short end the hardest case.
        const think = opt("think") ? Number(opt("think")) : app.botMove.thinkMs(false, undefined);
        const r = app.botMove.botRequest(bot, g, think);
        const want = { limit: r.elo ? 1 : 0, elo: r.elo ?? 1320, skill: r.skill ?? 20 };
        if (want.limit !== had.limit) e.send(`setoption name UCI_LimitStrength value ${want.limit ? "true" : "false"}`);
        if (want.elo !== had.elo) e.send(`setoption name UCI_Elo value ${want.elo}`);
        if (want.skill !== had.skill) e.send(`setoption name Skill Level value ${want.skill}`);
        had = want;
        const pos = `position fen ${r.fen}${r.moves.length ? ` moves ${r.moves.join(" ")}` : ""}`;
        const res = await e.go(pos, r.nodes ? `go nodes ${r.nodes}` : `go movetime ${r.movetime}`);
        return { uci: res.best, score: res.score, depth: res.depth };
      },
      quit: () => e.quit(),
    };
  }
  const [what, tcText] = rest.split("@");
  const tc = parseTc(tcText);
  const e = new Uci(kind === "sf" ? STOCKFISH : what);
  const options =
    kind === "sf"
      ? [
          ["Threads", 1],
          ["Hash", 64],
          ["UCI_LimitStrength", "true"],
          ["UCI_Elo", what],
        ]
      : [
          ["Threads", 1],
          ["Hash", 64],
        ];
  await e.start(options);
  let left = tc.base;
  return {
    name: spec,
    async move(g) {
      const pos = `position fen ${g.startFen}${g.plies.length ? ` moves ${g.plies.map((p) => p.uci).join(" ")}` : ""}`;
      if (tc.movetime) {
        const r = await e.go(pos, `go movetime ${tc.movetime}`);
        return { uci: r.best, score: r.score, depth: r.depth };
      }
      // Its own clock; the other side's is shown as equal (the bots keep no clock here).
      const t0 = performance.now();
      const ms = Math.max(1, Math.round(left));
      const r = await e.go(pos, `go wtime ${ms} btime ${ms} winc ${tc.inc} binc ${tc.inc}`);
      left = left - (performance.now() - t0) + tc.inc;
      return { uci: r.best, score: r.score, depth: r.depth, flagged: left < 0 };
    },
    quit: () => e.quit(),
  };
}

/** One game; adjudicated when both sides' searches agree it is won (8 plies at 800 cp) or dead
 *  level (10 plies within 15 cp after move 40), and drawn at 300 plies. */
async function playGame(whiteSpec, blackSpec, app) {
  const [w, b] = await Promise.all([player(whiteSpec, app), player(blackSpec, app)]);
  let g = app.game.newGame();
  const evals = []; // White's view, by ply; undefined for book moves
  const depths = { w: [], b: [] };
  let result, reason;
  try {
    for (;;) {
      const fen = g.plies.at(-1)?.fen ?? g.startFen;
      const side = app.game.sideToMove(fen);
      const out = app.game.outcome(fen);
      if (out === "checkmate") {
        result = side === "w" ? "0-1" : "1-0";
        reason = "checkmate";
        break;
      }
      if (out === "stalemate") {
        result = "1/2-1/2";
        reason = "stalemate";
        break;
      }
      const draw = app.game.drawReason(g, g.plies.length);
      if (draw) {
        result = "1/2-1/2";
        reason = draw;
        break;
      }
      if (g.plies.length >= 300) {
        result = "1/2-1/2";
        reason = "length";
        break;
      }
      const m = await (side === "w" ? w : b).move(g, side);
      if (m.flagged) {
        result = side === "w" ? "0-1" : "1-0";
        reason = "time";
        break;
      }
      const next = m.uci && app.game.play(g, g.plies.length, m.uci.slice(0, 2), m.uci.slice(2, 4), m.uci[4]);
      if (!next) throw new Error(`illegal move ${m.uci} by ${side} in ${fen}`);
      g = next;
      if (m.depth) depths[side].push(m.depth);
      evals.push(m.score === undefined ? undefined : side === "w" ? m.score : -m.score);
      const last = evals.slice(-8);
      if (last.length === 8 && last.every((s) => s !== undefined && s >= 800)) {
        result = "1-0";
        reason = "adjudicated";
        break;
      }
      if (last.length === 8 && last.every((s) => s !== undefined && s <= -800)) {
        result = "0-1";
        reason = "adjudicated";
        break;
      }
      const quiet = evals.slice(-10);
      if (g.plies.length >= 80 && quiet.length === 10 && quiet.every((s) => s !== undefined && Math.abs(s) <= 15)) {
        result = "1/2-1/2";
        reason = "adjudicated";
        break;
      }
    }
  } finally {
    w.quit();
    b.quit();
  }
  return {
    white: w.name,
    black: b.name,
    result,
    reason,
    plies: g.plies.length,
    moves: g.plies.map((p) => p.san).join(" "),
    depth: { w: median(depths.w), b: median(depths.b) },
  };
}

const median = (xs) => (xs.length ? [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)] : undefined);

/** Score of `a` over a set of games, and the Elo difference with its 95% interval (trinomial). */
export function summary(games, a) {
  let wins = 0,
    draws = 0,
    losses = 0;
  for (const g of games) {
    const asWhite = g.white === a;
    if (g.result === "1/2-1/2") draws++;
    else if ((g.result === "1-0") === asWhite) wins++;
    else losses++;
  }
  const n = wins + draws + losses;
  const s = (wins + draws / 2) / n;
  const variance = (wins * (1 - s) ** 2 + draws * (0.5 - s) ** 2 + losses * s ** 2) / n;
  const se = Math.sqrt(variance / n);
  const elo = (p) => (p <= 0 ? -Infinity : p >= 1 ? Infinity : -400 * Math.log10(1 / p - 1));
  const clamp = (p) => Math.min(0.999, Math.max(0.001, p));
  return {
    n,
    wins,
    draws,
    losses,
    score: s,
    diff: elo(clamp(s)),
    low: elo(clamp(s - 1.96 * se)),
    high: elo(clamp(s + 1.96 * se)),
  };
}

async function main() {
  if (args.includes("--summary")) {
    const files = args.filter((x) => x.endsWith(".jsonl"));
    const games = files.flatMap((f) =>
      readFileSync(f, "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l)),
    );
    const a = opt("a");
    const pairs = new Map();
    for (const g of games) {
      if (g.white !== a && g.black !== a) continue;
      const other = g.white === a ? g.black : g.white;
      pairs.set(other, [...(pairs.get(other) ?? []), g]);
    }
    for (const [other, gs] of pairs) console.log(other, JSON.stringify(summary(gs, a)));
    return;
  }
  const app = await appModules();
  const [a, b] = [opt("a"), opt("b")];
  const games = Number(opt("games", "20"));
  const jobs = Number(opt("jobs", "6"));
  const out = opt("out");
  let next = 0;
  const done = [];
  const worker = async () => {
    while (next < games) {
      const i = next++;
      // Colours alternate game by game.
      const g = await (i % 2 === 0 ? playGame(a, b, app) : playGame(b, a, app));
      const line = JSON.stringify({ i, ...g });
      if (out) appendFileSync(out, `${line}\n`);
      else console.log(line);
      done.push(g);
    }
  };
  await Promise.all(Array.from({ length: jobs }, worker));
  await app.vite.close();
  console.error(a, "vs", b, JSON.stringify(summary(done, a)));
}

await main();
