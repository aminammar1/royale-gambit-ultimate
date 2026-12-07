/** A row of choices, one pressed: filters, a chart's range. */
export function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-3">
      <span className="label text-[length:var(--text-xs)] text-ink-2">{label}</span>
      <span className="flex rounded-[var(--radius)] border border-ink-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={o.value === value}
            onClick={() => onChange(o.value)}
            className={`label border-l border-ink-2 px-3 py-1.5 text-[length:var(--text-xs)] transition-colors duration-150 first:border-l-0 ${
              o.value === value ? "bg-ink text-paper" : "text-ink hover:bg-paper-2"
            }`}
          >
            {o.label}
          </button>
        ))}
      </span>
    </div>
  );
}
