import { useEffect } from "react";
import { Link, useLocation } from "react-router";
import { places } from "../../app/lastPlace";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import { Masthead } from "../../ui/Masthead";

/** Learn's three parts, as tabs in the masthead. */
const TABS = [
  { to: "/learn", label: "The Path", owns: (path: string) => path === "/learn" || path.startsWith("/learn/lesson") },
  { to: "/learn/videos", label: "Videos", owns: (path: string) => path.startsWith("/learn/videos") },
  { to: "/learn/books", label: "Books", owns: (path: string) => path.startsWith("/learn/books") },
] as const;

/** Each tab comes back to the lesson, video or book left open in it (the Path keeps its lessons). */
const kept = places(["/learn/videos", "/learn/books", "/learn"]);

/** Learn's masthead: the kicker and title, the dateline, and the tabs to the Path, Videos and Books. */
export function LearnMasthead({ kicker, title, dateline }: { kicker: string; title: string; dateline: string[] }) {
  const edition = useEdition();
  const { pathname } = useLocation();
  useEffect(() => kept.keep(pathname), [pathname]);
  return (
    <Masthead
      kicker={kicker}
      title={title}
      dateline={[`${edition} edition`, editionDate(new Date()), ...dateline]}
      actions={
        <nav aria-label="Learn" className="flex gap-6">
          {TABS.map((t) => {
            const on = t.owns(pathname);
            return (
              <Link
                key={t.to}
                to={on ? t.to : kept.of(t.to)}
                aria-current={on ? "page" : undefined}
                className={`label border-b-2 py-1.5 text-[length:var(--text-sm)] ${on ? "border-ink text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
              >
                {t.label}
              </Link>
            );
          })}
        </nav>
      }
    />
  );
}
