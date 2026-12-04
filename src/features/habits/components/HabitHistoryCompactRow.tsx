"use client";

import {
  useId,
  useState,
} from "react";

import {
  CheckCircle2,
  Circle,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  FileText,
} from "lucide-react";

import type {
  HabitHistoryItem,
} from "../hooks/useHabitHistory";

import HabitVisual from "./HabitVisual";

import HabitHistoryCard, {
  formatRecordedValue,
  getHistoryStatus,
} from "./HabitHistoryCard";

/* =========================================================
   Types
========================================================= */

interface HabitHistoryCompactRowProps {
  item: HabitHistoryItem;
  locale: string;
  disabled?: boolean;
  onEdit: (item: HabitHistoryItem) => void;
  onDelete: (item: HabitHistoryItem) => void;
}

/* =========================================================
   Compact history row
========================================================= */

export default function HabitHistoryCompactRow({
  item,
  locale,
  disabled = false,
  onEdit,
  onDelete,
}: HabitHistoryCompactRowProps) {
  const [expanded, setExpanded] =
    useState(false);

  const contentId = useId();

  const { revision, record } = item;

  const status = getHistoryStatus(item);

  const recordedValue = formatRecordedValue(
    record.value,
    revision.tracking,
    locale
  );

  const hasNotes =
    record.notes.trim().length > 0;

  const StatusIcon =
    status.tone === "success"
      ? CheckCircle2
      : status.tone === "warning"
        ? AlertCircle
        : Circle;

  const statusColor =
    status.tone === "success"
      ? "text-emerald-500"
      : status.tone === "warning"
        ? "text-amber-500"
        : "text-muted";

  return (
    <div
      className={`overflow-hidden rounded-xl border transition-colors ${
        expanded
          ? "border-primary/20 bg-primary/5"
          : "border-primary/10 bg-current/2.5"
      }`}
    >
      {/* Compact check-in summary */}

      <button
        type="button"
        disabled={disabled}
        aria-expanded={expanded}
        aria-controls={contentId}
        onClick={() =>
          setExpanded((previous) => !previous)
        }
        className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-primary/5 disabled:opacity-50 sm:gap-3 sm:px-4"
      >
        <HabitVisual
          color={revision.color}
          icon={revision.icon}
          size="sm"
        />

        {/* Habit identity and mobile value */}

        <div className="min-w-0 flex-1">
          <p className="wrap-break-word text-sm font-medium">
            {revision.name}
          </p>

          <p className="mt-0.5 wrap-break-word text-xs text-muted sm:hidden">
            {recordedValue}
          </p>

          <p
            className={`mt-0.5 text-[11px] sm:hidden ${statusColor}`}
          >
            {status.label}
          </p>
        </div>

        {/* Notes indicator */}

        {hasNotes && (
          <span
            title="Contains notes"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
          >
            <FileText
              className="h-3.5 w-3.5"
              aria-hidden="true"
            />

            <span className="sr-only">
              Contains notes
            </span>
          </span>
        )}

        {/* Desktop recorded value */}

        <div className="hidden w-32 min-w-0 shrink-0 text-right sm:block lg:w-40">
          <p className="wrap-break-word text-sm font-medium">
            {recordedValue}
          </p>
        </div>

        {/* Historical check-in status */}

        <div
          className={`flex shrink-0 items-center justify-end gap-1.5 ${statusColor}`}
        >
          <StatusIcon
            className="h-4 w-4 shrink-0"
            aria-hidden="true"
          />

          <span className="sr-only lg:not-sr-only lg:w-36 lg:text-right lg:text-xs">
            {status.label}
          </span>
        </div>

        {/* Expansion indicator */}

        {expanded ? (
          <ChevronDown
            className="h-4 w-4 shrink-0 text-primary"
            aria-hidden="true"
          />
        ) : (
          <ChevronRight
            className="h-4 w-4 shrink-0 text-muted"
            aria-hidden="true"
          />
        )}
      </button>

      {/* Full historical details */}

      <div
        id={contentId}
        hidden={!expanded}
      >
        {expanded && (
          <div className="border-t border-primary/10 p-2 sm:p-3">
            <HabitHistoryCard
              item={item}
              locale={locale}
              disabled={disabled}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          </div>
        )}
      </div>
    </div>
  );
}