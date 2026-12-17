import { ExternalLink, Maximize, Minimize, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { videosDb, type Moment } from "../../../db/videos";
import { Button } from "../../../ui/Button";
import { connect, EMPTY, report, send, usePlayer } from "./player";
import { clock, readClock } from "./youtube";

/** How long the player page may take to say it is ready before the fallback shows. */
const READY_MS = 20_000;

const WHY: Record<string, string> = {
  "2": "YouTube does not know this video (error 2).",
  "5": "This computer's web player cannot play it (error 5).",
  "100": "YouTube cannot find it: removed, or private (error 100).",
  "101": "Its owner lets it play on YouTube only (YouTube error 101).",
  "150": "Its owner lets it play on YouTube only (YouTube error 150).",
  "153": "YouTube would not play it inside the app (error 153).",
  timeout: "It did not load. Is this computer offline?",
  local: "The app could not start its video player.",
};

const iconButton =
  "inline-flex size-10 items-center justify-center rounded-[var(--radius)] text-ink hover:bg-paper-2 disabled:opacity-50";

/**
 * YouTube's own player (the official embed, on the app's local player page) with the app's
 * controls under it, never over it (YouTube's own control bar is hidden, ADR-22); or, when the
 * video will not play here, the notice and a place kept by hand. Its logo, captions, end screens
 * and ads stay as YouTube shows them. Fullscreen takes the video with these controls under it.
 */
export function VideoPlayer({
  id,
  start,
  moments,
  onSaveMoment,
  onTryAnother,
}: {
  id: string;
  start: number;
  moments: readonly Moment[];
  onSaveMoment: () => void;
  onTryAnother: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [src, setSrc] = useState<string>();
  const error = usePlayer((s) => s.error);
  const stage = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const change = () => setFull(!!stage.current && document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stage.current?.requestFullscreen().catch(() => undefined);
  };

  useEffect(() => {
    usePlayer.setState({ ...EMPTY, time: start });
    let origin = "";
    let alive = true;
    const onMessage = (e: MessageEvent) => {
      if (e.origin === origin && e.source === frame.current?.contentWindow) report(e.data);
    };
    window.addEventListener("message", onMessage);
    let disconnect = () => {};
    videosDb.playerUrl().then(
      (url) => {
        if (!alive) return;
        origin = new URL(url).origin;
        disconnect = connect(() => frame.current?.contentWindow, origin);
        const q = new URLSearchParams({ v: id, t: String(Math.floor(start)), origin: window.location.origin });
        setSrc(`${url}?${q}`);
      },
      () => alive && usePlayer.setState({ error: "local" }),
    );
    const late = window.setTimeout(() => {
      if (!usePlayer.getState().ready && !usePlayer.getState().error) usePlayer.setState({ error: "timeout" });
    }, READY_MS);
    return () => {
      alive = false;
      window.clearTimeout(late);
      window.removeEventListener("message", onMessage);
      disconnect();
    };
    // `start` is where the video opens; a later place is sent as a seek, not a new frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (error !== undefined)
    return (
      <Fallback
        id={id}
        why={WHY[String(error)] ?? `YouTube error ${error}.`}
        onSaveMoment={onSaveMoment}
        onTryAnother={onTryAnother}
      />
    );
  return (
    <div ref={stage} className={full ? "flex h-full flex-col bg-paper px-8 pt-6 pb-4" : undefined}>
      {/* YouTube's own player black, as on the canvas, until the embed paints. */}
      <div className={`relative w-full bg-[#0f0f0f] ${full ? "min-h-0 flex-1" : "aspect-video"}`}>
        {src ? (
          <iframe
            ref={frame}
            src={src}
            title="YouTube video player"
            className="absolute inset-0 size-full border-0"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : null}
      </div>
      <Controls moments={moments} onSaveMoment={onSaveMoment} full={full} onFull={toggleFull} />
    </div>
  );
}

function Controls({
  moments,
  onSaveMoment,
  full,
  onFull,
}: {
  moments: readonly Moment[];
  onSaveMoment: () => void;
  full: boolean;
  onFull: () => void;
}) {
  const ready = usePlayer((s) => s.ready);
  const time = usePlayer((s) => s.time);
  const duration = usePlayer((s) => s.duration);
  const playing = usePlayer((s) => s.state === 1 || s.state === 3);
  const live = usePlayer((s) => s.live);
  const rate = usePlayer((s) => s.rate);
  const rates = usePlayer((s) => s.rates);
  const muted = usePlayer((s) => s.muted);
  const volume = usePlayer((s) => s.volume);
  const span = Math.max(duration, 1);
  const nextRate = rates[(rates.indexOf(rate) + 1) % rates.length] ?? 1;

  return (
    <div aria-label="Video controls" className="pt-2.5">
      <div className="relative h-5">
        <input
          type="range"
          aria-label="Place in the video"
          aria-valuetext={live ? `${clock(time)} into the stream` : `${clock(time)} of ${clock(duration)}`}
          min={0}
          max={span}
          step={1}
          value={Math.min(time, span)}
          disabled={!ready}
          onChange={(e) => send({ cmd: "seek", to: Number(e.target.value) })}
          className="absolute inset-x-0 top-1 h-3 w-full cursor-pointer appearance-none bg-transparent disabled:cursor-default [&::-moz-range-thumb]:size-3 [&::-moz-range-thumb]:rounded-none [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-paper [&::-moz-range-thumb]:bg-ink [&::-webkit-slider-runnable-track]:h-[3px] [&::-webkit-slider-runnable-track]:bg-rule [&::-webkit-slider-thumb]:-mt-[4.5px] [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-paper [&::-webkit-slider-thumb]:bg-ink"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute top-2 left-0 h-[5px] bg-ink"
          style={{ width: `${(Math.min(time, span) / span) * 100}%` }}
        />
        {moments.map((m, i) => (
          <span
            key={i}
            aria-hidden
            title={`Moment ${i + 1}`}
            className="pointer-events-none absolute top-0 size-2 rotate-45 border-[1.5px] border-ink bg-paper"
            style={{ left: `calc(${(Math.min(m.t, span) / span) * 100}% - 4px)` }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <button
          type="button"
          aria-label={playing ? "Pause" : "Play"}
          disabled={!ready}
          onClick={() => send({ cmd: playing ? "pause" : "play" })}
          className="inline-flex h-10 w-11 items-center justify-center rounded-[var(--radius)] bg-ink text-paper disabled:opacity-50"
        >
          {playing ? (
            <Pause aria-hidden size={16} fill="currentColor" />
          ) : (
            <Play aria-hidden size={16} fill="currentColor" />
          )}
        </button>
        <button
          type="button"
          aria-label="Back 10 seconds"
          disabled={!ready}
          className={`${iconButton} font-mono text-[length:var(--text-sm)]`}
          onClick={() => send({ cmd: "seek", to: time - 10 })}
        >
          −10
        </button>
        <button
          type="button"
          aria-label="Forward 10 seconds"
          disabled={!ready}
          className={`${iconButton} font-mono text-[length:var(--text-sm)]`}
          onClick={() => send({ cmd: "seek", to: time + 10 })}
        >
          +10
        </button>
        <span className="ml-2 font-mono text-[length:var(--text-sm)] tabular-nums">
          {live ? `${clock(time)} into the stream` : `${clock(time)} / ${clock(duration)}`}
        </span>
        {live ? (
          <>
            <span className="label ml-2 bg-ink px-1.5 py-0.5 text-[0.625rem] text-paper">● Live</span>
            <button
              type="button"
              className="label ml-2.5 border-b border-ink text-ink disabled:opacity-50"
              // getDuration() runs about an hour past the live edge on streams; a seek there lands at live.
              onClick={() => send({ cmd: "seek", to: duration })}
            >
              Go to live
            </button>
          </>
        ) : null}
        <span className="flex-1" />
        <button
          type="button"
          aria-label={`Speed ${rate}×, change to ${nextRate}×`}
          disabled={!ready || rates.length < 2}
          className={`${iconButton} w-12 font-mono text-[length:var(--text-sm)]`}
          onClick={() => send({ cmd: "rate", rate: nextRate })}
        >
          {rate}×
        </button>
        <button
          type="button"
          aria-label={muted ? "Sound on" : "Mute"}
          disabled={!ready}
          className={iconButton}
          onClick={() => send({ cmd: muted ? "unmute" : "mute" })}
        >
          {muted ? (
            <VolumeX aria-hidden size={20} strokeWidth={1.5} />
          ) : (
            <Volume2 aria-hidden size={20} strokeWidth={1.5} />
          )}
        </button>
        <input
          type="range"
          aria-label="Volume"
          min={0}
          max={100}
          value={muted ? 0 : volume}
          disabled={!ready}
          onChange={(e) => {
            send({ cmd: "volume", volume: Number(e.target.value) });
            if (muted) send({ cmd: "unmute" });
          }}
          className="h-3 w-16 cursor-pointer appearance-none bg-transparent [&::-moz-range-thumb]:size-2.5 [&::-moz-range-thumb]:rounded-none [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-ink [&::-webkit-slider-runnable-track]:h-[3px] [&::-webkit-slider-runnable-track]:bg-rule [&::-webkit-slider-thumb]:-mt-[3.5px] [&::-webkit-slider-thumb]:size-2.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:bg-ink"
        />
        <button
          type="button"
          aria-label={full ? "Leave full screen" : "Full screen"}
          aria-pressed={full}
          className={iconButton}
          onClick={onFull}
        >
          {full ? (
            <Minimize aria-hidden size={20} strokeWidth={1.5} />
          ) : (
            <Maximize aria-hidden size={20} strokeWidth={1.5} />
          )}
        </button>
        <Button variant="primary" className="ml-2.5" onClick={onSaveMoment}>
          + Save moment <span className="ml-1 font-mono text-[0.6875rem] opacity-70">M</span>
        </Button>
      </div>
    </div>
  );
}

function Fallback({
  id,
  why,
  onSaveMoment,
  onTryAnother,
}: {
  id: string;
  why: string;
  onSaveMoment: () => void;
  onTryAnother: () => void;
}) {
  const time = usePlayer((s) => s.time);
  const [typed, setTyped] = useState<string>();
  const [failed, setFailed] = useState(false);
  const setTime = (t: number) => usePlayer.setState({ time: Math.max(0, t) });
  return (
    <>
      <div role="alert" className="flex aspect-video flex-col justify-center border border-ink bg-paper-2 px-9 py-7">
        <h2 className="font-masthead text-[length:var(--text-3xl)] leading-tight font-bold">
          This video won't play inside the app
        </h2>
        <p className="mt-2 max-w-[34rem] font-body text-[length:var(--text-lg)] leading-normal">
          {why} Watch it there; your board, your place and your moments stay here.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant="primary"
            onClick={() => videosDb.openOnYouTube(id, time).catch(() => setFailed(true))}
            className="inline-flex items-center gap-2"
          >
            Open on YouTube <ExternalLink aria-hidden size={14} strokeWidth={2} />
          </Button>
          <Button onClick={onTryAnother}>Try another video</Button>
        </div>
        {failed ? (
          <p className="mt-2 font-body text-ink-2 italic">The browser did not open. Copy the link above instead.</p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2.5 pt-3">
        <label htmlFor="video-place" className="label text-ink-2">
          Your place, kept by hand
        </label>
        <button
          type="button"
          aria-label="Back 10 seconds"
          className={`${iconButton} font-mono text-[length:var(--text-sm)]`}
          onClick={() => setTime(time - 10)}
        >
          −10
        </button>
        <input
          id="video-place"
          value={typed ?? clock(time)}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={() => {
            const t = typed === undefined ? undefined : readClock(typed);
            if (t !== undefined) setTime(t);
            setTyped(undefined);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="h-[2.375rem] w-21 rounded-[var(--radius)] border border-ink-2 bg-paper text-center font-mono text-ink"
        />
        <button
          type="button"
          aria-label="Forward 10 seconds"
          className={`${iconButton} font-mono text-[length:var(--text-sm)]`}
          onClick={() => setTime(time + 10)}
        >
          +10
        </button>
        <span className="flex-1" />
        <Button variant="primary" onClick={onSaveMoment}>
          + Save moment
        </Button>
      </div>
    </>
  );
}
