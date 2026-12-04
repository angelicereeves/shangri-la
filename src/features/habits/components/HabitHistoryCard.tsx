"use client";

import {
  CheckCircle2,
  Circle,
  Clock3,
  Pencil,
  Trash2,
  FileText,
  CalendarDays,
  Target,
} from "lucide-react";

import type {
  HabitTracking,
  HabitRecurrence,
} from "@/types/habits";

import type {
  HabitHistoryItem,
} from "../hooks/useHabitHistory";

import HabitVisual from "./HabitVisual";

import {
  getHistoryStatus,
  type HistoryStatus,
} from "../utils/historyStatus";

export {
  getHistoryStatus,
  type HistoryStatus,
} from "../utils/historyStatus";

/* =========================================================
   Types
========================================================= */

interface HabitHistoryCardProps {
  item: HabitHistoryItem;
  locale?: string;
  disabled?: boolean;
  onEdit?: (item: HabitHistoryItem) => void;
  onDelete?: (item: HabitHistoryItem) => void;
}

/* =========================================================
   Formatting helpers
========================================================= */

function formatNumber(
  value: number,
  locale: string
): string {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 6,
  }).format(value);
}

export function formatRecordedValue(
  value: number,
  tracking: HabitTracking,
  locale: string
): string {
  const formatted = formatNumber(value, locale);

  switch (tracking.type) {
    case "boolean":
      return value === 1
        ? "Completed"
        : "Not completed";

    case "quantity":
    case "limit":
      return `${formatted} ${tracking.unit}`;

    case "duration":
      return `${formatted} min`;
  }
}

function formatHistoricalTarget(
  tracking: HabitTracking,
  recurrence: HabitRecurrence,
  locale: string
): string {
  const weekly =
    recurrence.type === "weekly-total";

  const period = weekly
    ? "per week"
    : "per check-in";

  switch (tracking.type) {
    case "boolean":
      return "Complete the activity";

    case "quantity":
      return `${formatNumber(
        tracking.target,
        locale
      )} ${tracking.unit} ${period}`;

    case "duration":
      return `${formatNumber(
        tracking.target,
        locale
      )} min ${period}`;

    case "limit":
      return `At most ${formatNumber(
        tracking.target,
        locale
      )} ${tracking.unit} ${period}`;
  }
}

function formatRecurrence(
  recurrence: HabitRecurrence
): string {
  switch (recurrence.type) {
    case "daily":
      return "Daily";

    case "selected-days":
      return recurrence.days
        .map(
          (day) =>
            day.charAt(0).toUpperCase() +
            day.slice(1, 3)
        )
        .join(", ");

    case "weekly-frequency":
      return `${recurrence.targetDays} ${
        recurrence.targetDays === 1
          ? "day"
          : "days"
      } per week`;

    case "weekly-total":
      return "Weekly total";
  }
}

/* =========================================================
   Status badge
========================================================= */

function HistoryStatusBadge({
  status,
}: {
  status: HistoryStatus;
}) {
  const styles = {
    success:
      "border-emerald-500/20 bg-emerald-500/10 text-emerald-500",

    neutral:
      "border-primary/10 bg-primary/5 text-muted",

    warning:
      "border-amber-500/20 bg-amber-500/10 text-amber-500",
  };

  const Icon =
    status.tone === "success"
      ? CheckCircle2
      : status.tone === "warning"
        ? Target
        : Circle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${styles[status.tone]}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />

      {status.label}
    </span>
  );
}

/* =========================================================
   Habit history card
========================================================= */

export default function HabitHistoryCard({
  item,
  locale = "en-US",
  disabled = false,
  onEdit,
  onDelete,
}: HabitHistoryCardProps) {
  const { habit, revision, record } = item;

  const status = getHistoryStatus(item);

  const renamed =
    habit.name !== revision.name;

  const recordedValue = formatRecordedValue(
    record.value,
    revision.tracking,
    locale
  );

  const historicalTarget =
    formatHistoricalTarget(
      revision.tracking,
      revision.recurrence,
      locale
    );

  const recurrence = formatRecurrence(
    revision.recurrence
  );

  return (
    <article className="overflow-hidden rounded-2xl border border-primary/10 bg-primary/2.5 transition-colors hover:border-primary/20">
      <div className="space-y-4 p-4 sm:p-5">
        {/* Habit identity */}

        <div className="flex items-start gap-3">
          <HabitVisual
            color={revision.color}
            icon={revision.icon}
            size="md"
          />

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="wrap-break-word font-semibold">
                {revision.name}
              </h3>

              {habit.status !== "active" && (
                <span className="rounded-md bg-current/5 px-2 py-0.5 text-xs capitalize text-muted">
                  Currently {habit.status}
                </span>
              )}
            </div>

            {renamed && (
              <p className="mt-1 wrap-break-word text-xs text-muted">
                Now named {habit.name}
              </p>
            )}

            <div className="mt-2">
              <HistoryStatusBadge status={status} />
            </div>
          </div>

          {/* Optional actions */}

          {(onEdit || onDelete) && (
            <div className="flex shrink-0 items-center gap-1">
              {onEdit && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onEdit(item)}
                  aria-label={`Edit ${revision.name} check-in`}
                  title="Edit check-in"
                  className="rounded-lg p-2 text-muted transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-50"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              )}

              {onDelete && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onDelete(item)}
                  aria-label={`Delete ${revision.name} check-in`}
                  title="Delete check-in"
                  className="rounded-lg p-2 text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Recorded value and historical target */}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-primary/10 bg-primary/5 p-3">
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <CheckCircle2 className="h-3.5 w-3.5" />

              Recorded value
            </div>

            <p className="mt-1.5 wrap-break-word text-lg font-semibold">
              {recordedValue}
            </p>
          </div>

          <div className="rounded-xl border border-primary/10 bg-current/2.5 p-3">
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <Target className="h-3.5 w-3.5" />

              Original target
            </div>

            <p className="mt-1.5 wrap-break-word text-sm font-medium">
              {historicalTarget}
            </p>
          </div>
        </div>

        {/* Historical recurrence */}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5" />

            {recurrence}
          </span>

          <span className="inline-flex items-center gap-1.5 capitalize">
            <Clock3 className="h-3.5 w-3.5" />

            {record.source === "schedule"
              ? "From schedule"
              : "Manual check-in"}
          </span>
        </div>

        {/* Historical notes */}

        {record.notes.trim() && (
          <div className="rounded-xl border border-primary/10 bg-current/2.5 p-3">
            <div className="flex items-center gap-2 text-xs font-medium text-muted">
              <FileText className="h-3.5 w-3.5" />

              Notes
            </div>

            <p className="mt-2 whitespace-pre-wrap wrap-break-word text-sm leading-relaxed">
              {record.notes}
            </p>
          </div>
        )}
      </div>
    </article>
  );
}