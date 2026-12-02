import {
  CalendarDays,
  Pencil,
  LoaderCircle,
  Info,
} from "lucide-react";

import { SCHEDULE_DAYS } from "@/config/schedule";

import {
  ACTIVITY_ICONS,
  getActivityColorAppearance,
} from "@/features/schedule/utils/activityAppearance";

import {
  getAssignmentEditingPolicy,
} from "@/features/schedule/utils/assignmentEditingPolicy";

import type {
  ScheduleAssignmentInformation,
} from "@/features/schedule/hooks/useScheduleAssignments";

import type {
  DateKey,
} from "@/types/common";

/* =========================================================
   Assignment actions
========================================================= */

export type AssignmentAction =
  | "enable"
  | "disable"
  | "end";

/* =========================================================
   Component props
========================================================= */

interface Props {
  information: ScheduleAssignmentInformation;

  today: DateKey;

  disabled?: boolean;

  onAction: (
    action: AssignmentAction,
    information: ScheduleAssignmentInformation
  ) => void;

  onEdit: (
    information: ScheduleAssignmentInformation
  ) => void;
}

/* =========================================================
   Assignment card
========================================================= */

export default function AssignmentCard({
  information,
  today,
  disabled = false,
  onAction,
  onEdit,
}: Props) {
  const {
    assignment,
    template,
    lifecycle,
    saving,
    hasUnavailableTemplate,
  } = information;

  const recurrence =
    assignment.recurrence;

  const Icon =
    template
      ? ACTIVITY_ICONS[template.icon].icon
      : CalendarDays;

  const color =
    template
      ? getActivityColorAppearance(
          template.color
        ).hex
      : undefined;

  /* =======================================================
     Assignment availability
  ======================================================= */

  const expired = Boolean(
    recurrence.endDate &&
      recurrence.endDate < today
  );

  const policy =
    getAssignmentEditingPolicy(
      assignment,
      today
    );

  const busy =
    saving || disabled;

  const canEdit =
    policy.canEdit && !busy;

  const editingUnavailableReason =
    !policy.canEdit
      ? policy.reason ??
        "This assignment cannot currently be edited."
      : null;

  /* =======================================================
     Render
  ======================================================= */

  return (
    <article
      aria-busy={saving}
      className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-border bg-surface"
    >
      {/* =================================================
          Assignment accent
      ================================================= */}

      <div
        className="h-1.5 bg-primary"
        style={{
          backgroundColor: color,
        }}
      />

      <div className="flex flex-1 flex-col gap-4 p-5">
        {/* ===============================================
            Card header
        =============================================== */}

        <div className="flex items-center justify-between gap-3">
          <div className="rounded-xl bg-primary/10 p-3 text-primary">
            <Icon
              size={24}
              aria-hidden="true"
            />
          </div>

          <span className="badge inline-flex items-center gap-1.5 capitalize">
            {saving && (
              <LoaderCircle
                size={12}
                className="animate-spin"
                aria-hidden="true"
              />
            )}

            {saving
              ? "Saving"
              : lifecycle}
          </span>
        </div>

        {/* ===============================================
            Assignment identity
        =============================================== */}

        <div className="space-y-1">
          <h3 className="break-words text-xl font-semibold text-foreground">
            {assignment.label ||
              template?.name ||
              "Unavailable routine"}
          </h3>

          {assignment.label && (
            <p className="break-words text-sm text-muted">
              {template?.name ||
                "Unavailable routine"}
            </p>
          )}
        </div>

        {/* ===============================================
            Recurrence pattern
        =============================================== */}

        <div className="rounded-xl bg-surface-secondary p-3 text-sm">
          <p className="font-semibold text-foreground">
            {recurrence.type === "weekly"
              ? "Selected weekdays"
              : recurrence.type === "daily"
                ? "Every day"
                : "Date range"}
          </p>

          <div className="mt-2 grid grid-cols-7 gap-1">
            {SCHEDULE_DAYS.map((day) => {
              const selected =
                recurrence.type !== "weekly" ||
                recurrence.daysOfWeek?.includes(
                  day.id
                );

              return (
                <span
                  key={day.id}
                  className={[
                    "rounded-md py-2 text-center text-xs",

                    selected
                      ? "bg-primary/15 text-primary"
                      : "text-muted",
                  ].join(" ")}
                  title={`${day.label}: ${
                    selected
                      ? "included"
                      : "excluded"
                  }`}
                >
                  {day.shortLabel}
                </span>
              );
            })}
          </div>
        </div>

        {/* ===============================================
            Assignment details
        =============================================== */}

        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-2">
            <dt className="text-muted">
              Starts
            </dt>

            <dd className="text-right font-medium">
              {recurrence.startDate}
            </dd>
          </div>

          <div className="flex justify-between gap-2">
            <dt className="text-muted">
              Ends (inclusive)
            </dt>

            <dd className="text-right font-medium">
              {recurrence.endDate ||
                "No end date"}
            </dd>
          </div>

          <div className="flex justify-between gap-2">
            <dt className="text-muted">
              Priority
            </dt>

            <dd className="font-medium">
              {assignment.priority}
            </dd>
          </div>
        </dl>

        {/* ===============================================
            Unavailable template warning
        =============================================== */}

        {hasUnavailableTemplate && (
          <div className="flex items-start gap-2 rounded-xl border border-warning/20 bg-warning/5 p-3">
            <Info
              size={16}
              className="mt-0.5 shrink-0 text-warning"
              aria-hidden="true"
            />

            <p className="text-xs leading-relaxed text-muted">
              This assignment&apos;s routine is
              unavailable.

              {policy.canEdit &&
                " Edit the assignment to select an available routine."}
            </p>
          </div>
        )}

        {/* ===============================================
            Winning assignment information
        =============================================== */}

        {information.isWinningAssignment && (
          <p className="text-xs leading-relaxed text-primary">
            Winning recurring rule on the
            reference date (before overrides).
          </p>
        )}

        {/* ===============================================
            Editing availability
        =============================================== */}

        {policy.canEdit ? (
          <div className="rounded-xl border border-primary/15 bg-primary/5 p-3">
            <p className="text-xs font-medium text-primary">
              {policy.mode === "direct"
                ? "Direct editing available"
                : "Future-facing editing available"}
            </p>

            <p className="mt-1 text-xs leading-relaxed text-muted">
              {policy.mode === "direct"
                ? "Update this assignment before it begins."
                : `Schedule changes from ${policy.minimumEffectiveDate} onward while preserving the original assignment.`}
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-xl bg-surface-secondary p-3">
            <Info
              size={15}
              className="mt-0.5 shrink-0 text-muted"
              aria-hidden="true"
            />

            <p className="text-xs leading-relaxed text-muted">
              {editingUnavailableReason}
            </p>
          </div>
        )}

        {/* ===============================================
            Assignment actions
        =============================================== */}

        <div className="mt-auto flex flex-wrap gap-2 border-t border-border pt-4">
          {policy.canEdit && (
            <button
              type="button"
              className="button-primary inline-flex items-center justify-center gap-2"
              disabled={!canEdit}
              onClick={() =>
                onEdit(information)
              }
            >
              <Pencil
                size={15}
                aria-hidden="true"
              />

              Edit
            </button>
          )}

          {assignment.enabled ? (
            <button
              type="button"
              className="button-secondary"
              disabled={busy}
              onClick={() =>
                onAction(
                  "disable",
                  information
                )
              }
            >
              Disable
            </button>
          ) : (
            <button
              type="button"
              className="button-secondary"
              disabled={
                busy ||
                expired ||
                hasUnavailableTemplate
              }
              onClick={() =>
                onAction(
                  "enable",
                  information
                )
              }
            >
              Enable
            </button>
          )}

          {assignment.enabled &&
            !expired && (
              <button
                type="button"
                className="button-ghost"
                disabled={busy}
                onClick={() =>
                  onAction(
                    "end",
                    information
                  )
                }
              >
                Set end date
              </button>
            )}
        </div>
      </div>
    </article>
  );
}