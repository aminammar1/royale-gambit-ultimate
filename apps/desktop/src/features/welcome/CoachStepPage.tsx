import { useState } from "react";
import { useNavigate } from "react-router";
import { usePlayerCard } from "../../app/player";
import { editionDate } from "../../app/editionDate";
import { useEdition } from "../../app/edition";
import { settingsDb, useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { Masthead } from "../../ui/Masthead";
import { CoachPicker } from "../coach/CoachPicker";
import { ANIMALS, PIECE_NAMES, SUGGESTED_NAMES, coachNameProblem, type CoachPiece } from "../coach/coach";
import { Mascot } from "../coach/Mascot";

/**
 * First run, step 2 of 3 (v1.5): pick the coach's mascot and name it. Every first run passes
 * here, with a card or without one; Later leaves it for Game Review's bubble to ask.
 */
export function CoachStepPage() {
  const edition = useEdition();
  const navigate = useNavigate();
  const card = usePlayerCard();
  const savedPiece = useSettings((s) => s.coachPiece);
  const savedName = useSettings((s) => s.coachName);
  const [piece, setPiece] = useState<CoachPiece>(savedPiece);
  const [name, setName] = useState(savedName ?? "");
  const shown = name.trim() || SUGGESTED_NAMES[piece][0];
  const ok = !coachNameProblem(name);

  // A card goes on to "Keep your card"; a guest without one is done.
  const next = () => navigate(card ? "/welcome/keep" : "/", { replace: true });
  const save = () => {
    if (!ok) return;
    settingsDb.setCoach(piece, name);
    next();
  };

  return (
    <div className="px-14 max-[1279px]:px-8">
      <Masthead
        kicker={`Federation registration · Step 2 of ${card ? 3 : 2}`}
        title="Your coach"
        dateline={[`${edition} edition`, editionDate(new Date()), "Optional", "Saved on this machine"]}
      />
      <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] py-8 max-[1099px]:grid-cols-1 max-[1099px]:gap-10">
        <section className="pr-8 max-[1099px]:pr-0">
          <h2 className="border-b border-ink pb-3 font-masthead text-[length:var(--text-2xl)] font-bold">
            Pick a coach and name it
          </h2>
          <p className="mt-4 mb-5 max-w-[40rem] font-body text-[length:var(--text-lg)] text-ink-2">
            A friendly mascot that comments on the key moments of your reviewed games. Every piece is an animal; pick
            the one you like.
          </p>
          <CoachPicker piece={piece} name={name} onPiece={setPiece} onName={setName} onSubmit={save} size={64} />
          <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-rule pt-6">
            <Button variant="primary" disabled={!ok} onClick={save}>
              Continue
            </Button>
            <Button variant="ghost" onClick={next} title="Game Review asks the first time the coach would speak">
              Later
            </Button>
            {ok ? null : (
              <span className="font-body text-[length:var(--text-md)] text-ink-2">Give it a name to continue.</span>
            )}
          </div>
        </section>
        <section
          aria-label="Preview"
          className="border-l border-rule pl-8 max-[1099px]:border-t max-[1099px]:border-l-0 max-[1099px]:pt-6 max-[1099px]:pl-0"
        >
          <p className="label border-b border-ink pb-2 text-ink-2">On Game Review</p>
          <div className="mt-6 flex flex-col items-center">
            <Mascot
              piece={piece}
              mood="happy"
              size={140}
              label={`${shown}, the ${PIECE_NAMES[piece]}'s ${ANIMALS[piece]}`}
            />
            <div className="relative mt-5 w-full max-w-[26rem] rounded-[var(--radius)] border border-ink bg-paper px-4 py-3">
              <span
                aria-hidden
                className="absolute -top-[7px] left-1/2 -ml-1.5 size-3 rotate-45 border-t border-l border-ink bg-paper"
              />
              <p className="label text-[0.625rem] text-ink-2">{shown} says</p>
              <p className="mt-1 font-body text-[length:var(--text-md)] text-ink">
                Great move! That is the one the engine wanted too.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
