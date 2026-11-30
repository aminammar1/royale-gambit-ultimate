import { useEffect, useState } from "react";
import { games, type Picture } from "../api";
import { picturePath } from "../api/games";
import { toApiError } from "../api/problem";

/**
 * Pictures already fetched, by path: an object URL, or null when the player has none. Kept for the
 * app's life (a few kilobytes each, at most a few hundred players), so a card shown twice asks once.
 */
const pictures = new Map<string, Promise<string | null>>();

function pictureOf(of: Picture): Promise<string | null> {
  const path = picturePath(of);
  let found = pictures.get(path);
  if (!found) {
    found = games.picture(of).then(
      (blob) => URL.createObjectURL(blob),
      (e: unknown) => {
        // A missing picture (404) stays missing; any other failure may be asked again next time.
        const err = toApiError(e);
        if (!(err.kind === "problem" && err.status === 404)) pictures.delete(path);
        return null;
      },
    );
    pictures.set(path, found);
  }
  return found;
}

/** Two initials of a name as FIDE or a site writes it: "Carlsen, Magnus" is MC, "DrNykterstein" D. */
export function initials(name: string): string {
  const parts = name.includes(",")
    ? name
        .split(",")
        .map((p) => p.trim())
        .reverse()
    : name.split(/\s+/);
  return parts
    .filter(Boolean)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("")
    .slice(0, 2);
}

/**
 * A player's photo in the paper's way (grey, in a 1px ink frame, like the champions' portraits),
 * fetched through the server: the app never contacts Lichess or Chess.com for it. The initials
 * stand in while it loads and when there is none. A FIDE photo is printed with its credit when
 * `credit` is given.
 */
export function PlayerPhoto({
  name,
  of,
  credit,
  className = "size-16",
}: {
  name: string;
  of?: Picture;
  credit?: string | null;
  className?: string;
}) {
  const path = of ? picturePath(of) : undefined;
  const [shown, setShown] = useState<{ path: string; url: string | null }>();
  useEffect(() => {
    if (!of || !path) return;
    let live = true;
    void pictureOf(of).then((url) => live && setShown({ path, url }));
    return () => {
      live = false;
    };
    // `of` is read through `path`, which names it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  const url = shown && shown.path === path ? shown.url : null;
  return (
    <figure className="shrink-0">
      <div className={`overflow-hidden border border-ink bg-paper-2 ${className}`}>
        {url ? (
          <img
            src={url}
            alt={`${name}`}
            draggable={false}
            className="size-full object-cover grayscale [[data-edition=night]_&]:brightness-90"
          />
        ) : (
          <span
            aria-hidden
            className="flex size-full items-center justify-center font-masthead text-[length:var(--text-xl)] font-bold text-ink-2"
          >
            {initials(name)}
          </span>
        )}
      </div>
      {url && credit ? (
        <figcaption
          className="mt-1 max-w-24 truncate font-mono text-[length:var(--text-xs)] text-ink-2"
          title={`Photo: ${credit}`}
        >
          Photo: {credit}
        </figcaption>
      ) : null}
    </figure>
  );
}
