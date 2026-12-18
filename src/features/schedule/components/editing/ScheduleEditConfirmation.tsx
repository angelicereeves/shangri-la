"use client";

import { useId } from "react";

import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  Clock,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";

import type {
  EntityId,
} from "@/types/common";

import type {
  DateSpecificScheduleEditPreview,
} from "@/types/scheduleEditing";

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

interface ScheduleEditConfirmationProps {
  preview: DateSpecificScheduleEditPreview;

  confirmedRemovalIds: readonly EntityId[];

  disabled?: boolean;

  isExpired?: boolean;

  onConfirmRemoval: (
    occurrenceId: EntityId
  ) => void;

  onUnconfirmRemoval: (
    occurrenceId: EntityId
  ) => void;

  onClearConfirmations: () => void;
}

/* =========================================================
   Individual confirmation card
========================================================= */

interface RemovalConfirmationCardProps {
  preview: DateSpecificScheduleEditPreview;

  occurrenceId: EntityId;

  confirmed: boolean;

  disabled: boolean;

  onChange: (confirmed: boolean) => void;
}

function RemovalConfirmationCard({
  preview,
  occurrenceId,
  confirmed,
  disabled,
  onChange,
}: RemovalConfirmationCardProps) {
  const id = useId();

  const reconciliationChange =
    preview.reconciliation?.changes.find(
      (change) =>
        change.occurrenceId === occurrenceId
    );

  const previousRecord =
    reconciliationChange?.previous;

  const activity =
    previousRecord?.activity ??
    preview.currentSchedule.activities.find(
      (item) =>
        item.occurrenceId === occurrenceId
    );

  const progress =
    previousRecord?.progress;

  const warning =
    preview.warnings.find(
      (item) =>
        item.occurrenceId === occurrenceId &&
        item.requiresConfirmation
    );

  const ActivityIcon = activity
    ? (ACTIVITY_ICONS[activity.icon] ?? ACTIVITY_ICONS.activity).icon
    : AlertTriangle;

  const appearance = activity
    ? getActivityColorAppearance(
        activity.color
      )
    : null;

  const completionPercentage =
    progress?.completionPercentage;

  const actualDuration =
    progress?.actualDurationMinutes;

  return (
    <article
      className={`min-w-0 rounded-2xl border p-4 transition-colors sm:p-5 ${
        confirmed
          ? "border-success/30 bg-success/5"
          : "border-warning/30 bg-warning/5"
      }`}
    >
      {/* Activity information */}

      <div className="flex items-start gap-3">
        <div
          style={appearance?.style}
          className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${
            appearance
              ? `${appearance.background} ${appearance.foreground}`
              : "bg-warning/10 text-warning"
          }`}
        >
          <ActivityIcon
            size={22}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 flex-1">
          {activity && (
            <p className="text-xs font-medium text-muted">
              {getActivityCategoryLabel(
                activity.category
              )}
            </p>
          )}

          <h4 className="mt-1 break-words font-semibold text-foreground">
            {activity?.title ??
              "Affected activity"}
          </h4>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            {progress && (
              <ActivityStatusBadge
                status={progress.status}
              />
            )}

            {confirmed && (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2.5 py-1 text-xs font-medium text-success">
                <Check
                  size={13}
                  aria-hidden="true"
                />

                Confirmed
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Existing progress */}

      {progress && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {completionPercentage !== undefined && (
            <div className="rounded-xl border border-border bg-surface p-3">
              <p className="text-xs text-muted">
                Recorded completion
              </p>

              <p className="mt-1 text-xl font-semibold text-foreground">
                {completionPercentage}%
              </p>

              <div
                role="progressbar"
                aria-label="Recorded activity completion"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={
                  completionPercentage
                }
                className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-secondary"
              >
                <div
                  className="h-full rounded-full bg-primary"
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(
                        100,
                        completionPercentage
                      )
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

          {actualDuration !== undefined && (
            <div className="rounded-xl border border-border bg-surface p-3">
              <div className="flex items-center gap-1.5 text-xs text-muted">
                <Clock
                  size={13}
                  aria-hidden="true"
                />

                Recorded time
              </div>

              <p className="mt-1 text-xl font-semibold text-foreground">
                {formatScheduleDuration(
                  actualDuration
                )}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Recorded notes */}

      {progress?.notes && (
        <div className="mt-3 rounded-xl border border-border bg-surface p-3">
          <p className="text-xs font-medium text-muted">
            Existing progress notes
          </p>

          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
            {progress.notes}
          </p>
        </div>
      )}

      {/* Backend warning */}

      {warning && (
        <p className="mt-4 text-sm leading-relaxed text-muted">
          {warning.message}
        </p>
      )}

      {/* Preservation explanation */}

      {reconciliationChange?.preservesProgress && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-success/20 bg-surface p-3">
          <Archive
            size={17}
            className="mt-0.5 shrink-0 text-success"
            aria-hidden="true"
          />

          <p className="text-xs leading-relaxed text-muted">
            Your existing activity progress will
            be retained in the removed activity
            history rather than discarded.
          </p>
        </div>
      )}

      {/* Explicit confirmation */}

      <label
        htmlFor={`${id}-confirmation`}
        className={`mt-4 flex items-start gap-3 rounded-xl border bg-surface p-4 transition-colors focus-within:ring-2 focus-within:ring-primary/40 ${
          confirmed
            ? "border-success/30"
            : "border-border"
        } ${
          disabled
            ? "cursor-not-allowed opacity-60"
            : "cursor-pointer"
        }`}
      >
        <input
          id={`${id}-confirmation`}
          type="checkbox"
          checked={confirmed}
          disabled={disabled}
          onChange={(event) =>
            onChange(event.target.checked)
          }
          className="mt-1 size-5 shrink-0 accent-primary"
        />

        <span className="min-w-0">
          <span className="block text-sm font-medium text-foreground">
            I confirm removal of this activity.
          </span>

          <span className="mt-1 block text-xs leading-relaxed text-muted">
            I understand that this activity will
            no longer appear in the active
            schedule if these changes are applied.
          </span>
        </span>
      </label>
    </article>
  );
}

/* =========================================================
   Confirmation progress
========================================================= */

function ConfirmationProgress({
  confirmedCount,
  requiredCount,
}: {
  confirmedCount: number;

  requiredCount: number;
}) {
  const allConfirmed =
    confirmedCount === requiredCount;

  const percentage =
    requiredCount > 0
      ? Math.round(
          (confirmedCount / requiredCount) * 100
        )
      : 100;

  const Icon = allConfirmed
    ? CheckCircle2
    : AlertTriangle;

  return (
    <div
      className={`rounded-2xl border p-4 sm:p-5 ${
        allConfirmed
          ? "border-success/20 bg-success/5"
          : "border-warning/20 bg-warning/5"
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${
            allConfirmed
              ? "bg-success/10 text-success"
              : "bg-warning/10 text-warning"
          }`}
        >
          <Icon
            size={22}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-foreground">
            {allConfirmed
              ? "All required removals confirmed"
              : "Removal confirmations required"}
          </h3>

          <p
            aria-live="polite"
            className="mt-1 text-sm leading-relaxed text-muted"
          >
            {confirmedCount} of {requiredCount}{" "}
            required confirmations completed.
          </p>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Removal confirmation progress"
        aria-valuemin={0}
        aria-valuemax={requiredCount}
        aria-valuenow={confirmedCount}
        className="mt-4 h-2 overflow-hidden rounded-full bg-surface-secondary"
      >
        <div
          className={`h-full rounded-full transition-[width] motion-reduce:transition-none ${
            allConfirmed
              ? "bg-success"
              : "bg-warning"
          }`}
          style={{
            width: `${percentage}%`,
          }}
        />
      </div>
    </div>
  );
}

/* =========================================================
   Expired preview notice
========================================================= */

function ExpiredConfirmationNotice() {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-xl border border-warning/20 bg-warning/5 p-4"
    >
      <LockKeyhole
        size={19}
        className="mt-0.5 shrink-0 text-warning"
        aria-hidden="true"
      />

      <div>
        <p className="text-sm font-semibold text-foreground">
          This preview has expired
        </p>

        <p className="mt-1 text-xs leading-relaxed text-muted">
          Generate a new preview before
          confirming activity removals.
          Previous confirmations will not
          carry over to the new preview.
        </p>
      </div>
    </div>
  );
}

/* =========================================================
   Public confirmation component
========================================================= */

export default function ScheduleEditConfirmation({
  preview,

  confirmedRemovalIds,

  disabled = false,

  isExpired = false,

  onConfirmRemoval,

  onUnconfirmRemoval,

  onClearConfirmations,
}: ScheduleEditConfirmationProps) {
  const requiredIds = [
    ...new Set(
      preview.requiredConfirmationIds
    ),
  ];

  if (requiredIds.length === 0) {
    return null;
  }

  const confirmedIds = new Set(
    confirmedRemovalIds
  );

  const confirmedCount =
    requiredIds.filter(
      (occurrenceId) =>
        confirmedIds.has(occurrenceId)
    ).length;

  const requiredCount =
    requiredIds.length;

  const allConfirmed =
    confirmedCount === requiredCount;

  const controlsDisabled =
    disabled || isExpired;

  return (
    <section
      aria-label="Required activity removal confirmations"
      className="min-w-0 space-y-5"
    >
      {/* Section heading */}

      <div>
        <h3 className="text-lg font-semibold text-foreground">
          Confirm activity removals
        </h3>

        <p className="mt-1 text-sm leading-relaxed text-muted">
          Some activities require explicit
          confirmation before they can be
          removed from your active schedule.
          Review each affected activity below.
        </p>
      </div>

      {/* Confirmation summary */}

      <ConfirmationProgress
        confirmedCount={confirmedCount}
        requiredCount={requiredCount}
      />

      {/* Expiration notice */}

      {isExpired && (
        <ExpiredConfirmationNotice />
      )}

      {/* Confirmation controls */}

      <fieldset
        disabled={controlsDisabled}
        className="min-w-0 space-y-3"
      >
        <legend className="sr-only">
          Individual activity removal confirmations
        </legend>

        {requiredIds.map(
          (occurrenceId) => (
            <RemovalConfirmationCard
              key={occurrenceId}
              preview={preview}
              occurrenceId={occurrenceId}
              confirmed={
                confirmedIds.has(
                  occurrenceId
                )
              }
              disabled={controlsDisabled}
              onChange={(confirmed) => {
                if (confirmed) {
                  onConfirmRemoval(
                    occurrenceId
                  );
                } else {
                  onUnconfirmRemoval(
                    occurrenceId
                  );
                }
              }}
            />
          )
        )}
      </fieldset>

      {/* Clear confirmations */}

      {confirmedCount > 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClearConfirmations}
            disabled={controlsDisabled}
            className="text-xs font-medium text-muted transition-colors hover:text-foreground hover:underline disabled:cursor-not-allowed disabled:opacity-50"
          >
            Clear all confirmations
          </button>
        </div>
      )}

      {/* Completion notice */}

      {allConfirmed && !isExpired && (
        <div className="flex items-start gap-3 rounded-xl border border-success/20 bg-success/5 p-4">
          <ShieldCheck
            size={20}
            className="mt-0.5 shrink-0 text-success"
            aria-hidden="true"
          />

          <div>
            <p className="text-sm font-semibold text-foreground">
              Confirmation requirements satisfied
            </p>

            <p className="mt-1 text-xs leading-relaxed text-muted">
              All required removals have been
              confirmed. Application remains
              subject to preview validity,
              editing policy, and any blocking
              restrictions.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}