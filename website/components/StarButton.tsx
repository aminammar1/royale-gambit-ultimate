"use client";

import { useEffect, useState } from "react";
import { GitHub, Star } from "./icons";
import { API, REPO } from "@/lib/site";

/** Shows the count baked in at build, then the live one from GitHub (once per visit, no token). */
export function StarButton({ initial }: { initial: number | null }) {
  const [stars, setStars] = useState(initial);
  useEffect(() => {
    fetch(API)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => typeof j?.stargazers_count === "number" && setStars(j.stargazers_count))
      .catch(() => {}); // rate-limited or offline: keep the build's number
  }, []);
  return (
    <a href={REPO} className="star" aria-label={stars === null ? "Star on GitHub" : `Star on GitHub, ${stars} stars`}>
      <span className="star-l">
        <GitHub /> Star
      </span>
      {stars !== null && (
        <span className="star-r">
          <Star size={13} /> {stars.toLocaleString("en")}
        </span>
      )}
    </a>
  );
}
