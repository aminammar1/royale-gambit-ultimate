// The material edge shown beside each player, as chess sites show it: the pieces a side is up
// (one for each piece the other side lacks of that kind) and, for the side ahead, by how much.
import { placement } from "./game";

const VALUE = { q: 9, r: 5, b: 3, n: 3, p: 1 } as const;
type Role = keyof typeof VALUE;
const ROLES: Role[] = ["q", "r", "b", "n", "p"];

export type Edge = { taken: Role[]; score: number };

export function materialEdge(fen: string): { w: Edge; b: Edge } {
  const count = { w: { q: 0, r: 0, b: 0, n: 0, p: 0 }, b: { q: 0, r: 0, b: 0, n: 0, p: 0 } };
  for (const { piece } of placement(fen)) {
    const role = piece[1].toLowerCase();
    if (role in VALUE) count[piece[0] as "w" | "b"][role as Role]++;
  }
  const edge = { w: { taken: [] as Role[], score: 0 }, b: { taken: [] as Role[], score: 0 } };
  let diff = 0;
  for (const role of ROLES) {
    const d = count.w[role] - count.b[role];
    diff += d * VALUE[role];
    edge[d > 0 ? "w" : "b"].taken.push(...Array<Role>(Math.abs(d)).fill(role));
  }
  if (diff > 0) edge.w.score = diff;
  if (diff < 0) edge.b.score = -diff;
  return edge;
}
