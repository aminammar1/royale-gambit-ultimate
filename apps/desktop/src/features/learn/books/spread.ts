// Which pages a book shows and how a turn moves them. No React, no pdf.js.

/** The pages on show: two facing pages (the first alone on the right, as in a printed book), or one. */
export type Spread = { left?: number; right?: number };

export function spreadOf(page: number, pages: number, two: boolean): Spread {
  if (!two || pages <= 1) return { right: page };
  if (page <= 1) return { right: 1 };
  const left = page % 2 === 0 ? page : page - 1;
  return { left, right: left + 1 <= pages ? left + 1 : undefined };
}

/** The first page of the next spread, or undefined at the end. */
export function nextPage(page: number, pages: number, two: boolean): number | undefined {
  const s = spreadOf(page, pages, two);
  const next = two && pages > 1 ? (s.right === 1 ? 2 : (s.left ?? 0) + 2) : page + 1;
  return next <= pages ? next : undefined;
}

/** The first page of the spread before, or undefined at the start. */
export function previousPage(page: number, pages: number, two: boolean): number | undefined {
  const s = spreadOf(page, pages, two);
  const first = s.left ?? s.right ?? 1;
  if (first <= 1) return undefined;
  return two && pages > 1 ? Math.max(1, first - 2) : first - 1;
}

/**
 * A turn from `from` to `to`: the pages left beneath, and the leaf's two faces. Forward the right
 * page lifts and lands on the left; back the left page lifts and lands on the right.
 */
export function turnOf(from: Spread, to: Spread, forward: boolean): { under: Spread; front?: number; back?: number } {
  return forward
    ? { under: { left: from.left, right: to.right }, front: from.right, back: to.left }
    : { under: { left: to.left, right: from.right }, front: to.right, back: from.left };
}

/** "Pages 46–47 of 212", "Page 1 of 212". */
export function pagesText(s: Spread, pages: number): string {
  return s.left && s.right ? `Pages ${s.left}–${s.right} of ${pages}` : `Page ${s.left ?? s.right ?? 1} of ${pages}`;
}

/**
 * The title a PDF gives, unless it is a word processor's placeholder ("untitled",
 * "Microsoft Word - notes.docx"): then empty, and the file's name is shown instead.
 */
export function titleOf(raw: string): string {
  const title = raw
    .trim()
    .replace(/^Microsoft (Word|PowerPoint) - /i, "")
    .replace(/\.(docx?|pdf|odt|rtf|pptx?)$/i, "")
    .trim();
  return /^(untitled|untitled document|document\d*|\(?anonymous\)?)$/i.test(title) ? "" : title.slice(0, 300);
}
