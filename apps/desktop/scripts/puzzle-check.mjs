// Checks the Puzzles page's set with the bundled Stockfish: every puzzle of the service's seed
// (services/puzzles/seed/puzzles.csv.zst) and of the app's starter pack (src/features/puzzles/starter.json).
//
//   node scripts/puzzle-check.mjs                 check, print a summary and the puzzles that fail
//   node scripts/puzzle-check.mjs --write         also write services/puzzles/seed/rejected.txt
//   node scripts/puzzle-check.mjs --depth 18 --jobs 10 --limit 2000
//
// A puzzle's first move is the opponent's; then the player's and the replies alternate. At each of
// the player's moves the line's move must be the engine's best, or within MARGIN points of win
// chance of it (the review's win%, mate 100); at the last move any mate is accepted, as the
// service accepts any mate. And it must be the only good move: no other move within UNIQUE points
// of it, or mating as fast, unless that move mates at once (the service accepts a mate anywhere).
// A puzzle that fails either test is rejected: --write lists the seed's in rejected.txt, which
// the service reads and no longer serves.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { zstdDecompressSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const STOCKFISH = `${root}src-tauri/binaries/stockfish-x86_64-unknown-linux-gnu`;
const SEED = `${root}../../services/puzzles/seed/puzzles.csv.zst`;
const REJECTED = `${root}../../services/puzzles/seed/rejected.txt`;
const STARTER = `${root}src/features/puzzles/starter.json`;
const MARGIN = 10;
// How close a second move may come to the line's before the puzzle has two answers.
const UNIQUE = 5;

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const DEPTH = Number(opt("depth", 16));
const JOBS = Number(opt("jobs", 10));
const LIMIT = Number(opt("limit", 0));
const WRITE = args.includes("--write");

const win = (s) => (s.mate !== undefined ? (s.mate > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * s.cp)) - 1));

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
      this.onLine = (l) => test(l) && resolve(l);
    });
  }
  async start() {
    this.send("uci");
    await this.wait((l) => l === "uciok");
    this.send("setoption name Threads value 1");
    this.send("setoption name Hash value 32");
    this.send("setoption name MultiPV value 2");
    this.send("isready");
    await this.wait((l) => l === "readyok");
  }
  /** The best lines of a position (scores from the mover's side), or the one move searched. */
  async lines(fen, only) {
    const best = new Map();
    const done = new Promise((resolve) => {
      this.onLine = (l) => {
        if (l.startsWith("bestmove")) return resolve();
        const m = /^info .*?multipv (\d+) score (cp|mate) (-?\d+)(?: (?:upper|lower)bound)? .*? pv (\S+)/.exec(l);
        if (m) best.set(Number(m[1]), { move: m[4], [m[2] === "cp" ? "cp" : "mate"]: Number(m[3]) });
      };
    });
    this.send(`position fen ${fen}`);
    this.send(`go depth ${DEPTH}${only ? ` searchmoves ${only}` : ""}`);
    await done;
    return [...best.entries()].sort((a, b) => a[0] - b[0]).map(([, s]) => s);
  }
  quit() {
    this.send("quit");
  }
}

const uci = (m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });

/** A score at least as good as another for the side to move: a mate as fast, or close in win%. */
const asGood = (a, b, margin) => {
  if (b.mate !== undefined && b.mate > 0) return a.mate !== undefined && a.mate > 0 && a.mate <= b.mate;
  if (a.mate !== undefined && a.mate > 0) return true;
  return win(a) >= win(b) - margin;
};

/** Why a puzzle fails, or undefined. */
async function check(engine, p) {
  const game = new Chess(p.fen);
  for (let i = 0; i < p.moves.length; i++) {
    const move = p.moves[i];
    if (i % 2 === 1) {
      const lines = await engine.lines(game.fen());
      const top = lines[0];
      if (!top) return `no engine line at ${move}`;
      const last = i === p.moves.length - 1;
      const mine = lines.find((l) => l.move === move) ?? (await engine.lines(game.fen(), move))[0];
      if (!mine) return `${move} not searched`;
      // 1. The line's move is good: the best, or close to it (at the last move, any mate).
      if (top.move !== move) {
        const mates = mine.mate !== undefined && mine.mate > 0 && top.mate !== undefined && top.mate > 0;
        if (!(last && mates) && win(mine) < win(top) - MARGIN)
          return `${move} ${JSON.stringify(mine)} against ${top.move} ${JSON.stringify(top)}`;
      }
      // 2. It is the only good move: the service accepts the line's move and any move that mates at
      // once, so another move as good as the line's (and not a mate in one) would be marked wrong.
      const other = lines.find((l) => l.move !== move);
      if (other && other.mate !== 1 && asGood(other, mine, UNIQUE))
        return `two answers: ${other.move} ${JSON.stringify(other)} as good as ${move} ${JSON.stringify(mine)}`;
    }
    try {
      game.move(uci(move));
    } catch {
      return `illegal ${move}`;
    }
  }
  return undefined;
}

function seed() {
  const text = zstdDecompressSync(readFileSync(SEED)).toString("utf8");
  const [head, ...rows] = text.trim().split("\n");
  const col = Object.fromEntries(head.split(",").map((h, i) => [h, i]));
  return rows.map((r) => {
    const f = r.split(",");
    return { id: f[col.PuzzleId], fen: f[col.FEN], moves: f[col.Moves].split(" "), rating: Number(f[col.Rating]), from: "seed" };
  });
}

const starter = JSON.parse(readFileSync(STARTER, "utf8")).map((p) => ({ ...p, from: "starter" }));
let all = [...starter, ...seed()];
if (LIMIT) all = all.slice(0, LIMIT);

const failed = [];
let next = 0;
let checked = 0;
const started = Date.now();
await Promise.all(
  Array.from({ length: JOBS }, async () => {
    const engine = new Engine();
    await engine.start();
    while (next < all.length) {
      const p = all[next++];
      const why = await check(engine, p);
      if (why) failed.push({ id: p.id, from: p.from, rating: p.rating, why });
      if (++checked % 1000 === 0) {
        const s = (Date.now() - started) / 1000;
        console.error(`${checked}/${all.length} checked, ${failed.length} failed, ${Math.round(s)} s`);
      }
    }
    engine.quit();
  }),
);

const bands = {};
for (const p of all) {
  const b = Math.floor(p.rating / 200) * 200;
  bands[b] ??= { checked: 0, failed: 0 };
  bands[b].checked++;
}
for (const f of failed) bands[Math.floor(f.rating / 200) * 200].failed++;
console.log(JSON.stringify({ depth: DEPTH, checked: all.length, failed: failed.length, bands }, null, 1));
for (const f of failed) console.log(`${f.from} ${f.id} ${f.rating}: ${f.why}`);
if (WRITE) {
  const ids = [...new Set(failed.filter((f) => f.from === "seed").map((f) => f.id))].sort();
  writeFileSync(REJECTED, `${ids.join("\n")}\n`);
}
process.exitCode = failed.some((f) => f.from === "starter") ? 1 : 0;
