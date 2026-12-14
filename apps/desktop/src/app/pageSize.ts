import { useEffect } from "react";
import { type PageSize, useSettings } from "../db/settings";

/** The window height (CSS pixels) the pages were designed for: the opening window, 1440 by 900. */
const DESIGN_HEIGHT = 900;

/**
 * How large pages print, as a share of the design size. Every size is in rem, so this scales the
 * whole page. "auto" follows the window's height, so a short window (1366x768, or a 1080p screen at
 * 125% to 175% scale) shows as much as the design does, down to a floor that stays readable: lower
 * where the screen already enlarges everything (150% and up), since the text there stays large.
 */
export function pageScale(size: PageSize, height: number, pixelRatio: number): number {
  if (size !== "auto") return Number(size) / 100;
  const floor = pixelRatio >= 1.5 ? 0.75 : 0.85;
  return Math.min(1, Math.max(floor, height / DESIGN_HEIGHT));
}

/** Keeps the root font size (the rem every size is built from) on the page size, live as the window changes. */
export function useApplyPageSize(): void {
  const size = useSettings((s) => s.pageSize);
  useEffect(() => {
    const apply = () => {
      document.documentElement.style.fontSize = `${pageScale(size, window.innerHeight, window.devicePixelRatio) * 100}%`;
    };
    apply();
    window.addEventListener("resize", apply);
    return () => window.removeEventListener("resize", apply);
  }, [size]);
}
