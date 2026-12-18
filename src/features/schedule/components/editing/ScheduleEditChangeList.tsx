"use client";

import {
  useId,
  useState,
} from "react";

import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Equal,
  History,
  ListChecks,
  Minus,
  Pencil,
  Plus,
  ShieldCheck,
} from "lucide-react";

import type {
  LucideIcon,
} from "lucide-react";

import type {
  ResolvedScheduleActivity,
} from "@/types/schedule";

import type {
  DateSpecificScheduleEditPreview,
  ScheduleEditChange,
} from "@/types/scheduleEditing";

import type {
  ScheduleReconciliationChange,
} from "@/types/scheduleReconciliation";

import {
  ACTIVITY_ICONS,
  getActivityColorAppearance,
  getActivityCategoryLabel,
} from "@/features/schedule/utils/activityAppearance";

import {
  formatScheduleDuration,
} from "@/features/schedule/utils/statistics";

import ActivityStatusBadge from "../activities/ActivityStatusBadge";

/* =========================================================
   Component types
========================================================= */

interface ScheduleEditChangeListProps {
  preview: DateSpecificScheduleEditPreview;
}

type ChangeType = ScheduleEditChange["type"];

interface ChangeAppearance {
  label: string;

  singularLabel: string;

  description: string;

  icon: LucideIcon;

  foreground: string;

  background: string;

  border: string;
}

interface ActivityFieldChange {
  label: string;

  previous: string;

  next: string;
}

/* =========================================================
   Change appearance
========================================================= */

const CHANGE_APPEARANCE: Record<
  ChangeType,
  ChangeAppearance
> = {
  added: {
    label: "Added activities",

    singularLabel: "Added",

    description:
      "New activities that will become part of your schedule.",

    icon: Plus,

    foreground: "text-success",

    background: "bg-success/5",

    border: "border-success/20",
  },

  updated: {
    label: "Updated activities",

    singularLabel: "Updated",

    description:
      "Existing activities with modified details or timing.",

    icon: Pencil,

    foreground: "text-info",

    background: "bg-info/5",

    border: "border-info/20",
  },

  removed: {
    label: "Removed activities",

    singularLabel: "Removed",

    description:
      "Activities that will no longer appear in your active schedule.",

    icon: Minus,

    foreground: "text-danger",

    background: "bg-danger/5",

    border: "border-danger/20",
  },

  restored: {
    label: "Restored activities",

    singularLabel: "Restored",

    description:
      "Previously removed activities returning to your schedule.",

    icon: History,

    foreground: "text-primary",

    background: "bg-primary/5",

    border: "border-primary/20",
  },

  unchanged: {
    label: "Unchanged activities",

    singularLabel: "Unchanged",

    description:
      "Activities that will remain as they are.",

    icon: Equal,

    foreground: "text-muted",

    background: "bg-surface-secondary",

    border: "border-border",
  },
};

const CHANGE_ORDER: ChangeType[] = [
  "added",
  "updated",
  "removed",
  "restored",
  "unchanged",
];

/* =========================================================
   Activity formatting
========================================================= */

function getTimingLabel(
  activity: ResolvedScheduleActivity
): string {
  const { timing } = activity;

  switch (timing.mode) {
    case "all-day":
      return "All day";

    case "flexible":
      return timing.durationMinutes !== undefined
        ? `Flexible · ${formatScheduleDuration(
            timing.durationMinutes
          )}`
        : "Flexible";

    case "fixed": {
      const start =
        timing.startTime ?? "Not specified";

      const end =
        timing.endTime ?? "Not specified";

      return `${start} – ${end}${
        timing.endsNextDay
          ? " (+1 day)"
          : ""
      }`;
    }
  }
}

function formatText(
  value?: string
): string {
  return value?.trim() || "Not specified";
}

function formatPriority(
  value: string
): string {
  return (
    value.charAt(0).toUpperCase() +
    value.slice(1)
  );
}

function formatRequirement(
  optional: boolean
): string {
  return optional
    ? "Optional"
    : "Required";
}

function formatDuration(
  minutes?: number
): string {
  return minutes === undefined
    ? "Not specified"
    : formatScheduleDuration(minutes);
}

/* =========================================================
   Before-and-after field comparison

   Structural change classification comes from the
   preview. These comparisons are for presentation only.
========================================================= */

function getActivityFieldChanges(
  previous: ResolvedScheduleActivity,
  next: ResolvedScheduleActivity
): ActivityFieldChange[] {
  const changes: ActivityFieldChange[] = [];

  function compare(
    label: string,
    previousValue: string,
    nextValue: string
  ): void {
    if (previousValue !== nextValue) {
      changes.push({
        label,

        previous: previousValue,

        next: nextValue,
      });
    }
  }

  compare(
    "Title",
    previous.title,
    next.title
  );

  compare(
    "Description",
    formatText(previous.description),
    formatText(next.description)
  );

  compare(
    "Category",
    getActivityCategoryLabel(
      previous.category
    ),
    getActivityCategoryLabel(
      next.category
    )
  );

  compare(
    "Timing",
    getTimingLabel(previous),
    getTimingLabel(next)
  );

  compare(
    "Planned duration",
    formatDuration(
      previous.timing.durationMinutes
    ),
    formatDuration(
      next.timing.durationMinutes
    )
  );

  compare(
    "Priority",
    formatPriority(previous.priority),
    formatPriority(next.priority)
  );

  compare(
    "Requirement",
    formatRequirement(previous.optional),
    formatRequirement(next.optional)
  );

  compare(
    "Color",
    formatPriority(previous.color),
    formatPriority(next.color)
  );

  compare(
    "Icon",
    previous.icon.replace(/-/g, " "),
    next.icon.replace(/-/g, " ")
  );

  compare(
    "Instructions",
    formatText(previous.notes),
    formatText(next.notes)
  );

  compare(
    "Schedule order",
    String(previous.sortOrder),
    String(next.sortOrder)
  );

  compare(
    "Linked feature",
    previous.link
      ? JSON.stringify(previous.link)
      : "None",
    next.link
      ? JSON.stringify(next.link)
      : "None"
  );

  compare(
    "Reminder",
    previous.reminder
      ? previous.reminder.enabled
        ? `${previous.reminder.minutesBefore} minutes before`
        : "Disabled"
      : "None",
    next.reminder
      ? next.reminder.enabled
        ? `${next.reminder.minutesBefore} minutes before`
        : "Disabled"
      : "None"
  );

  return changes;
}

/* =========================================================
   Summary metric
========================================================= */

interface SummaryMetricProps {
  label: string;

  previous: number;

  next: number;

  icon: LucideIcon;

  formatter?: (value: number) => string;
}

function SummaryMetric({
  label,
  previous,
  next,
  icon: Icon,
  formatter = String,
}: SummaryMetricProps) {
  const difference =
    next - previous;

  const DifferenceIcon =
    difference > 0
      ? ArrowUp
      : difference < 0
        ? ArrowDown
        : Equal;

  return (
    <div className="min-w-0 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex items-center gap-2 text-sm text-muted">
        <Icon
          size={17}
          aria-hidden="true"
        />

        {label}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="text-lg font-medium text-muted">
          {formatter(previous)}
        </span>

        <ArrowRight
          size={17}
          className="shrink-0 text-muted"
          aria-hidden="true"
        />

        <span className="text-2xl font-semibold tracking-tight text-foreground">
          {formatter(next)}
        </span>
      </div>

      <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-surface-secondary px-2.5 py-1 text-xs font-medium text-muted">
        <DifferenceIcon
          size={13}
          aria-hidden="true"
        />

        {difference === 0
          ? "No change"
          : `${
              difference > 0 ? "+" : "−"
            }${formatter(
              Math.abs(difference)
            )}`}
      </div>
    </div>
  );
}

/* =========================================================
   Change summary
========================================================= */

function ChangeSummary({
  preview,
}: ScheduleEditChangeListProps) {
  const { statistics } = preview;

  return (
    <section
      aria-label="Schedule change summary"
      className="space-y-4"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SummaryMetric
          label="Total activities"
          previous={
            statistics.previousActivityCount
          }
          next={
            statistics.proposedActivityCount
          }
          icon={ListChecks}
        />

        <SummaryMetric
          label="Planned duration"
          previous={
            statistics.previousPlannedMinutes
          }
          next={
            statistics.proposedPlannedMinutes
          }
          icon={Clock}
          formatter={formatScheduleDuration}
        />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {CHANGE_ORDER.map((type) => {
          const appearance =
            CHANGE_APPEARANCE[type];

          const Icon =
            appearance.icon;

          return (
            <div
              key={type}
              className={`rounded-xl border p-3 ${appearance.background} ${appearance.border}`}
            >
              <div
                className={`flex items-center gap-1.5 text-xs font-medium ${appearance.foreground}`}
              >
                <Icon
                  size={14}
                  aria-hidden="true"
                />

                {appearance.singularLabel}
              </div>

              <p className="mt-2 text-xl font-semibold text-foreground">
                {statistics[type]}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* =========================================================
   Progress preservation summary
========================================================= */

function ProgressPreservationSummary({
  preview,
}: ScheduleEditChangeListProps) {
  const reconciliation =
    preview.reconciliation;

  if (!reconciliation) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-4">
        <ShieldCheck
          size={21}
          className="mt-0.5 shrink-0 text-primary"
          aria-hidden="true"
        />

        <div>
          <p className="text-sm font-semibold text-foreground">
            No daily record to reconcile
          </p>

          <p className="mt-1 text-sm leading-relaxed text-muted">
            This day does not currently have an
            initialized daily record. The proposed
            changes will update its planned schedule.
          </p>
        </div>
      </div>
    );
  }

  const {
    preservedProgress,
    preserved,
    restored,
    confirmationRequired,
  } = reconciliation.statistics;

  return (
    <section
      aria-label="Progress preservation summary"
      className="rounded-2xl border border-success/20 bg-success/5 p-4 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success/10 text-success">
          <ShieldCheck
            size={21}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0">
          <h3 className="font-semibold text-foreground">
            Protecting your progress
          </h3>

          <p className="mt-1 text-sm leading-relaxed text-muted">
            The reconciliation preview describes
            how existing progress will be retained
            or preserved when these changes are
            applied.
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          {
            label: "Progress retained",
            value: preservedProgress,
          },
          {
            label: "Preserved removals",
            value: preserved,
          },
          {
            label: "Restored records",
            value: restored,
          },
          {
            label: "Confirmations needed",
            value: confirmationRequired,
          },
        ].map((statistic) => (
          <div
            key={statistic.label}
            className="rounded-xl border border-border bg-surface p-3"
          >
            <p className="text-xs leading-relaxed text-muted">
              {statistic.label}
            </p>

            <p className="mt-1 text-xl font-semibold text-foreground">
              {statistic.value}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* =========================================================
   Individual field comparison
========================================================= */

function FieldComparison({
  change,
}: {
  change: ActivityFieldChange;
}) {
  return (
    <div className="rounded-xl border border-border bg-background p-3">
      <p className="mb-2 text-xs font-semibold text-muted">
        {change.label}
      </p>

      <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center">
        <div className="min-w-0 rounded-lg bg-danger/5 p-2.5">
          <p className="text-[10px] font-medium uppercase tracking-wider text-danger">
            Before
          </p>

          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">
            {change.previous}
          </p>
        </div>

        <ArrowRight
          size={15}
          className="mx-auto rotate-90 text-muted sm:rotate-0"
          aria-hidden="true"
        />

        <div className="min-w-0 rounded-lg bg-success/5 p-2.5">
          <p className="text-[10px] font-medium uppercase tracking-wider text-success">
            After
          </p>

          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">
            {change.next}
          </p>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   Activity reconciliation information
========================================================= */

function ActivityReconciliationDetails({
  reconciliation,
}: {
  reconciliation: ScheduleReconciliationChange;
}) {
  const previousProgress =
    reconciliation.previous?.progress;

  if (
    !previousProgress &&
    !reconciliation.preservesProgress &&
    !reconciliation.requiresConfirmation
  ) {
    return null;
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-3">
      {previousProgress && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted">
            Existing activity status
          </span>

          <ActivityStatusBadge
            status={previousProgress.status}
          />
        </div>
      )}

      {reconciliation.preservesProgress && (
        <div className="flex items-start gap-2 text-xs leading-relaxed text-success">
          <ShieldCheck
            size={16}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />

          <span>
            {reconciliation.type === "preserved"
              ? "Existing progress will be preserved in the removed activity history."
              : reconciliation.type === "restored"
                ? "Previously recorded progress will be restored with this activity."
                : "Existing activity progress will be retained."}
          </span>
        </div>
      )}

      {reconciliation.requiresConfirmation && (
        <div className="flex items-start gap-2 text-xs leading-relaxed text-warning">
          <History
            size={16}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />

          <span>
            This activity requires explicit
            removal confirmation before the
            proposed edit can be applied.
          </span>
        </div>
      )}
    </div>
  );
}

/* =========================================================
   Individual activity change
========================================================= */

interface ActivityChangeCardProps {
  change: ScheduleEditChange;

  reconciliation?: ScheduleReconciliationChange;
}

function ActivityChangeCard({
  change,
  reconciliation,
}: ActivityChangeCardProps) {
  const id = useId();

  const [expanded, setExpanded] =
    useState(false);

  const activity =
    change.next ?? change.previous;

  if (!activity) {
    return null;
  }

  const appearance =
    CHANGE_APPEARANCE[change.type];

  const activityAppearance =
    getActivityColorAppearance(
      activity.color
    );

  const ActivityIcon =
    (ACTIVITY_ICONS[activity.icon] ?? ACTIVITY_ICONS.activity).icon;

  const ChangeIcon =
    appearance.icon;

  const fieldChanges =
    change.type === "updated" &&
    change.previous &&
    change.next
      ? getActivityFieldChanges(
          change.previous,
          change.next
        )
      : [];

  const hasDetails =
    fieldChanges.length > 0 ||
    Boolean(activity.description) ||
    Boolean(activity.notes) ||
    Boolean(reconciliation);

  return (
    <article className="min-w-0 rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-start gap-3">
        <div
          style={activityAppearance.style}
          className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${activityAppearance.background} ${activityAppearance.foreground}`}
        >
          <ActivityIcon
            size={21}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">
            {getActivityCategoryLabel(
              activity.category
            )}
          </p>

          <h4 className="mt-1 break-words font-semibold text-foreground">
            {activity.title}
          </h4>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Clock
                size={13}
                aria-hidden="true"
              />

              {getTimingLabel(activity)}
            </span>

            <span>
              {formatRequirement(
                activity.optional
              )}
            </span>
          </div>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-medium ${appearance.background} ${appearance.foreground}`}
        >
          <ChangeIcon
            size={13}
            aria-hidden="true"
          />

          {appearance.singularLabel}
        </span>
      </div>

      {/* Immediate progress preservation indicators */}

      {reconciliation?.preservesProgress && (
        <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-xs font-medium text-success">
          <ShieldCheck
            size={13}
            aria-hidden="true"
          />

          Progress preserved
        </div>
      )}

      {reconciliation?.requiresConfirmation && (
        <p className="mt-3 text-xs font-medium text-warning">
          Removal confirmation required
        </p>
      )}

      {/* Expandable change details */}

      {hasDetails && (
        <div className="mt-4 border-t border-border pt-3">
          <button
            type="button"
            onClick={() =>
              setExpanded(
                (previous) => !previous
              )
            }
            aria-expanded={expanded}
            aria-controls={`${id}-details`}
            className="inline-flex items-center gap-2 text-xs font-medium text-primary hover:underline"
          >
            {expanded ? (
              <>
                Hide details

                <ChevronUp
                  size={15}
                  aria-hidden="true"
                />
              </>
            ) : (
              <>
                {fieldChanges.length > 0
                  ? `View ${fieldChanges.length} ${
                      fieldChanges.length === 1
                        ? "change"
                        : "changes"
                    }`
                  : "View details"}

                <ChevronDown
                  size={15}
                  aria-hidden="true"
                />
              </>
            )}
          </button>

          <div
            id={`${id}-details`}
            hidden={!expanded}
          >
            {expanded && (
              <div className="mt-4 space-y-3">
                {fieldChanges.map(
                  (fieldChange) => (
                    <FieldComparison
                      key={fieldChange.label}
                      change={fieldChange}
                    />
                  )
                )}

                {fieldChanges.length === 0 &&
                  activity.description && (
                    <div className="rounded-xl bg-background p-3">
                      <p className="text-xs font-semibold text-muted">
                        Description
                      </p>

                      <p className="mt-2 whitespace-pre-wrap break-words text-sm text-foreground">
                        {activity.description}
                      </p>
                    </div>
                  )}

                {fieldChanges.length === 0 &&
                  activity.notes && (
                    <div className="rounded-xl bg-background p-3">
                      <p className="text-xs font-semibold text-muted">
                        Activity instructions
                      </p>

                      <p className="mt-2 whitespace-pre-wrap break-words text-sm text-foreground">
                        {activity.notes}
                      </p>
                    </div>
                  )}

                {reconciliation && (
                  <ActivityReconciliationDetails
                    reconciliation={
                      reconciliation
                    }
                  />
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

/* =========================================================
   Grouped activity changes
========================================================= */

interface ChangeGroupProps {
  type: ChangeType;

  changes: readonly ScheduleEditChange[];

  reconciliationByOccurrence: ReadonlyMap<
    string,
    ScheduleReconciliationChange
  >;
}

function ChangeGroup({
  type,
  changes,
  reconciliationByOccurrence,
}: ChangeGroupProps) {
  const id = useId();

  const [expanded, setExpanded] =
    useState(type !== "unchanged");

  if (changes.length === 0) {
    return null;
  }

  const appearance =
    CHANGE_APPEARANCE[type];

  const Icon =
    appearance.icon;

  return (
    <section className="overflow-hidden rounded-2xl border border-border">
      <h3>
        <button
          type="button"
          onClick={() =>
            setExpanded(
              (previous) => !previous
            )
          }
          aria-expanded={expanded}
          aria-controls={`${id}-activities`}
          className={`flex w-full items-center gap-3 p-4 text-left transition-colors hover:opacity-90 sm:p-5 ${appearance.background}`}
        >
          <div
            className={`flex size-10 shrink-0 items-center justify-center rounded-xl border ${appearance.border} ${appearance.foreground}`}
          >
            <Icon
              size={19}
              aria-hidden="true"
            />
          </div>

          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-foreground">
              {appearance.label}
            </span>

            <span className="mt-1 block text-xs font-normal leading-relaxed text-muted">
              {appearance.description}
            </span>
          </span>

          <span
            className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${appearance.border} ${appearance.foreground}`}
          >
            {changes.length}
          </span>

          {expanded ? (
            <ChevronUp
              size={17}
              className="shrink-0 text-muted"
              aria-hidden="true"
            />
          ) : (
            <ChevronDown
              size={17}
              className="shrink-0 text-muted"
              aria-hidden="true"
            />
          )}
        </button>
      </h3>

      <div
        id={`${id}-activities`}
        hidden={!expanded}
      >
        {expanded && (
          <div className="space-y-3 border-t border-border bg-background p-3 sm:p-4">
            {changes.map((change) => (
              <ActivityChangeCard
                key={change.occurrenceId}
                change={change}
                reconciliation={
                  reconciliationByOccurrence.get(
                    change.occurrenceId
                  )
                }
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/* =========================================================
   No structural changes
========================================================= */

function NoChangesState() {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-surface px-6 py-10 text-center">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <CheckCircle2
          size={27}
          aria-hidden="true"
        />
      </div>

      <h3 className="mt-4 font-semibold text-foreground">
        Your schedule is already up to date
      </h3>

      <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
        This proposal does not introduce any
        changes that need to be applied.
      </p>
    </div>
  );
}

/* =========================================================
   Public change list
========================================================= */

export default function ScheduleEditChangeList({
  preview,
}: ScheduleEditChangeListProps) {
  return (
    <ScheduleEditChangeListContent
      key={preview.previewId}
      preview={preview}
    />
  );
}

/* =========================================================
   Change list content
========================================================= */

function ScheduleEditChangeListContent({
  preview,
}: ScheduleEditChangeListProps) {
  const reconciliationByOccurrence =
    new Map<
      string,
      ScheduleReconciliationChange
    >();

  for (
    const change of
      preview.reconciliation?.changes ?? []
  ) {
    reconciliationByOccurrence.set(
      change.occurrenceId,
      change
    );
  }

  const groupedChanges: Record<
    ChangeType,
    ScheduleEditChange[]
  > = {
    added: [],

    updated: [],

    removed: [],

    restored: [],

    unchanged: [],
  };

  for (const change of preview.changes) {
    groupedChanges[change.type].push(
      change
    );
  }

  const hasActivityChanges =
    preview.changes.some(
      (change) =>
        change.type !== "unchanged"
    );

  return (
    <div className="min-w-0 space-y-6">
      {/* Summary */}

      <ChangeSummary preview={preview} />

      {!preview.hasChanges ? (
        <NoChangesState />
      ) : (
        <>
          {/* Progress preservation */}

          <ProgressPreservationSummary
            preview={preview}
          />

          {/* Schedule-level changes */}

          {!hasActivityChanges && (
            <div className="rounded-xl border border-info/20 bg-info/5 p-4">
              <p className="text-sm font-semibold text-foreground">
                Schedule-level changes
              </p>

              <p className="mt-1 text-sm leading-relaxed text-muted">
                This proposal changes the schedule
                configuration without adding,
                removing, or modifying individual
                activities.
              </p>
            </div>
          )}

          {/* Grouped activity changes */}

          <div className="space-y-3">
            <div>
              <h3 className="font-semibold text-foreground">
                Activity changes
              </h3>

              <p className="mt-1 text-sm leading-relaxed text-muted">
                Review the proposed changes to
                individual activities.
              </p>
            </div>

            {CHANGE_ORDER.map((type) => (
              <ChangeGroup
                key={type}
                type={type}
                changes={
                  groupedChanges[type]
                }
                reconciliationByOccurrence={
                  reconciliationByOccurrence
                }
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}