import { useEffect } from "react";
import { settingsDb } from "../db/settings";

/** F11 fills the screen and leaves it, on every page (the start screen too), as in desktop apps.
 * It leaves Settings' "Open in full screen" alone: that is the choice for each start. */
export function useFullscreenKey(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "F11" || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      settingsDb.toggleFullscreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
