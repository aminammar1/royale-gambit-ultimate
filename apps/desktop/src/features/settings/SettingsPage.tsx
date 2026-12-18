import { Link } from "react-router";
import { editionDate } from "../../app/editionDate";
import { PAGE_SIZES, type PageSize, settingsDb, useSettings } from "../../db/settings";
import { BOARD_THEME_NAMES } from "./boardThemes";
import { type EditionChoice, useEdition, useEditionStore } from "../../app/edition";
import { useSession } from "../../api/auth/session";
import { AccountsPanel } from "../account/AccountsPanel";
import { sessionLine } from "../account/cards";
import { useIdentities } from "../account/identities";
import { Masthead } from "../../ui/Masthead";
import { ANIMALS, DEFAULT_COACH } from "../coach/coach";
import { Mascot } from "../coach/Mascot";
import { version } from "../../../package.json";

function EditionCard({ value, label }: { value: "day" | "night"; label: string }) {
  const choice = useEditionStore((s) => s.choice);
  const setChoice = useEditionStore((s) => s.setChoice);
  const current = useEdition();
  const selected = current === value;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => setChoice(value)}
      className={`flex-1 p-3 text-left ${selected ? "border-2 border-ink" : "border border-rule hover:border-ink-2"}`}
    >
      {/* The preview is drawn in the edition it shows, whatever is printed now. */}
      <div data-edition={value} className="border border-rule bg-paper p-4">
        <p className="font-masthead text-[length:var(--text-3xl)] leading-none font-black text-ink">Aa</p>
        <div className="mt-3 border-t-[3px] border-double border-ink" />
        <div className="mt-3 h-2 w-3/4 bg-rule" />
        <div className="mt-2 h-2 w-1/2 bg-rule" />
      </div>
      <span className="label mt-3 flex items-center justify-between text-ink">
        {label}
        {selected ? <span aria-hidden>✓{choice === "system" ? " · system" : ""}</span> : null}
      </span>
    </button>
  );
}

const PAGE_SIZE_NAMES: Record<PageSize, string> = { auto: "Auto", "85": "85%", "100": "100%", "115": "115%" };

/** Settings. The edition switch is live from M0; accounts and links from P2; board and sounds arrive in M2. */
export function SettingsPage() {
  const edition = useEdition();
  const choice = useEditionStore((s) => s.choice);
  const setChoice = useEditionStore((s) => s.setChoice);
  const status = useSession((s) => s.status);
  const identities = useIdentities((s) => s.list);
  const boardTheme = useSettings((s) => s.boardTheme);
  const pageSize = useSettings((s) => s.pageSize);
  const fullscreen = useSettings((s) => s.fullscreen);
  const coachOn = useSettings((s) => s.coachOn);
  const coachPiece = useSettings((s) => s.coachPiece);
  const coachName = useSettings((s) => s.coachName);
  return (
    <>
      <Masthead
        kicker="Settings"
        title="Settings"
        dateline={[
          `${edition} edition`,
          editionDate(new Date()),
          "Saved on this machine",
          sessionLine(status, identities),
        ]}
      />
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] py-8 max-[1023px]:grid-cols-1 max-[1023px]:gap-y-10">
        <section className="pr-8 max-[1023px]:pr-0">
          <h2 className="border-b border-ink pb-3 font-masthead text-[length:var(--text-2xl)] font-bold">Edition</h2>
          <div className="mt-5 flex gap-4">
            <EditionCard value="day" label="Day edition" />
            <EditionCard value="night" label="Night edition" />
          </div>
          <p className="mt-4 font-body text-[length:var(--text-lg)] text-ink-2">
            Night is its own warm palette, not an inverted Day. The change applies to every page at once.
          </p>
          <dl className="mt-6 border-t border-ink">
            <div className="flex items-center justify-between border-b border-rule py-3">
              <dt className="label text-ink">Follow the system</dt>
              <dd>
                <button
                  type="button"
                  role="switch"
                  aria-checked={choice === "system"}
                  onClick={() => setChoice(choice === "system" ? edition : ("system" satisfies EditionChoice))}
                  className="label border border-ink-2 px-3 py-1 text-ink hover:border-ink"
                >
                  {choice === "system" ? "On" : "Off"}
                </button>
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-rule py-3">
              <dt className="label text-ink">Board &amp; pieces</dt>
              <dd>
                <Link to="/settings/board" className="label border border-ink-2 px-3 py-1 text-ink hover:border-ink">
                  {BOARD_THEME_NAMES[boardTheme]} · change
                </Link>
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-rule py-3">
              <dt id="settings-coach-on" className="label text-ink">
                Coach on Game Review
              </dt>
              <dd>
                <button
                  type="button"
                  role="switch"
                  aria-checked={coachOn}
                  aria-labelledby="settings-coach-on"
                  onClick={() => settingsDb.setCoachOn(!coachOn)}
                  className="label border border-ink-2 px-3 py-1 text-ink hover:border-ink"
                >
                  {coachOn ? "On" : "Off"}
                </button>
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-rule py-3">
              <dt className="label text-ink">Your coach</dt>
              <dd>
                <Link
                  to="/settings/coach"
                  className="label flex items-center gap-2 border border-ink-2 py-0.5 pr-3 pl-1 text-ink hover:border-ink"
                >
                  <Mascot piece={coachPiece} size={24} still label="" />
                  {coachName ?? DEFAULT_COACH.name} the {ANIMALS[coachPiece]} · customize
                </Link>
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-rule py-3">
              <dt className="label text-ink">
                Open in full screen <span className="ml-1 font-mono text-[0.6875rem] text-ink-2 normal-case">F11</span>
              </dt>
              <dd>
                <button
                  type="button"
                  role="switch"
                  aria-checked={fullscreen}
                  title="The app opens in full screen; F11 leaves it or comes back to it"
                  onClick={() => settingsDb.setFullscreen(!fullscreen)}
                  className="label border border-ink-2 px-3 py-1 text-ink hover:border-ink"
                >
                  {fullscreen ? "On" : "Off"}
                </button>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 border-b border-rule py-3">
              <dt id="page-size" className="label text-ink">
                Page size
              </dt>
              <dd role="radiogroup" aria-labelledby="page-size" className="flex">
                {PAGE_SIZES.map((size) => (
                  <button
                    key={size}
                    type="button"
                    role="radio"
                    aria-checked={pageSize === size}
                    title={size === "auto" ? "Fitted to the window's height" : undefined}
                    onClick={() => settingsDb.setPageSize(size)}
                    className={`label -ml-px border px-3 py-1 first:ml-0 ${pageSize === size ? "relative border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"}`}
                  >
                    {PAGE_SIZE_NAMES[size]}
                  </button>
                ))}
              </dd>
            </div>
          </dl>
          <h2 className="mt-10 border-b border-ink pb-3 font-masthead text-[length:var(--text-2xl)] font-bold">
            About
          </h2>
          <dl className="font-body text-[length:var(--text-md)]">
            {[
              ["Version", version],
              ["Licence", "GPL-3.0 or later"],
              ["Engine", "Stockfish 19 (GPL-3.0)"],
              ["Source", "github.com/aminammar1/royale-gambit-ultimate"],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-4 border-b border-rule py-3">
                <dt className="label text-ink">{k}</dt>
                <dd className="min-w-0 text-right break-all text-ink-2 select-text">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
        <AccountsPanel />
      </div>
    </>
  );
}
