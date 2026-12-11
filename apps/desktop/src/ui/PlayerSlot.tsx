import { usePlayerCard } from "../app/player";
import { Link } from "react-router";
import { useSession } from "../api/auth/session";
import { playerName } from "../features/account/cards";
import { useIdentities } from "../features/account/identities";
import { countryByCode } from "../features/welcome/countries";
import { refreshPuzzleRecord, usePuzzleRecord } from "../features/puzzles/record";
import { useEffect } from "react";
import { Flag } from "./Flag";

/** Bottom of the nav: the player's card in brief, the flag alone on the rail. Opens the account
 * settings, or sign-in for a guest. */
export function PlayerSlot({ rail }: { rail: boolean }) {
  const card = usePlayerCard();
  const status = useSession((s) => s.status);
  const signedInAs = useIdentities((s) => playerName(s.list));
  const signedIn = status === "signedIn" || status === "offline";
  const rating = usePuzzleRecord((s) => s.record?.rating);
  useEffect(() => void refreshPuzzleRecord(), [status]);

  const alpha3 = card ? (countryByCode(card.country)?.alpha3 ?? card.country) : undefined;
  const name = card?.username ?? (signedIn ? (signedInAs ?? "Signed in") : "Guest");
  const line = signedIn
    ? status === "offline"
      ? "Offline · signed in"
      : card
        ? // Everyone starts at 1500, provisional, until the service says otherwise.
          `${rating?.rating ?? 1500}${(rating?.provisional ?? true) ? " · provisional" : ""}`
        : "Signed in"
    : "Not signed in";

  return (
    <Link
      to={signedIn ? "/settings" : "/sign-in"}
      title={signedIn ? "Account settings" : "Sign in"}
      aria-label={rail ? `${name}, ${line}` : undefined}
      className={`group flex items-center rounded-[var(--radius)] transition-colors duration-150 hover:bg-ink/[0.045] ${
        rail ? "justify-center py-1" : "h-14 gap-3 px-2"
      }`}
    >
      {/* The flag fills its frame, like a printed flag tile; the country code is its tooltip. */}
      <span
        title={card ? alpha3 : undefined}
        aria-hidden
        className="flex h-7 w-10 shrink-0 items-center justify-center overflow-hidden border border-ink-2 group-hover:border-ink"
      >
        {card ? (
          <Flag code={card.country} fill />
        ) : (
          <span className="numeric text-[length:var(--text-xs)] text-ink-2">—</span>
        )}
      </span>
      {!rail && (
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate font-masthead text-[length:var(--text-md)] leading-tight font-bold">{name}</span>
          <span className="numeric truncate text-[length:var(--text-xs)] text-ink-2 group-hover:text-ink">{line}</span>
        </span>
      )}
    </Link>
  );
}
