"use client";

import {
  AlertCircle,
  AlertTriangle,
  Archive,
  CalendarX,
  Clock,
  Database,
  FileWarning,
  Info,
  LayoutTemplate,
  ListChecks,
  ShieldCheck,
  ShieldX,
} from "lucide-react";

import type {
  LucideIcon,
} from "lucide-react";

import type {
  DateSpecificScheduleEditPreview,
} from "@/types/scheduleEditing";

import type {
  ScheduleReconciliationWarning,
  ScheduleReconciliationWarningCode,
} from "@/types/scheduleReconciliation";

/* =========================================================
   Component types
========================================================= */

interface ScheduleEditWarningsProps {
  preview: DateSpecificScheduleEditPreview;

  showEmptyState?: boolean;
}

type WarningSeverity =
  | "blocking"
  | "confirmation"
  | "preservation"
  | "information";

interface WarningDefinition {
  title: string;

  description: string;

  severity: WarningSeverity;

  icon: LucideIcon;
}

interface WarningSeverityAppearance {
  label: string;

  icon: LucideIcon;

  foreground: string;

  background: string;

  border: string;

  iconBackground: string;
}

/* =========================================================
   Warning definitions

   Warning codes originate from the reconciliation engine.
   These definitions provide presentation metadata only.
========================================================= */

const WARNING_DEFINITIONS: Record<
  ScheduleReconciliationWarningCode,
  WarningDefinition
> = {
  "in-progress-removal": {
    title: "Removing an activity in progress",

    description:
      "Review this removal carefully. Your existing progress will be preserved, but the activity will no longer appear in your active schedule.",

    severity: "confirmation",

    icon: Clock,
  },

  "recorded-progress-removal": {
    title: "Recorded activity progress",

    description:
      "This activity contains recorded progress. Its existing record will be retained in the removed activity history.",

    severity: "preservation",

    icon: Archive,
  },

  "template-replacement": {
    title: "Replacing the schedule template",

    description:
      "The selected template will change the planned routine for this day. Review the activity changes before continuing.",

    severity: "information",

    icon: LayoutTemplate,
  },

  "schedule-cleared": {
    title: "Clearing the schedule",

    description:
      "The active schedule for this day will be cleared. Review any affected activity records and progress preservation details.",

    severity: "information",

    icon: CalendarX,
  },

  "activity-limit": {
    title: "Activity limit reached",

    description:
      "Reduce the number of activities in the proposed schedule before generating another preview.",

    severity: "blocking",

    icon: ListChecks,
  },

  "history-limit": {
    title: "Preserved history limit reached",

    description:
      "The proposed change exceeds the supported limit for preserved activity history. Revise the proposed changes before continuing.",

    severity: "blocking",

    icon: Archive,
  },

  "document-size-limit": {
    title: "Schedule record size limit reached",

    description:
      "The proposed schedule record exceeds the supported document size. Reduce the scope or size of the proposed changes.",

    severity: "blocking",

    icon: Database,
  },
};

/* =========================================================
   Severity appearance
========================================================= */

const SEVERITY_APPEARANCE: Record<
  WarningSeverity,
  WarningSeverityAppearance
> = {
  blocking: {
    label: "Action required",

    icon: ShieldX,

    foreground: "text-danger",

    background: "bg-danger/5",

    border: "border-danger/20",

    iconBackground: "bg-danger/10",
  },

  confirmation: {
    label: "Confirmation required",

    icon: AlertTriangle,

    foreground: "text-warning",

    background: "bg-warning/5",

    border: "border-warning/20",

    iconBackground: "bg-warning/10",
  },

  preservation: {
    label: "Progress preservation",

    icon: ShieldCheck,

    foreground: "text-success",

    background: "bg-success/5",

    border: "border-success/20",

    iconBackground: "bg-success/10",
  },

  information: {
    label: "Schedule information",

    icon: Info,

    foreground: "text-info",

    background: "bg-info/5",

    border: "border-info/20",

    iconBackground: "bg-info/10",
  },
};

const SEVERITY_ORDER: WarningSeverity[] = [
  "blocking",
  "confirmation",
  "preservation",
  "information",
];

/* =========================================================
   Warning severity

   Blocking restrictions always take precedence.

   Explicit confirmation requirements supplied by the
   backend take precedence over informational styling.
========================================================= */

function getWarningSeverity(
  warning: ScheduleReconciliationWarning
): WarningSeverity {
  const definition =
    WARNING_DEFINITIONS[warning.code];

  if (definition.severity === "blocking") {
    return "blocking";
  }

  if (warning.requiresConfirmation) {
    return "confirmation";
  }

  return definition.severity;
}

/* =========================================================
   Activity lookup

   Removed activities may not exist in the proposed
   schedule, so both schedule versions and reconciliation
   changes are considered.
========================================================= */

function getWarningActivityTitle(
  preview: DateSpecificScheduleEditPreview,
  warning: ScheduleReconciliationWarning
): string | null {
  const occurrenceId =
    warning.occurrenceId;

  if (!occurrenceId) {
    return null;
  }

  const currentActivity =
    preview.currentSchedule.activities.find(
      (activity) =>
        activity.occurrenceId === occurrenceId
    );

  if (currentActivity) {
    return currentActivity.title;
  }

  const proposedActivity =
    preview.proposal.schedule.activities.find(
      (activity) =>
        activity.occurrenceId === occurrenceId
    );

  if (proposedActivity) {
    return proposedActivity.title;
  }

  const reconciliationChange =
    preview.reconciliation?.changes.find(
      (change) =>
        change.occurrenceId === occurrenceId
    );

  return (
    reconciliationChange?.previous?.activity.title ??
    reconciliationChange?.next?.title ??
    null
  );
}

/* =========================================================
   Warning summary
========================================================= */

interface WarningSummaryProps {
  total: number;

  blocking: number;

  confirmation: number;

  preservation: number;

  information: number;
}

function WarningSummary({
  total,
  blocking,
  confirmation,
  preservation,
  information,
}: WarningSummaryProps) {
  const summaryItems: {
    severity: WarningSeverity;

    count: number;

    label: string;
  }[] = [
    {
      severity: "blocking",

      count: blocking,

      label: "Blocking",
    },
    {
      severity: "confirmation",

      count: confirmation,

      label: "Confirmation",
    },
    {
      severity: "preservation",

      count: preservation,

      label: "Preservation",
    },
    {
      severity: "information",

      count: information,

      label: "Information",
    },
  ];

  return (
    <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <FileWarning
            size={20}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0">
          <h3 className="font-semibold text-foreground">
            Review important notices
          </h3>

          <p className="mt-1 text-sm leading-relaxed text-muted">
            This preview contains {total}{" "}
            {total === 1 ? "notice" : "notices"}{" "}
            about your proposed schedule changes.
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {summaryItems
          .filter((item) => item.count > 0)
          .map((item) => {
            const appearance =
              SEVERITY_APPEARANCE[
                item.severity
              ];

            const Icon =
              appearance.icon;

            return (
              <span
                key={item.severity}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium ${appearance.background} ${appearance.foreground} ${appearance.border}`}
              >
                <Icon
                  size={13}
                  aria-hidden="true"
                />

                {item.count} {item.label}
              </span>
            );
          })}
      </div>
    </div>
  );
}

/* =========================================================
   Blocking restriction summary
========================================================= */

function BlockingRestrictionSummary({
  count,
}: {
  count: number;
}) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-2xl border border-danger/20 bg-danger/5 p-4 sm:p-5"
    >
      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger">
        <ShieldX
          size={21}
          aria-hidden="true"
        />
      </div>

      <div className="min-w-0">
        <h3 className="font-semibold text-danger">
          These changes cannot be applied
        </h3>

        <p className="mt-2 text-sm leading-relaxed text-muted">
          {count === 1
            ? "A blocking restriction was detected."
            : `${count} blocking restrictions were detected.`}{" "}
          Revise the proposed schedule changes
          and generate a new preview before
          attempting to continue.
        </p>

        <p className="mt-3 text-xs font-medium leading-relaxed text-danger">
          Confirming activity removals will not
          resolve these restrictions.
        </p>
      </div>
    </div>
  );
}

/* =========================================================
   Individual warning card
========================================================= */

interface WarningCardProps {
  warning: ScheduleReconciliationWarning;

  preview: DateSpecificScheduleEditPreview;
}

function WarningCard({
  warning,
  preview,
}: WarningCardProps) {
  const definition =
    WARNING_DEFINITIONS[warning.code];

  const severity =
    getWarningSeverity(warning);

  const appearance =
    SEVERITY_APPEARANCE[severity];

  const Icon =
    definition.icon;

  const activityTitle =
    getWarningActivityTitle(
      preview,
      warning
    );

  return (
    <article
      className={`min-w-0 rounded-2xl border p-4 ${appearance.background} ${appearance.border}`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${appearance.iconBackground} ${appearance.foreground}`}
        >
          <Icon
            size={20}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 flex-1">
          <p
            className={`text-[11px] font-semibold uppercase tracking-wider ${appearance.foreground}`}
          >
            {appearance.label}
          </p>

          <h4 className="mt-1 break-words text-sm font-semibold text-foreground">
            {definition.title}
          </h4>

          {activityTitle && (
            <div className="mt-3 rounded-lg border border-border bg-surface px-3 py-2">
              <p className="text-[11px] font-medium text-muted">
                Affected activity
              </p>

              <p className="mt-1 break-words text-sm font-semibold text-foreground">
                {activityTitle}
              </p>
            </div>
          )}

          <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
            {warning.message}
          </p>

          {warning.message.trim() !==
            definition.description.trim() && (
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {definition.description}
            </p>
          )}

          {warning.requiresConfirmation &&
            severity !== "blocking" && (
              <div className="mt-3 flex items-start gap-2 rounded-lg bg-surface p-3 text-xs leading-relaxed text-warning">
                <AlertCircle
                  size={15}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />

                <span>
                  Explicit confirmation is
                  required before applying
                  this change.
                </span>
              </div>
            )}
        </div>
      </div>
    </article>
  );
}

/* =========================================================
   Warning group
========================================================= */

interface WarningGroupProps {
  severity: WarningSeverity;

  warnings: readonly ScheduleReconciliationWarning[];

  preview: DateSpecificScheduleEditPreview;
}

function WarningGroup({
  severity,
  warnings,
  preview,
}: WarningGroupProps) {
  if (warnings.length === 0) {
    return null;
  }

  const appearance =
    SEVERITY_APPEARANCE[severity];

  const Icon =
    appearance.icon;

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <Icon
          size={17}
          className={appearance.foreground}
          aria-hidden="true"
        />

        <h3 className="text-sm font-semibold text-foreground">
          {appearance.label}
        </h3>

        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${appearance.background} ${appearance.foreground}`}
        >
          {warnings.length}
        </span>
      </div>

      {warnings.map((warning, index) => (
        <WarningCard
          key={JSON.stringify([
            warning.code,
            warning.occurrenceId ?? null,
            index,
          ])}
          warning={warning}
          preview={preview}
        />
      ))}
    </section>
  );
}

/* =========================================================
   No warnings state
========================================================= */

function NoWarningsState() {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-success/20 bg-success/5 p-4">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success/10 text-success">
        <ShieldCheck
          size={21}
          aria-hidden="true"
        />
      </div>

      <div>
        <h3 className="text-sm font-semibold text-foreground">
          No reconciliation warnings
        </h3>

        <p className="mt-1 text-sm leading-relaxed text-muted">
          The current preview did not identify
          any reconciliation warnings.
        </p>

        <p className="mt-2 text-xs leading-relaxed text-muted">
          Application remains subject to
          preview validity and the current
          schedule editing policy.
        </p>
      </div>
    </div>
  );
}

/* =========================================================
   Public warnings component
========================================================= */

export default function ScheduleEditWarnings({
  preview,

  showEmptyState = true,
}: ScheduleEditWarningsProps) {
  const warnings =
    preview.warnings;

  if (warnings.length === 0) {
    return showEmptyState
      ? <NoWarningsState />
      : null;
  }

  const groupedWarnings: Record<
    WarningSeverity,
    ScheduleReconciliationWarning[]
  > = {
    blocking: [],

    confirmation: [],

    preservation: [],

    information: [],
  };

  for (const warning of warnings) {
    const severity =
      getWarningSeverity(warning);

    groupedWarnings[severity].push(
      warning
    );
  }

  const blockingCount =
    groupedWarnings.blocking.length;

  return (
    <div
      aria-label="Schedule reconciliation warnings"
      className="min-w-0 space-y-5"
    >
      <WarningSummary
        total={warnings.length}
        blocking={blockingCount}
        confirmation={
          groupedWarnings.confirmation.length
        }
        preservation={
          groupedWarnings.preservation.length
        }
        information={
          groupedWarnings.information.length
        }
      />

      {blockingCount > 0 && (
        <BlockingRestrictionSummary
          count={blockingCount}
        />
      )}

      {SEVERITY_ORDER.map((severity) => (
        <WarningGroup
          key={severity}
          severity={severity}
          warnings={
            groupedWarnings[severity]
          }
          preview={preview}
        />
      ))}

      {groupedWarnings.confirmation.length > 0 &&
        blockingCount === 0 && (
          <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-secondary p-4">
            <Info
              size={17}
              className="mt-0.5 shrink-0 text-muted"
              aria-hidden="true"
            />

            <p className="text-xs leading-relaxed text-muted">
              Reviewing these notices does not
              automatically confirm activity
              removals. Use the separate
              confirmation controls before
              applying your changes.
            </p>
          </div>
        )}
    </div>
  );
}