import { useEffect, useState, type ReactNode } from "react";
import { settingsDb, useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { CoachPicker } from "./CoachPicker";
import { DEFAULT_COACH, coachNameProblem, type CoachMood, type CoachPiece } from "./coach";
import { Mascot } from "./Mascot";

/** How long the mascot talks when a new line appears, before it shows how it feels. */
const TALK_MS = 1600;

/** The mascot beside a speech bubble: "{name} says", then the line and whatever follows it. */
export function CoachSays({
  mood,
  text,
  stamp,
  children,
}: {
  mood: CoachMood;
  text: string;
  /** Shown before the line (the move's class stamp). */
  stamp?: ReactNode;
  children?: ReactNode;
}) {
  const piece = useSettings((s) => s.coachPiece);
  const name = useSettings((s) => s.coachName) ?? DEFAULT_COACH.name;
  const tint = useSettings((s) => s.coachTint);
  const accessory = useSettings((s) => s.coachAccessory);
  // Talking until the line has been up for a moment; a new line starts it again.
  const [said, setSaid] = useState<string>();
  const talking = said !== text;

  useEffect(() => {
    const timer = setTimeout(() => setSaid(text), TALK_MS);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <div className="flex items-start gap-3">
      <div className="flex shrink-0 flex-col items-center">
        <Mascot piece={piece} mood={talking ? "talk" : mood} tint={tint} accessory={accessory} size={84} label="" />
        <button
          type="button"
          onClick={() => settingsDb.setCoachOn(false)}
          title="Turn the coach off; Settings or Show brings it back"
          className="label mt-1 text-[0.625rem] text-ink-2 underline underline-offset-2 hover:text-ink"
        >
          Hide
        </button>
      </div>
      <div
        aria-live="polite"
        className="relative min-w-0 flex-1 rounded-[var(--radius)] border border-ink bg-paper px-3.5 py-3"
      >
        <span
          aria-hidden
          className="absolute top-6 -left-[7px] size-3 rotate-45 border-b border-l border-ink bg-paper"
        />
        <p className="label text-[0.625rem] text-ink-2">{name} says</p>
        <p className="mt-1 flex items-start gap-2 font-body text-[length:var(--text-md)] leading-snug text-ink">
          {stamp ? <span className="mt-0.5 shrink-0">{stamp}</span> : null}
          <span>{text}</span>
        </p>
        {children}
      </div>
    </div>
  );
}

/** Game Review, the first time the coach would speak without a name: pick a piece, name it. */
export function CoachAsk() {
  const [piece, setPiece] = useState<CoachPiece>(DEFAULT_COACH.piece);
  const [name, setName] = useState("");
  const ok = !coachNameProblem(name);
  const save = () => ok && settingsDb.setCoach(piece, name);

  return (
    <div className="flex items-start gap-3">
      <Mascot piece={piece} mood="talk" size={84} label="" />
      <div
        aria-live="polite"
        className="relative min-w-0 flex-1 rounded-[var(--radius)] border border-ink bg-paper px-3.5 py-3"
      >
        <span
          aria-hidden
          className="absolute top-6 -left-[7px] size-3 rotate-45 border-b border-l border-ink bg-paper"
        />
        <p className="font-body text-[length:var(--text-md)] leading-snug text-ink">
          Hello! I’ll comment on the key moments of your reviewed games. Pick who I am, then give me a name.
        </p>
        <CoachPicker
          piece={piece}
          name={name}
          onPiece={setPiece}
          onName={setName}
          onSubmit={save}
          size={40}
          headings={false}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button variant="primary" disabled={!ok} onClick={save}>
            {ok ? `Call it ${name}` : "Name it"}
          </Button>
          <Button variant="ghost" onClick={() => settingsDb.setCoach(DEFAULT_COACH.piece, DEFAULT_COACH.name)}>
            Not now
          </Button>
        </div>
        <p className="mt-2 font-body text-[length:var(--text-sm)] text-ink-2">
          Not now makes it a bear called {DEFAULT_COACH.name}. Settings › Coach changes it any time.
        </p>
      </div>
    </div>
  );
}

/** With the coach hidden: one quiet way to bring it back. */
export function CoachShow() {
  return (
    <button
      type="button"
      onClick={() => settingsDb.setCoachOn(true)}
      className="label text-[length:var(--text-sm)] text-ink-2 underline underline-offset-4 hover:text-ink"
    >
      Show the coach
    </button>
  );
}
