"use client";

import { useState } from "react";

export function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // no clipboard (insecure context, denied): the command stays on screen to select by hand
    }
  };
  return (
    <div className="cmd">
      <code>
        <span aria-hidden="true">$ </span>
        {command}
      </code>
      <button type="button" onClick={copy} data-copied={copied || undefined} aria-live="polite">
        {copied ? "Copied ✓" : "Copy"}
      </button>
    </div>
  );
}
