import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { editionDate } from "../../app/editionDate";
import { useEdition } from "../../app/edition";
import { settingsDb, useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { Masthead } from "../../ui/Masthead";
import { CoachPicker } from "../coach/CoachPicker";
import {
  ACCESSORY_NAMES,
  ANIMALS,
  COACH_ACCESSORIES,
  COACH_SPEAKS,
  COACH_TINTS,
  DEFAULT_COACH,
  PIECE_NAMES,
  SPEAKS_NAMES,
  TINT_NAMES,
  coachNameProblem,
  type CoachMood,
  type CoachTint,
} from "../coach/coach";
import { Mascot } from "../coach/Mascot";

/** The swatch of each colour (Mascot.tsx fills with the same, always in Day's paper). */
const SWATCH: Record<CoachTint, string> = {
  paper: "var(--paper-2)",
  wood: "#e2c9a1",
  olive: "#a9ae8e",
  ocean: "#9fb6ca",
  gold: "#d9be8c",
  sakura: "#efc3ce",
  arcade: "#c5b6e6",
};

const MOMENTS: { mood: CoachMood; label: string; line: (name: string) => string }[] = [
  { mood: "idle", label: "Calm", line: (n) => `I’m ${n}. Open a reviewed game and I’ll talk you through it.` },
  { mood: "happy", label: "Great move", line: () => "Great move! That is the one the engine wanted too." },
  {
    mood: "worried",
    label: "Blunder",
    line: () => "Ouch, a blunder: that one gives away a lot. The engine’s move was much better.",
  },
  { mood: "talk", label: "Talking", line: () => "Look at the knight on d4: it can simply be taken." },
];

const segment = (on: boolean) =>
  `label -ml-px border px-3 py-1.5 text-[length:var(--text-sm)] first:ml-0 ${
    on ? "relative border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"
  }`;

const tile = (on: boolean) =>
  `label flex flex-col items-center gap-1 rounded-[var(--radius)] px-0.5 pt-1.5 pb-1 text-[0.625rem] text-ink ${
    on ? "border-2 border-ink bg-paper-2" : "border border-rule hover:border-ink-2 hover:bg-paper-2"
  }`;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-rule py-5">
      <h2 className="mb-3 font-masthead text-[length:var(--text-xl)] font-bold">{title}</h2>
      {children}
    </section>
  );
}

/** Settings › Coach (v1.5): the mascot's piece, name, colour, accessory and when it speaks. */
export function CoachSettingsPage() {
  const edition = useEdition();
  const on = useSettings((s) => s.coachOn);
  const piece = useSettings((s) => s.coachPiece);
  const saved = useSettings((s) => s.coachName);
  const tint = useSettings((s) => s.coachTint);
  const accessory = useSettings((s) => s.coachAccessory);
  const chosen = useSettings((s) => s.coachSpeaks);
  const [draft, setDraft] = useState(saved ?? "");
  const [mood, setMood] = useState<CoachMood>("happy");
  const name = saved ?? DEFAULT_COACH.name;
  const ok = !coachNameProblem(draft);
  const moment = MOMENTS.find((m) => m.mood === mood) ?? MOMENTS[0];

  return (
    <>
      <Masthead
        kicker="Settings · Coach"
        title="Your coach"
        dateline={[`${edition} edition`, editionDate(new Date()), "Saved on this machine"]}
        actions={
          <Link to="/settings" className="label border border-ink-2 px-3 py-1.5 text-ink hover:border-ink">
            ‹ Settings
          </Link>
        }
      />
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-x-12 py-6 max-[1023px]:grid-cols-1 max-[1023px]:gap-y-8">
        <section aria-label="Preview" className="self-start">
          <div className="flex flex-col items-center border border-rule px-4 py-5">
            <Mascot
              piece={piece}
              mood={mood}
              tint={tint}
              accessory={accessory}
              size={220}
              label={`${name}, the ${PIECE_NAMES[piece]}'s ${ANIMALS[piece]}`}
            />
            <div
              aria-live="polite"
              className="relative mt-5 w-full rounded-[var(--radius)] border border-ink bg-paper px-4 py-3"
            >
              <span
                aria-hidden
                className="absolute -top-[7px] left-1/2 -ml-1.5 size-3 rotate-45 border-t border-l border-ink bg-paper"
              />
              <p className="label text-[0.625rem] text-ink-2">{name} says</p>
              <p className="mt-1 font-body text-[length:var(--text-md)] text-ink">{moment.line(name)}</p>
            </div>
            <div role="radiogroup" aria-label="Preview a moment" className="mt-4 flex flex-wrap justify-center">
              {MOMENTS.map((m) => (
                <button
                  key={m.mood}
                  type="button"
                  role="radio"
                  aria-checked={m.mood === mood}
                  onClick={() => setMood(m.mood)}
                  className={segment(m.mood === mood)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-3 font-body text-[length:var(--text-sm)] text-ink-2">
            The preview shows how it reacts. On Game Review it speaks only on key moments, and never on a review made on
            this computer without the server.
          </p>
        </section>

        <div className="border-t border-ink">
          <div className="flex items-center justify-between gap-4 border-b border-rule py-4">
            <span id="coach-on" className="label text-ink">
              Coach on Game Review
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-labelledby="coach-on"
              onClick={() => settingsDb.setCoachOn(!on)}
              className="label border border-ink-2 px-3 py-1 text-ink hover:border-ink"
            >
              {on ? "On" : "Off"}
            </button>
          </div>

          <Section title="Piece and name">
            <CoachPicker
              piece={piece}
              name={draft}
              onPiece={settingsDb.setCoachPiece}
              onName={setDraft}
              onSubmit={() => ok && settingsDb.setCoach(piece, draft)}
              tint={tint}
              accessory={accessory}
            />
            <Button
              className="mt-1"
              disabled={!ok || draft === saved}
              onClick={() => settingsDb.setCoach(piece, draft)}
            >
              {draft === saved ? `Called ${name}` : "Rename"}
            </Button>
          </Section>

          <Section title="Colour">
            <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-2">
              {COACH_TINTS.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={t === tint}
                  aria-label={TINT_NAMES[t]}
                  title={TINT_NAMES[t]}
                  onClick={() => settingsDb.setCoachTint(t)}
                  className={`size-9 rounded-[var(--radius)] ${t === tint ? "border-2 border-ink outline-2 outline-offset-[-5px] outline-paper" : "border border-ink-2"}`}
                >
                  {/* Day's paper at night too, as the mascot prints it. */}
                  <span aria-hidden className="print-day block size-full" style={{ background: SWATCH[t] }} />
                </button>
              ))}
            </div>
            <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">
              {TINT_NAMES[tint]}. The colours are the board themes’ squares; the default is the paper.
            </p>
          </Section>

          <Section title="Accessory">
            <div role="radiogroup" aria-label="Accessory" className="grid grid-cols-6 gap-1.5 max-[639px]:grid-cols-3">
              {COACH_ACCESSORIES.map((a) => (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-checked={a === accessory}
                  onClick={() => settingsDb.setCoachAccessory(a)}
                  className={tile(a === accessory)}
                >
                  <Mascot piece={piece} tint={tint} accessory={a} size={52} still label="" />
                  {ACCESSORY_NAMES[a]}
                </button>
              ))}
            </div>
          </Section>

          <Section title="When it speaks">
            <div role="radiogroup" aria-label="When it speaks" className="flex flex-col gap-1.5">
              {COACH_SPEAKS.map((w) => (
                <button
                  key={w}
                  type="button"
                  role="radio"
                  aria-checked={w === chosen}
                  onClick={() => settingsDb.setCoachSpeaks(w)}
                  className={`flex min-h-9 items-center gap-2.5 rounded-[var(--radius)] px-2.5 py-1.5 text-left font-body text-[length:var(--text-md)] text-ink ${
                    w === chosen ? "border border-ink bg-paper-2" : "border border-rule hover:border-ink-2"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`size-3 shrink-0 border-[1.5px] border-ink ${w === chosen ? "bg-ink" : ""}`}
                  />
                  {SPEAKS_NAMES[w]}
                </button>
              ))}
            </div>
          </Section>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
            <Button
              variant="ghost"
              onClick={() => {
                settingsDb.setCoachTint("paper");
                settingsDb.setCoachAccessory("none");
                settingsDb.setCoachSpeaks("all");
              }}
            >
              Back to the defaults
            </Button>
            <span className="font-body text-[length:var(--text-sm)] text-ink-2">
              Kept on this computer. Only the name goes to the server, with each review.
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
