"use client";

import { useState } from "react";

import {
  CalendarDays,
  ChevronDown,
  Clock3,
  ListTodo,
  Sparkles,
  Sun,
} from "lucide-react";

import type { LucideIcon } from "lucide-react";

import type {
  DailyActivityRecord,
  ResolvedScheduleActivity,
} from "@/types/schedule";

import type {
  UseDailyScheduleResult,
} from "@/features/schedule/hooks/useDailySchedule";

import {
  createDailyActivityRecords,
  isActivityFinished,
} from "@/features/schedule/utils/progress";

import {
  getScheduleEditingPolicy,
} from "@/features/schedule/utils/scheduleEditingPolicy";

import ScheduleActivityCard from "../activities/ScheduleActivityCard";

/* =========================================================
   Component types
========================================================= */

export type TimelineActivityAction =
  | "edit"
  | "remove"
  | "restore";

interface DailyTimelineProps {
  daily: UseDailyScheduleResult;

  onActivityAction?: (
    action: TimelineActivityAction,
    activity: ResolvedScheduleActivity
  ) => void;
}

type TimelineSectionId =
  | "all-day"
  | "fixed"
  | "flexible";

interface TimelineSectionDefinition {
  id: TimelineSectionId;

  title: string;

  description: string;

  icon: LucideIcon;
}

interface TimelineSectionProps {
  definition: TimelineSectionDefinition;

  records: DailyActivityRecord[];

  daily: UseDailyScheduleResult;

  collapsed: boolean;

  canEditStructure: boolean;

  canEditProgress: boolean;

  onToggle: () => void;

  onActivityAction?: (
    action: TimelineActivityAction,
    activity: ResolvedScheduleActivity
  ) => void;
}

/* =========================================================
   Timeline section definitions
========================================================= */

const TIMELINE_SECTIONS: readonly TimelineSectionDefinition[] = [
  {
    id: "all-day",

    title: "All-day activities",

    description:
      "Ongoing goals and responsibilities.",

    icon: Sun,
  },

  {
    id: "fixed",

    title: "Scheduled activities",

    description:
      "Your day, organized by time.",

    icon: Clock3,
  },

  {
    id: "flexible",

    title: "Flexible activities",

    description:
      "Complete these whenever it works for you.",

    icon: Sparkles,
  },
];

/* =========================================================
   Time formatting
========================================================= */

function formatTimelineTime(
  time?: string
): string {
  if (!time) {
    return "";
  }

  return time;
}

/* =========================================================
   Group activities by timing mode
========================================================= */

function groupTimelineActivities(
  records: readonly DailyActivityRecord[]
): Record<TimelineSectionId, DailyActivityRecord[]> {
  const groups: Record<
    TimelineSectionId,
    DailyActivityRecord[]
  > = {
    "all-day": [],

    fixed: [],

    flexible: [],
  };

  for (const record of records) {
    groups[record.activity.timing.mode].push(
      record
    );
  }

  return groups;
}

/* =========================================================
   Timeline time marker
========================================================= */

interface TimelineTimeMarkerProps {
  activity: ResolvedScheduleActivity;
}

function TimelineTimeMarker({
  activity,
}: TimelineTimeMarkerProps) {
  const { timing } = activity;

  if (timing.mode !== "fixed") {
    return null;
  }

  return (
    <div className="flex items-center gap-2 text-xs sm:flex-col sm:items-end sm:gap-1 sm:pt-4 sm:text-right">
      <span className="font-semibold tabular-nums text-foreground">
        {formatTimelineTime(
          timing.startTime
        )}
      </span>

      {timing.endTime && (
        <>
          <span
            aria-hidden="true"
            className="text-muted sm:hidden"
          >
            –
          </span>

          <span className="tabular-nums text-muted">
            {formatTimelineTime(
              timing.endTime
            )}
          </span>
        </>
      )}

      {timing.endsNextDay && (
        <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
          +1 day
        </span>
      )}
    </div>
  );
}

/* =========================================================
   Timeline activity
========================================================= */

interface TimelineActivityProps {
  item: DailyActivityRecord;

  daily: UseDailyScheduleResult;

  isLast: boolean;

  showTime: boolean;

  canEditStructure: boolean;

  canEditProgress: boolean;

  onActivityAction?: (
    action: TimelineActivityAction,
    activity: ResolvedScheduleActivity
  ) => void;
}

function TimelineActivity({
  item,
  daily,
  isLast,
  showTime,
  canEditStructure,
  canEditProgress,
  onActivityAction,
}: TimelineActivityProps) {
  const { activity, progress } = item;

  const finished = isActivityFinished(
    progress.status
  );

  const completed =
    progress.status === "completed";

  const markerClassName = completed
    ? "border-success bg-success"
    : finished
      ? "border-muted bg-surface"
      : progress.status === "in-progress"
        ? "border-primary bg-primary"
        : "border-border bg-surface";

  return (
    <li
      className={
        showTime
          ? "grid grid-cols-[1rem_minmax(0,1fr)] gap-x-3 sm:grid-cols-[4.5rem_1rem_minmax(0,1fr)] sm:gap-x-4"
          : "grid grid-cols-[1rem_minmax(0,1fr)] gap-x-3 sm:gap-x-4"
      }
    >
      {/* Desktop time marker */}

      {showTime && (
        <div className="hidden sm:block">
          <TimelineTimeMarker
            activity={activity}
          />
        </div>
      )}

      {/* Timeline connector */}

      <div
        aria-hidden="true"
        className="relative flex justify-center"
      >
        {!isLast && (
          <div className="absolute bottom-0 top-6 w-px bg-border" />
        )}

        <div
          className={`relative z-10 mt-5 size-3 rounded-full border-2 ${markerClassName}`}
        >
          {completed && (
            <span className="absolute inset-0.5 rounded-full bg-white" />
          )}
        </div>
      </div>

      {/* Activity content */}

      <div
        className={`min-w-0 ${
          isLast ? "" : "pb-4"
        }`}
      >
        {/* Mobile time marker */}

        {showTime && (
          <div className="mb-2 pt-1 sm:hidden">
            <TimelineTimeMarker
              activity={activity}
            />
          </div>
        )}

        <ScheduleActivityCard
          daily={daily}
          item={item}
          canEditStructure={
            canEditStructure
          }
          canEditProgress={
            canEditProgress
          }
          onActivityAction={
            onActivityAction
          }
        />
      </div>
    </li>
  );
}

/* =========================================================
   Timeline section
========================================================= */

function TimelineSection({
  definition,
  records,
  daily,
  collapsed,
  canEditStructure,
  canEditProgress,
  onToggle,
  onActivityAction,
}: TimelineSectionProps) {
  const Icon = definition.icon;

  const sectionId =
    `timeline-${daily.dateKey}-${definition.id}`;

  const completedCount =
    records.filter(
      ({ progress }) =>
        progress.status === "completed"
    ).length;

  const finishedCount =
    records.filter(
      ({ progress }) =>
        isActivityFinished(
          progress.status
        )
    ).length;

  const allFinished =
    records.length > 0 &&
    finishedCount === records.length;

  if (records.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby={`${sectionId}-heading`}
      className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm"
    >
      {/* Section header */}

      <button
        type="button"
        aria-expanded={!collapsed}
        aria-controls={`${sectionId}-content`}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-primary/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:p-5"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon
              size={21}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0">
            <h3
              id={`${sectionId}-heading`}
              className="text-sm font-semibold text-foreground sm:text-base"
            >
              {definition.title}
            </h3>

            <p className="mt-1 hidden text-xs leading-relaxed text-muted sm:block">
              {definition.description}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
              allFinished
                ? "bg-success/10 text-success"
                : "bg-primary/10 text-primary"
            }`}
            aria-label={`${completedCount} of ${records.length} activities completed`}
          >
            {completedCount}/{records.length}
          </span>

          <ChevronDown
            size={18}
            aria-hidden="true"
            className={`text-muted transition-transform duration-200 motion-reduce:transition-none ${
              collapsed
                ? ""
                : "rotate-180"
            }`}
          />
        </div>
      </button>

      {/* Section activities */}

      <div
        id={`${sectionId}-content`}
        hidden={collapsed}
        className="border-t border-border p-4 sm:p-5"
      >
        <ol className="m-0 list-none p-0">
          {records.map((item, index) => (
            <TimelineActivity
              key={
                item.activity.occurrenceId
              }
              item={item}
              daily={daily}
              isLast={
                index === records.length - 1
              }
              showTime={
                definition.id === "fixed"
              }
              canEditStructure={
                canEditStructure
              }
              canEditProgress={
                canEditProgress
              }
              onActivityAction={
                onActivityAction
              }
            />
          ))}
        </ol>
      </div>
    </section>
  );
}

/* =========================================================
   Daily timeline
========================================================= */

export default function DailyTimeline({
  daily,
  onActivityAction,
}: DailyTimelineProps) {
  const [
    collapsedSections,
    setCollapsedSections,
  ] = useState<
    Record<TimelineSectionId, boolean>
  >({
    "all-day": false,

    fixed: false,

    flexible: false,
  });

  const {
    schedule,
    record,
    override,
    isProjection,
    isFinalized,
    isFuture,
    isPast,
  } = daily;

  if (!schedule) {
    return null;
  }

  /* -------------------------------------------------------
     Resolve editing eligibility
  ------------------------------------------------------- */

  const policy = getScheduleEditingPolicy({
    dateKey: daily.dateKey,

    timezone: schedule.timezone,

    record,
  });

  const canEditStructure =
    policy.canEditStructure &&
    override?.mode !== "replace-template" &&
    typeof onActivityAction === "function";

  const canEditProgress =
    policy.canEditProgress &&
    !isFuture;

  /* -------------------------------------------------------
     Resolve activity records
  ------------------------------------------------------- */

  const activityRecords =
    record?.activities ??
    createDailyActivityRecords(schedule);

  const groupedActivities =
    groupTimelineActivities(
      activityRecords
    );

  const totalActivities =
    activityRecords.length;

  const finishedActivities =
    activityRecords.filter(
      ({ progress }) =>
        isActivityFinished(
          progress.status
        )
    ).length;

  const visibleSections =
    TIMELINE_SECTIONS.filter(
      (section) =>
        groupedActivities[section.id]
          .length > 0
    );

  const allSectionsCollapsed =
    visibleSections.length > 0 &&
    visibleSections.every(
      (section) =>
        collapsedSections[section.id]
    );

  /* -------------------------------------------------------
     Section visibility controls
  ------------------------------------------------------- */

  function toggleSection(
    sectionId: TimelineSectionId
  ): void {
    setCollapsedSections(
      (previous) => ({
        ...previous,

        [sectionId]:
          !previous[sectionId],
      })
    );
  }

  function toggleAllSections(): void {
    const shouldCollapse =
      !allSectionsCollapsed;

    setCollapsedSections({
      "all-day": shouldCollapse,

      fixed: shouldCollapse,

      flexible: shouldCollapse,
    });
  }

  /* -------------------------------------------------------
     Timeline description
  ------------------------------------------------------- */

  function getTimelineDescription(): string {
    if (isFinalized) {
      return "Your finalized activities and recorded accomplishments.";
    }

    if (isFuture) {
      return "A look at your planned activities for the day ahead.";
    }

    if (isPast && isProjection) {
      return "Review the planned activities for this historical day.";
    }

    if (isPast) {
      return "Review your activities and recorded progress.";
    }

    return "Take your day one intentional activity at a time.";
  }

  /* -------------------------------------------------------
     Empty timeline
  ------------------------------------------------------- */

  if (totalActivities === 0) {
    return (
      <section
        aria-label="Daily timeline"
        className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-surface px-6 py-12 text-center"
      >
        <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <CalendarDays
            size={26}
            strokeWidth={1.7}
            aria-hidden="true"
          />
        </div>

        <h2 className="mt-4 font-semibold text-foreground">
          No scheduled activities
        </h2>

        <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
          Activities will appear here when
          they are added to this day.
        </p>
      </section>
    );
  }

  /* -------------------------------------------------------
     Main timeline
  ------------------------------------------------------- */

  return (
    <div className="min-w-0 space-y-5">
      {/* Timeline heading */}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ListTodo
              size={22}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>

          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Your Daily Timeline
            </h2>

            <p className="mt-1 text-sm leading-relaxed text-muted">
              {getTimelineDescription()}
            </p>
          </div>
        </div>

        {visibleSections.length > 1 && (
          <button
            type="button"
            onClick={toggleAllSections}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 self-start rounded-xl border border-border bg-surface px-3 py-2 text-xs font-semibold text-muted transition-colors hover:border-primary/30 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:self-auto"
          >
            <ChevronDown
              size={15}
              aria-hidden="true"
              className={`transition-transform motion-reduce:transition-none ${
                allSectionsCollapsed
                  ? ""
                  : "rotate-180"
              }`}
            />

            {allSectionsCollapsed
              ? "Expand all"
              : "Collapse all"}
          </button>
        )}
      </div>

      {/* Timeline summary */}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold tabular-nums text-foreground">
            {totalActivities}
          </span>

          <span className="text-muted">
            {totalActivities === 1
              ? "activity"
              : "activities"}
          </span>

          <span
            aria-hidden="true"
            className="mx-1 text-border"
          >
            |
          </span>

          <span className="font-semibold tabular-nums text-primary">
            {finishedActivities}
          </span>

          <span className="text-muted">
            finished
          </span>
        </div>

        {isProjection && (
          <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
            Planned schedule
          </span>
        )}

        {isFinalized && (
          <span className="rounded-full bg-success/10 px-2.5 py-1 text-xs font-medium text-success">
            Finalized
          </span>
        )}
      </div>

      {/* Activity sections */}

      {visibleSections.map((definition) => (
        <TimelineSection
          key={definition.id}
          definition={definition}
          records={
            groupedActivities[
              definition.id
            ]
          }
          daily={daily}
          collapsed={
            collapsedSections[
              definition.id
            ]
          }
          canEditStructure={
            canEditStructure
          }
          canEditProgress={
            canEditProgress
          }
          onToggle={() =>
            toggleSection(
              definition.id
            )
          }
          onActivityAction={
            onActivityAction
          }
        />
      ))}
    </div>
  );
}