// The page last open under each root (a section, or a part of one such as Learn's Books), so
// leaving and coming back returns to it, as Analysis and Review keep their game.

const under = (pathname: string, root: string) => pathname === root || pathname.startsWith(`${root}/`);

/** The places of `roots`: a page is kept by the first root it is under ("/" keeps nothing below it). */
export function places(roots: readonly string[]) {
  const kept = new Map<string, string>();
  return {
    keep(pathname: string) {
      const root = roots.find((r) => r !== "/" && under(pathname, r));
      if (root) kept.set(root, pathname);
    },
    /** Where a link to `root` goes: the page last open under it, or the root itself. */
    of: (root: string) => kept.get(root) ?? root,
  };
}
