"use client";

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from "lucide-react";

import {
  useToastTimer,
} from "@/hooks/useToastTimer";

import type {
  ToastRecord,
} from "./ToastProvider";

const TONE_STYLES = {
  success: {
    icon: CheckCircle2,
    iconClass: "bg-green-500/10 text-green-500",
    borderClass: "border-green-500/30",
  },
  error: {
    icon: AlertCircle,
    iconClass: "bg-danger/10 text-danger",
    borderClass: "border-danger/30",
  },
  warning: {
    icon: AlertTriangle,
    iconClass: "bg-warning/10 text-warning",
    borderClass: "border-warning/30",
  },
  info: {
    icon: Info,
    iconClass: "bg-primary/10 text-primary",
    borderClass: "border-primary/30",
  },
} as const;

interface ToastNotificationProps {
  toast: ToastRecord;
  onDismiss: (id: string) => void;
}

export default function ToastNotification({
  toast,
  onDismiss,
}: ToastNotificationProps) {
  const appearance = TONE_STYLES[toast.tone];
  const Icon = appearance.icon;

  const timer = useToastTimer(
    toast.durationMs,
    () => onDismiss(toast.id),
  );

  return (
    <div
      className={`pointer-events-auto flex items-start gap-3 rounded-2xl border bg-surface p-4 text-foreground shadow-xl ${appearance.borderClass}`}
      onMouseEnter={() => timer.setHovered(true)}
      onMouseLeave={() => timer.setHovered(false)}
      onFocus={() => timer.setFocused(true)}
      onBlur={(event) => {
        if (
          !event.currentTarget.contains(
            event.relatedTarget,
          )
        ) {
          timer.setFocused(false);
        }
      }}
    >
      <div
        aria-hidden="true"
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${appearance.iconClass}`}
      >
        <Icon className="h-5 w-5" />
      </div>

      <div
        role={toast.tone === "error" ? "alert" : "status"}
        aria-atomic="true"
        className="min-w-0 flex-1 space-y-1"
      >
        <p className="break-words text-sm font-semibold">
          {toast.title}
        </p>

        {toast.description && (
          <p className="break-words text-xs leading-relaxed text-muted">
            {toast.description}
          </p>
        )}
      </div>

      <button
        type="button"
        aria-label={`Dismiss notification: ${toast.title}`}
        className="button-ghost shrink-0 p-1.5"
        onClick={() => onDismiss(toast.id)}
      >
        <X
          aria-hidden="true"
          className="h-4 w-4"
        />
      </button>
    </div>
  );
}
