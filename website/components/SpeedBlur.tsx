"use client";

import { useEffect, useRef } from "react";

/**
 * While the page scrolls, screenshots blur along x in step with the scroll speed (capped at 8 px)
 * and sharpen as it stops. Off when the visitor asks for reduced motion.
 */
export function SpeedBlur() {
  const blur = useRef<SVGFEGaussianBlurElement>(null);
  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const root = document.documentElement;
    let last = scrollY;
    let amount = 0;
    let frame = 0;
    const tick = () => {
      const speed = Math.abs(scrollY - last);
      last = scrollY;
      amount = Math.max(Math.min(speed * 0.25, 8), amount * 0.85);
      blur.current?.setAttribute("stdDeviation", `${amount.toFixed(2)} 0`);
      const moving = amount > 0.3 && !reduce.matches;
      root.classList.toggle("moving", moving);
      frame = moving ? requestAnimationFrame(tick) : 0;
    };
    const onScroll = () => {
      if (!frame && !reduce.matches) frame = requestAnimationFrame(tick);
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
      root.classList.remove("moving");
    };
  }, []);
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <filter id="speed" x="-10%" y="0" width="120%" height="100%">
          <feGaussianBlur ref={blur} stdDeviation="0 0" />
        </filter>
        <filter id="mblur" x="-20%" y="0" width="140%" height="100%">
          <feGaussianBlur stdDeviation="22 0" />
        </filter>
        <filter id="mblur-hard" x="-30%" y="0" width="160%" height="100%">
          <feGaussianBlur stdDeviation="60 0" />
        </filter>
      </defs>
    </svg>
  );
}
