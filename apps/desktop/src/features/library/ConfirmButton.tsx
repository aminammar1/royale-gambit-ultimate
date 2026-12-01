import { useEffect, useState, type ReactNode } from "react";

/**
 * A button that acts on its second click: the first arms it (its words ask "…? Click again") for
 * four seconds. For deleting, without a browser dialog. `label` names the action for screen
 * readers; `armedLabel` is shown and read while armed.
 */
export function ConfirmButton({
  onConfirm,
  label,
  armedLabel,
  className = "",
  children,
}: {
  onConfirm: () => void;
  label: string;
  armedLabel: string;
  className?: string;
  children: ReactNode;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      data-armed={armed}
      aria-label={armed ? armedLabel : label}
      title={armed ? armedLabel : label}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
        }
      }}
      onBlur={() => setArmed(false)}
      className={`rounded-[var(--radius)] ${armed ? "border border-ink bg-ink px-2 py-1 text-paper no-underline" : ""} ${className}`}
    >
      {armed ? <span className="label whitespace-nowrap">{armedLabel}</span> : children}
    </button>
  );
}
