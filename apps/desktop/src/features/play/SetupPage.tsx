import {
  ArrowsClockwise,
  ArrowsDownUp,
  CaretDown,
  DiceFive,
  HourglassMedium,
  Infinity as Endless,
  PencilSimple,
  Trash,
  Play,
  RocketLaunch,
  Shuffle,
  SlidersHorizontal,
  SquaresFour,
  Timer,
  Trophy,
  UserPlus,
  UsersThree,
  Lightning,
  type Icon,
} from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import { START_FEN } from "../../chess/game";
import { ODDS, randomChess960 } from "../../chess/starts";
import { MAX_RATING, MIN_RATING, type LocalPlayer, type PlayerInput } from "../../db/players";
import { useSettings } from "../../db/settings";
import { Button } from "../../ui/Button";
import { Masthead } from "../../ui/Masthead";
import { ThemedBoard } from "../board/ThemedBoard";
import { piecesFor } from "../board/pieces";
import { Avatar, AvatarPicker } from "./avatars";
import { categoryOf, controlLabel, formatClock, type Side, type TimeControl } from "./clock";
import { eloChange, signed } from "./elo";
import {
  canRate,
  localGame,
  seatOf,
  startFenOf,
  startProblem,
  usePlay,
  type Seat,
  type Setup,
  type StartChoice,
} from "./localGame";
import { PositionEditor } from "./PositionEditor";

const SIDE: Record<Side, string> = { w: "White", b: "Black" };

const CATEGORIES: { name: string; icon: Icon; controls: [number, number][] }[] = [
  {
    name: "Bullet",
    icon: RocketLaunch,
    controls: [
      [1, 0],
      [1, 1],
      [2, 1],
    ],
  },
  {
    name: "Blitz",
    icon: Lightning,
    controls: [
      [3, 0],
      [3, 2],
      [5, 0],
    ],
  },
  {
    name: "Rapid",
    icon: Timer,
    controls: [
      [10, 0],
      [10, 5],
      [15, 10],
    ],
  },
  {
    name: "Classical",
    icon: HourglassMedium,
    controls: [
      [30, 0],
      [30, 20],
    ],
  },
];
const isPreset = (tc: TimeControl | null) =>
  !tc || CATEGORIES.some((c) => c.controls.some(([m, i]) => m === tc.minutes && i === tc.increment));
const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Number.isFinite(n) ? Math.round(n) : lo));

const START_KINDS: { kind: StartChoice["kind"]; label: string }[] = [
  { kind: "standard", label: "Standard" },
  { kind: "chess960", label: "Chess960" },
  { kind: "odds", label: "Odds" },
  { kind: "custom", label: "Set up" },
];

/** What the local store said went wrong: its message for a box, or the error's own words. */
const problem = (error: unknown): string => {
  if (typeof error === "object" && error !== null && "message" in error) return String(error.message);
  return String(error);
};

/** A row of choices, one picked: chips that join edge to edge, the picked one inked. */
function Chips<T extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: { id: T; label: ReactNode; name?: string }[];
  value: T | undefined;
  onPick: (id: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex">
      {options.map((o, i) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          aria-label={o.name}
          onClick={() => onPick(o.id)}
          className={`label flex-1 border px-2 py-1.5 text-[length:var(--text-xs)] whitespace-nowrap transition-colors duration-150 ${i > 0 ? "-ml-px" : ""} ${
            o.id === value ? "relative border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** One option of the game, as a row: its icon, its name and what it means now, its control. */
function OptionRow({
  icon: Icon,
  title,
  detail,
  control,
  children,
}: {
  icon: Icon;
  title: string;
  detail?: ReactNode;
  control?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section aria-label={title} className="px-4 py-3.5">
      <div className="flex items-center gap-3">
        <Icon aria-hidden size={18} weight="fill" className="shrink-0 text-ink" />
        <div className="min-w-0 flex-1">
          <h2 className="label text-ink">{title}</h2>
          {detail ? (
            <p className="mt-0.5 font-body text-[length:var(--text-sm)] leading-snug text-ink-2">{detail}</p>
          ) : null}
        </div>
        {control}
      </div>
      {children ? <div className="mt-3 pl-[30px]">{children}</div> : null}
    </section>
  );
}

/** An on/off switch: a square knob that slides, inked when on. */
function Switch({
  label,
  on,
  disabled,
  onChange,
}: {
  label: string;
  on: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative h-6 w-11 shrink-0 rounded-[var(--radius)] border border-ink transition-colors duration-150 disabled:opacity-40 ${
        on ? "bg-ink" : "bg-paper"
      }`}
    >
      <span
        aria-hidden
        className={`absolute top-[3px] left-[3px] size-4 rounded-[1px] transition-transform duration-150 ${
          on ? "translate-x-5 bg-paper" : "bg-ink"
        }`}
      />
    </button>
  );
}

/**
 * The time control, as on Chess.com: one button saying what is chosen ("10 min (Rapid)"); pressed,
 * it opens every choice by kind in place, and a pick closes it.
 */
function TimePicker({ value }: { value: TimeControl | null }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  // A click outside or Escape closes the list, as a dropdown does.
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const pick = (timeControl: TimeControl | null, close = true) => {
    localGame.setSetup({ timeControl });
    if (close) setOpen(false);
  };
  const custom = value && !isPreset(value) ? value : undefined;
  const category = categoryOf(value);
  const Icon = CATEGORIES.find((c) => c.name === category)?.icon ?? (value ? SlidersHorizontal : Endless);
  const choice = (on: boolean) =>
    `numeric flex h-9 items-center justify-center gap-1.5 rounded-[var(--radius)] border text-[length:var(--text-sm)] transition-colors duration-150 ${
      on ? "border-ink bg-ink text-paper" : "border-rule text-ink hover:border-ink"
    }`;
  const row = "grid grid-cols-[6.5rem_repeat(3,minmax(0,1fr))] items-center gap-2";
  const kind = (CategoryIcon: Icon, name: string) => (
    <span className="label flex items-center gap-2 text-ink-2">
      <CategoryIcon aria-hidden size={16} weight="fill" className="text-ink" />
      {name}
    </span>
  );
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="time-controls"
        aria-label={`Time control: ${value ? `${controlLabel(value)} (${category})` : "Untimed"}`}
        onClick={() => setOpen((v) => !v)}
        className={`relative flex h-12 w-full items-center justify-center gap-2.5 rounded-[var(--radius)] border px-10 text-ink transition-colors duration-150 ${
          open ? "border-ink" : "border-ink-2 hover:border-ink"
        }`}
      >
        <Icon aria-hidden size={20} weight="fill" />
        <span className="label text-[length:var(--text-md)] font-semibold tracking-normal normal-case">
          {value ? controlLabel(value) : "No clock"}
        </span>
        {value ? <span className="font-body text-[length:var(--text-sm)] text-ink-2">({category})</span> : null}
        <CaretDown
          aria-hidden
          size={16}
          weight="fill"
          className={`absolute right-4 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            id="time-controls"
            role="radiogroup"
            aria-label="Time control"
            initial={reduce ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: 0.14, ease: [0.2, 0, 0, 1] }}
            className="absolute inset-x-0 top-[calc(100%+0.375rem)] z-30 grid gap-2.5 rounded-[var(--radius)] border border-ink bg-paper p-3"
          >
            {CATEGORIES.map(({ name, icon: CategoryIcon, controls }) => (
              <div key={name} className={row}>
                {kind(CategoryIcon, name)}
                {controls.map(([minutes, increment]) => {
                  const on = !!value && value.minutes === minutes && value.increment === increment;
                  const label = controlLabel({ minutes, increment });
                  return (
                    <button
                      key={label}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={`${label} (${name})`}
                      onClick={() => pick({ minutes, increment })}
                      className={choice(on)}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            ))}
            <div className={`${row} border-t border-rule pt-2.5`}>
              {kind(SlidersHorizontal, "More")}
              <button
                type="button"
                role="radio"
                aria-checked={value === null}
                onClick={() => pick(null)}
                className={choice(value === null)}
              >
                <Endless aria-hidden size={15} weight="fill" /> None
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={!!custom}
                onClick={() => pick(custom ?? { minutes: 7, increment: 3 }, false)}
                className={choice(!!custom)}
              >
                Custom
              </button>
            </div>
            {custom ? (
              <div className="flex items-center gap-2 pl-[7rem] font-body text-[length:var(--text-sm)] text-ink">
                <input
                  type="number"
                  aria-label="Minutes"
                  min={1}
                  max={180}
                  value={custom.minutes}
                  onChange={(e) => pick({ ...custom, minutes: clamp(e.target.valueAsNumber, 1, 180) }, false)}
                  className="numeric h-9 w-16 rounded-[var(--radius)] border border-ink-2 bg-paper px-2"
                />
                <span>min +</span>
                <input
                  type="number"
                  aria-label="Seconds added per move"
                  min={0}
                  max={60}
                  value={custom.increment}
                  onChange={(e) => pick({ ...custom, increment: clamp(e.target.valueAsNumber, 0, 60) }, false)}
                  className="numeric h-9 w-16 rounded-[var(--radius)] border border-ink-2 bg-paper px-2"
                />
                <span>s a move</span>
              </div>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function StartOptions({ start }: { start: StartChoice }) {
  const set = (s: StartChoice) => localGame.setSetup({ start: s });
  const pick = (kind: StartChoice["kind"]) => {
    if (kind === start.kind) return;
    if (kind === "standard") set({ kind });
    if (kind === "chess960") set({ kind, n: randomChess960().n });
    if (kind === "odds") set({ kind, odds: "knight", giver: "w" });
    if (kind === "custom") set({ kind, board: START_FEN.split(" ")[0], turn: "w" });
  };
  return (
    <div className="grid gap-3">
      <Chips
        label="Start position"
        options={START_KINDS.map((k) => ({ id: k.kind, label: k.label }))}
        value={start.kind}
        onPick={pick}
      />
      {start.kind === "standard" ? (
        <p className="font-body text-[length:var(--text-sm)] text-ink-2">The usual start.</p>
      ) : null}
      {start.kind === "chess960" ? (
        <div className="flex items-center gap-2 font-body text-[length:var(--text-sm)] text-ink">
          <span>Position no.</span>
          <input
            type="number"
            aria-label="Chess960 position number"
            min={0}
            max={959}
            value={start.n}
            onChange={(e) => set({ kind: "chess960", n: clamp(e.target.valueAsNumber, 0, 959) })}
            className="numeric w-20 rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1"
          />
          <Button
            variant="secondary"
            className="flex items-center gap-1.5 px-3 py-1"
            onClick={() => set({ kind: "chess960", n: randomChess960().n })}
          >
            <DiceFive aria-hidden size={15} weight="fill" /> Draw
          </Button>
        </div>
      ) : null}
      {start.kind === "odds" ? (
        <div className="grid gap-2">
          <Chips
            label="Piece given"
            options={ODDS.map((o) => ({ id: o.id, label: o.label }))}
            value={start.odds}
            onPick={(odds) => set({ ...start, odds })}
          />
          <div className="flex items-center gap-3">
            <span className="label text-ink-2">Given by</span>
            <Chips
              label="Given by"
              options={[
                { id: "w", label: "White" },
                { id: "b", label: "Black" },
              ]}
              value={start.giver}
              onPick={(giver) => set({ ...start, giver })}
            />
          </div>
        </div>
      ) : null}
      {start.kind === "custom" ? (
        <p className="font-body text-[length:var(--text-sm)] text-ink-2">Set the pieces on the board, then start.</p>
      ) : null}
    </div>
  );
}

/** A side of the board on the setup page: who sits there (picked from the list), and their clock. */
function SeatStrip({ side, seat, players, clock }: { side: Side; seat: Seat; players: LocalPlayer[]; clock: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={seat.name} avatar={seat.avatar} size={44} />
        <div className="min-w-0">
          <label className="relative flex min-w-0 items-center">
            <span className="sr-only">{SIDE[side]} player</span>
            <select
              aria-label={`${SIDE[side]} player`}
              value={seat.id ?? ""}
              onChange={(e) => localGame.seat(side, e.target.value === "" ? undefined : Number(e.target.value))}
              className="max-w-full min-w-0 cursor-pointer appearance-none truncate bg-transparent font-masthead text-[length:var(--text-xl)] leading-tight font-bold text-ink hover:underline focus:outline-none focus-visible:underline"
            >
              <option value="">Guest</option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <CaretDown aria-hidden size={16} weight="fill" className="pointer-events-none ml-1 shrink-0 text-ink-2" />
          </label>
          <p className="flex items-center gap-2 overflow-hidden text-[length:var(--text-sm)] whitespace-nowrap text-ink-2">
            <SideKing side={side} />
            <span className="label">{SIDE[side]}</span>
            {seat.rating !== undefined ? <span className="numeric">· {seat.rating}</span> : null}
          </p>
        </div>
      </div>
      <span className="numeric min-w-[6.5rem] shrink-0 rounded-[var(--radius)] border border-ink px-3 py-1.5 text-center text-[length:var(--text-xl)] leading-none text-ink @3xl:min-w-[8rem] @3xl:text-[length:var(--text-2xl)]">
        {clock}
      </span>
    </div>
  );
}

/** The side's own king, small, so White and Black read the same in both editions. */
function SideKing({ side }: { side: Side }) {
  const king = piecesFor(useSettings((x) => x.pieces))[`${side}K`];
  return (
    <span aria-hidden className="block size-4 shrink-0">
      {king ? king() : null}
    </span>
  );
}

/** A player's name, rating and picture, as a form: adding one, or changing one in place. */
function PlayerForm({
  initial,
  submit,
  onDone,
  onCancel,
  submitLabel,
  prefix,
}: {
  initial: PlayerInput;
  submit: (player: PlayerInput) => Promise<unknown>;
  onDone: () => void;
  onCancel: () => void;
  submitLabel: string;
  prefix: string;
}) {
  const [name, setName] = useState(initial.name);
  const [rating, setRating] = useState(String(initial.rating));
  const [avatar, setAvatar] = useState(initial.avatar ?? null);
  const [error, setError] = useState<string>();
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await submit({ name, rating: Number(rating), avatar });
      setError(undefined);
      onDone();
    } catch (err) {
      setError(problem(err));
    }
  };
  return (
    <form onSubmit={(e) => void save(e)} className="grid grid-cols-[minmax(0,1fr)] gap-3 py-3" aria-label={submitLabel}>
      <div className="flex items-center gap-3">
        <Avatar name={name || "?"} avatar={avatar} size={44} />
        <input
          aria-label={`${prefix}name`}
          placeholder="Name"
          value={name}
          maxLength={40}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          className="h-10 min-w-0 flex-1 rounded-[var(--radius)] border border-ink-2 bg-paper px-3 font-body text-ink placeholder:text-ink-2 focus:border-ink focus:outline-none"
        />
        <input
          aria-label={`${prefix}rating`}
          type="number"
          min={MIN_RATING}
          max={MAX_RATING}
          value={rating}
          onChange={(e) => setRating(e.target.value)}
          className="numeric h-10 w-20 shrink-0 rounded-[var(--radius)] border border-ink-2 bg-paper px-2 text-ink focus:border-ink focus:outline-none"
        />
      </div>
      <AvatarPicker name={name} value={avatar} onPick={setAvatar} />
      <p className="font-body text-[length:var(--text-sm)] text-ink-2">
        {error ?? `Rating ${MIN_RATING} to ${MAX_RATING}; rated games move it.`}
      </p>
      <div className="flex items-center justify-end gap-2">
        <Button variant="ghost" className="px-3 py-1.5" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={!name.trim()} className="px-4 py-1.5">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** One player in the list: picture, name, games, rating; edited in place. */
function PlayerRow({ player, no }: { player: LocalPlayer; no: number }) {
  const [mode, setMode] = useState<"view" | "edit" | "remove">("view");
  if (mode === "edit")
    return (
      <li className="border-b border-rule px-4 last:border-b-0">
        <PlayerForm
          initial={player}
          submit={(p) => localGame.updatePlayer(player.id, p)}
          onDone={() => setMode("view")}
          onCancel={() => setMode("view")}
          submitLabel="Save"
          prefix=""
        />
      </li>
    );
  const action =
    "flex size-9 shrink-0 items-center justify-center rounded-[var(--radius)] border border-ink-2 text-ink transition-colors duration-150 hover:border-ink hover:bg-paper-2";
  return (
    <li
      aria-label={`No. ${no}, ${player.name}, ${player.rating}`}
      className="flex min-h-[4.25rem] items-center gap-3 border-b border-rule px-4 py-2.5 last:border-b-0"
    >
      <Avatar name={player.name} avatar={player.avatar} size={40} />
      {mode === "remove" ? (
        // Asked in the row itself, the safe choice first and focused; Escape keeps them.
        <div
          role="group"
          aria-label={`Remove ${player.name}?`}
          onKeyDown={(e) => e.key === "Escape" && setMode("view")}
          className="min-w-0 flex-1"
        >
          <span className="block font-masthead text-[length:var(--text-lg)] leading-tight font-bold break-words text-ink">
            Remove {player.name}?
          </span>
          <span className="block font-body text-[length:var(--text-sm)] text-ink-2">
            Their games stay in the record.
          </span>
          <span className="mt-2 flex justify-end gap-2">
            <Button variant="ghost" className="px-3 py-1.5" autoFocus onClick={() => setMode("view")}>
              Keep
            </Button>
            <Button variant="primary" className="px-4 py-1.5" onClick={() => void localGame.removePlayer(player.id)}>
              Remove
            </Button>
          </span>
        </div>
      ) : (
        <>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-masthead text-[length:var(--text-lg)] leading-tight font-bold text-ink">
              {player.name}
            </span>
            <span className="block truncate font-body text-[length:var(--text-sm)] text-ink-2">
              {player.games === 0 ? "No rated games yet" : `${player.games} rated game${player.games === 1 ? "" : "s"}`}
            </span>
          </span>
          <span className="numeric shrink-0 text-[length:var(--text-lg)] font-medium text-ink">{player.rating}</span>
          <span className="ml-1 flex shrink-0 gap-2">
            <button
              type="button"
              aria-label={`Edit ${player.name}`}
              title="Edit the name, rating or picture"
              onClick={() => setMode("edit")}
              className={action}
            >
              <PencilSimple aria-hidden size={16} weight="fill" />
            </button>
            <button
              type="button"
              aria-label={`Remove ${player.name}`}
              title="Remove from this computer"
              onClick={() => setMode("remove")}
              className={action}
            >
              <Trash aria-hidden size={16} weight="fill" />
            </button>
          </span>
        </>
      )}
    </li>
  );
}

/** The people who play at this computer, and adding one. */
function Players({ players, error }: { players: LocalPlayer[]; error?: string }) {
  const [adding, setAdding] = useState(false);
  return (
    <section aria-label="Players on this computer" className="rounded-[var(--radius)] border border-ink-2">
      <div className="flex items-center gap-3 border-b border-rule px-4 py-3">
        <UsersThree aria-hidden size={18} weight="fill" className="text-ink" />
        <h2 className="label flex-1 text-ink">Players</h2>
        {!adding ? (
          <Button variant="secondary" className="flex items-center gap-1.5 px-2.5 py-1" onClick={() => setAdding(true)}>
            <UserPlus aria-hidden size={15} weight="fill" /> Add a player
          </Button>
        ) : null}
      </div>
      {error ? (
        <p className="px-4 py-3 font-body text-[length:var(--text-sm)] text-ink-2">
          The list could not be read: {error}
        </p>
      ) : null}
      {adding ? (
        <div className="border-b border-rule px-4">
          <PlayerForm
            initial={{ name: "", rating: 1200, avatar: null }}
            submit={(p) => localGame.addPlayer(p)}
            onDone={() => setAdding(false)}
            onCancel={() => setAdding(false)}
            submitLabel="Add"
            prefix="New player's "
          />
        </div>
      ) : null}
      {players.length === 0 && !error && !adding ? (
        <p className="px-4 py-4 font-body text-[length:var(--text-sm)] text-ink-2 italic">
          No one yet. Add the people who play at this board; each keeps a rating and a picture.
        </p>
      ) : players.length ? (
        <ol>
          {players.map((p, i) => (
            <PlayerRow key={`${p.id}:${p.name}:${p.rating}:${p.avatar ?? ""}`} player={p} no={i + 1} />
          ))}
        </ol>
      ) : null}
    </section>
  );
}

function stakesLine(setup: Setup, seats: Record<Side, Seat>): string {
  if (!canRate(setup)) return "Only between two listed players, from the usual start or Chess960.";
  const { w, b } = seats;
  if (!setup.rated || w.rating === undefined || b.rating === undefined) return "A friendly game: no rating moves.";
  const [win, draw, loss] = ([1, 0.5, 0] as const).map(
    (score) =>
      eloChange({ rating: w.rating ?? 0, games: w.games ?? 0 }, { rating: b.rating ?? 0, games: b.games ?? 0 }, score)
        .w,
  );
  return `${w.name}: win ${signed(win)} · draw ${signed(draw)} · loss ${signed(loss)}`;
}

/**
 * Play's first page, laid out as on Chess.com: the board with both players and their clocks, and
 * beside it (under it, in a narrow window) the time control, Start, the options and the players.
 */
export function SetupPage() {
  const edition = useEdition();
  const { setup, players, playersError, gameNo, autoFlip, game, ending } = usePlay();
  useEffect(() => {
    void localGame.loadPlayers();
  }, []);

  const seats = { w: seatOf(players, setup.white), b: seatOf(players, setup.black) };
  const blocked = startProblem(setup);
  const unfinished = game.plies.length > 0 && !ending;
  const clockFace = setup.timeControl ? formatClock(setup.timeControl.minutes * 60_000) : "—";
  const iconButton = "flex size-9 items-center justify-center p-0!";

  return (
    <div className="@container">
      <Masthead
        kicker="Section B · Play"
        title="A game at this board"
        dateline={[
          `${edition} edition`,
          editionDate(new Date()),
          `${players.length} player${players.length === 1 ? "" : "s"} on this computer`,
          `Game no. ${gameNo + 1}`,
        ]}
        actions={
          unfinished ? (
            <Button variant="ghost" onClick={() => usePlay.setState({ stage: "game" })}>
              Back to the game
            </Button>
          ) : undefined
        }
      />

      <div className="mx-auto grid max-w-[max(18rem,min(40rem,calc(100vh-20rem)))] gap-8 py-6 @4xl:max-w-none @4xl:grid-cols-[minmax(0,1fr)_22rem] @6xl:grid-cols-[minmax(0,1fr)_25rem]">
        <section aria-label="Start position" className="min-w-0">
          {/* Set up adds a tray of pieces above and below: the board shrinks so all of it fits the window. */}
          <div
            className={`mx-auto w-full min-w-[18rem] ${
              setup.start.kind === "custom"
                ? "max-w-[min(100%,calc((100vh-26rem)*0.8))]"
                : "max-w-[min(100%,calc(100vh-20rem))]"
            }`}
          >
            <SeatStrip side="b" seat={seats.b} players={players} clock={clockFace} />
            {setup.start.kind === "custom" ? (
              <PositionEditor
                board={setup.start.board}
                turn={setup.start.turn}
                onChange={(board, turn) => localGame.setSetup({ start: { kind: "custom", board, turn } })}
              />
            ) : (
              <ThemedBoard
                fen={startFenOf(setup.start)}
                orientation="white"
                onMove={() => false}
                interactive={false}
                label="The start position"
              />
            )}
            <SeatStrip side="w" seat={seats.w} players={players} clock={clockFace} />
          </div>
        </section>

        <aside aria-label="This game" className="flex min-w-0 flex-col gap-3">
          <TimePicker value={setup.timeControl} />
          <Button
            variant="primary"
            className="flex h-12 w-full items-center justify-center gap-2.5 text-[length:var(--text-md)]"
            disabled={!!blocked}
            onClick={localGame.start}
          >
            <Play aria-hidden size={18} weight="fill" /> Start game
          </Button>
          {blocked ? (
            <p role="status" className="font-body text-[length:var(--text-sm)] text-ink">
              {blocked}
            </p>
          ) : null}

          <div className="mt-2 divide-y divide-rule rounded-[var(--radius)] border border-ink-2">
            <OptionRow
              icon={ArrowsDownUp}
              title="Sides"
              detail={`${seats.w.name} White · ${seats.b.name} Black`}
              control={
                <span className="flex gap-1">
                  <Button
                    variant="secondary"
                    className={iconButton}
                    onClick={localGame.swapSides}
                    aria-label="Swap sides"
                    title="Swap sides"
                  >
                    <ArrowsDownUp aria-hidden size={15} weight="fill" />
                  </Button>
                  <Button
                    variant="secondary"
                    className={iconButton}
                    onClick={() => localGame.randomSides()}
                    aria-label="Random sides"
                    title="Random sides"
                  >
                    <Shuffle aria-hidden size={15} weight="fill" />
                  </Button>
                </span>
              }
            />
            <OptionRow icon={SquaresFour} title="Start position">
              <StartOptions start={setup.start} />
            </OptionRow>
            <OptionRow
              icon={Trophy}
              title="Rated"
              detail={stakesLine(setup, seats)}
              control={
                <Switch
                  label="Rated"
                  on={setup.rated && canRate(setup)}
                  disabled={!canRate(setup)}
                  onChange={() => localGame.setSetup({ rated: !setup.rated })}
                />
              }
            />
            <OptionRow
              icon={ArrowsClockwise}
              title="Auto-flip"
              detail="The board turns to the side to move."
              control={<Switch label="Auto-flip" on={autoFlip} onChange={() => localGame.setAutoFlip(!autoFlip)} />}
            />
          </div>

          <Players players={players} error={playersError} />
        </aside>
      </div>
    </div>
  );
}
