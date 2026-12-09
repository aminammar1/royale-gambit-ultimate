// Puts the local engine (Stockfish, ADR-05) where Tauri bundles it: src-tauri/binaries/
// stockfish-<target-triple>[.exe] (bundle.externalBin), with its licence beside it. The release
// is pinned and checksum-verified (ADR-17); the same release as services/analysis/Dockerfile.
// Does nothing when the binary is already there. Run: node scripts/fetch-stockfish.mjs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TAG = "sf_19";
// sha256 of each release asset, from GitHub's digests for the release.
const ASSETS = {
  "x86_64-unknown-linux-gnu": ["stockfish-linux-x86-64-universal.tar.gz", "9defc0d4e55d49c65a6d042f3e571a39fcea499ade6dbe741b53b8c65e03611f"],
  "aarch64-unknown-linux-gnu": ["stockfish-linux-arm64-universal.tar.gz", "fe26cfd1d9db4c8af3d21e24d9ff34cacb31c1f940085a7583da11796f2bac01"],
  "x86_64-apple-darwin": ["stockfish-macos-universal.tar.gz", "a1f0e3bcc5a6927a11fe6fc8e54a779754645f3c2bae2cf13420fd1957adaa77"],
  "aarch64-apple-darwin": ["stockfish-macos-universal.tar.gz", "a1f0e3bcc5a6927a11fe6fc8e54a779754645f3c2bae2cf13420fd1957adaa77"],
  // The macOS build is one binary for Intel and Apple Silicon, so it also serves a universal app.
  "universal-apple-darwin": ["stockfish-macos-universal.tar.gz", "a1f0e3bcc5a6927a11fe6fc8e54a779754645f3c2bae2cf13420fd1957adaa77"],
  "x86_64-pc-windows-msvc": ["stockfish-windows-x86-64-universal.zip", "3c8bf1f9ea66a09350a40df4f632288285ac206d99f33ab5842c408fc30b48a7"],
  "aarch64-pc-windows-msvc": ["stockfish-windows-arm64-universal.zip", "8372ad3f0d7276deb2c70f801f541ec7db463219fc6d9c7592864e542aa4f401"],
};

const triple = process.env.TAURI_ENV_TARGET_TRIPLE || execFileSync("rustc", ["--print", "host-tuple"]).toString().trim();
const exe = triple.includes("windows") ? ".exe" : "";
const binaries = join(dirname(fileURLToPath(import.meta.url)), "..", "src-tauri", "binaries");
const target = join(binaries, `stockfish-${triple}${exe}`);

if (existsSync(target)) process.exit(0);
const asset = ASSETS[triple];
if (!asset) {
  console.error(`No Stockfish build is pinned for ${triple}.`);
  process.exit(1);
}
const [name, sha256] = asset;
const url = `https://github.com/official-stockfish/Stockfish/releases/download/${TAG}/${name}`;
console.log(`Fetching ${url}`);
const response = await fetch(url);
if (!response.ok) {
  console.error(`Download failed: ${response.status} ${response.statusText}`);
  process.exit(1);
}
const bytes = Buffer.from(await response.arrayBuffer());
const actual = createHash("sha256").update(bytes).digest("hex");
if (actual !== sha256) {
  console.error(`Checksum mismatch for ${name}: expected ${sha256}, got ${actual}`);
  process.exit(1);
}

const work = mkdtempSync(join(tmpdir(), "stockfish-"));
try {
  const archive = join(work, name);
  writeFileSync(archive, bytes);
  // bsdtar (macOS, Windows 10+) reads zip as well as tar.gz. On Windows it is named by its path:
  // under Git Bash "tar" is GNU tar, which reads no zip and takes "C:" for a remote host.
  const tar = process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
  execFileSync(tar, ["-xf", archive, "-C", work]);
  const folder = join(work, "stockfish");
  const binary = readdirSync(folder).find((f) => /^stockfish-.+(\.exe)?$/.test(f));
  if (!binary) throw new Error(`no Stockfish binary in ${name}`);
  mkdirSync(binaries, { recursive: true });
  copyFileSync(join(folder, binary), target);
  if (!exe) execFileSync("chmod", ["0755", target]);
  copyFileSync(join(folder, "Copying.txt"), join(binaries, "stockfish-COPYING.txt"));
  console.log(`Stockfish (${TAG}) is at ${target}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
