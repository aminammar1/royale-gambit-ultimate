import { create } from "zustand";
import { puzzles, type Progress } from "../../api";
import { useSession } from "../../api/auth/session";

// The signed-in player's progress (themes, levels, best runs), shared by the mode pages.

type State = { progress?: Progress; refresh: () => Promise<void> };

export const usePuzzleProgress = create<State>((set) => ({
  refresh: async () => {
    if (useSession.getState().status !== "signedIn") {
      set({ progress: undefined });
      return;
    }
    try {
      set({ progress: await puzzles.progress() });
    } catch {
      // Offline: keep what was read.
    }
  },
}));
