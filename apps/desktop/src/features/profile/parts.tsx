import type { ReactNode } from "react";

/** A section's head: a serif title on a rule, a note at the right. */
export function Head({
  id,
  title,
  aside,
  double = false,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
  double?: boolean;
}) {
  return (
    <div className={`flex items-baseline justify-between gap-4 pb-2 ${double ? "border-b-2" : "border-b"} border-ink`}>
      <h2 id={id} className="font-masthead text-[length:var(--text-2xl)] font-bold">
        {title}
      </h2>
      {aside ? <span className="numeric text-right text-[length:var(--text-sm)] text-ink-2">{aside}</span> : null}
    </div>
  );
}

/** One big figure with its caption, for the "By the numbers" strip. */
export function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border-l border-rule px-5 py-1 first:border-l-0 first:pl-0">
      <dt className="label text-[length:var(--text-xs)] text-ink-2">{label}</dt>
      <dd className="numeric mt-1 text-[2rem] leading-tight">{value}</dd>
      {note ? <dd className="mt-0.5 font-body text-[length:var(--text-sm)] text-ink-2">{note}</dd> : null}
    </div>
  );
}
