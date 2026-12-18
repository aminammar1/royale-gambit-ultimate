import {
  BookOpen,
  ChartSpline,
  ChessKnight,
  ChessPawn,
  Crown,
  IdCard,
  Library,
  Newspaper,
  ScanSearch,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";

/** Nav sections, each with its icon (docs/DESIGN.md). */
export type Section = {
  icon: LucideIcon;
  /** Pages with a chess board on them show the board placeholder until they are built. */
  board?: boolean;
  path: string;
  label: string;
  kicker: string;
  title: string;
  /** Marked "New" in the nav, for the release that brings it. */
  fresh?: boolean;
  /** Milestone that builds the page; undefined once built. */
  opensIn?: { milestone: string; what: string };
};

export const SECTIONS: readonly Section[] = [
  { icon: Newspaper, path: "/", label: "Home", kicker: "Front page", title: "Royale Gambit Ultimate" },
  {
    icon: ChessPawn,
    board: true,
    path: "/play",
    label: "Play",
    kicker: "Play",
    title: "Local game",
  },
  { icon: Crown, board: true, path: "/champions", label: "Champions", kicker: "Play · Champions", title: "The champions" },
  {
    icon: ScanSearch,
    board: true,
    path: "/analyze",
    label: "Analyze",
    kicker: "Analyze",
    title: "Analysis",
  },
  {
    icon: ChartSpline,
    board: true,
    path: "/review",
    label: "Review",
    kicker: "Review",
    title: "Game review",
  },
  {
    icon: ChessKnight,
    board: true,
    path: "/puzzles",
    label: "Puzzles",
    kicker: "Puzzles",
    title: "Puzzles",
  },
  { icon: BookOpen, board: true, path: "/learn", label: "Learn", kicker: "Learn", title: "Learn", fresh: true },
  { icon: Library, path: "/library", label: "Library", kicker: "Library", title: "The archive" },
  { icon: SlidersHorizontal, path: "/settings", label: "Settings", kicker: "Settings", title: "Settings" },
  {
    icon: IdCard,
    path: "/profile",
    label: "Profile",
    kicker: "Profile",
    title: "Player card",
  },
];

export function sectionFor(pathname: string): Section {
  return SECTIONS.find((s) => s.path === pathname) ?? SECTIONS[0];
}
