import {
  ArrowUpDown,
  ChevronDown,
  Dices,
  Hourglass,
  Infinity as Endless,
  Pencil,
  Rocket,
  Shuffle,
  SlidersHorizontal,
  Timer,
  Trash2,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import { START_FEN } from "../../chess/game";
import { ODDS, randomChess960 } from "../../chess/starts";
import { MAX_RATING, MIN_RATING, type LocalPlayer } from "../../db/players";
import { Button } from "../../ui/Button";
import { Masthead } from "../../ui/Masthead";
import { ThemedBoard } from "../board/ThemedBoard";
import { ConfirmButton } from "../library/ConfirmButton";
import { categoryOf, controlLabel, formatClock, type Side, type TimeControl } from "./clock";
import { eloChange, signed } from "./elo";
import {
  canRate,
  localGame,
  startFenOf,
  startProblem,
  usePlay,
  type Seat,
  type Setup,
  type StartChoice,
} from "./localGame";
import { PositionEditor } from "./PositionEditor";

const SIDE: Record<Side, string> = { w: "White", b: "Black" };

const CATEGORIES: { name: string; icon: LucideIcon; controls: [number, number][] }[] = [
  {
    name: "Bullet",
    icon: Rocket,
    controls: [
      [1, 0],
      [1, 1],
      [2, 1],
    ],
  },
  {
    name: "Blitz",
    icon: Zap,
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
    icon: Hourglass,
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

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="border-b border-rule py-4" aria-label={title}>
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="label text-ink">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/**
 * The time control, as on Chess.com: one button saying what is chosen ("10 min (Rapid)"); pressed,
 * it opens every choice by kind in place, and a pick closes it.
 */
function TimePicker({ value }: { value: TimeControl | null }) {
  const [open, setOpen] = useState(false);
  const pick = (timeControl: TimeControl | null, close = true) => {
    localGame.setSetup({ timeControl });
    if (close) setOpen(false);
  };
  const custom = value && !isPreset(value) ? value : undefined;
  const category = categoryOf(value);
  const Icon = CATEGORIES.find((c) => c.name === category)?.icon ?? (value ? SlidersHorizontal : Endless);
  const choice = (on: boolean) =>
    `numeric h-10 border text-[length:var(--text-md)] transition-colors duration-150 ${
      on ? "border-ink bg-ink text-paper" : "border-ink-2 text-ink hover:border-ink"
    }`;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="time-controls"
        aria-label={`Time control: ${value ? `${controlLabel(value)} (${category})` : "Untimed"}`}
        onClick={() => setOpen((v) => !v)}
        className="flex h-14 w-full items-center justify-center gap-3 border border-ink-2 px-4 text-ink transition-colors duration-150 hover:border-ink"
      >
        <Icon aria-hidden size={20} strokeWidth={1.75} />
        <span className="font-masthead text-[length:var(--text-xl)] font-bold">
          {value ? `${controlLabel(value)}` : "Untimed"}
        </span>
        {value ? <span className="label text-ink-2">{category}</span> : null}
        <ChevronDown
          aria-hidden
          size={18}
          strokeWidth={1.75}
          className={`ml-auto transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open ? (
        <div
          id="time-controls"
          role="radiogroup"
          aria-label="Time control"
          className="grid gap-3 border-x border-b border-ink-2 p-3"
        >
          {CATEGORIES.map(({ name, icon: CategoryIcon, controls }) => (
            <div key={name}>
              <p className="label mb-1.5 flex items-center gap-2 text-ink-2">
                <CategoryIcon aria-hidden size={15} strokeWidth={1.75} />
                {name}
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {controls.map(([minutes, increment]) => {
                  const on = !!value && value.minutes === minutes && value.increment === increment;
                  return (
                    <button
                      key={controlLabel({ minutes, increment })}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={`${controlLabel({ minutes, increment })} (${name})`}
                      onClick={() => pick({ minutes, increment })}
                      className={choice(on)}
                    >
                      {controlLabel({ minutes, increment })}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <div>
            <p className="label mb-1.5 flex items-center gap-2 text-ink-2">
              <SlidersHorizontal aria-hidden size={15} strokeWidth={1.75} />
              More
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                role="radio"
                aria-checked={value === null}
                onClick={() => pick(null)}
                className={`${choice(value === null)} flex items-center justify-center gap-1.5`}
              >
                <Endless aria-hidden size={16} strokeWidth={1.75} /> None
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
              <div className="mt-2 flex items-center gap-2 font-body text-[length:var(--text-sm)] text-ink">
                <input
                  type="number"
                  aria-label="Minutes"
                  min={1}
                  max={180}
                  value={custom.minutes}
                  onChange={(e) => pick({ ...custom, minutes: clamp(e.target.valueAsNumber, 1, 180) }, false)}
                  className="numeric w-16 rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1"
                />
                <span>min +</span>
                <input
                  type="number"
                  aria-label="Seconds added per move"
                  min={0}
                  max={60}
                  value={custom.increment}
                  onChange={(e) => pick({ ...custom, increment: clamp(e.target.valueAsNumber, 0, 60) }, false)}
                  className="numeric w-16 rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1"
                />
                <span>s a move</span>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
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
            <Dices aria-hidden size={15} strokeWidth={1.75} /> Draw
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
    <div className="flex items-center justify-between gap-4 py-2">
      <label className="flex min-w-0 items-baseline gap-3">
        <span className="label w-12 shrink-0 text-ink-2">{SIDE[side]}</span>
        <select
          aria-label={`${SIDE[side]} player`}
          value={seat.id ?? ""}
          onChange={(e) => localGame.seat(side, e.target.value === "" ? undefined : Number(e.target.value))}
          className="min-w-0 cursor-pointer truncate border-b border-ink-2 bg-transparent pr-2 font-masthead text-[length:var(--text-xl)] font-bold text-ink hover:border-ink focus:outline-none focus-visible:border-ink"
        >
          <option value="">Guest</option>
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {seat.rating !== undefined ? (
          <span className="numeric text-[length:var(--text-sm)] text-ink-2">({seat.rating})</span>
        ) : null}
      </label>
      <span className="numeric min-w-[8rem] border border-ink px-4 py-1.5 text-center text-[length:var(--text-2xl)] leading-none text-ink">
        {clock}
      </span>
    </div>
  );
}

/** One player in the list, with their rating; edited in place. */
function PlayerRow({ player, no }: { player: LocalPlayer; no: number }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(player.name);
  const [rating, setRating] = useState(String(player.rating));
  const [error, setError] = useState<string>();
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await localGame.updatePlayer(player.id, { name, rating: Number(rating) });
      setEditing(false);
      setError(undefined);
    } catch (err) {
      setError(problem(err));
    }
  };
  if (editing)
    return (
      <li className="border-b border-rule py-3">
        <form onSubmit={(e) => void save(e)} className="grid grid-cols-[minmax(0,1fr)_5.5rem_auto] items-center gap-2">
          <input
            aria-label="Name"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            className="min-w-0 rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1 font-body text-ink"
          />
          <input
            aria-label="Rating"
            type="number"
            min={MIN_RATING}
            max={MAX_RATING}
            value={rating}
            onChange={(e) => setRating(e.target.value)}
            className="numeric rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1 text-ink"
          />
          <span className="flex gap-1">
            <Button type="submit" variant="primary" className="px-3 py-1">
              Save
            </Button>
            <Button variant="ghost" className="px-2 py-1" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </span>
        </form>
        {error ? <p className="mt-1 font-body text-[length:var(--text-sm)] text-ink-2">{error}</p> : null}
      </li>
    );
  return (
    <li
      aria-label={`No. ${no}, ${player.name}, ${player.rating}`}
      className="group grid grid-cols-[minmax(0,1fr)_4rem_auto] items-center gap-2 border-b border-rule py-2.5"
    >
      <span className="min-w-0">
        <span className="block truncate font-masthead text-[length:var(--text-xl)] font-bold text-ink">
          {player.name}
        </span>
        <span className="block truncate font-body text-[length:var(--text-sm)] text-ink-2 italic">
          {player.games === 0 ? "No rated games yet" : `${player.games} rated game${player.games === 1 ? "" : "s"}`}
        </span>
      </span>
      <span className="numeric text-right text-[length:var(--text-xl)] font-medium text-ink">{player.rating}</span>
      <span className="flex justify-end gap-1 opacity-60 group-hover:opacity-100 focus-within:opacity-100">
        <button
          type="button"
          aria-label={`Edit ${player.name}`}
          onClick={() => setEditing(true)}
          className="p-1.5 text-ink hover:bg-paper-2"
        >
          <Pencil aria-hidden size={15} strokeWidth={1.75} />
        </button>
        <ConfirmButton
          onConfirm={() => void localGame.removePlayer(player.id)}
          label={`Remove ${player.name}`}
          armedLabel={`Remove ${player.name}? Click again`}
          className="label p-1.5 text-ink hover:bg-paper-2 data-[armed=true]:border data-[armed=true]:border-ink data-[armed=true]:px-2"
        >
          <Trash2 aria-hidden size={15} strokeWidth={1.75} />
        </ConfirmButton>
      </span>
    </li>
  );
}

function AddPlayer() {
  const [name, setName] = useState("");
  const [rating, setRating] = useState("1200");
  const [error, setError] = useState<string>();
  const add = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await localGame.addPlayer({ name, rating: Number(rating) });
      setName("");
      setRating("1200");
      setError(undefined);
    } catch (err) {
      setError(problem(err));
    }
  };
  return (
    <form onSubmit={(e) => void add(e)} className="pt-4" aria-label="Add a player">
      <p className="label text-ink-2">Add a player</p>
      <div className="mt-2 grid grid-cols-[minmax(0,1fr)_5.5rem_auto] gap-2">
        <input
          aria-label="New player's name"
          placeholder="Name"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          className="min-w-0 rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1.5 font-body text-ink placeholder:text-ink-2"
        />
        <input
          aria-label="New player's rating"
          type="number"
          min={MIN_RATING}
          max={MAX_RATING}
          value={rating}
          onChange={(e) => setRating(e.target.value)}
          className="numeric rounded-[var(--radius)] border border-ink-2 bg-paper px-2 py-1.5 text-ink"
        />
        <Button type="submit" variant="secondary" disabled={!name.trim()} className="px-3 py-1.5">
          Add
        </Button>
      </div>
      <p className="mt-1 font-body text-[length:var(--text-sm)] text-ink-2">
        {error ?? `Your own rating, ${MIN_RATING} to ${MAX_RATING}. Rated games move it.`}
      </p>
    </form>
  );
}

function RatedSwitch({ setup, seats }: { setup: Setup; seats: Record<Side, Seat> }) {
  const allowed = canRate(setup);
  const on = setup.rated && allowed;
  const { w, b } = seats;
  const stakes =
    on && w.rating !== undefined && b.rating !== undefined
      ? ([1, 0.5, 0] as const).map((score) =>
          eloChange(
            { rating: w.rating ?? 0, games: w.games ?? 0 },
            { rating: b.rating ?? 0, games: b.games ?? 0 },
            score,
          ),
        )
      : undefined;
  return (
    <Section
      title="Rated"
      aside={
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Rated"
          disabled={!allowed}
          onClick={() => localGame.setSetup({ rated: !setup.rated })}
          className="label min-w-14 border border-ink-2 px-3 py-1 text-ink hover:border-ink disabled:opacity-50"
        >
          {on ? "On" : "Off"}
        </button>
      }
    >
      <p className="font-body text-[length:var(--text-sm)] text-ink-2">
        {!allowed
          ? "Rated games are between two players from the list, from the usual start or Chess960."
          : stakes
            ? `${w.name}: win ${signed(stakes[0].w)} · draw ${signed(stakes[1].w)} · loss ${signed(stakes[2].w)}`
            : "A friendly game: no rating moves."}
      </p>
    </Section>
  );
}

/**
 * Play's first page (as `bots-roster.png` sets out the bot list): who plays, with what time and
 * from which position, the board showing the start and each player at their side.
 */
export function SetupPage() {
  const edition = useEdition();
  const { setup, players, playersError, gameNo, autoFlip, game, ending } = usePlay();
  useEffect(() => {
    void localGame.loadPlayers();
  }, []);

  const seatOf = (id?: number): Seat => {
    const p = players.find((x) => x.id === id);
    return p ? { id: p.id, name: p.name, rating: p.rating, games: p.games } : { name: "Guest" };
  };
  const seats = { w: seatOf(setup.white), b: seatOf(setup.black) };
  const blocked = startProblem(setup);
  const unfinished = game.plies.length > 0 && !ending;
  const clockFace = setup.timeControl ? formatClock(setup.timeControl.minutes * 60_000) : "—";

  return (
    <>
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

      <div className="grid grid-cols-[minmax(0,1fr)_24rem] gap-x-8 py-6 max-[1279px]:grid-cols-[minmax(0,1fr)_21rem]">
        <section aria-label="Start position" className="border-r border-rule pr-8">
          <div className="mx-auto w-full max-w-[min(100%,calc(100vh-15rem))]">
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

        <aside aria-label="This game" className="flex flex-col gap-3">
          <TimePicker value={setup.timeControl} />
          {blocked ? (
            <p role="status" className="font-body text-[length:var(--text-sm)] text-ink">
              {blocked}
            </p>
          ) : null}
          <Button
            variant="primary"
            className="h-14 w-full text-[length:var(--text-lg)]"
            disabled={!!blocked}
            onClick={localGame.start}
          >
            Start game
          </Button>

          <div className="mt-3">
            <Section
              title="Sides"
              aside={
                <span className="flex gap-1">
                  <Button
                    variant="secondary"
                    className="flex items-center gap-1.5 px-2.5 py-1"
                    onClick={localGame.swapSides}
                  >
                    <ArrowUpDown aria-hidden size={15} strokeWidth={1.75} /> Swap
                  </Button>
                  <Button
                    variant="secondary"
                    className="flex items-center gap-1.5 px-2.5 py-1"
                    onClick={() => localGame.randomSides()}
                  >
                    <Shuffle aria-hidden size={15} strokeWidth={1.75} /> Random
                  </Button>
                </span>
              }
            >
              <p className="font-body text-[length:var(--text-sm)] text-ink-2">
                {seats.w.name} has White, {seats.b.name} Black. Pick the players beside the board.
              </p>
            </Section>
            <Section title="Start position">
              <StartOptions start={setup.start} />
            </Section>
            <RatedSwitch setup={setup} seats={seats} />
            <div className="flex items-center justify-between border-b border-rule py-3">
              <span className="label text-ink">Auto-flip</span>
              <button
                type="button"
                role="switch"
                aria-checked={autoFlip}
                aria-label="Auto-flip"
                onClick={() => localGame.setAutoFlip(!autoFlip)}
                className="label min-w-14 border border-ink-2 px-3 py-1 text-ink hover:border-ink"
              >
                {autoFlip ? "On" : "Off"}
              </button>
            </div>
            <Section
              title="Players on this computer"
              aside={players.length ? <span className="label text-ink-2">Elo</span> : undefined}
            >
              {playersError ? (
                <p className="font-body text-[length:var(--text-sm)] text-ink-2">
                  The list could not be read: {playersError}
                </p>
              ) : null}
              {players.length === 0 && !playersError ? (
                <p className="font-body text-[length:var(--text-sm)] text-ink-2 italic">
                  No one yet. Add the people who play at this board; each keeps a rating.
                </p>
              ) : (
                <ol className="border-t border-rule">
                  {players.map((p, i) => (
                    <PlayerRow key={`${p.id}:${p.name}:${p.rating}`} player={p} no={i + 1} />
                  ))}
                </ol>
              )}
              <AddPlayer />
            </Section>
          </div>
        </aside>
      </div>
    </>
  );
}
