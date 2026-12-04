"use client";

import {
  Archive,
  CalendarDays,
  CirclePause,
  CirclePlay,
  Copy,
  Pencil,
  RotateCcw,
  Target,
  Trash2,
} from "lucide-react";

import { getScheduleColor } from "@/config/scheduleColors";

import { useRegionalClock } from "@/hooks/useRegionalClock";

import type { Habit } from "@/types/habits";

import HabitVisual from "./HabitVisual";
import HabitRevisionIndicator from "./HabitRevisionIndicator";

interface HabitManagementCardProps {
  habit: Habit;

  disabled?: boolean;

  onEdit?: (habit: Habit) => void;
  onDuplicate?: (habit: Habit) => void;
  onPause?: (habit: Habit) => void;
  onResume?: (habit: Habit) => void;
  onArchive?: (habit: Habit) => void;
  onRestore?: (habit: Habit) => void;
  onDelete?: (habit: Habit) => void;
}

const categoryLabels: Record<Habit["category"], string> = {
  "physical-wellness": "Physical wellness",
  "mental-wellness": "Mental wellness",
  "personal-growth": "Personal growth",
  "professional-growth": "Professional growth",
  productivity: "Productivity",
  relationships: "Relationships",
  nutrition: "Nutrition",
  sleep: "Sleep",
  household: "Household",
  financial: "Financial",
  custom: "Custom",
};

const statusDefinitions = {
  active: {
    label: "Active",
    className: "bg-emerald-500/10 text-emerald-500",
    icon: CirclePlay,
  },
  paused: {
    label: "Paused",
    className: "bg-amber-500/10 text-amber-500",
    icon: CirclePause,
  },
  archived: {
    label: "Archived",
    className: "bg-current/5 text-muted",
    icon: Archive,
  },
};

function getCategoryLabel(habit: Habit): string {
  if (habit.category === "custom") {
    return habit.customCategory || "Custom";
  }

  return categoryLabels[habit.category];
}

function getTrackingLabel(habit: Habit): string {
  switch (habit.tracking.type) {
    case "boolean":
      return "Completion";

    case "quantity":
      return "Quantity";

    case "duration":
      return "Duration";

    case "limit":
      return "Limit";
  }
}

function getTargetLabel(habit: Habit): string {
  const tracking = habit.tracking;

  const period =
    habit.recurrence.type === "weekly-total"
      ? "per week"
      : "per day";

  switch (tracking.type) {
    case "boolean":
      return "Complete once";

    case "quantity":
      return `${tracking.target} ${tracking.unit} ${period}`;

    case "duration":
      return `${tracking.target} minutes ${period}`;

    case "limit":
      return `Maximum ${tracking.target} ${tracking.unit} ${period}`;
  }
}

function getRecurrenceLabel(habit: Habit): string {
  const recurrence = habit.recurrence;

  switch (recurrence.type) {
    case "daily":
      return "Every day";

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
        recurrence.targetDays === 1 ? "day" : "days"
      } per week`;

    case "weekly-total":
      return "Cumulative weekly target";
  }
}

function formatDate(
  dateKey: string,
  locale: string
): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${dateKey}T12:00:00Z`));
}

interface HabitActionButtonProps {
  label: string;
  icon: typeof Pencil;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
}

function HabitActionButton({
  label,
  icon: Icon,
  disabled = false,
  danger = false,
  onClick,
}: HabitActionButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        danger
          ? "border-red-500/15 text-red-500 hover:bg-red-500/10"
          : "border-current/10 hover:bg-current/5"
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />

      {label}
    </button>
  );
}

export default function HabitManagementCard({
  habit,
  disabled = false,
  onEdit,
  onDuplicate,
  onPause,
  onResume,
  onArchive,
  onRestore,
  onDelete,
}: HabitManagementCardProps) {
  const { locale } = useRegionalClock();

  const palette = getScheduleColor(habit.color);

  const status = statusDefinitions[habit.status];

  const StatusIcon = status.icon;

  const hasActions = Boolean(
    (onEdit && habit.status !== "archived") ||
      onDuplicate ||
      (onPause && habit.status === "active") ||
      (onResume && habit.status === "paused") ||
      (onArchive && habit.status !== "archived") ||
      (onRestore && habit.status === "archived") ||
      onDelete
  );

  return (
    <article
      className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border bg-current/2.5"
      style={{
        borderColor: `${palette.hex}30`,
      }}
    >
      {/* Color accent */}

      <div
        className="h-1 shrink-0"
        style={{
          backgroundColor: palette.hex,
          opacity: habit.status === "archived" ? 0.4 : 0.85,
        }}
      />

      <div className="flex flex-1 flex-col gap-5 p-4 sm:p-5">
        {/* Habit identity */}

        <div className="flex items-start gap-3">
          <HabitVisual
            color={habit.color}
            icon={habit.icon}
            size="lg"
          />

          <div className="min-w-0 flex-1">
            <h3 className="wrap-break-word text-lg font-semibold leading-tight">
              {habit.name}
            </h3>

            <p className="mt-1 wrap-break-word text-xs text-muted">
              {getCategoryLabel(habit)}
            </p>
          </div>

          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${status.className}`}
          >
            <StatusIcon className="h-3.5 w-3.5" />

            {status.label}
          </span>
        </div>

        {/* Persisted revision status */}

        <HabitRevisionIndicator habit={habit} />

        {/* Description */}

        {habit.description && (
          <p className="wrap-break-word text-sm leading-relaxed text-muted">
            {habit.description}
          </p>
        )}

        {/* Tracking and recurrence */}

        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0 rounded-xl border border-current/5 bg-current/[0.035] p-3">
            <div className="flex items-center gap-2 text-xs text-muted">
              <Target className="h-4 w-4 shrink-0" />

              Tracking
            </div>

            <p className="mt-2 text-sm font-semibold">
              {getTrackingLabel(habit)}
            </p>

            <p className="mt-1 wrap-break-word text-xs leading-relaxed text-muted">
              {getTargetLabel(habit)}
            </p>
          </div>

          <div className="min-w-0 rounded-xl border border-current/5 bg-current/[0.035] p-3">
            <div className="flex items-center gap-2 text-xs text-muted">
              <CalendarDays className="h-4 w-4 shrink-0" />

              Recurrence
            </div>

            <p className="mt-2 wrap-break-word text-sm font-semibold">
              {getRecurrenceLabel(habit)}
            </p>

            {(habit.recurrence.type === "weekly-frequency" ||
              habit.recurrence.type === "weekly-total") && (
              <p className="mt-1 text-xs capitalize text-muted">
                Week starts {habit.recurrence.weekStartsOn}
              </p>
            )}
          </div>
        </div>

        {/* Date range */}

        <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-current/10 pt-4">
          <div>
            <p className="text-xs text-muted">
              Start date
            </p>

            <p className="mt-1 text-xs font-medium">
              {formatDate(habit.startDate, locale)}
            </p>
          </div>

          <div>
            <p className="text-xs text-muted">
              End date
            </p>

            <p className="mt-1 text-xs font-medium">
              {habit.endDate
                ? formatDate(habit.endDate, locale)
                : "Ongoing"}
            </p>
          </div>
        </div>

        {/* Management actions */}

        {hasActions && (
          <div className="flex flex-wrap items-center gap-2 border-t border-current/10 pt-4">
            {onEdit && habit.status !== "archived" && (
              <HabitActionButton
                label="Edit"
                icon={Pencil}
                disabled={disabled}
                onClick={() => onEdit(habit)}
              />
            )}

            {onDuplicate && (
              <HabitActionButton
                label="Duplicate"
                icon={Copy}
                disabled={disabled}
                onClick={() => onDuplicate(habit)}
              />
            )}

            {onPause && habit.status === "active" && (
              <HabitActionButton
                label="Pause"
                icon={CirclePause}
                disabled={disabled}
                onClick={() => onPause(habit)}
              />
            )}

            {onResume && habit.status === "paused" && (
              <HabitActionButton
                label="Resume"
                icon={CirclePlay}
                disabled={disabled}
                onClick={() => onResume(habit)}
              />
            )}

            {onArchive && habit.status !== "archived" && (
              <HabitActionButton
                label="Archive"
                icon={Archive}
                disabled={disabled}
                onClick={() => onArchive(habit)}
              />
            )}

            {onRestore && habit.status === "archived" && (
              <HabitActionButton
                label="Restore"
                icon={RotateCcw}
                disabled={disabled}
                onClick={() => onRestore(habit)}
              />
            )}

            {onDelete && (
              <HabitActionButton
                label="Delete"
                icon={Trash2}
                disabled={disabled}
                danger
                onClick={() => onDelete(habit)}
              />
            )}
          </div>
        )}
      </div>
    </article>
  );
}