// Keeps the Intel half of the macOS Stockfish pointed at its network.
//
// Stockfish's macOS release is one universal file. Only its Apple Silicon half embeds the network;
// the Intel half reads it from the same file at a byte offset written into it when the release was
// made (Stockfish's src/universal/patch_x86_slice.sh). Signing the file (Tauri signs every binary of
// the app) gives the unsigned Intel half a signature, which pushes the Apple Silicon half further
// into the file: the offset then points at the wrong bytes and the Intel half quits with "EvalFile".
// After signing, this finds the network again and rewrites the offset; signing once more changes
// nothing, because the signature keeps its size.
//
//   node scripts/mac-stockfish-net.mjs <file>         checks; exit 1 when the offset is wrong
//   node scripts/mac-stockfish-net.mjs --fix <file>   rewrites the offset in place
//   node scripts/mac-stockfish-net.mjs --self-test <file>   moves a copy's Apple Silicon half, fixes it
import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";

const FAT = 0xcafebabe;
const X86_64 = 0x01000007;
const ARM64 = 0x0100000c;
// The description every Stockfish network carries after its version, hash and description length.
const DESCRIPTION = Buffer.from("Network trained with the https://github.com/official-stockfish/nnue-pytorch trainer.");

function slices(buf) {
  if (buf.readUInt32BE(0) !== FAT) throw new Error("not a universal (fat) Mach-O file");
  const out = {};
  for (let i = 0; i < buf.readUInt32BE(4); i++) {
    const at = 8 + 20 * i;
    out[buf.readUInt32BE(at)] = { headerAt: at, offset: buf.readUInt32BE(at + 8), size: buf.readUInt32BE(at + 12) };
  }
  if (!out[X86_64] || !out[ARM64]) throw new Error("expected an x86_64 and an arm64 slice");
  return { x86: out[X86_64], arm: out[ARM64] };
}

/** Where the Intel half looks for the network, and where it is. */
export function inspect(buf) {
  const { x86, arm } = slices(buf);
  // The (offset, size) pair patched into the Intel half: two adjacent u64, the size the largest
  // that fits in the Apple Silicon half (the network is most of it).
  let pair;
  for (let p = x86.offset; p + 16 <= x86.offset + x86.size; p += 8) {
    const offset = Number(buf.readBigUInt64LE(p));
    const size = Number(buf.readBigUInt64LE(p + 8));
    const near = offset >= arm.offset - (1 << 20) && offset + size <= arm.offset + arm.size;
    if (near && size > 10_000_000 && size > (pair?.size ?? 0)) pair = { at: p, offset, size };
  }
  if (!pair) throw new Error("the Intel half holds no network offset");
  const text = buf.indexOf(DESCRIPTION, arm.offset);
  if (text < 0 || text > arm.offset + arm.size || buf.readUInt32LE(text - 4) !== DESCRIPTION.length)
    throw new Error("no network in the Apple Silicon half");
  return { pairAt: pair.at, recorded: pair.offset, size: pair.size, actual: text - 12, x86, arm };
}

export function fix(buf) {
  const r = inspect(buf);
  buf.writeBigUInt64LE(BigInt(r.actual), r.pairAt);
  return inspect(buf);
}

const describe = (r) =>
  `Intel half ${r.x86.offset}+${r.x86.size}, Apple Silicon half at ${r.arm.offset}: ` +
  `network at ${r.actual}, the Intel half reads ${r.recorded} (${r.size} bytes)`;

/** A copy of `buf` with its Apple Silicon half moved `by` bytes later, as signing does. */
function moved(buf, by) {
  const { arm } = slices(buf);
  const out = Buffer.concat([buf.subarray(0, arm.offset), Buffer.alloc(by), buf.subarray(arm.offset)]);
  out.writeUInt32BE(arm.offset + by, arm.headerAt + 8);
  return out;
}

function selfTest(buf) {
  const before = inspect(buf);
  if (before.recorded !== before.actual) throw new Error(`the release itself is off: ${describe(before)}`);
  const shifted = moved(buf, 3 * 16384);
  const broken = inspect(shifted);
  if (broken.recorded === broken.actual) throw new Error("moving the Apple Silicon half should break the offset");
  const fixed = fix(shifted);
  if (fixed.recorded !== fixed.actual || fixed.actual !== before.actual + 3 * 16384)
    throw new Error(`not fixed: ${describe(fixed)}`);
  const again = Buffer.from(shifted);
  fix(again);
  if (Buffer.compare(again, shifted) !== 0) throw new Error("fixing twice changed the file");
  console.log(`ok: ${describe(before)}; moved and fixed: ${describe(fixed)}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [mode, file] = process.argv[2]?.startsWith("--") ? process.argv.slice(2) : [undefined, process.argv[2]];
  if (!file) throw new Error("usage: mac-stockfish-net.mjs [--fix | --self-test] <stockfish universal binary>");
  const buf = readFileSync(file);
  if (mode === "--self-test") selfTest(buf);
  else if (mode === "--fix") {
    console.log(`before: ${describe(inspect(buf))}`);
    const r = fix(buf);
    writeFileSync(file, buf);
    console.log(`after:  ${describe(r)}`);
  } else {
    const r = inspect(buf);
    console.log(describe(r));
    if (r.recorded !== r.actual) {
      console.error("::error::The Intel half of Stockfish points past its network (run with --fix after signing)");
      process.exit(1);
    }
  }
}
