import { X } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { playBoardSound, soundFor } from "../../../audio/boardSounds";
import {
  fenAt,
  inCheck,
  isPromotion,
  kingSquare,
  legalTargets,
  load,
  moveNumberLabel,
  newGame,
  numberedMoves,
  play,
  sideToMove,
  toPgn,
  type Game,
} from "../../../chess/game";
import { useSettings } from "../../../db/settings";
import { useVideos, videosDb, type Moment, type Video } from "../../../db/videos";
import { Button } from "../../../ui/Button";
import { landingMs, ThemedBoard, type MoveGesture, type PromotionPiece } from "../../board/ThemedBoard";
import { LearnMasthead } from "../LearnMasthead";
import { send, usePlayer, type PlayerState } from "./player";
import { VideoPlayer } from "./VideoPlayer";
import { clock, parseVideo } from "./youtube";

/** The video's place is written at most this often while it plays, and whenever it stops. */
const SAVE_EVERY_S = 5;

const gameOf = (pgn: string): Game => {
  const r = load(pgn);
  return r.ok ? r.game : newGame();
};

/** "after 3. Bc4", or "the start". */
function positionLabel(game: Game, ply: number): string {
  if (ply === 0) return game.plies.length ? "the start" : "an empty board";
  return `after ${moveNumberLabel(fenAt(game, ply - 1))} ${game.plies[ply - 1].san}`;
}

/** The route: the videos, or one of them by its id (with `?t=` seconds), remounted per video. */
export function VideoRoute() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const t = Number(params.get("t"));
  const loaded = useVideos((s) => s.loaded);
  useEffect(() => {
    if (!loaded) void videosDb.load();
  }, [loaded]);
  const video = id ? parseVideo(id) : undefined;
  return (
    <VideoPage
      key={id ?? ""}
      id={video?.id}
      start={Number.isFinite(t) && t > 0 ? t : undefined}
      bad={id !== undefined && !video}
      loaded={loaded}
    />
  );
}

/**
 * Learn, Videos (design canvas "Royale Gambit v1.4: Learn", Video): a chess video or a live stream
 * beside a board of one's own, with moments that bring a time and a position back. The place,
 * the board and the moments are kept on this computer.
 */
function VideoPage({ id, start, bad, loaded }: { id?: string; start?: number; bad: boolean; loaded: boolean }) {
  const navigate = useNavigate();
  const videos = useVideos((s) => s.videos);
  const link = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string>();
  const [listOpen, setListOpen] = useState(false);
  const title = usePlayer((s) => s.title);
  const author = usePlayer((s) => s.author);
  const live = usePlayer((s) => s.live);
  const failed = usePlayer((s) => s.error !== undefined);
  const saved = videos.find((v) => v.id === id);

  const open = (e: FormEvent) => {
    e.preventDefault();
    const v = parseVideo(typed);
    if (!v) return setError("That is not a link to a YouTube video.");
    setError(undefined);
    setTyped("");
    setListOpen(false);
    navigate(`/learn/videos/${v.id}${v.t ? `?t=${v.t}` : ""}`);
  };

  return (
    <>
      <LearnMasthead
        kicker={live ? "Learn · Videos · a live stream" : "Learn · Videos"}
        title={id ? title || saved?.title || "A video" : "Videos"}
        dateline={
          id
            ? [
                author || saved?.channel || "YouTube",
                live ? "Live now" : failed ? "Plays on YouTube only" : "",
                "Kept on this computer",
              ].filter(Boolean)
            : ["Chess videos and live streams beside your board", "Kept on this computer"]
        }
      />
      <form onSubmit={open} aria-label="Open a video" className="relative mt-3 flex flex-wrap items-center gap-2">
        <label htmlFor="video-link" className="label whitespace-nowrap text-ink-2">
          YouTube link
        </label>
        <input
          ref={link}
          id="video-link"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="https://www.youtube.com/watch?v=…"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "video-link-error" : undefined}
          className="h-[2.375rem] min-w-0 flex-1 rounded-[var(--radius)] border border-ink-2 bg-paper px-3 font-mono text-[length:var(--text-sm)] text-ink"
        />
        <Button type="submit">Open</Button>
        {id ? (
          <button
            type="button"
            className="label ml-2.5 border-b border-ink text-ink"
            aria-expanded={listOpen}
            onClick={() => setListOpen((o) => !o)}
          >
            Your videos ({videos.length})
          </button>
        ) : null}
        {error ? (
          <p id="video-link-error" className="w-full font-body text-accent">
            <span aria-hidden>✗ </span>
            {error}
          </p>
        ) : null}
        {listOpen ? (
          <div className="absolute top-full right-0 z-10 mt-1 max-h-[24rem] w-[min(36rem,100%)] overflow-y-auto border border-ink bg-paper p-3">
            <YourVideos videos={videos} current={id} onOpen={() => setListOpen(false)} />
          </div>
        ) : null}
      </form>
      {bad ? (
        <p className="py-8 font-body text-ink-2 italic">That address does not name a YouTube video.</p>
      ) : id && loaded ? (
        <Studio
          key={id}
          id={id}
          start={start}
          saved={saved}
          onTryAnother={() => {
            link.current?.focus();
          }}
        />
      ) : !id ? (
        <section aria-label="Your videos" className="mt-6 max-w-[48rem]">
          <h2 className="border-b-2 border-ink pb-1.5 font-masthead text-[length:var(--text-xl)] font-bold">
            Your videos
          </h2>
          {videos.length ? (
            <YourVideos videos={videos} />
          ) : (
            <p className="mt-3 font-body text-[length:var(--text-lg)] text-ink-2 italic">
              Paste a link to a chess video or a live stream above. It plays in YouTube's own player beside a board of
              your own; your place, your board and the moments you save are kept on this computer.
            </p>
          )}
        </section>
      ) : null}
    </>
  );
}

function YourVideos({ videos, current, onOpen }: { videos: readonly Video[]; current?: string; onOpen?: () => void }) {
  return (
    <ul>
      {videos.map((v) => (
        <li key={v.id} className="flex items-baseline gap-3 border-b border-rule py-2">
          <Link
            to={`/learn/videos/${v.id}`}
            onClick={onOpen}
            aria-current={v.id === current ? "page" : undefined}
            className="min-w-0 flex-1 font-body hover:underline hover:underline-offset-4"
          >
            <span className="block truncate font-semibold">{v.title || v.id}</span>
            <span className="label text-ink-2">
              {v.channel || "YouTube"} · {v.live ? "live" : `at ${clock(v.at)}`} · {v.moments.length}{" "}
              {v.moments.length === 1 ? "moment" : "moments"}
            </span>
          </Link>
          <button
            type="button"
            aria-label={`Remove ${v.title || v.id} from your videos`}
            className="inline-flex size-8 items-center justify-center text-ink-2 hover:text-ink"
            onClick={() => videosDb.remove(v.id)}
          >
            <X aria-hidden size={16} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The split screen: the video and its moments on one side, the board on the other. */
function Studio({
  id,
  start,
  saved,
  onTryAnother,
}: {
  id: string;
  start?: number;
  saved?: Video;
  onTryAnother: () => void;
}) {
  const navigate = useNavigate();
  const [game, setGame] = useState(() => (saved ? gameOf(saved.pgn) : newGame()));
  const [cursor, setCursor] = useState(() => (saved ? Math.min(saved.ply, gameOf(saved.pgn).plies.length) : 0));
  const [moments, setMoments] = useState<Moment[]>(() => saved?.moments ?? []);
  const [editing, setEditing] = useState<number>();
  const [pauseOnMove, setPauseOnMove] = useState(true);
  const [follow, setFollow] = useState(true);
  const [flipped, setFlipped] = useState(false);
  const [fenOpen, setFenOpen] = useState(false);
  const [fenText, setFenText] = useState("");
  const [fenError, setFenError] = useState<string>();
  const [selected, setSelected] = useState<string>();
  const [promotion, setPromotion] = useState<{ from: string; to: string }>();
  const [share, setShare] = useState(0.62);
  const split = useRef<HTMLDivElement>(null);
  // A live stream opens at live; a video where it was left.
  const [openAt] = useState(() => start ?? (saved?.live ? 0 : (saved?.at ?? 0)));

  // The record as last written; every change writes it whole (local, small).
  const record = useRef<Omit<Video, "updatedAt">>({
    id,
    title: saved?.title ?? "",
    channel: saved?.channel ?? "",
    live: saved?.live ?? false,
    at: openAt,
    pgn: saved?.pgn ?? toPgn(newGame()),
    ply: saved?.ply ?? 0,
    moments: saved?.moments ?? [],
  });
  const write = (change: Partial<Omit<Video, "updatedAt" | "id">>) => {
    record.current = { ...record.current, ...change };
    videosDb.save(record.current);
  };

  // The place in the video, written while it plays and when it stops; the title once YouTube says it.
  const lastAt = useRef(openAt);
  const onPlayer = useEffectEvent((s: PlayerState, prev: PlayerState) => {
    const r = record.current;
    if ((s.title && s.title !== r.title) || (s.author && s.author !== r.channel) || s.live !== r.live)
      write({ title: s.title || r.title, channel: s.author || r.channel, live: s.live });
    const stopped = prev.state === 1 && s.state !== 1;
    if (Math.abs(s.time - lastAt.current) >= SAVE_EVERY_S || ((stopped || !s.ready) && s.time !== lastAt.current)) {
      lastAt.current = s.time;
      write({ at: s.time });
    }
  });
  const onLeave = useEffectEvent(() => {
    if (usePlayer.getState().time !== lastAt.current) write({ at: usePlayer.getState().time });
  });
  useEffect(() => {
    const unsubscribe = usePlayer.subscribe(onPlayer);
    return () => {
      unsubscribe();
      onLeave();
    };
  }, []);

  const showBoard = (g: Game, ply: number) => {
    setGame(g);
    setCursor(ply);
    setSelected(undefined);
    setPromotion(undefined);
    write({ pgn: toPgn(g), ply });
  };

  // The board follows the moments as the video reaches them.
  const reached = (time: number) => moments.reduce((last, m, i) => (m.t <= time + 0.5 ? i : last), -1);
  const lastReached = useRef(-1);
  const onTime = useEffectEvent((time: number, ready: boolean) => {
    const now = reached(time);
    if (now !== lastReached.current && now >= 0 && ready) showBoard(gameOf(moments[now].pgn), moments[now].ply);
    lastReached.current = now;
  });
  const startFollowing = useEffectEvent(() => {
    lastReached.current = reached(usePlayer.getState().time);
  });
  useEffect(() => {
    if (!follow) return;
    startFollowing();
    return usePlayer.subscribe((s) => onTime(s.time, s.ready));
  }, [follow]);

  const saveMoment = () => {
    const m: Moment = { t: Math.floor(usePlayer.getState().time), note: "", pgn: toPgn(game), ply: cursor };
    const next = [...moments, m].sort((a, b) => a.t - b.t);
    setMoments(next);
    setEditing(next.indexOf(m));
    write({ moments: next });
  };
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === "m") {
      e.preventDefault();
      saveMoment();
    }
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const editMoment = (i: number, note: string) => {
    const next = moments.map((m, k) => (k === i ? { ...m, note: note.slice(0, 500) } : m));
    setMoments(next);
    write({ moments: next });
  };
  const removeMoment = (i: number) => {
    const next = moments.filter((_, k) => k !== i);
    setMoments(next);
    write({ moments: next });
  };
  const goTo = (m: Moment) => {
    send({ cmd: "seek", to: m.t });
    showBoard(gameOf(m.pgn), m.ply);
  };

  const fen = fenAt(game, cursor);
  const last = cursor > 0 ? game.plies[cursor - 1] : undefined;
  const check = inCheck(fen) ? kingSquare(fen, sideToMove(fen)) : undefined;
  const targets = selected ? legalTargets(fen, selected) : [];
  const tryMove = (from: string, to: string, piece?: PromotionPiece, gesture: MoveGesture = "click"): boolean => {
    if (!piece && isPromotion(fen, from, to)) {
      setPromotion({ from, to });
      setSelected(undefined);
      return false;
    }
    const next = play(game, cursor, from, to, piece);
    setSelected(undefined);
    setPromotion(undefined);
    if (!next) return false;
    showBoard(next, cursor + 1);
    if (useSettings.getState().sounds)
      void playBoardSound(soundFor(next.plies[cursor].san), gesture === "drop" ? 0 : landingMs());
    if (pauseOnMove && usePlayer.getState().state === 1) send({ cmd: "pause" });
    return true;
  };
  const pasteFen = (e: FormEvent) => {
    e.preventDefault();
    const r = load(fenText);
    if (!r.ok) return setFenError(r.error);
    if (r.game.variant === "chess960") return setFenError("Chess960 positions open in Analysis, not here.");
    setFenError(undefined);
    setFenOpen(false);
    setFenText("");
    showBoard(r.game, r.game.plies.length);
  };

  const moves = numberedMoves(
    game.startFen,
    game.plies.map((p) => p.san),
  );

  // The divider shares the room between the video and the board.
  const drag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const box = split.current?.getBoundingClientRect();
    if (!box || !(e.buttons & 1)) return;
    setShare(Math.min(0.75, Math.max(0.35, (e.clientX - box.left) / box.width)));
  };

  return (
    <div ref={split} className="mt-3.5 flex gap-0 pb-6 max-[1023px]:flex-col max-[1023px]:gap-6">
      <section aria-label="Video" className="flex min-w-0 flex-col" style={{ flex: `${share} 1 0` }}>
        <VideoPlayer id={id} start={openAt} moments={moments} onSaveMoment={saveMoment} onTryAnother={onTryAnother} />
        <div className="mt-3.5 flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-ink pb-1.5">
          <h2 className="font-masthead text-[length:var(--text-xl)] font-bold">Moments</h2>
          <label className="flex items-center gap-2 font-body text-[length:var(--text-sm)] text-ink-2">
            <input
              type="checkbox"
              checked={pauseOnMove}
              onChange={(e) => setPauseOnMove(e.target.checked)}
              className="size-4 accent-current"
            />
            Pause the video when I move a piece
          </label>
        </div>
        <MomentRows
          moments={moments}
          editing={editing}
          onEdit={setEditing}
          onNote={editMoment}
          onRemove={removeMoment}
          onGo={goTo}
        />
      </section>
      <div className="relative flex w-7 shrink-0 justify-center max-[1023px]:hidden">
        <span aria-hidden className="absolute inset-y-0 left-[13px] w-px bg-rule" />
        <button
          type="button"
          role="separator"
          aria-orientation="vertical"
          aria-label="Drag to share the room between the video and the board"
          aria-valuenow={Math.round(share * 100)}
          aria-valuemin={35}
          aria-valuemax={75}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={drag}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setShare((s) => Math.max(0.35, s - 0.03));
            if (e.key === "ArrowRight") setShare((s) => Math.min(0.75, s + 0.03));
          }}
          className="relative h-11 w-3.5 cursor-col-resize self-center rounded-[var(--radius)] border border-ink-2 bg-paper"
        />
      </div>
      <section aria-label="Your board" className="flex min-w-[18rem] flex-col" style={{ flex: `${1 - share} 1 0` }}>
        <div className="flex items-baseline justify-between gap-3 pb-2">
          <span className="label text-ink-2">Your board · {positionLabel(game, cursor)}</span>
          <span className="flex gap-4">
            <button
              type="button"
              className="label border-b border-ink text-ink"
              aria-expanded={fenOpen}
              onClick={() => setFenOpen((o) => !o)}
            >
              Paste FEN
            </button>
            <button type="button" className="label border-b border-ink text-ink" onClick={() => setFlipped((f) => !f)}>
              Flip
            </button>
          </span>
        </div>
        {fenOpen ? (
          <form onSubmit={pasteFen} className="mb-2 flex flex-wrap gap-2">
            <input
              autoFocus
              aria-label="A FEN or a PGN"
              value={fenText}
              onChange={(e) => setFenText(e.target.value)}
              className="h-9 min-w-0 flex-1 rounded-[var(--radius)] border border-ink-2 bg-paper px-2 font-mono text-[length:var(--text-sm)] text-ink"
            />
            <Button type="submit">Set</Button>
            {fenError ? (
              <p className="w-full font-body text-accent">
                <span aria-hidden>✗ </span>
                {fenError}
              </p>
            ) : null}
          </form>
        ) : null}
        <ThemedBoard
          fen={fen}
          orientation={flipped ? "black" : "white"}
          onMove={(from, to, gesture) => tryMove(from, to, undefined, gesture)}
          lastMove={last ? { from: last.from, to: last.to } : undefined}
          check={check}
          selected={selected}
          targets={targets}
          onPick={setSelected}
          promotion={promotion ? { square: promotion.to, color: sideToMove(fen) } : undefined}
          onPromote={(p) => (p && promotion ? tryMove(promotion.from, promotion.to, p) : setPromotion(undefined))}
          label={`Your board, ${sideToMove(fen) === "w" ? "White" : "Black"} to move`}
        />
        <div className="mt-2.5 flex items-center gap-2">
          <button
            type="button"
            aria-label="Previous move"
            disabled={cursor === 0}
            onClick={() => showBoard(game, cursor - 1)}
            className="inline-flex size-10 items-center justify-center rounded-[var(--radius)] border border-ink-2 text-ink disabled:opacity-50"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Next move"
            disabled={cursor >= game.plies.length}
            onClick={() => showBoard(game, cursor + 1)}
            className="inline-flex size-10 items-center justify-center rounded-[var(--radius)] border border-ink-2 text-ink disabled:opacity-50"
          >
            ›
          </button>
          <p className="min-w-0 flex-1 truncate pl-1.5 font-mono text-[length:var(--text-sm)]">
            {moves.map((m, i) => (
              <span key={i} className={i === cursor - 1 ? "font-medium underline underline-offset-4" : undefined}>
                {m.number ? `${m.number} ` : ""}
                {m.san}{" "}
              </span>
            ))}
          </p>
        </div>
        <label className="mt-2.5 flex items-center gap-2 font-body text-[length:var(--text-sm)] text-ink-2">
          <input
            type="checkbox"
            checked={follow}
            onChange={(e) => setFollow(e.target.checked)}
            className="size-4 accent-current"
          />
          The board follows the moments as the video reaches them
        </label>
        <Button className="mt-auto" onClick={() => navigate("/analyze", { state: { pgn: toPgn(game), ply: cursor } })}>
          Open this position in Analysis
        </Button>
      </section>
    </div>
  );
}

/** The moments, the one the video has reached shaded; it alone follows the clock. */
function MomentRows({
  moments,
  editing,
  onEdit,
  onNote,
  onRemove,
  onGo,
}: {
  moments: readonly Moment[];
  editing?: number;
  onEdit: (i: number | undefined) => void;
  onNote: (i: number, note: string) => void;
  onRemove: (i: number) => void;
  onGo: (m: Moment) => void;
}) {
  const time = usePlayer((s) => Math.floor(s.time));
  const now = moments.reduce((last, m, i) => (m.t <= time + 0.5 ? i : last), -1);
  return (
    <>
      {moments.length === 0 ? (
        <p className="py-3 font-body text-ink-2 italic">
          Save a moment (M) to keep the time and your board together; a click brings both back.
        </p>
      ) : (
        <ol className="max-h-[22rem] overflow-y-auto">
          {moments.map((m, i) => (
            <li
              key={`${m.t}-${i}`}
              className={`grid grid-cols-[4rem_1fr_auto_auto] items-baseline gap-3 border-b border-rule px-2 py-1.5 ${i === now ? "bg-paper-2" : ""}`}
            >
              <button
                type="button"
                className="text-left font-mono text-[length:var(--text-sm)] hover:underline"
                onClick={() => onGo(m)}
              >
                {clock(m.t)}
              </button>
              {editing === i ? (
                <input
                  autoFocus
                  aria-label={`Note for the moment at ${clock(m.t)}`}
                  defaultValue={m.note}
                  maxLength={500}
                  placeholder="What happens here"
                  onBlur={(e) => {
                    onNote(i, e.target.value);
                    onEdit(undefined);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
                  }}
                  className="min-w-0 border-b border-ink-2 bg-transparent font-body text-ink"
                />
              ) : (
                <button
                  type="button"
                  className="min-w-0 truncate text-left font-body hover:underline"
                  onClick={() => onGo(m)}
                  onDoubleClick={() => onEdit(i)}
                >
                  {m.note || <span className="text-ink-2 italic">No note</span>}
                </button>
              )}
              <span className="label text-ink-2">{positionLabel(gameOf(m.pgn), m.ply)}</span>
              <span className="flex gap-1">
                <button
                  type="button"
                  className="label text-ink-2 hover:text-ink"
                  onClick={() => onEdit(i)}
                  aria-label={`Write a note for the moment at ${clock(m.t)}`}
                >
                  Note
                </button>
                <button
                  type="button"
                  className="inline-flex size-6 items-center justify-center text-ink-2 hover:text-ink"
                  onClick={() => onRemove(i)}
                  aria-label={`Remove the moment at ${clock(m.t)}`}
                >
                  <X aria-hidden size={14} />
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
