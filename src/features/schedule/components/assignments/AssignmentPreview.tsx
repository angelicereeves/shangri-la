"use client";

import {
  CalendarDays,
  Clock3,
  Info,
  Layers3,
} from "lucide-react";

import { SCHEDULE_DAYS } from "@/config/schedule";

import {
  addCalendarDays,
  doesRecurrenceApply,
  getApplicableAssignments,
} from "@/features/schedule/utils/recurrence";

import {
  getTotalPlannedMinutes,
} from "@/features/schedule/utils/activities";

import {
  formatScheduleDuration,
} from "@/features/schedule/utils/statistics";

import type {
  AssignmentDraft,
} from "@/features/schedule/hooks/useAssignmentDraft";

import type {
  CreateScheduleAssignmentInput,
  ScheduleAssignment,
  ScheduleTemplate,
} from "@/types/schedule";

import type {
  ScheduleAssignmentEditProposal,
} from "@/types/scheduleAssignmentEditing";

/* =========================================================
   Component props
========================================================= */

interface Props {
  draft: AssignmentDraft;

  input: CreateScheduleAssignmentInput | null;

  templates: readonly ScheduleTemplate[];

  assignments: readonly ScheduleAssignment[];

  originalAssignment?: ScheduleAssignment;

  editProposal?: ScheduleAssignmentEditProposal | null;
}

/* =========================================================
   Preview occurrence
========================================================= */

interface PreviewOccurrence {
  date: string;

  status: string;

  tone: "success" | "warning" | "neutral";
}

/* =========================================================
   Assignment preview
========================================================= */

export default function AssignmentPreview({
  draft,
  input,
  templates,
  assignments,
  originalAssignment,
  editProposal = null,
}: Props) {
  const editing =
    originalAssignment !== undefined;

  const template =
    templates.find(
      (item) =>
        item.id === draft.templateId &&
        !item.archived
    );

  const availableTemplateIds =
    new Set(
      templates
        .filter((item) => !item.archived)
        .map((item) => item.id)
    );

  const minutes =
    template
      ? getTotalPlannedMinutes(
          template.activities
        )
      : 0;

  const frequency =
    draft.type === "weekly"
      ? draft.daysOfWeek.length
      : 7;

  /* =======================================================
     Prepare competing assignments

     The preview evaluates dates beginning with the
     proposed assignment's effective date.

     The original assignment will either be updated
     directly or end before those dates.
  ======================================================= */

  const competingAssignments =
    assignments.filter(
      (assignment) =>
        assignment.id !==
        originalAssignment?.id
    );

  /* =======================================================
     Generate the first fourteen calendar days
  ======================================================= */

  const occurrences: PreviewOccurrence[] =
    input &&
    template &&
    input.enabled
      ? Array.from(
          { length: 14 },
          (_, index) =>
            addCalendarDays(
              input.recurrence.startDate,
              index
            )
        )
          .filter((date) =>
            doesRecurrenceApply(
              input.recurrence,
              date
            )
          )
          .map((date) => {
            const competing =
              getApplicableAssignments(
                competingAssignments,
                date
              ).filter((assignment) =>
                availableTemplateIds.has(
                  assignment.templateId
                )
              );

            const winner = competing[0];

            if (!winner) {
              return {
                date,

                status:
                  "No competing rule",

                tone: "success" as const,
              };
            }

            const blocked =
              winner.priority >
                input.priority ||
              (
                winner.priority ===
                  input.priority &&
                winner.recurrence.startDate >
                  input.recurrence.startDate
              );

            if (blocked) {
              return {
                date,

                status:
                  "Existing rule takes priority",

                tone: "warning" as const,
              };
            }

            return {
              date,

              status:
                "May supersede existing rule",

              tone: "neutral" as const,
            };
          })
      : [];

  const warningCount =
    occurrences.filter(
      (occurrence) =>
        occurrence.tone === "warning"
    ).length;

  return (
    <aside className="space-y-5 rounded-2xl border border-border bg-surface p-5">
      {/* =================================================
          Preview heading
      ================================================= */}

      <div className="space-y-1">
        <h3 className="text-lg font-semibold text-foreground">
          {editing
            ? "Updated assignment preview"
            : "Assignment preview"}
        </h3>

        <p className="text-xs text-muted">
          Review how this recurring routine
          will appear in your schedule.
        </p>
      </div>

      {/* =================================================
          Selected routine
      ================================================= */}

      <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
        <p className="break-words font-semibold text-primary">
          {template?.name ??
            "No routine selected"}
        </p>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <Layers3
              size={14}
              aria-hidden="true"
            />

            {template?.activities.length ?? 0}
            {" "}activities
          </span>

          <span className="flex items-center gap-1.5">
            <Clock3
              size={14}
              aria-hidden="true"
            />

            {formatScheduleDuration(minutes)}
            {" "}per day
          </span>
        </div>
      </div>

      {/* =================================================
          Weekly recurrence
      ================================================= */}

      <div className="space-y-2">
        <h4 className="text-sm font-medium text-foreground">
          Weekly pattern
        </h4>

        <div className="grid grid-cols-7 gap-1">
          {SCHEDULE_DAYS.map((day) => {
            const active =
              draft.type !== "weekly" ||
              draft.daysOfWeek.includes(
                day.id
              );

            return (
              <div
                key={day.id}
                className={[
                  "rounded-lg py-2 text-center text-xs",

                  active
                    ? "bg-primary/10 text-primary"
                    : "bg-surface-secondary text-muted",
                ].join(" ")}
              >
                <span className="block">
                  {day.shortLabel}
                </span>

                <span>
                  {active ? "✓" : "—"}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* =================================================
          Assignment details
      ================================================= */}

      <dl className="space-y-3 rounded-xl bg-surface-secondary p-4 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted">
            {editProposal?.mode === "split"
              ? "Effective date"
              : "Starts"}
          </dt>

          <dd className="text-right font-medium">
            {draft.startDate ||
              "Not selected"}
          </dd>
        </div>

        <div className="flex justify-between gap-3">
          <dt className="text-muted">
            Ends
          </dt>

          <dd className="text-right font-medium">
            {draft.endDate ||
              "No end date"}
          </dd>
        </div>

        <div className="flex justify-between gap-3">
          <dt className="text-muted">
            Typical full week
          </dt>

          <dd className="text-right font-medium">
            {formatScheduleDuration(
              minutes * frequency
            )}
          </dd>
        </div>

        <div className="flex justify-between gap-3">
          <dt className="text-muted">
            Status
          </dt>

          <dd className="font-medium">
            {draft.enabled
              ? "Enabled"
              : "Disabled"}
          </dd>
        </div>

        <div className="flex justify-between gap-3">
          <dt className="text-muted">
            Priority
          </dt>

          <dd className="font-medium">
            {draft.priority || "—"}
          </dd>
        </div>
      </dl>

      {/* =================================================
          Editing strategy
      ================================================= */}

      {editProposal && (
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-3">
          <p className="text-sm font-medium text-primary">
            {editProposal.mode === "direct"
              ? "Direct assignment update"
              : "Future-facing replacement"}
          </p>

          <p className="mt-1 text-xs leading-relaxed text-muted">
            {editProposal.mode === "direct"
              ? "The existing assignment will retain its identity."
              : `The original assignment will end on ${editProposal.previousEndDate}. Your replacement begins on ${editProposal.effectiveDate}.`}
          </p>
        </div>
      )}

      {/* =================================================
          Occurrence preview
      ================================================= */}

      <div className="space-y-3 border-t border-border pt-4">
        <div className="flex items-center gap-2">
          <CalendarDays
            size={18}
            className="text-primary"
            aria-hidden="true"
          />

          <h4 className="font-semibold text-foreground">
            First 14 calendar days
          </h4>
        </div>

        <p className="text-xs leading-relaxed text-muted">
          This preview evaluates recurring rules
          only. Saved daily records and
          date-specific overrides may take
          precedence.
        </p>

        {warningCount > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-warning/20 bg-warning/10 p-3">
            <Info
              size={16}
              className="mt-0.5 shrink-0 text-warning"
              aria-hidden="true"
            />

            <p className="text-xs text-foreground">
              Higher-priority recurring rules may
              prevent this assignment from applying
              on {warningCount}{" "}
              {warningCount === 1
                ? "date"
                : "dates"}{" "}
              in this preview.
            </p>
          </div>
        )}

        {occurrences.length > 0 ? (
          <ul className="space-y-2">
            {occurrences.map((occurrence) => (
              <li
                key={occurrence.date}
                className="rounded-xl bg-surface-secondary p-3"
              >
                <span className="block text-sm font-medium text-foreground">
                  {occurrence.date}
                </span>

                <span
                  className={[
                    "mt-1 block text-xs",

                    occurrence.tone === "success"
                      ? "text-success"
                      : occurrence.tone === "warning"
                        ? "text-warning"
                        : "text-muted",
                  ].join(" ")}
                >
                  {occurrence.status}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl bg-surface-secondary p-3 text-sm text-muted">
            {!draft.enabled
              ? "Disabled assignments do not apply."
              : input && template
                ? "No occurrences fall within this preview window."
                : "Complete the assignment details to preview occurrences."}
          </p>
        )}

        <p className="text-xs leading-relaxed text-muted">
          Conflicts beyond this preview window
          are not checked. Rules with equal
          priority and start dates may be
          resolved using additional assignment
          ordering criteria.
        </p>
      </div>
    </aside>
  );
}