"use client";

import { useEffect, useState } from "react";
import { Apple, Linux, Windows } from "./icons";
import { download } from "@/lib/site";

type Os = "windows" | "mac" | "linux" | null;

const FOR = {
  windows: { label: "Download for Windows", href: download("RoyaleGambitUltimate-windows-x64-setup.exe"), Icon: Windows },
  mac: { label: "Download for macOS", href: download("RoyaleGambitUltimate-macos-universal.dmg"), Icon: Apple },
  linux: { label: "Install on Linux", href: "#download", Icon: Linux },
};

/** The hero's button: "Download" to the cards in the static HTML, the visitor's own system once it runs. */
export function DownloadButton() {
  const [os, setOs] = useState<Os>(null);
  useEffect(() => {
    const ua = navigator.userAgent;
    setOs(/Windows/i.test(ua) ? "windows" : /Mac OS X|Macintosh/i.test(ua) && !/iPhone|iPad/i.test(ua) ? "mac" : /Linux|X11/i.test(ua) && !/Android/i.test(ua) ? "linux" : null);
  }, []);
  if (!os) return <a href="#download" className="btn">Download</a>;
  const { label, href, Icon } = FOR[os];
  return (
    <a href={href} className="btn">
      <Icon size={16} /> {label}
    </a>
  );
}
