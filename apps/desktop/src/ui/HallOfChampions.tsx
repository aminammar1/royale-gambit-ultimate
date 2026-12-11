import { ChevronLeft, ChevronRight, Pause } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect } from "react";
import { CHAMPIONS } from "../app/champions";
import { useRotating } from "../app/useRotating";
import { Portrait } from "./Portrait";

const control =
  "flex h-8 w-6 items-center justify-center rounded-[var(--radius)] text-ink-2 transition-colors duration-150 hover:bg-ink/[0.045] hover:text-ink";
const EVERY_MS = 7000;
const EASE = [0.2, 0, 0, 1] as const;

/** Decode every portrait once, up front, so a champion never arrives as an empty frame. */
function usePreloadedPortraits() {
  useEffect(() => {
    for (const { portrait } of CHAMPIONS) {
      if (!portrait) continue;
      const img = new Image();
      img.src = portrait;
      img.decode().catch(() => undefined); // a broken file shows the initials, as before
    }
  }, []);
}

/**
 * Nav widget: the world champions in turn, one framed portrait every few seconds, on one compact
 * row. It holds while the pointer or focus is on it, and a click on the portrait pauses it. On the
 * rail, the portrait alone, which steps on a click.
 */
export function HallOfChampions({ rail }: { rail: boolean }) {
  const reduce = useReducedMotion();
  const { index, step, paused, togglePaused, hold } = useRotating(CHAMPIONS.length, EVERY_MS);
  const champion = CHAMPIONS[index];
  usePreloadedPortraits();
  // The frame stays put and the photo inside it crossfades, so the panel never goes blank. The
  // name hands over out-then-in (never two names on top of each other), settling 4px like a page.
  const photo = {
    initial: reduce ? false : { opacity: 0 },
    animate: { opacity: 1, transition: { duration: 0.24, ease: EASE } },
    // The old photo stays solid under the new one, then leaves: no paper shows through mid-turn.
    exit: reduce ? undefined : { opacity: 0, transition: { delay: 0.24, duration: 0 } },
  };
  const caption = {
    initial: reduce ? false : { opacity: 0, y: 4 },
    animate: { opacity: 1, y: 0, transition: { duration: 0.18, ease: EASE } },
    exit: reduce ? undefined : { opacity: 0, transition: { duration: 0.12, ease: EASE } },
  };

  const portrait = (size: string) => (
    <span className={`relative block shrink-0 border border-ink bg-paper-2 ${size}`}>
      <AnimatePresence initial={false}>
        <motion.span key={champion.no} className="absolute inset-0 block grayscale" {...photo}>
          <Portrait champion={champion} framed={false} className="size-full" />
        </motion.span>
      </AnimatePresence>
    </span>
  );

  return (
    <section aria-label="Hall of Champions" className="border-t border-rule pt-3" {...hold}>
      {rail ? (
        <button
          type="button"
          onClick={() => step(1)}
          title={`${champion.name}, world champion ${champion.since}. Click for the next.`}
          aria-label={`${champion.name}, world champion ${champion.since}. Next champion`}
          className="mx-auto flex flex-col items-center"
        >
          {portrait("h-[2.875rem] w-[2.375rem]")}
        </button>
      ) : (
        <div className="flex items-center gap-3">
          {/* The portrait is the pause: one control fewer on the row, as the board draws it. */}
          <button
            type="button"
            onClick={togglePaused}
            aria-label={paused ? "Play the champions" : "Pause the champions"}
            aria-pressed={paused}
            title={paused ? "Paused. Click to go on" : "Click to pause"}
            className="group relative shrink-0"
          >
            {portrait("h-[3.375rem] w-[2.75rem]")}
            {paused && (
              <span aria-hidden className="absolute right-0.5 bottom-0.5 bg-paper px-0.5 text-ink">
                <Pause size={10} strokeWidth={2} />
              </span>
            )}
          </button>
          <div className="min-w-0 flex-1" aria-live={paused ? "polite" : "off"}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={champion.no} {...caption}>
                <p className="truncate font-label text-[0.6875rem] tracking-[0.12em] text-ink-2 uppercase">
                  No. {champion.no} · {champion.since}
                </p>
                <p className="mt-0.5 truncate font-masthead text-[length:var(--text-md)] leading-tight font-bold">
                  {champion.short}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="flex shrink-0">
            <button type="button" onClick={() => step(-1)} aria-label="Previous champion" className={control}>
              <ChevronLeft aria-hidden size={16} strokeWidth={1.5} />
            </button>
            <button type="button" onClick={() => step(1)} aria-label="Next champion" className={control}>
              <ChevronRight aria-hidden size={16} strokeWidth={1.5} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
