export type Square = { name: string; piece: string | null; light: boolean; moved: "from" | "to" | null };

/** The 64 squares of a FEN's placement field, a8 first, with the last move's two squares marked. */
export function squares(placement: string, move: string): Square[] {
  const rows = placement.split("/");
  if (rows.length !== 8) throw new Error(`not a placement: ${placement}`);
  const out: Square[] = [];
  rows.forEach((row, r) => {
    for (const ch of row) {
      const empty = /\d/.test(ch) ? Number(ch) : 0;
      for (let i = 0; i < (empty || 1); i++) {
        const f = out.length % 8;
        const name = "abcdefgh"[f] + (8 - r);
        out.push({
          name,
          piece: empty ? null : ch,
          light: (r + f) % 2 === 0,
          moved: name === move.slice(0, 2) ? "from" : name === move.slice(2, 4) ? "to" : null,
        });
      }
    }
    if (out.length !== (r + 1) * 8) throw new Error(`rank ${8 - r} is not 8 squares: ${row}`);
  });
  return out;
}
