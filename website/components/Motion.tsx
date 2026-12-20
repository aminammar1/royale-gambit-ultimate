"use client";

import { MotionConfig, motion, useScroll, useTransform, type Variants } from "motion/react";
import { Children, useRef, type ReactNode } from "react";

// Springs, no blur: things arrive with weight and settle. With reduced motion asked for, MotionConfig
// keeps the fades and drops every movement.
const settle = { type: "spring", stiffness: 70, damping: 18, mass: 0.9 } as const;

export function Motion({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

const line: Variants = {
  hidden: { opacity: 0, y: 32 },
  shown: { opacity: 1, y: 0, transition: settle },
};

/** The hero's lines, one after another. */
export function HeroText({ children }: { children: ReactNode }) {
  return (
    <motion.div className="hero-text" initial="hidden" animate="shown" transition={{ staggerChildren: 0.09, delayChildren: 0.1 }}>
      {Children.map(children, (child) => (
        <motion.div variants={line}>{child}</motion.div>
      ))}
    </motion.div>
  );
}

/** The hero's screens: the title screen slides in and settles, the two behind it drift apart as the page scrolls. */
export function HeroStage() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const lift = useTransform(scrollYProgress, [0, 1], [0, -90]);
  const left = useTransform(scrollYProgress, [0, 1], [0, -70]);
  const right = useTransform(scrollYProgress, [0, 1], [0, 70]);
  return (
    <div ref={ref} className="stage" aria-label="The app's screens">
      <motion.img className="trail" src="/screens/champions-day.webp" alt="" style={{ left: "-8%", top: "-2%", x: left }}
        initial={{ opacity: 0, x: -120 }} animate={{ opacity: 0.38, x: 0 }} transition={{ ...settle, delay: 0.25 }} />
      <motion.img className="trail" src="/screens/review-coach-night.webp" alt="" style={{ left: "30%", top: "56%", x: right }}
        initial={{ opacity: 0, x: 120 }} animate={{ opacity: 0.38, x: 0 }} transition={{ ...settle, delay: 0.35 }} />
      <motion.img className="main" src="/screens/title-night.webp" alt="The title screen of Royale Gambit, Night Edition" fetchPriority="high"
        style={{ y: lift }} initial={{ opacity: 0, x: 160, rotate: 2 }} animate={{ opacity: 1, x: 0, rotate: 0 }} transition={{ ...settle, delay: 0.15 }} />
    </div>
  );
}

/** Rises into place the first time it scrolls into view. */
export function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 48 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -12% 0px" }} transition={settle}>
      {children}
    </motion.div>
  );
}
