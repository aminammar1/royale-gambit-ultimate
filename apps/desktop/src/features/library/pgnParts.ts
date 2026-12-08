/** A part of a file, and how many games it holds. */
export type Part = { text: string; games: number };

/** What one save takes (the games service's limits): 2,000 games and 5 MB, with room to spare. */
export const PART_GAMES = 2000;
export const PART_BYTES = 4_500_000;

/**
 * Cuts a PGN file into parts the games service takes one at a time, never inside a game. Text
 * only, no chess: a game starts at a tag line that follows its move text; braces open comments
 * only in move text, so a comment line starting with "[" does not start one.
 */
export function pgnParts(text: string, maxGames = PART_GAMES, maxBytes = PART_BYTES): Part[] {
  const games: string[] = [];
  let cur: string[] = [];
  let moves = false;
  let depth = 0;
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const tag = depth === 0 && line.startsWith("[");
    if (tag && moves) {
      games.push(cur.join("\n").trim());
      cur = [];
      moves = false;
    }
    cur.push(line);
    if (tag || line.trim() === "") continue;
    moves = true;
    for (const ch of line) {
      if (ch === "{") depth++;
      else if (ch === "}" && depth > 0) depth--;
      else if (ch === ";" && depth === 0) break;
    }
  }
  if (cur.join("").trim()) games.push(cur.join("\n").trim());

  const parts: Part[] = [];
  let part: string[] = [];
  let size = 0;
  for (const g of games) {
    const bytes = new TextEncoder().encode(g).length + 2;
    if (part.length && (part.length >= maxGames || size + bytes > maxBytes)) {
      parts.push({ text: part.join("\n\n"), games: part.length });
      part = [];
      size = 0;
    }
    part.push(g);
    size += bytes;
  }
  if (part.length) parts.push({ text: part.join("\n\n"), games: part.length });
  return parts;
}
