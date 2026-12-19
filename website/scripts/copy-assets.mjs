// Copies the app's screenshots and its default piece set into public/, so the README and the
// site show the same files. Runs before `next dev` and `next build`.
import { cpSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const copy = (from, to, ext) => {
  mkdirSync(to, { recursive: true });
  const files = readdirSync(from).filter((f) => f.endsWith(ext));
  if (!files.length) throw new Error(`no ${ext} files in ${from}`);
  for (const f of files) cpSync(join(from, f), join(to, f));
  console.log(`copied ${files.length} files to ${to}`);
};

const site = join(root, "website", "public");
copy(join(root, "docs", "screenshots"), join(site, "screens"), ".webp");
copy(join(root, "apps", "desktop", "src", "assets", "pieces", "classic"), join(site, "pieces"), ".png");
