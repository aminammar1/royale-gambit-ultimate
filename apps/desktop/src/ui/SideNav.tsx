import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { Fragment, useEffect, useState, useSyncExternalStore } from "react";
import { NavLink, useNavigate } from "react-router";
import logo from "../assets/logo.png";
import { useEdition } from "../app/edition";
import { SECTIONS, type Section } from "../app/sections";
import { settingsDb, useSettings } from "../db/settings";
import { HallOfChampions } from "./HallOfChampions";
import { PlayerSlot } from "./PlayerSlot";

/** The nav's groups (design/newsprint/part-left-navigation.png), by section path. */
const GROUPS: readonly [string, readonly string[]][] = [
  ["Train", ["/", "/play", "/analyze", "/review", "/puzzles"]],
  ["Archive", ["/library"]],
  ["You", ["/settings", "/profile"]],
];
const NARROW = "(max-width: 1199px)";

function onNarrowChange(notify: () => void) {
  const mq = window.matchMedia(NARROW);
  mq.addEventListener("change", notify);
  return () => mq.removeEventListener("change", notify);
}

/** The window is too narrow for the full nav and a page beside it (a tablet, a small window, 1080p
 * at 150%): the rail, whatever the choice. */
function useNarrow() {
  return useSyncExternalStore(onNarrowChange, () => window.matchMedia(NARROW).matches);
}

/** Ctrl+1…8 opens a section and Ctrl+B narrows or widens the nav, as in desktop apps. */
function useShortcuts() {
  const navigate = useNavigate();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      const section = /^[1-9]$/.test(event.key) ? SECTIONS[Number(event.key) - 1] : undefined;
      if (section) {
        event.preventDefault();
        void navigate(section.path);
      } else if (event.key.toLowerCase() === "b") {
        event.preventDefault();
        settingsDb.setNavCollapsed(!useSettings.getState().navCollapsed);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);
}

type Tip = { label: string; key: string; top: number };

/**
 * Left nav, grouped Train · Archive · You. The current page's paper-2 fill and ink bar glide from
 * item to item; the others take a light fill on hover. The player narrows it to a rail of icons
 * (the button at the top, or Ctrl+B), where each name shows in a tooltip.
 */
export function SideNav() {
  const choice = useSettings((s) => s.navCollapsed);
  const narrow = useNarrow();
  const rail = choice || narrow;
  const reduce = useReducedMotion();
  const edition = useEdition();
  const [tip, setTip] = useState<Tip>();
  useShortcuts();

  const shortcut = (s: Section) => `Ctrl ${SECTIONS.indexOf(s) + 1}`;
  const showTip = (s: Section) => (event: { currentTarget: HTMLElement }) => {
    const box = event.currentTarget.getBoundingClientRect();
    setTip({ label: s.label, key: shortcut(s), top: box.top + box.height / 2 });
  };
  const Toggle = choice ? PanelLeftOpen : PanelLeftClose;

  return (
    <nav
      aria-label="Sections"
      className={`flex h-full shrink-0 flex-col overflow-x-hidden overflow-y-auto border-r border-rule py-4 transition-[width] duration-[var(--duration)] ease-[var(--ease)] ${
        rail ? "w-[var(--nav-rail)] px-2.5" : "w-[var(--nav-width)] px-3"
      }`}
    >
      <div className={`flex items-center ${rail ? "flex-col gap-2" : "gap-2.5 pl-0.5"}`}>
        <img src={logo} alt="Royale Gambit" className="size-9 shrink-0 object-contain" draggable={false} />
        {!rail && (
          <div className="min-w-0 flex-1">
            <p className="truncate font-masthead text-[length:var(--text-md)] leading-tight font-black">
              Royale Gambit
            </p>
            <p className="mt-0.5 truncate font-label text-[0.625rem] tracking-[0.12em] text-ink-2 uppercase">
              {edition === "day" ? "Day" : "Night"} edition
            </p>
          </div>
        )}
        {!narrow && (
          <button
            type="button"
            onClick={() => settingsDb.setNavCollapsed(!choice)}
            aria-label={choice ? "Widen the nav" : "Narrow the nav"}
            aria-keyshortcuts="Control+B"
            title={`${choice ? "Widen" : "Narrow"} the nav (Ctrl B)`}
            className="flex size-7 shrink-0 items-center justify-center rounded-[var(--radius)] text-ink-2 transition-colors duration-150 hover:bg-ink/[0.045] hover:text-ink"
          >
            <Toggle aria-hidden size={18} strokeWidth={1.5} />
          </button>
        )}
      </div>
      <div aria-hidden className="mt-3.5 mb-3 h-[3px] shrink-0 border-y border-ink" />

      {GROUPS.map(([group, paths], gi) => (
        <Fragment key={group}>
          {rail ? (
            gi > 0 && <div aria-hidden className="mx-3 my-2 h-px shrink-0 bg-rule" />
          ) : (
            <p
              className={`label flex h-6 shrink-0 items-end px-2.5 pb-1.5 text-[0.625rem] text-ink-2 ${gi ? "mt-3" : ""}`}
            >
              {group}
            </p>
          )}
          <ul className="flex flex-col gap-0.5">
            {paths.map((path) => {
              const section = SECTIONS.find((s) => s.path === path);
              if (!section) return null;
              const { label, icon: Icon } = section;
              return (
                <li key={path}>
                  <NavLink
                    to={path}
                    end={path === "/"}
                    aria-label={rail ? label : undefined}
                    aria-keyshortcuts={`Control+${SECTIONS.indexOf(section) + 1}`}
                    onMouseEnter={showTip(section)}
                    onMouseLeave={() => setTip(undefined)}
                    onFocus={showTip(section)}
                    onBlur={() => setTip(undefined)}
                    className={({ isActive }) =>
                      `group relative flex items-center rounded-[var(--radius)] transition-colors duration-150 ${
                        rail ? "h-10 justify-center" : "h-9 gap-3 px-2.5"
                      } ${isActive ? "text-ink" : "text-ink-2 hover:bg-ink/[0.045] hover:text-ink"}`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span
                            layoutId="nav-mark"
                            aria-hidden
                            transition={reduce ? { duration: 0 } : { duration: 0.18, ease: [0.2, 0, 0, 1] }}
                            className="absolute inset-0 rounded-[var(--radius)] bg-paper-2 before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:bg-ink"
                          />
                        )}
                        <Icon aria-hidden size={18} strokeWidth={1.5} className="relative shrink-0" />
                        {!rail && (
                          <>
                            <span className="relative font-label text-[length:var(--text-sm)] font-medium">
                              {label}
                            </span>
                            <span className="numeric relative ml-auto text-[0.6875rem] text-ink-2 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
                              {shortcut(section)}
                            </span>
                          </>
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </Fragment>
      ))}

      <div className="mt-auto flex flex-col gap-3 pt-6">
        <HallOfChampions rail={rail} />
        <PlayerSlot rail={rail} />
      </div>

      {rail && tip && (
        // Fixed, so the nav's own scrolling box does not clip it.
        <div
          role="tooltip"
          style={{ top: tip.top }}
          className="pointer-events-none fixed left-[calc(var(--nav-rail)-0.25rem)] z-50 flex -translate-y-1/2 items-center gap-2.5 rounded-[var(--radius)] bg-ink px-2.5 py-1.5 font-label text-[length:var(--text-sm)] font-medium whitespace-nowrap text-paper"
        >
          {tip.label}
          <span className="numeric text-[0.6875rem] opacity-70">{tip.key}</span>
        </div>
      )}
    </nav>
  );
}
