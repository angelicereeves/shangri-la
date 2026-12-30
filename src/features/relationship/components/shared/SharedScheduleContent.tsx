"use client";

import {
  useEffect,
  useState,
  type ReactNode,
} from "react";

import type {
  CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import {
  getDailyScheduleEligibility,
  getScheduleTemplateEligibility,
  type ScheduleCollaborationPermissions,
} from "../../client/collaboration/scheduleEligibility";

import SharedScheduleProgressEditor from "./SharedScheduleProgressEditor";
import SharedScheduleTimingEditor from "./SharedScheduleTimingEditor";
import SharedScheduleTemplateEditor from "./SharedScheduleTemplateEditor";

type DailyScheduleEditorSelection = {
  occurrenceId: string;
  kind: "progress" | "timing";
};

import {
  CalendarDays,
  Clock,
  Pencil,
} from "lucide-react";

import {
  sharedScheduleTemplateContentSchema,
  sharedScheduleAssignmentContentSchema,
  sharedDailyScheduleRecordContentSchema,
  type SharedScheduleActivity,
  type SharedScheduleActivityProgress,
  type SharedScheduleTemplateContent,
} from "@/lib/validation/relationship/projections/schedule";

import {
  formatSharedLabel,
  SharedSection,
  SharedMetric,
  SharedProgress,
  SharedEmpty,
} from "./SharedResourcePresentation";

function ActivityCard({
  activity,
  progress,
  children,
}: {
  activity: SharedScheduleActivity;
  progress?: SharedScheduleActivityProgress;
  children?: ReactNode;
}) {
  const timing = activity.timing;

  const timingLabel =
    timing.mode === "all-day"
      ? "All day"
      : timing.mode === "fixed"
        ? `${timing.startTime ?? "—"} – ${timing.endTime ?? "—"}${timing.endsNextDay ? " (+1 day)" : ""}`
        : timing.durationMinutes !== null
          ? `${timing.durationMinutes} minutes · Flexible`
          : "Flexible";

  return (
    <article className="space-y-3 rounded-xl border border-border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="break-words font-semibold">
            {activity.title}
          </h4>

          <p className="mt-1 flex items-center gap-2 text-sm text-muted">
            <Clock size={15} aria-hidden="true" />
            {timingLabel}
          </p>
        </div>

        {progress && (
          <span className="badge">
            {formatSharedLabel(progress.status)}
          </span>
        )}
      </div>

      {activity.description && (
        <p className="whitespace-pre-wrap break-words text-sm text-muted">
          {activity.description}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <span className="badge">
          {formatSharedLabel(activity.category)}
        </span>

        <span className="badge">
          {formatSharedLabel(activity.priority)} priority
        </span>

        {activity.optional && (
          <span className="badge">Optional</span>
        )}
      </div>

      {progress?.completionPercentage != null && (
        <SharedProgress
          label="Activity progress"
          percentage={progress.completionPercentage}
        />
      )}

      {progress?.actualDurationMinutes != null && (
        <p className="text-sm text-muted">
          Actual duration: {progress.actualDurationMinutes} minutes
        </p>
      )}
      {children}
    </article>
  );
}

type TemplateEditorSelection = {
  kind: "metadata";
};

function TemplateWorkspace({
  template,
  permissions,
  target,
  mutation,
  editingDisabled,
  resourceUnavailable,
}: {
  template: SharedScheduleTemplateContent;
  permissions: ScheduleCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  editingDisabled: boolean;
  resourceUnavailable: boolean;
}) {
  const [editorSelection, setEditorSelection] =
    useState<TemplateEditorSelection | null>(null);

  const eligibility =
    getScheduleTemplateEligibility(permissions);

  const canEditTemplate =
    eligibility.canEditTemplate &&
    template.version < Number.MAX_SAFE_INTEGER;

  const activeEditor =
    editorSelection?.kind === "metadata" &&
    canEditTemplate
      ? editorSelection
      : null;

  if (
    editorSelection !== null &&
    activeEditor === null
  ) {
    setEditorSelection(null);
  }

  const blocked =
    editingDisabled ||
    resourceUnavailable ||
    mutation.busy ||
    mutation.uncertain;

  return (
    <div className="space-y-4">
      <SharedSection title="Template overview">
        <div className="space-y-2">
          <h4 className="break-words font-semibold text-foreground">
            {template.name}
          </h4>

          {template.description && (
            <p className="whitespace-pre-wrap break-words text-sm text-muted">
              {template.description}
            </p>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <SharedMetric
            label="Template type"
            value={formatSharedLabel(template.type)}
          />

          <SharedMetric
            label="Activities"
            value={template.activities.length}
          />
        </div>

        {eligibility.canEditTemplate &&
          template.version >= Number.MAX_SAFE_INTEGER && (
            <p
              role="status"
              className="text-sm text-muted"
            >
              This template has reached its version limit
              and cannot be modified.
            </p>
          )}

        {activeEditor?.kind === "metadata" ? (
          <SharedScheduleTemplateEditor
            mutation={mutation}
            target={target}
            template={template}
            disabled={resourceUnavailable}
            onClose={() => setEditorSelection(null)}
          />
        ) : (
          canEditTemplate && (
            <button
              type="button"
              className="button-secondary"
              disabled={blocked || activeEditor !== null}
              onClick={() => {
                if (blocked || mutation.isLocked()) return;

                mutation.clearError();

                setEditorSelection({
                  kind: "metadata",
                });
              }}
            >
              <Pencil size={16} aria-hidden="true" />
              Edit template details
            </button>
          )
        )}
      </SharedSection>

      <SharedSection title="Activities">
        {template.activities.length === 0 && (
          <SharedEmpty>No activities in this template.</SharedEmpty>
        )}

        {[...template.activities]
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((activity) => (
            <ActivityCard
              key={activity.id}
              activity={activity}
            />
          ))}
      </SharedSection>
    </div>
  );
}

export default function SharedScheduleContent({
  resourceType,
  content,
  permissions,
  target,
  mutation,
  editingDisabled,
  resourceUnavailable,
}: {
  resourceType: string;
  content: unknown;
  permissions: ScheduleCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  editingDisabled: boolean;
  resourceUnavailable: boolean;
}) {
  const [editorSelection, setEditorSelection] =
    useState<DailyScheduleEditorSelection | null>(null);

  const [calendarNow, setCalendarNow] =
    useState(() => new Date());

  useEffect(() => {
    if (resourceType !== "daily-record") return;

    function updateCalendar() {
      setCalendarNow(new Date());
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        updateCalendar();
      }
    }

    updateCalendar();

    const interval = window.setInterval(
      updateCalendar,
      30_000,
    );

    document.addEventListener(
      "visibilitychange",
      handleVisibilityChange,
    );

    return () => {
      window.clearInterval(interval);

      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange,
      );
    };
  }, [resourceType]);
  if (resourceType === "template") {
    const result =
      sharedScheduleTemplateContentSchema.safeParse(content);

    if (!result.success) {
      return <SharedEmpty>Schedule content unavailable.</SharedEmpty>;
    }

    return (
      <TemplateWorkspace
        key={JSON.stringify([
          target.grantId,
          target.resource,
        ])}
        template={result.data}
        permissions={permissions}
        target={target}
        mutation={mutation}
        editingDisabled={editingDisabled}
        resourceUnavailable={resourceUnavailable}
      />
    );
  }

  if (resourceType === "assignment") {
    const result =
      sharedScheduleAssignmentContentSchema.safeParse(content);

    if (!result.success) {
      return <SharedEmpty>Assignment content unavailable.</SharedEmpty>;
    }

    const assignment = result.data;

    return (
      <SharedSection title="Schedule assignment">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <SharedMetric
            label="Status"
            value={assignment.enabled ? "Enabled" : "Disabled"}
          />

          <SharedMetric
            label="Recurrence"
            value={formatSharedLabel(assignment.recurrence.type)}
          />

          <SharedMetric
            label="Priority"
            value={assignment.priority}
          />

          <SharedMetric
            label="Start date"
            value={assignment.recurrence.startDate}
          />

          <SharedMetric
            label="End date"
            value={assignment.recurrence.endDate ?? "No end date"}
          />

          {assignment.recurrence.daysOfWeek.length > 0 && (
            <SharedMetric
              label="Scheduled days"
              value={assignment.recurrence.daysOfWeek
                .map(formatSharedLabel)
                .join(", ")}
            />
          )}
        </div>
      </SharedSection>
    );
  }

  if (resourceType === "daily-record") {
    const result =
      sharedDailyScheduleRecordContentSchema.safeParse(content);

    if (!result.success) {
      return <SharedEmpty>Daily schedule unavailable.</SharedEmpty>;
    }

    const record = result.data;

    const eligibility = getDailyScheduleEligibility(
      permissions,
      record,
      calendarNow,
    );

    const canEditProgress =
      eligibility.canEditProgress;

    const canEditTiming =
      eligibility.canEditTiming;

    const activeEditor =
      editorSelection !== null &&
      record.activities.some(
        (item) =>
          item.occurrenceId === editorSelection.occurrenceId &&
          (
            editorSelection.kind === "progress"
              ? canEditProgress &&
                item.collaboration.progressEditable
              : canEditTiming &&
                item.collaboration.timingEditable
          ),
      )
        ? editorSelection
        : null;

    if (
      editorSelection !== null &&
      activeEditor === null
    ) {
      setEditorSelection(null);
    }

    return (
      <div className="space-y-4">
        <SharedSection title="Daily schedule">
          <div className="flex items-center gap-3">
            <CalendarDays size={22} aria-hidden="true" />

            <div>
              <p className="font-semibold">
                {formatSharedLabel(record.dayOfWeek)}, {record.dateKey}
              </p>

              <p className="text-sm text-muted">
                {record.timezone}
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <SharedMetric
              label="Template"
              value={record.templateName ?? "No template"}
            />

            <SharedMetric
              label="Activities"
              value={record.activities.length}
            />

            <SharedMetric
              label="Status"
              value={record.finalizedAt ? "Finalized" : "Open"}
            />
          </div>
        </SharedSection>

        <SharedSection title="Daily activities">
          {record.activities.length === 0 && (
            <SharedEmpty>No activities recorded.</SharedEmpty>
          )}

          {[...record.activities]
            .sort((a, b) =>
              a.activity.sortOrder - b.activity.sortOrder
            )
            .map((item) => (
              <ActivityCard
                key={item.occurrenceId}
                activity={item.activity}
                progress={item.progress}
              >
                {activeEditor?.occurrenceId === item.occurrenceId ? (
                  activeEditor.kind === "progress" ? (
                    <SharedScheduleProgressEditor
                      mutation={mutation}
                      target={target}
                      occurrenceId={item.occurrenceId}
                      progress={item.progress}
                      disabled={resourceUnavailable}
                      onClose={() => setEditorSelection(null)}
                    />
                  ) : (
                    <SharedScheduleTimingEditor
                      mutation={mutation}
                      target={target}
                      occurrenceId={item.occurrenceId}
                      timing={item.activity.timing}
                      dateKey={record.dateKey}
                      timezone={record.timezone}
                      disabled={resourceUnavailable}
                      onClose={() => setEditorSelection(null)}
                    />
                  )
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {canEditProgress &&
                      item.collaboration.progressEditable && (
                        <button
                          type="button"
                          className="button-secondary"
                          disabled={
                            editingDisabled ||
                            activeEditor !== null
                          }
                          onClick={() => {
                            mutation.clearError();
                            setEditorSelection({
                              occurrenceId: item.occurrenceId,
                              kind: "progress",
                            });
                          }}
                        >
                          <Pencil size={16} aria-hidden="true" />
                          Edit progress
                        </button>
                      )}

                    {canEditTiming &&
                      item.collaboration.timingEditable && (
                        <button
                          type="button"
                          className="button-secondary"
                          disabled={
                            editingDisabled ||
                            activeEditor !== null
                          }
                          onClick={() => {
                            mutation.clearError();
                            setEditorSelection({
                              occurrenceId: item.occurrenceId,
                              kind: "timing",
                            });
                          }}
                        >
                          <Clock size={16} aria-hidden="true" />
                          Edit timing
                        </button>
                      )}
                  </div>
                )}
              </ActivityCard>
            ))}
        </SharedSection>
      </div>
    );
  }

  return <SharedEmpty>Unsupported schedule resource.</SharedEmpty>;
}
