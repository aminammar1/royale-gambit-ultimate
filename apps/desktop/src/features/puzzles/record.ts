import { create } from "zustand";
import { puzzles, type PuzzleRecord } from "../../api";
import { useSession } from "../../api/auth/session";

// The signed-in player's puzzle record, shared by the Puzzles page, Profile, Home and the nav slot,
// so a solve on one shows on the others at once.

export const usePuzzleRecord = create<{ record?: PuzzleRecord }>(() => ({}));

/** Asks the service again (after an attempt, or when a page opens); keeps the last one on failure. */
export async function refreshPuzzleRecord(): Promise<void> {
  if (useSession.getState().status !== "signedIn") {
    usePuzzleRecord.setState({ record: undefined });
    return;
  }
  try {
    usePuzzleRecord.setState({ record: await puzzles.record() });
  } catch {
    // Offline or refused: the pages show what they had, or nothing.
  }
}
