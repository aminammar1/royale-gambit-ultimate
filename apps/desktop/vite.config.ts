/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import process from "node:process";
import { cpSync, createReadStream, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, normalize } from "node:path";
import type { Plugin } from "vite";
const host = process.env.TAURI_DEV_HOST;

/** pdf.js's fonts, character maps and image decoders (Learn's Books), served under /pdfjs/. */
function pdfjsAssets(): Plugin {
  const root = dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"));
  const dirs = ["standard_fonts", "cmaps", "wasm", "iccs"];
  let outDir = "dist";
  return {
    name: "pdfjs-assets",
    configResolved: (c) => void (outDir = c.build.outDir),
    configureServer(server) {
      server.middlewares.use("/pdfjs", (req, res, next) => {
        const file = normalize(join(root, (req.url ?? "").split("?")[0]));
        if (!dirs.some((d) => file.startsWith(join(root, d) + "/")) || !existsSync(file)) return next();
        createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      for (const d of dirs) cpSync(join(root, d), join(outDir, "pdfjs", d), { recursive: true });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(() => ({
  test: { environment: "node", include: ["src/**/*.test.{ts,tsx}"] },
  plugins: [react(), tailwindcss(), pdfjsAssets()],

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
