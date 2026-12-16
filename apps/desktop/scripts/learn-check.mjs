// Checks every practice puzzle of the Path (src/features/learn/course) with the bundled Stockfish,
// and writes the moves each puzzle accepts (src/features/learn/course/accepted.json).
//
//   node scripts/learn-check.mjs            check, and fail when accepted.json is out of date
//   node scripts/learn-check.mjs --write    check, and write accepted.json
//   node scripts/learn-check.mjs --only forks --depth 22 --jobs 6
//
// For each of the player's moves every legal move is searched (MultiPV 256, the most it takes) and scored as a win
// chance (the review's win%, mate 100). The line's move must be the best, within MARGIN points
// and PAWNS centipawns.
// Before the last move it must be the only such move, since the puzzle's reply follows that move
// alone; at the last move every move within MARGIN is accepted, so a beginner who wins as well is
// never marked wrong. A "mate" puzzle accepts any mate, and its earlier moves must be the only
// ones that mate as fast. Each reply must be one of the defender's best moves, unless all lose.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const STOCKFISH = `${root}src-tauri/binaries/stockfish-x86_64-unknown-linux-gnu`;
const ACCEPTED = `${root}src/features/learn/course/accepted.json`;
const MARGIN = 2;
const PAWNS = 150;

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const DEPTH = Number(opt("depth", 20));
const JOBS = Number(opt("jobs", 6));
const ONLY = opt("only");
const WRITE = args.includes("--write");

/** One Stockfish process: every legal move of a position with its score, from the mover's side. */
class Engine {
  constructor() {
    this.p = spawn(STOCKFISH, [], { stdio: ["pipe", "pipe", "ignore"] });
    this.buf = "";
    this.onLine = () => undefined;
    this.p.stdout.on("data", (d) => {
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf("\n")) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        this.onLine(line);
      }
    });
  }
  send(cmd) {
    this.p.stdin.write(`${cmd}\n`);
  }
  wait(test) {
    return new Promise((resolve) => {
      this.onLine = (l) => {
        if (test(l)) resolve(l);
      };
    });
  }
  async start() {
    this.send("uci");
    await this.wait((l) => l === "uciok");
    this.send("setoption name MultiPV value 256");
    this.send("setoption name Threads value 1");
    this.send("setoption name Hash value 64");
    this.send("isready");
    await this.wait((l) => l === "readyok");
  }
  /** Map of UCI move → { cp } or { mate } after a search to DEPTH. */
  async moves(fen) {
    const scores = new Map();
    this.send("ucinewgame");
    this.send(`position fen ${fen}`);
    // Depth only: a time cap would make the scores, and so the accept lists, depend on the load.
    this.send(`go depth ${DEPTH}`);
    await new Promise((resolve) => {
      this.onLine = (l) => {
        if (l.startsWith("bestmove")) return resolve();
        if (!l.startsWith("info ") || !l.includes(" multipv ") || l.includes("bound")) return;
        const t = l.split(" ");
        const k = t.indexOf("score");
        const pv = t.indexOf("pv");
        if (k < 0 || pv < 0) return;
        const v = Number(t[k + 2]);
        scores.set(t[pv + 1], t[k + 1] === "mate" ? { mate: v } : { cp: v });
      };
    });
    return scores;
  }
  quit() {
    this.send("quit");
    setTimeout(() => this.p.kill(), 500);
  }
}

const win = (s) =>
  s.mate !== undefined ? (s.mate > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * s.cp)) - 1);
/** Centipawns, a mate counted past any score. */
const cp = (s) => (s.mate !== undefined ? Math.sign(s.mate) * (100_000 - Math.abs(s.mate)) : s.cp);
/** As good as `best`: within MARGIN win% and PAWNS centipawns (win% flattens once a side is far ahead), or both mates. */
const asGood = (s, best) =>
  (s.mate > 0 && best.mate > 0) || (win(s) >= win(best) - MARGIN && cp(s) >= cp(best) - PAWNS);
const show = (s) => (s.mate !== undefined ? `#${s.mate}` : (s.cp / 100).toFixed(2));

/** Checks one puzzle; returns { id, key, accept, notes, errors }. */
async function check(engine, id, puzzle) {
  const errors = [];
  const notes = [];
  const chess = new Chess(puzzle.fen);
  const plies = [];
  for (const san of puzzle.line) {
    const fen = chess.fen();
    const move = chess.move(san);
    plies.push({ fen, uci: move.lan, san: move.san });
  }
  if (plies.length % 2 === 0) errors.push("the line ends on a reply, not on the player's move");
  if (puzzle.goal === "mate" && !chess.isCheckmate()) errors.push("a mate puzzle whose line does not end in mate");
  let accept = [];
  for (const [i, ply] of plies.entries()) {
    const last = i === plies.length - 1;
    if (puzzle.goal === "mate" && last) {
      // Any mate solves it: chess.js lists them, no search needed (a won ending is slow to search).
      accept = new Chess(ply.fen)
        .moves({ verbose: true })
        .filter((m) => m.san.endsWith("#"))
        .map((m) => m.lan);
      continue;
    }
    const scores = await engine.moves(ply.fen);
    const mine = scores.get(ply.uci);
    if (!mine) {
      // Stockfish stops reporting other moves once it has proved a mate.
      const top = [...scores].sort((a, b) => cp(b[1]) - cp(a[1]))[0];
      errors.push(`${ply.san}: not searched; the engine plays ${top ? `${top[0]} ${show(top[1])}` : "nothing"}`);
      continue;
    }
    const best = [...scores.values()].sort((a, b) => cp(b) - cp(a))[0];
    if (i % 2 === 1) {
      // Where every reply loses, any of them is a fair defence; the next move is checked all the same.
      if (!asGood(mine, best) && win(best) >= 10) errors.push(`reply ${ply.san} (${show(mine)}) is not a best defence`);
      continue;
    }
    if (puzzle.goal === "mate") {
      const d = mine.mate;
      if (!(d > 0)) errors.push(`${ply.san} (${show(mine)}) does not force mate`);
      const others = [...scores].filter(([uci, s]) => uci !== ply.uci && s.mate > 0);
      if (others.length) errors.push(`${ply.san} is not the only move that mates: ${others.map(([u, s]) => `${u} ${show(s)}`).join(", ")}`);
      continue;
    }
    if (!asGood(mine, best)) errors.push(`${ply.san} (${show(mine)}) is not the best move: ${show(best)}`);
    const as = [...scores].filter(([uci, s]) => uci !== ply.uci && asGood(s, best));
    if (last) {
      accept = [ply.uci, ...as.map(([u]) => u)];
      notes.push(`${ply.san} ${show(mine)}`);
      if (as.length) notes.push(`also ${as.map(([u, s]) => `${u} ${show(s)}`).join(", ")}`);
    } else if (as.length) {
      errors.push(`${ply.san} (${show(mine)}) is not the only winning move: ${as.map(([u, s]) => `${u} ${show(s)}`).join(", ")}`);
    }
  }
  return { id, key: `${puzzle.fen}|${plies.map((p) => p.uci).join(" ")}`, accept: accept.sort(), notes, errors };
}

const vite = await createServer({
  root,
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: "custom",
  logLevel: "error",
});
const { CHAPTERS } = await vite.ssrLoadModule("/src/features/learn/course/index.ts");
await vite.close();

const jobs = [];
for (const chapter of CHAPTERS)
  for (const lesson of chapter.lessons)
    if (!ONLY || lesson.id === ONLY)
      lesson.practice.forEach((p, i) => jobs.push({ id: `${lesson.id}/${i + 1}`, puzzle: p }));

const results = [];
const engines = await Promise.all(
  Array.from({ length: Math.min(JOBS, jobs.length) }, async () => {
    const e = new Engine();
    await e.start();
    return e;
  }),
);
let next = 0;
await Promise.all(
  engines.map(async (e) => {
    while (next < jobs.length) {
      const job = jobs[next++];
      try {
        results.push(await check(e, job.id, job.puzzle));
      } catch (err) {
        results.push({ id: job.id, key: "", accept: [], notes: [], errors: [String(err.message ?? err)] });
      }
    }
    e.quit();
  }),
);
results.sort((a, b) => jobs.findIndex((j) => j.id === a.id) - jobs.findIndex((j) => j.id === b.id));

let stored = {};
try {
  stored = JSON.parse(readFileSync(ACCEPTED, "utf8"));
} catch {
  stored = {};
}
let failed = false;
for (const r of results) {
  const was = stored[r.id];
  const stale = !was || was.key !== r.key || was.accept.join(" ") !== r.accept.join(" ");
  const mark = r.errors.length ? "✗" : stale && !WRITE ? "≠" : "✓";
  console.log(`${mark} ${r.id}  ${r.notes.join("; ")}`);
  for (const e of r.errors) console.log(`    ${e}`);
  if (r.errors.length || (stale && !WRITE)) failed = true;
}
if (WRITE) {
  const out = ONLY ? { ...stored } : {};
  for (const r of results) if (!r.errors.length) out[r.id] = { key: r.key, accept: r.accept };
  writeFileSync(ACCEPTED, `${JSON.stringify(out, null, 1)}\n`);
  console.log(`wrote ${Object.keys(out).length} puzzles to accepted.json`);
}
process.exit(failed ? 1 : 0);
