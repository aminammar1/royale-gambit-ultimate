// pdf.js for Learn's Books: a document from the bytes the Rust core read, its pages drawn on
// canvases at the size shown. The worker and pdf.js's data files ship with the app (vite.config.ts).
// The legacy build carries its own fallbacks for the newest built-ins (Promise.try,
// Map.getOrInsertComputed, Math.sumPrecise), which older macOS webviews lack.
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { titleOf } from "./spread";

GlobalWorkerOptions.workerSrc = workerUrl;

const assets = (dir: string) => new URL(`/pdfjs/${dir}/`, window.location.href).href;

export type Pdf = PDFDocumentProxy;

export async function openPdf(data: Uint8Array): Promise<{ pdf: Pdf; title: string; close: () => void }> {
  const task = getDocument({
    data,
    standardFontDataUrl: assets("standard_fonts"),
    cMapUrl: assets("cmaps"),
    wasmUrl: assets("wasm"),
    iccUrl: assets("iccs"),
  });
  const pdf = await task.promise;
  const meta = await pdf.getMetadata().catch(() => undefined);
  const info = meta?.info as { Title?: unknown } | undefined;
  const title = typeof info?.Title === "string" ? titleOf(info.Title) : "";
  return { pdf, title, close: () => void task.destroy() };
}

/** Width over height of a page, to lay out the spread before it is drawn. */
export async function aspectOf(pdf: Pdf, n: number): Promise<number> {
  const v = (await pdf.getPage(n)).getViewport({ scale: 1 });
  return v.width / v.height;
}

const drawn = new Map<string, Promise<ImageBitmap>>();
const ready = new Map<string, ImageBitmap>();
const KEEP = 16;
const keyOf = (pdf: Pdf, n: number, width: number) => `${pdf.fingerprints[0]}:${n}:${Math.round(width)}`;

/** Page `n` if it is drawn already, so it can be shown in the same frame (no blank page). */
export const pageReady = (pdf: Pdf, n: number, width: number) => ready.get(keyOf(pdf, n, width));

/**
 * Page `n` drawn `width` CSS pixels wide at the screen's density. The last few are kept, so a page
 * turned to has its next pages ready and the turn itself only moves pictures.
 */
export function pageCanvas(pdf: Pdf, n: number, width: number): Promise<ImageBitmap> {
  const key = keyOf(pdf, n, width);
  const hit = drawn.get(key);
  if (hit) {
    drawn.delete(key);
    drawn.set(key, hit);
    return hit;
  }
  const job = (async () => {
    const page = await pdf.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const ratio = window.devicePixelRatio || 1;
    const viewport = page.getViewport({ scale: (width / base.width) * ratio });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    await page.render({ canvas, viewport }).promise;
    // A picture of its own: pdf.js empties its canvases later, which drew kept pages blank.
    const picture = await createImageBitmap(canvas);
    canvas.width = 0;
    if (drawn.has(key)) ready.set(key, picture);
    return picture;
  })();
  job.catch(() => drawn.delete(key));
  drawn.set(key, job);
  while (drawn.size > KEEP) {
    const old = drawn.keys().next().value as string;
    drawn.delete(old);
    ready.delete(old);
  }
  return job;
}
