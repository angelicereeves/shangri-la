"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import ToastNotification from "./ToastNotification";

export type ToastTone =
  | "success"
  | "error"
  | "warning"
  | "info";

export interface ToastInput {
  title: string;
  description?: string;
  tone?: ToastTone;
  durationMs?: number;
  dedupeKey?: string;
}

export interface ToastRecord {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
  durationMs: number;
  dedupeKey?: string;
}

interface ToastContextValue {
  notify: (input: ToastInput) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

export const MAX_VISIBLE_TOASTS = 3;

export const DEFAULT_TOAST_DURATIONS: Record<
  ToastTone,
  number
> = {
  success: 4000,
  error: 8000,
  warning: 6000,
  info: 4000,
};

const ToastContext =
  createContext<ToastContextValue | null>(null);

export function resolveToastDuration(
  tone: ToastTone,
  durationMs?: number,
): number {
  if (
    durationMs === undefined ||
    !Number.isFinite(durationMs) ||
    durationMs < 0
  ) {
    return DEFAULT_TOAST_DURATIONS[tone];
  }

  return Math.min(durationMs, 60000);
}

export function appendToast(
  current: readonly ToastRecord[],
  next: ToastRecord,
): ToastRecord[] {
  const remaining = current.filter(
    (toast) =>
      toast.id !== next.id &&
      (
        next.dedupeKey === undefined ||
        toast.dedupeKey !== next.dedupeKey
      ),
  );

  return [...remaining, next].slice(
    -MAX_VISIBLE_TOASTS,
  );
}

export function ToastProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [toasts, setToasts] =
    useState<ToastRecord[]>([]);

  const nextId = useRef(0);

  const dismiss = useCallback((id: string) => {
    setToasts((current) =>
      current.filter((toast) => toast.id !== id),
    );
  }, []);

  const clear = useCallback(() => {
    setToasts([]);
  }, []);

  const notify = useCallback(
    (input: ToastInput): string => {
      nextId.current += 1;

      const id = `toast-${nextId.current}`;
      const tone = input.tone ?? "info";

      const toast: ToastRecord = {
        id,
        title: input.title,
        description: input.description,
        tone,
        durationMs: resolveToastDuration(
          tone,
          input.durationMs,
        ),
        dedupeKey: input.dedupeKey,
      };

      setToasts((current) =>
        appendToast(current, toast),
      );

      return id;
    },
    [],
  );

  const value = useMemo(
    () => ({
      notify,
      dismiss,
      clear,
    }),
    [notify, dismiss, clear],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}

      <div
        aria-label="Notifications"
        role="region"
        className="pointer-events-none fixed inset-x-4 bottom-24 z-[100] mx-auto flex max-w-sm flex-col gap-3 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:mx-0 sm:w-full"
      >
        {toasts.map((toast) => (
          <ToastNotification
            key={toast.id}
            toast={toast}
            onDismiss={dismiss}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error(
      "useToast must be used within ToastProvider.",
    );
  }

  return context;
}
