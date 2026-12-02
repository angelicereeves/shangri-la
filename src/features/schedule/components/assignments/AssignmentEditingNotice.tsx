"use client";

import {
  CalendarClock,
  CalendarDays,
  GitBranch,
  ShieldCheck,
  ArrowDown,
  Info,
} from "lucide-react";

import {
  scheduleDateKeySchema,
} from "@/lib/validation/schedule";

import {
  addCalendarDays,
} from "@/features/schedule/utils/recurrence";

import type {
  DateKey,
} from "@/types/common";

import type {
  ScheduleAssignment,
  ScheduleTemplate,
} from "@/types/schedule";

import type {
  ScheduleAssignmentEditingPolicy,
} from "@/types/scheduleAssignmentEditing";

/* =========================================================
   Component props
========================================================= */

interface Props {
  assignment: ScheduleAssignment;

  policy: ScheduleAssignmentEditingPolicy;

  effectiveDate: DateKey;

  templates: readonly ScheduleTemplate[];

  replacementTemplateId: string;

  referenceDateChanged?: boolean;
}

/* =========================================================
   Format a calendar date

   Calendar dates are formatted in UTC to prevent
   timezone conversion from shifting the selected day.
========================================================= */

function formatDate(
  dateKey: DateKey
): string {
  const validation =
    scheduleDateKeySchema.safeParse(
      dateKey
    );

  if (!validation.success) {
    return "Not selected";
  }

  const date = new Date(
    `${validation.data}T12:00:00Z`
  );

  return new Intl.DateTimeFormat(
    "en-US",
    {
      month: "short",

      day: "numeric",

      year: "numeric",

      timeZone: "UTC",
    }
  ).format(date);
}

/* =========================================================
   Assignment editing notice
========================================================= */

export default function AssignmentEditingNotice({
  assignment,
  policy,
  effectiveDate,
  templates,
  replacementTemplateId,
  referenceDateChanged = false,
}: Props) {
  const originalTemplate =
    templates.find(
      (template) =>
        template.id ===
        assignment.templateId
    );

  const replacementTemplate =
    templates.find(
      (template) =>
        template.id ===
        replacementTemplateId
    );

  const originalName =
    originalTemplate?.name ??
    "Original routine";

  const replacementName =
    replacementTemplate?.name ??
    "Replacement routine";

  const effectiveDateValidation =
    scheduleDateKeySchema.safeParse(
      effectiveDate
    );

  const validEffectiveDate =
    effectiveDateValidation.success &&
    effectiveDate >=
      policy.minimumEffectiveDate &&
    (
      !policy.maximumEffectiveDate ||
      effectiveDate <=
        policy.maximumEffectiveDate
    );

  const previousEndDate =
    policy.mode === "split" &&
    validEffectiveDate
      ? addCalendarDays(
          effectiveDate,
          -1
        )
      : null;

  /* =======================================================
     Date rollover protection
  ======================================================= */

  if (referenceDateChanged) {
    return (
      <section
        role="alert"
        className="flex gap-3 rounded-2xl border border-warning/30 bg-warning/10 p-5"
      >
        <CalendarClock
          size={22}
          className="mt-0.5 shrink-0 text-warning"
          aria-hidden="true"
        />

        <div className="space-y-1">
          <h3 className="font-semibold text-foreground">
            The current date has changed
          </h3>

          <p className="text-sm text-muted">
            Close and reopen this editor to
            review the updated effective-date
            restrictions before saving.
          </p>
        </div>
      </section>
    );
  }

  /* =======================================================
     Editing unavailable
  ======================================================= */

  if (
    !policy.canEdit ||
    !policy.mode
  ) {
    return (
      <section
        role="alert"
        className="flex gap-3 rounded-2xl border border-warning/30 bg-warning/10 p-5"
      >
        <Info
          size={22}
          className="mt-0.5 shrink-0 text-warning"
          aria-hidden="true"
        />

        <div className="space-y-1">
          <h3 className="font-semibold text-foreground">
            Editing unavailable
          </h3>

          <p className="text-sm text-muted">
            {policy.reason ??
              "This assignment cannot be edited."}
          </p>
        </div>
      </section>
    );
  }

  /* =======================================================
     Direct editing notice
  ======================================================= */

  if (policy.mode === "direct") {
    return (
      <section className="space-y-4 rounded-2xl border border-primary/20 bg-primary/5 p-5">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-primary/10 p-3 text-primary">
            <CalendarClock
              size={22}
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <span className="text-xs font-medium uppercase tracking-wider text-primary">
              Upcoming assignment
            </span>

            <h3 className="text-lg font-semibold text-foreground">
              Edit your upcoming routine
            </h3>

            <p className="text-sm leading-relaxed text-muted">
              This assignment has not started yet.
              Your changes will update the existing
              assignment directly.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="text-xs text-muted">
              Original start date
            </p>

            <p className="mt-1 font-semibold text-foreground">
              {formatDate(
                assignment.recurrence.startDate
              )}
            </p>
          </div>

          <div className="rounded-xl border border-primary/20 bg-surface p-4">
            <p className="text-xs text-muted">
              Proposed start date
            </p>

            <p className="mt-1 font-semibold text-primary">
              {formatDate(effectiveDate)}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2 text-xs text-muted">
          <ShieldCheck
            size={16}
            className="shrink-0 text-success"
            aria-hidden="true"
          />

          <p>
            Existing daily records will remain
            unchanged.
          </p>
        </div>
      </section>
    );
  }

  /* =======================================================
     Future-facing editing notice
  ======================================================= */

  return (
    <section className="space-y-5 rounded-2xl border border-primary/20 bg-primary/5 p-5">
      {/* =================================================
          Heading
      ================================================= */}

      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-primary/10 p-3 text-primary">
          <GitBranch
            size={22}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 space-y-1">
          <span className="text-xs font-medium uppercase tracking-wider text-primary">
            Future-facing edit
          </span>

          <h3 className="text-lg font-semibold text-foreground">
            Update your routine going forward
          </h3>

          <p className="text-sm leading-relaxed text-muted">
            Your existing assignment will be
            preserved until the day before your
            changes take effect. A replacement
            assignment will then continue with
            your updated configuration.
          </p>
        </div>
      </div>

      {/* =================================================
          Original assignment
      ================================================= */}

      <div className="rounded-xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarDays
              size={18}
              className="text-muted"
              aria-hidden="true"
            />

            <span className="text-xs font-medium text-muted">
              Preserved assignment
            </span>
          </div>

          <span className="badge">
            Original
          </span>
        </div>

        <h4 className="mt-3 break-words font-semibold text-foreground">
          {originalName}
        </h4>

        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">
              Started
            </dt>

            <dd className="text-right font-medium">
              {formatDate(
                assignment.recurrence.startDate
              )}
            </dd>
          </div>

          <div className="flex justify-between gap-3">
            <dt className="text-muted">
              Proposed end
            </dt>

            <dd className="text-right font-medium">
              {previousEndDate
                ? formatDate(
                    previousEndDate
                  )
                : "Select an effective date"}
            </dd>
          </div>
        </dl>
      </div>

      {/* =================================================
          Transition
      ================================================= */}

      <div className="flex items-center justify-center gap-3 text-xs text-muted">
        <div className="h-px flex-1 bg-border" />

        <ArrowDown
          size={18}
          className="text-primary"
          aria-hidden="true"
        />

        <span>
          Changes take effect
        </span>

        <div className="h-px flex-1 bg-border" />
      </div>

      {/* =================================================
          Replacement assignment
      ================================================= */}

      <div className="rounded-xl border border-primary/30 bg-surface p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarClock
              size={18}
              className="text-primary"
              aria-hidden="true"
            />

            <span className="text-xs font-medium text-primary">
              Replacement assignment
            </span>
          </div>

          <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
            Proposed
          </span>
        </div>

        <h4 className="mt-3 break-words font-semibold text-foreground">
          {replacementName}
        </h4>

        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">
              Begins
            </dt>

            <dd className="text-right font-medium text-primary">
              {validEffectiveDate
                ? formatDate(effectiveDate)
                : "Select a valid date"}
            </dd>
          </div>
        </dl>
      </div>

      {/* =================================================
          Historical preservation
      ================================================= */}

      <div className="flex items-start gap-3 rounded-xl border border-success/20 bg-success/5 p-3">
        <ShieldCheck
          size={20}
          className="mt-0.5 shrink-0 text-success"
          aria-hidden="true"
        />

        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">
            Your recorded progress is protected
          </p>

          <p className="text-xs leading-relaxed text-muted">
            Previously recorded schedules,
            completed activities and daily notes
            will remain unchanged. Your new
            configuration will apply to
            unrecorded schedules from the
            selected effective date.
          </p>
        </div>
      </div>
    </section>
  );
}