import { Sword } from "@phosphor-icons/react";
import { create } from "zustand";
import { useEdition } from "../../app/edition";
import { editionDate } from "../../app/editionDate";
import { usePlayerName } from "../../app/player";
import { LOCAL_ENGINE } from "../../engine/local";
import { Button } from "../../ui/Button";
import { Masthead } from "../../ui/Masthead";
import type { Side } from "../play/clock";
import { localGame, usePlay } from "../play/localGame";
import { GameView } from "../play/PlayPage";
import { Chips, TimePicker } from "../play/SetupPage";
import { ChampionFlag, Portrait } from "./Portrait";
import { FLAG_NAMES, ROSTER, botName, botOf, botRating, type BotId, type ChampionId, type Version } from "./roster";

type PlayAs = "w" | "random" | "b";

/** The champion, his version and the side last picked, kept for the next visit. */
const usePick = create<{ champion: ChampionId; version: Version; playAs: PlayAs }>(() => ({
  champion: "fischer",
  version: "kid",
  playAs: "random",
}));

/** The side the person plays; Random draws it as the game starts. */
const sideOf = (playAs: PlayAs, random = Math.random): Side =>
  playAs === "random" ? (random() < 0.5 ? "w" : "b") : playAs;

/** Champions: the picker until a game against one starts, then the game. */
export function ChampionsPage() {
  const playing = usePlay((s) => s.stage === "game" && !!s.bot);
  return playing ? <GameView /> : <Picker />;
}

/** How the engine is set for a bot, in a line under Start. */
function engineLine(id: BotId): string {
  const s = botOf(id).at.strength;
  const how =
    "elo" in s
      ? `UCI_Elo ${s.elo}`
      : `Skill Level ${s.skill} · ${s.nodes.toLocaleString("en")} nodes a move${s.random ? ` · ${Math.round(s.random * 100)}% of moves at random` : ""}`;
  return `${LOCAL_ENGINE.name} ${LOCAL_ENGINE.version} · ${how} · offline`;
}

function VersionButton({ champion, version }: { champion: ChampionId; version: Version }) {
  const pick = usePick();
  const c = botOf(`${champion}-${version}`);
  const on = pick.champion === champion && pick.version === version;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`${c.name} ${version === "kid" ? `as a kid, age ${c.kidAge}` : `at his peak, ${c.at.when}`}, ${botRating(c.at)}`}
      onClick={() => usePick.setState({ champion, version })}
      className={`flex min-w-24 flex-col items-end justify-self-end rounded-[var(--radius)] border px-2 py-1 text-ink transition-colors duration-150 ${
        on ? "border-ink bg-paper" : "border-transparent hover:border-rule"
      }`}
    >
      <span className="numeric text-[length:var(--text-lg)] leading-tight">{botRating(c.at)}</span>
      <span className="numeric text-[length:var(--text-xs)] text-ink-2">
        {version === "kid" ? `age ${c.kidAge}` : c.at.when}
      </span>
    </button>
  );
}

/** The champions as a table: one row each, his two versions to pick from (`bots-champions-v1.3`). */
function Roster() {
  const picked = usePick((s) => s.champion);
  return (
    <section aria-label="Champions" className="flex min-h-0 min-w-0 flex-col">
      <div className="label grid grid-cols-[3.5rem_3.25rem_minmax(0,1fr)_7.5rem_7.5rem] items-end gap-2.5 border-b-2 border-ink px-2.5 pb-2 text-ink-2">
        <span>No.</span>
        <span />
        <span>Champion</span>
        <span className="text-right">As a kid</span>
        <span className="text-right">At his peak</span>
      </div>
      <ol>
        {ROSTER.map((c) => {
          const on = c.id === picked;
          return (
            <li
              key={c.id}
              className={`grid min-h-15 grid-cols-[3.5rem_3.25rem_minmax(0,1fr)_7.5rem_7.5rem] items-center gap-2.5 border-b px-2.5 ${
                on ? "border-ink bg-paper-2 outline-1 -outline-offset-1 outline-ink" : "border-rule"
              }`}
            >
              <span className="numeric text-[length:var(--text-sm)] text-ink-2">No. {c.no}</span>
              <Portrait id={c.id} face className="size-11.5 border border-rule" />
              <button
                type="button"
                onClick={() => usePick.setState({ champion: c.id })}
                className="min-w-0 text-left text-ink"
              >
                <span className="flex items-center gap-2 font-masthead text-[length:var(--text-xl)] leading-tight font-bold">
                  <ChampionFlag code={c.peak.flag} className="text-[0.75rem]" />
                  <span className="truncate">{c.name}</span>
                </span>
                <span className="block font-body text-[length:var(--text-sm)] text-ink-2 italic">
                  Champion {c.title} · {FLAG_NAMES[c.peak.flag]}
                </span>
              </button>
              <VersionButton champion={c.id} version="kid" />
              <VersionButton champion={c.id} version="peak" />
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Picker() {
  const edition = useEdition();
  const { champion, version, playAs } = usePick();
  const timeControl = usePlay((s) => s.setup.timeControl);
  const you = usePlayerName() ?? "Guest";
  const id: BotId = `${champion}-${version}`;
  const bot = botOf(id);
  const kid = version === "kid";

  const start = () => {
    localGame.startBot({ id, name: botName(bot), rating: bot.at.elo }, sideOf(playAs), { name: you }, timeControl);
  };

  return (
    <div className="@container">
      <Masthead
        kicker="Play · Champions"
        title="The champions"
        dateline={[
          `${edition} edition`,
          editionDate(new Date()),
          `${ROSTER.length} champions · ${ROSTER.length * 2} bots`,
          "Offline engine · open test",
        ]}
      />
      <div className="grid gap-8 py-6 @5xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Roster />
        <aside aria-label="Your opponent" className="flex min-w-0 flex-col @5xl:border-l @5xl:border-rule @5xl:pl-8">
          <Portrait id={champion} whole className="h-60 w-full border border-ink" />
          <div role="radiogroup" aria-label="Version" className="mt-3 flex">
            {(["kid", "peak"] as const).map((v, i) => {
              const b = botOf(`${champion}-${v}`);
              return (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={version === v}
                  onClick={() => usePick.setState({ version: v })}
                  className={`flex-1 border border-ink px-2 py-2 text-left transition-colors duration-150 ${i ? "-ml-px" : ""} ${
                    version === v ? "bg-ink text-paper" : "text-ink hover:bg-paper-2"
                  }`}
                >
                  <span className="label block text-[length:var(--text-sm)]">
                    {v === "kid" ? "As a kid" : "At his peak"}
                  </span>
                  <span className="numeric block text-[length:var(--text-xs)] opacity-75">
                    {v === "kid" ? `age ${b.kidAge}` : b.at.when} · {botRating(b.at)}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex items-baseline justify-between gap-3 border-b-[3px] border-double border-ink pb-1.5">
            <h2 className="flex items-center gap-2 font-masthead text-[length:var(--text-2xl)] leading-tight font-black text-ink">
              <ChampionFlag code={bot.at.flag} className="text-[0.9rem]" />
              {kid ? `${bot.first}, ${bot.kidAge}` : bot.name}
            </h2>
            <span className="numeric text-[length:var(--text-2xl)] text-ink">{botRating(bot.at)}</span>
          </div>
          <p className="label mt-2 text-ink-2">
            {kid ? "As a kid" : "At his peak"} · {bot.at.when} · {bot.at.source}
            {bot.at.estimate ? " (estimate)" : ""}
          </p>
          <p className="mt-2 font-body text-[length:var(--text-md)] leading-snug text-ink italic">{bot.at.bio}</p>

          <p className="label mt-5 text-ink-2">Play as</p>
          <div className="mt-1.5">
            <Chips<PlayAs>
              label="Play as"
              options={[
                { id: "w", label: "White" },
                { id: "random", label: "Random" },
                { id: "b", label: "Black" },
              ]}
              value={playAs}
              onPick={(p) => usePick.setState({ playAs: p })}
            />
          </div>
          <p className="label mt-4 text-ink-2">Time control</p>
          <div className="mt-1.5">
            <TimePicker value={timeControl} />
          </div>
          <Button variant="primary" className="mt-5 flex h-12 items-center justify-center gap-2" onClick={start}>
            <Sword aria-hidden size={16} weight="fill" /> Start game vs. {bot.first}
          </Button>
          <p className="numeric mt-2 text-center text-[length:var(--text-xs)] text-ink-2">{engineLine(id)}</p>
        </aside>
      </div>
    </div>
  );
}
