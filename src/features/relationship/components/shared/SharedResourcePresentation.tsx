import type { ReactNode } from "react";

export function formatSharedLabel(value: string): string {
  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_]/g, " ")
    .replace(/^./, (character) => character.toUpperCase());
}

export function SharedSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="surface-card space-y-4 p-4 sm:p-6">
      <h3 className="font-heading text-lg font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

export function SharedMetric({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-secondary p-4">
      <p className="text-sm text-muted">{label}</p>
      <div className="mt-1 break-words text-lg font-semibold">
        {value ?? "—"}
      </div>
    </div>
  );
}

export function SharedProgress({
  label,
  percentage,
}: {
  label: string;
  percentage: number | null;
}) {
  if (percentage === null) {
    return (
      <div className="rounded-xl bg-surface-secondary p-4">
        <p className="text-sm text-muted">{label}</p>
        <p className="mt-2">Progress unavailable</p>
      </div>
    );
  }

  const value = Math.max(0, Math.min(100, percentage));

  return (
    <div className="space-y-3 rounded-xl bg-surface-secondary p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium">{label}</span>
        <span className="font-semibold">
          {Number(value.toFixed(1))}%
        </span>
      </div>

      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        className="h-3 overflow-hidden rounded-full bg-border"
      >
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  );
}

export function SharedEmpty({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <p className="rounded-xl bg-surface-secondary p-4 text-sm text-muted">
      {children}
    </p>
  );
}

export function SharedTruncationNotice() {
  return (
    <p className="text-sm text-muted">
      Additional entries exist beyond the available shared preview.
    </p>
  );
}
