import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../../ui/Button";
import { ProgressBar } from "../../ui/ProgressBar";

/**
 * A question before something that cannot be undone, as a page laid over the app (a modal
 * <dialog>, never the browser's own box): what will happen in plain words, Cancel (focused, so
 * Enter and Escape are safe) and the action, named with its count. While the action runs the
 * buttons rest and a bar runs; a failure is said in the dialog, which stays open.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  action,
  busyLabel,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  /** The action's button: "Delete 160 games". */
  action: string;
  /** What the bar says while it runs: "Deleting 160 games…". */
  busyLabel: string;
  /** Does the thing; a thrown error's words are shown. */
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      cancel.current?.focus();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  async function confirm() {
    setBusy(true);
    setError(undefined);
    try {
      await onConfirm();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] border-[3px] border-double border-ink bg-paper p-0 text-ink backdrop:bg-[color-mix(in_srgb,var(--ink)_35%,transparent)]"
    >
      <div className="border border-ink p-6">
        <h2 id="confirm-title" className="font-masthead text-[length:var(--text-2xl)] font-bold">
          {title}
        </h2>
        <div className="mt-3 border-t border-ink" />
        <div className="mt-4 font-body text-[length:var(--text-md)] leading-relaxed text-ink-2">{children}</div>
        {busy ? <ProgressBar className="mt-5" label={busyLabel} /> : null}
        <p className="mt-2 min-h-6 font-body text-[length:var(--text-sm)] text-ink" role="status" aria-live="polite">
          {busy ? busyLabel : error}
        </p>
        <div className="mt-3 flex justify-end gap-3">
          <Button ref={cancel} variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void confirm()}>
            {action}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
