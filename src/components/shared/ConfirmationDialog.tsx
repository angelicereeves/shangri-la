"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";

import {
  AlertTriangle,
  CircleHelp,
  LoaderCircle,
  ShieldAlert,
  X,
} from "lucide-react";

export type ConfirmationTone =
  | "standard"
  | "warning"
  | "danger";

export interface ConfirmationDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmationTone;
  busy?: boolean;
  error?: string | null;
  children?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

const TONE_STYLES = {
  standard: {
    icon: CircleHelp,
    iconClass: "bg-primary/10 text-primary",
    buttonClass: "button-primary",
  },
  warning: {
    icon: AlertTriangle,
    iconClass: "bg-warning/10 text-warning",
    buttonClass: "button-primary",
  },
  danger: {
    icon: ShieldAlert,
    iconClass: "bg-danger/10 text-danger",
    buttonClass:
      "rounded-xl bg-danger px-4 py-2.5 font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50",
  },
} as const;

export default function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "standard",
  busy = false,
  error = null,
  children,
  onConfirm,
  onCancel,
}: ConfirmationDialogProps) {
  const dialogRef =
    useRef<HTMLDialogElement | null>(null);

  const cancelRef =
    useRef<HTMLButtonElement | null>(null);

  const previousFocusRef =
    useRef<HTMLElement | null>(null);

  const titleId = useId();
  const descriptionId = useId();

  const appearance = TONE_STYLES[tone];
  const Icon = appearance.icon;

  useLayoutEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    if (!open) {
      if (dialog.open) {
        dialog.close();
      }

      if (previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus({
          preventScroll: true,
        });
      }

      previousFocusRef.current = null;

      return;
    }

    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    previousFocusRef.current = previousFocus;

    if (!dialog.open) {
      dialog.showModal();
    }

    cancelRef.current?.focus({
      preventScroll: true,
    });

    return () => {
      if (dialog.open) {
        dialog.close();
      }

      if (previousFocus?.isConnected) {
        previousFocus.focus({
          preventScroll: true,
        });
      }
    };
  }, [open]);

  function requestCancel() {
    if (!busy) {
      onCancel();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      aria-modal="true"
      aria-busy={busy}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl border border-border bg-surface p-0 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm"
      onCancel={(event) => {
        event.preventDefault();
        requestCancel();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const bounds =
            event.currentTarget.getBoundingClientRect();

          const outside =
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom;

          if (outside) {
            requestCancel();
          }
        }
      }}
    >
      <div className="space-y-5 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${appearance.iconClass}`}
          >
            <Icon
              aria-hidden="true"
              className="h-6 w-6"
            />
          </div>

          <button
            type="button"
            aria-label="Close confirmation"
            disabled={busy}
            className="button-ghost p-2"
            onClick={requestCancel}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2">
          <h2
            id={titleId}
            className="break-words text-xl font-semibold"
          >
            {title}
          </h2>

          <div
            id={descriptionId}
            className="break-words text-sm leading-relaxed text-muted"
          >
            {description}
          </div>
        </div>

        {children}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger"
          >
            {error}
          </div>
        )}

        {busy && (
          <p
            role="status"
            className="text-xs text-muted"
          >
            Please wait while your action is processed.
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 border-t border-border pt-5 sm:grid-cols-2">
          <button
            ref={cancelRef}
            type="button"
            disabled={busy}
            className="button-secondary"
            onClick={requestCancel}
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            disabled={busy}
            className={`${appearance.buttonClass} inline-flex items-center justify-center gap-2`}
            onClick={() => {
              if (!busy) {
                onConfirm();
              }
            }}
          >
            {busy && (
              <LoaderCircle
                aria-hidden="true"
                className="h-4 w-4 shrink-0 animate-spin"
              />
            )}

            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
