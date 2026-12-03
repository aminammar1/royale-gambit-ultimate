// The chess clock of a local game: pure, no React. Times are read from timestamps (milliseconds,
// performance.now() in the app), never counted tick by tick, so a busy frame cannot make it drift.

export type Side = "w" | "b";
export type TimeControl = { minutes: number; increment: number };

export type Clock = {
  /** Each side's time when its clock last stopped. */
  left: Record<Side, number>;
  /** The side whose time is running; none before the first move and after the game. */
  running?: Side;
  /** When the running side's clock started. */
  since: number;
  increment: number;
};

export const other = (side: Side): Side => (side === "w" ? "b" : "w");

export const startClock = ({ minutes, increment }: TimeControl): Clock => ({
  left: { w: minutes * 60_000, b: minutes * 60_000 },
  since: 0,
  increment: increment * 1_000,
});

/** `side`'s time at `now`. */
export function timeLeft(clock: Clock, side: Side, now: number): number {
  const spent = clock.running === side ? Math.max(0, now - clock.since) : 0;
  return Math.max(0, clock.left[side] - spent);
}

/** Every clock stopped at `now`, with the time each side had. */
export const stop = (clock: Clock, now: number): Clock => ({
  ...clock,
  left: { w: timeLeft(clock, "w", now), b: timeLeft(clock, "b", now) },
  running: undefined,
  since: now,
});

/**
 * `side` has just moved at `now`: its time stops and earns the increment, the other side's
 * starts. The first move of the game starts the clocks; it was not timed, so it earns nothing.
 */
export function press(clock: Clock, side: Side, now: number): Clock {
  const timed = clock.running === side;
  const stopped = stop(clock, now);
  const left = timed ? { ...stopped.left, [side]: stopped.left[side] + clock.increment } : stopped.left;
  return { ...stopped, left, running: other(side), since: now };
}

/**
 * After a take back `side` is to move again: its time runs from `now`. Nothing is given back for
 * the time spent, and `refund` (the increment the taken-back move earned) is taken off again.
 */
export function resume(clock: Clock, side: Side, now: number, refund = 0): Clock {
  const stopped = stop(clock, now);
  return { ...stopped, left: { ...stopped.left, [side]: Math.max(0, stopped.left[side] - refund) }, running: side };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** As a clock shows it: 10:00, 1:30:00, and tenths under ten seconds (0:09.9). */
export function formatClock(ms: number): string {
  if (ms <= 0) return "0:00";
  if (ms < 10_000) return `0:0${Math.floor(ms / 1_000)}.${Math.floor((ms % 1_000) / 100)}`;
  // Rounded up: the face shows 0:00 only once the time is out.
  const total = Math.ceil(ms / 1_000);
  const h = Math.floor(total / 3_600);
  const m = Math.floor((total % 3_600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export type Category = "Bullet" | "Blitz" | "Rapid" | "Classical" | "Untimed";

/** The kind of game a time control makes, by its estimated length (base + 40 increments), as
 *  Lichess counts it: under 3 minutes bullet, under 8 blitz, under 25 rapid. */
export function categoryOf(tc: TimeControl | null): Category {
  if (!tc) return "Untimed";
  const seconds = tc.minutes * 60 + 40 * tc.increment;
  return seconds < 180 ? "Bullet" : seconds < 480 ? "Blitz" : seconds < 1500 ? "Rapid" : "Classical";
}

/** A time control as chess sites print it: "10 min", "3 | 2", or "Untimed". */
export const controlLabel = (tc: TimeControl | null) =>
  !tc ? "Untimed" : tc.increment ? `${tc.minutes} | ${tc.increment}` : `${tc.minutes} min`;
