"use client";

import { useEffect, useId, useRef } from "react";
import { LoaderCircle } from "lucide-react";

interface ConfirmationDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmationDialog({ title, description, confirmLabel, destructive = false, busy = false, error, onConfirm, onCancel }: ConfirmationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    if (!dialog) return;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-border bg-surface p-6 text-foreground shadow-xl backdrop:bg-black/50 sm:p-8">
      <h2 id={titleId} className="text-xl font-semibold">{title}</h2>
      <p id={descriptionId} className="mt-3 text-sm leading-relaxed text-muted">{description}</p>
      {error && <p role="alert" className="mt-4 rounded-xl border border-danger/20 bg-danger/5 p-3 text-sm text-danger">{error}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-3" aria-busy={busy}>
        <button type="button" autoFocus disabled={busy} onClick={onCancel} className="button-secondary">Cancel</button>
        <button type="button" disabled={busy} onClick={onConfirm} className={destructive ? "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-danger px-5 py-3 font-semibold text-on-danger disabled:opacity-50" : "button-primary"}>
          {busy && <LoaderCircle size={17} className="motion-safe:animate-spin" aria-hidden="true" />}
          {busy ? "Saving..." : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
