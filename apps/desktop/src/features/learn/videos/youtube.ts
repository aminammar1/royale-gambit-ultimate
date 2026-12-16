// YouTube links and times, as people paste them. No React, no Tauri.

const ID = /^[A-Za-z0-9_-]{11}$/;

/** "1h2m3s", "90s", "90" or "1:02:03" as seconds; 0 when it reads as none. */
function seconds(t: string | null): number {
  if (!t) return 0;
  if (/^\d+$/.test(t)) return Number(t);
  const hms = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  if (hms && t !== "") return Number(hms[1] ?? 0) * 3600 + Number(hms[2] ?? 0) * 60 + Number(hms[3] ?? 0);
  return 0;
}

/**
 * The video a link names, and the time it starts at: watch, youtu.be, live, embed and shorts links,
 * or a bare id. Undefined for anything else, so no other address ever reaches the player.
 */
export function parseVideo(text: string): { id: string; t: number } | undefined {
  const input = text.trim();
  if (ID.test(input)) return { id: input, t: 0 };
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  let id: string | undefined;
  if (host === "youtu.be") id = parts[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (parts[0] === "watch") id = url.searchParams.get("v") ?? undefined;
    else if (["live", "embed", "shorts", "v"].includes(parts[0])) id = parts[1];
  }
  if (!id || !ID.test(id)) return undefined;
  return { id, t: seconds(url.searchParams.get("t") ?? url.searchParams.get("start")) };
}

/** 754 → "12:34", 4325 → "1:12:05". */
export function clock(total: number): string {
  const s = Math.max(0, Math.floor(total));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`;
}

/** "12:41", "1:02:03" or "90" typed by hand, as seconds; undefined when it is not a time. */
export function readClock(text: string): number | undefined {
  const parts = text.trim().split(":");
  if (parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return undefined;
  return parts.reduce((total, p) => total * 60 + Number(p), 0);
}
