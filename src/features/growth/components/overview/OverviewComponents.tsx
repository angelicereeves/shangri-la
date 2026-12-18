"use client";

import type { ReactNode } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";

interface MetricProps {
  label: string;
  value: string | number | null;
  description: string;
  icon: ReactNode;
  onClick: () => void;
}

export function OverviewMetric({
  label,
  value,
  description,
  icon,
  onClick,
}: MetricProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group min-w-0 rounded-2xl border border-border bg-surface p-5 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
          {icon}
        </div>

        <ArrowRight
          className="h-4 w-4 text-muted transition-transform group-hover:translate-x-1"
          aria-hidden="true"
        />
      </div>

      <p className="mt-5 text-sm font-medium text-muted">
        {label}
      </p>

      <p className="mt-1 break-words text-3xl font-semibold tracking-tight">
        {value ?? "—"}
      </p>

      <p className="mt-2 text-xs leading-relaxed text-muted">
        {description}
      </p>
    </button>
  );
}

interface PanelProps {
  title: string;
  description: string;
  icon: ReactNode;
  actionLabel: string;
  onNavigate: () => void;
  children: ReactNode;
}

export function OverviewPanel({
  title,
  description,
  icon,
  actionLabel,
  onNavigate,
  children,
}: PanelProps) {
  return (
    <section className="flex min-w-0 flex-col rounded-3xl border border-border bg-surface p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          {icon}
        </div>

        <div className="min-w-0">
          <h3 className="text-lg font-semibold">
            {title}
          </h3>

          <p className="mt-1 text-sm leading-relaxed text-muted">
            {description}
          </p>
        </div>
      </div>

      <div className="my-6 flex-1 space-y-5">
        {children}
      </div>

      <button
        type="button"
        onClick={onNavigate}
        className="flex items-center justify-between gap-3 border-t border-border pt-4 text-left text-sm font-semibold text-primary"
      >
        {actionLabel}

        <ArrowRight
          className="h-4 w-4 shrink-0"
          aria-hidden="true"
        />
      </button>
    </section>
  );
}

export function OverviewEmpty({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-border p-5 text-center text-sm leading-relaxed text-muted">
      {children}
    </div>
  );
}

export function OverviewUnavailable({
  loading,
}: {
  loading: boolean;
}) {
  return (
    <div
      role="status"
      className="flex min-h-32 items-center justify-center gap-2 text-center text-sm text-muted"
    >
      {loading && (
        <LoaderCircle
          className="h-4 w-4 animate-spin"
          aria-hidden="true"
        />
      )}

      {loading
        ? "Loading your development data..."
        : "Current data is unavailable."}
    </div>
  );
}

export function OverviewProgress({
  label,
  value,
  detail,
}: {
  label: string;
  value: number | null;
  detail?: string;
}) {
  const percentage = value === null
    ? null
    : Math.max(0, Math.min(100, value));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium">
          {label}
        </span>

        <span className="font-semibold text-primary">
          {percentage === null
            ? "—"
            : `${Math.round(percentage)}%`}
        </span>
      </div>

      {percentage !== null && (
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percentage)}
          className="h-2.5 overflow-hidden rounded-full bg-primary/10"
        >
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${percentage}%` }}
          />
        </div>
      )}

      {detail && (
        <p className="text-xs leading-relaxed text-muted">
          {detail}
        </p>
      )}
    </div>
  );
}

export function OverviewSmallMetrics({
  items,
}: {
  items: readonly {
    label: string;
    value: string | number;
  }[];
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {items.map(item => (
        <div
          key={item.label}
          className="min-w-0 rounded-xl border border-border p-3"
        >
          <p className="text-xs text-muted">
            {item.label}
          </p>

          <p className="mt-1 break-words text-xl font-semibold">
            {item.value}
          </p>
        </div>
      ))}
    </div>
  );
}
