import { motion, useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router";
import { KeptVideo } from "../features/learn/videos/VideoPage";
import { SideNav } from "../ui/SideNav";

/** Nav on the left, the routed page in the newspaper column on the right; pages settle in like paper. */
export function AppShell() {
  const { pathname } = useLocation();
  const reduce = useReducedMotion();
  // One scrolling column serves every page: a new page starts at its top, not where the last one was left.
  const column = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (column.current) column.current.scrollTop = 0;
  }, [pathname]);
  return (
    <div className="flex h-full">
      <SideNav />
      <main
        ref={column}
        className="relative min-w-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] px-14 max-[1279px]:px-8"
      >
        {/* On wide and ultrawide screens the page stays a newspaper column, centred. */}
        <motion.div
          key={pathname}
          className="mx-auto max-w-[var(--page-max)]"
          initial={reduce ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
        >
          <Outlet />
        </motion.div>
        {/* A video page outlives its route, so a video left for another page waits where it was. */}
        <KeptVideo />
      </main>
    </div>
  );
}

/** Sign-in and the first-run pages: the whole window, no nav, until the player is in. */
export function OnboardingShell() {
  const { pathname } = useLocation();
  const reduce = useReducedMotion();
  return (
    <motion.main
      key={pathname}
      className="h-full overflow-y-auto"
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
    >
      <Outlet />
    </motion.main>
  );
}
