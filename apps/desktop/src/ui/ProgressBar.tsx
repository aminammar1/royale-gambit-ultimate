/**
 * Work under way, as a thin ink line on the rule: `value` (0 to 1) when how much is known, else a
 * short segment that runs along it (linear, no bounce; still when motion is reduced). `label`
 * says what is under way, for screen readers.
 */
export function ProgressBar({ value, label, className = "" }: { value?: number; label: string; className?: string }) {
  const known = value !== undefined && Number.isFinite(value);
  const percent = known ? Math.round(Math.min(1, Math.max(0, value)) * 100) : undefined;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={known ? 0 : undefined}
      aria-valuemax={known ? 100 : undefined}
      aria-valuenow={percent}
      className={`relative h-0.5 w-full overflow-hidden bg-rule ${className}`}
    >
      {known ? (
        <div className="h-full bg-ink transition-[width] duration-300 ease-linear" style={{ width: `${percent}%` }} />
      ) : (
        <div className="progress-run absolute inset-y-0 w-1/4 bg-ink" />
      )}
    </div>
  );
}
