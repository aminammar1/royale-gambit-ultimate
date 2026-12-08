import { useEffect, useState } from "react";
import { Link } from "react-router";
import { puzzles, type ThemeCount } from "../../api";
import { useSession } from "../../api/auth/session";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import { Kicker } from "../../ui/Kicker";
import { Masthead } from "../../ui/Masthead";
import { ProgressBar } from "../../ui/ProgressBar";
import { usePuzzleProgress } from "./progress";
import { STARTER } from "./source";
import { THEME_GROUPS, themeLabel } from "./themes";

/** The starter pack's themes, counted as the service counts its own. */
const starterCounts = (): Map<string, number> => {
  const m = new Map<string, number>();
  for (const p of STARTER) for (const t of p.themes) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
};

/** Themes (the puzzles' motifs): pick one and drill it, with the player's accuracy in each. */
export function ThemesPage() {
  const edition = useEdition();
  const signedIn = useSession((s) => s.status === "signedIn");
  const progress = usePuzzleProgress((s) => s.progress);
  const [counts, setCounts] = useState<Map<string, number>>();
  useEffect(() => {
    void usePuzzleProgress.getState().refresh();
    if (!signedIn) return;
    let live = true;
    puzzles.themes().then(
      (ts: ThemeCount[]) => live && setCounts(new Map(ts.map((t) => [t.theme, t.puzzles]))),
      () => live && setCounts(starterCounts()),
    );
    return () => {
      live = false;
    };
  }, [signedIn]);
  const inSet = signedIn ? counts : starterCounts();
  const mine = new Map((progress?.themes ?? []).map((t) => [t.theme, t]));

  return (
    <>
      <Masthead
        kicker="Puzzles"
        title="Themes"
        dateline={[
          `${edition} edition`,
          editionDate(new Date()),
          `${THEME_GROUPS.length} sections`,
          signedIn ? "Rated" : "Practice",
        ]}
        actions={
          <Link to="/puzzles" className="label text-ink underline underline-offset-4">
            All modes
          </Link>
        }
      />
      <div className="py-8">
        {THEME_GROUPS.map((g) => (
          <section key={g.title} aria-label={g.title} className="mb-10">
            <Kicker>{g.title}</Kicker>
            <ul className="mt-4 grid grid-cols-4 gap-3 max-[1279px]:grid-cols-2">
              {g.themes.map((key) => {
                const n = inSet?.get(key) ?? 0;
                const t = mine.get(key);
                const body = (
                  <>
                    <span className="font-masthead text-[length:var(--text-xl)] font-bold">{themeLabel(key)}</span>
                    <span className="numeric mt-1 text-[length:var(--text-sm)] text-ink-2">
                      {inSet
                        ? n
                          ? `${n.toLocaleString("en-GB")} puzzle${n === 1 ? "" : "s"}`
                          : "None in the set yet"
                        : "…"}
                    </span>
                    {t ? (
                      <span className="mt-3 block">
                        <ProgressBar value={t.solved / t.tried} label={`${themeLabel(key)} accuracy`} />
                        <span className="numeric mt-1 block text-[length:var(--text-sm)]">
                          {t.solved} of {t.tried} solved · {Math.round((t.solved / t.tried) * 100)}%
                        </span>
                      </span>
                    ) : null}
                  </>
                );
                return (
                  <li key={key} className="flex">
                    {n ? (
                      <Link
                        to={`/puzzles/solve?theme=${key}`}
                        className="flex w-full flex-col rounded-[var(--radius)] border border-ink-2 px-4 py-3 transition-colors duration-150 hover:border-ink hover:bg-paper-2"
                      >
                        {body}
                      </Link>
                    ) : (
                      <span className="flex w-full flex-col rounded-[var(--radius)] border border-dashed border-rule px-4 py-3 text-ink-2">
                        {body}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
