import { useState } from "react";
import type { components } from "../../api/generated/games";
import { Flag } from "../../ui/Flag";

type CountryStats = components["schemas"]["CountryStats"];

const regions = new Intl.DisplayNames(["en"], { type: "region" });
const NATIONS: Record<string, string> = { "GB-ENG": "England", "GB-SCT": "Scotland", "GB-WLS": "Wales" };

/** A country code of the games contract (alpha-2, or a British nation) in English. */
export function countryName(code: string): string {
  return NATIONS[code] ?? regions.of(code) ?? code;
}

/** The score from the player's side, a win 1 and a draw ½, in whole percent. */
export function scoreOf(c: { games: number; wins: number; draws: number }): number {
  return Math.round(((c.wins + c.draws / 2) / Math.max(1, c.games)) * 100);
}

const SHOWN = 8;

/** A player's standings against their opponents' countries, a league table: most wins first. */
export function CountryTable({
  player,
  countries,
  unknown,
}: {
  player: string;
  countries: readonly CountryStats[];
  unknown: number;
}) {
  const [all, setAll] = useState(false);
  const rows = all ? countries : countries.slice(0, SHOWN);
  const num = "py-1 text-right tabular-nums";
  return (
    <section aria-label={`${player} against each country`} className="min-w-0">
      <h4 className="label flex justify-between border-b border-ink pb-1.5 text-ink-2">
        Against each country
        {countries[0] ? (
          <span className="normal-case">Wins most against {countryName(countries[0].country)}</span>
        ) : null}
      </h4>
      {countries.length > 0 ? (
        <table className="w-full font-mono text-[length:var(--text-sm)]">
          <caption className="sr-only">Results against the players of each country, most wins first</caption>
          <thead>
            <tr className="label text-ink-2">
              <th className="w-8 py-1 text-left font-normal">#</th>
              <th className="py-1 text-left font-normal">Country</th>
              <th className="py-1 text-right font-normal">Games</th>
              <th className="py-1 text-right font-normal">W</th>
              <th className="py-1 text-right font-normal">D</th>
              <th className="py-1 text-right font-normal">L</th>
              <th className="py-1 text-right font-normal">Score</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c, i) => (
              <tr key={c.country} className="border-t border-rule">
                <td className="py-1 text-ink-2 tabular-nums">{i + 1}</td>
                <td className="py-1">
                  <span className="flex min-w-0 items-center gap-2 font-label">
                    <Flag code={c.country} />
                    <span className="truncate">{countryName(c.country)}</span>
                  </span>
                </td>
                <td className={num}>{c.games}</td>
                <td className={num}>{c.wins}</td>
                <td className={num}>{c.draws}</td>
                <td className={num}>{c.losses}</td>
                <td className={num}>{scoreOf(c)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <p className="mt-2 flex flex-wrap gap-x-4 font-body text-[length:var(--text-sm)] text-ink-2">
        {countries.length > SHOWN ? (
          <button
            type="button"
            onClick={() => setAll(!all)}
            className="label underline-offset-4 hover:text-ink hover:underline"
          >
            {all ? "Fewer countries" : `All ${countries.length} countries`}
          </button>
        ) : null}
        {unknown > 0 ? (
          <span>
            {unknown} {unknown === 1 ? "game" : "games"} against players whose country is not known: none shown on their
            account, or not looked up yet.
          </span>
        ) : null}
      </p>
    </section>
  );
}
