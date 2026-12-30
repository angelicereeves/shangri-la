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
  getScheduleAssignmentEligibility,
  getScheduleTemplateEligibility,
  getScheduleTemplateContentEligibility,
  getScheduleTemplateActivityEligibility,
  type ScheduleCollaborationPermissions,
} from "../../client/collaboration/scheduleEligibility";

import SharedScheduleProgressEditor from "./SharedScheduleProgressEditor";
import SharedScheduleTimingEditor from "./SharedScheduleTimingEditor";
import SharedScheduleTemplateEditor from "./SharedScheduleTemplateEditor";
import SharedScheduleTemplateActivityEditor from "./SharedScheduleTemplateActivityEditor";
import SharedScheduleTemplateActivityRemoveButton from "./SharedScheduleTemplateActivityRemoveButton";
import SharedScheduleTemplateReorderEditor from "./SharedScheduleTemplateReorderEditor";

import SharedScheduleAssignmentEditor, {
  type AssignmentEditorMode,
} from "./SharedScheduleAssignmentEditor";

type DailyScheduleEditorSelection = {
  occurrenceId: string;
  kind: "progress" | "timing";
};

import {
  CalendarDays,
  Clock,
  Pencil,
  Plus,
  ArrowUpDown,
} from "lucide-react";

import {
  sharedScheduleTemplateContentSchema,
  sharedScheduleAssignmentContentSchema,
  sharedDailyScheduleRecordContentSchema,
  type SharedScheduleActivity,
  type SharedScheduleActivityProgress,
  type SharedScheduleTemplateContent,
  type SharedScheduleAssignmentContent,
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

type TemplateEditorSelection =
  | { kind: "metadata" }
  | { kind: "add" }
  | { kind: "reorder" }
  | { kind: "edit"; activityId: string };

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

  const capabilities =
    getScheduleTemplateEligibility(permissions);

  const eligibility =
    getScheduleTemplateContentEligibility(
      permissions,
      template,
    );

  const canEditTemplate =
    eligibility.canEditTemplate;

  const selectionEligible =
    editorSelection === null
      ? false
      : editorSelection.kind === "metadata"
        ? canEditTemplate
        : editorSelection.kind === "add"
          ? eligibility.canAddActivity
          : editorSelection.kind === "reorder"
            ? eligibility.canReorderActivities
            : getScheduleTemplateActivityEligibility(
                permissions,
                template,
                editorSelection.activityId,
              ).canEdit;

  const activeEditor =
    selectionEligible ? editorSelection : null;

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

  function openEditor(selection: TemplateEditorSelection) {
    if (
      blocked ||
      activeEditor !== null ||
      mutation.isLocked()
    ) {
      return;
    }

    const allowed =
      selection.kind === "metadata"
        ? canEditTemplate
        : selection.kind === "add"
          ? eligibility.canAddActivity
          : selection.kind === "reorder"
            ? eligibility.canReorderActivities
            : getScheduleTemplateActivityEligibility(
                permissions,
                template,
                selection.activityId,
              ).canEdit;

    if (!allowed) return;

    mutation.clearError();
    setEditorSelection(selection);
  }

  function closeEditor() {
    setEditorSelection(null);
  }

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

        {(capabilities.canEditTemplate ||
          capabilities.canAddActivity ||
          capabilities.canEditActivity ||
          capabilities.canRemoveActivity ||
          capabilities.canReorderActivities) &&
          !eligibility.versionAvailable && (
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
            onClose={closeEditor}
          />
        ) : (
          canEditTemplate && (
            <button
              type="button"
              className="button-secondary"
              disabled={blocked || activeEditor !== null}
              onClick={() =>
                openEditor({ kind: "metadata" })
              }
            >
              <Pencil size={16} aria-hidden="true" />
              Edit template details
            </button>
          )
        )}
      </SharedSection>

      <SharedSection title="Activities">
        {activeEditor === null && mutation.error && (
          <p
            role="alert"
            className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-sm text-foreground"
          >
            {mutation.error}
          </p>
        )}

        {activeEditor?.kind === "add" ? (
          <SharedScheduleTemplateActivityEditor
            template={template}
            permissions={permissions}
            target={target}
            mutation={mutation}
            mode={activeEditor}
            disabled={resourceUnavailable}
            onClose={closeEditor}
          />
        ) : (
          eligibility.canAddActivity && (
            <button
              type="button"
              className="button-secondary"
              disabled={blocked || activeEditor !== null}
              onClick={() =>
                openEditor({ kind: "add" })
              }
            >
              <Plus size={16} aria-hidden="true" />
              Add activity
            </button>
          )
        )}

        {activeEditor?.kind === "reorder" ? (
          <SharedScheduleTemplateReorderEditor
            template={template}
            permissions={permissions}
            target={target}
            mutation={mutation}
            disabled={resourceUnavailable}
            onClose={closeEditor}
          />
        ) : (
          eligibility.canReorderActivities && (
            <button
              type="button"
              className="button-secondary"
              disabled={blocked || activeEditor !== null}
              onClick={() =>
                openEditor({ kind: "reorder" })
              }
            >
              <ArrowUpDown size={16} aria-hidden="true" />
              Reorder activities
            </button>
          )
        )}

        {capabilities.canAddActivity &&
          eligibility.structuralEditable &&
          eligibility.activityLimitReached && (
            <p
              role="status"
              className="text-sm text-muted"
            >
              This template has reached its activity limit.
            </p>
          )}

        {(capabilities.canAddActivity ||
          capabilities.canEditActivity ||
          capabilities.canRemoveActivity ||
          capabilities.canReorderActivities) &&
          eligibility.versionAvailable &&
          !eligibility.structuralEditable && (
            <p
              role="status"
              className="text-sm text-muted"
            >
              Activity changes are currently unavailable
              for this template.
            </p>
          )}

        {template.activities.length === 0 &&
          activeEditor?.kind !== "add" && (
            <SharedEmpty>
              No activities in this template.
            </SharedEmpty>
          )}

        {[...template.activities]
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((activity) => {
            const activityEligibility =
              getScheduleTemplateActivityEligibility(
                permissions,
                template,
                activity.id,
              );

            const editingActivity =
              activeEditor?.kind === "edit" &&
              activeEditor.activityId === activity.id;

            return (
              <ActivityCard
                key={activity.id}
                activity={activity}
              >
                {editingActivity ? (
                  <SharedScheduleTemplateActivityEditor
                    template={template}
                    permissions={permissions}
                    target={target}
                    mutation={mutation}
                    mode={activeEditor}
                    disabled={resourceUnavailable}
                    onClose={closeEditor}
                  />
                ) : (
                  (activityEligibility.canEdit ||
                    activityEligibility.canRemove) && (
                    <div className="flex flex-wrap gap-2">
                      {activityEligibility.canEdit && (
                        <button
                          type="button"
                          className="button-secondary"
                          aria-label={`Edit activity: ${activity.title}`}
                          disabled={
                            blocked || activeEditor !== null
                          }
                          onClick={() =>
                            openEditor({
                              kind: "edit",
                              activityId: activity.id,
                            })
                          }
                        >
                          <Pencil size={16} aria-hidden="true" />
                          Edit activity
                        </button>
                      )}

                      {activityEligibility.canRemove && (
                        <SharedScheduleTemplateActivityRemoveButton
                          template={template}
                          activityId={activity.id}
                          permissions={permissions}
                          target={target}
                          mutation={mutation}
                          editingDisabled={editingDisabled}
                          resourceUnavailable={resourceUnavailable}
                          editorOpen={activeEditor !== null}
                        />
                      )}
                    </div>
                  )
                )}
              </ActivityCard>
            );
          })}
      </SharedSection>
    </div>
  );
}

function AssignmentWorkspace({
  assignment,
  updatedAt,
  permissions,
  target,
  mutation,
  editingDisabled,
  resourceUnavailable,
}: {
  assignment: SharedScheduleAssignmentContent;
  updatedAt: string | null;
  permissions: ScheduleCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  editingDisabled: boolean;
  resourceUnavailable: boolean;
}) {
  const [activeEditor, setActiveEditor] =
    useState<AssignmentEditorMode | null>(null);

  const eligibility = getScheduleAssignmentEligibility(
    permissions,
    assignment,
  );

  const disabled =
    editingDisabled ||
    resourceUnavailable ||
    mutation.busy ||
    mutation.uncertain ||
    updatedAt === null;

  function openEditor(mode: AssignmentEditorMode) {
    if (disabled || activeEditor || mutation.isLocked()) return;

    const allowed =
      mode === "details"
        ? eligibility.canEditAssignment
        : eligibility.canEditRecurrence;

    if (!allowed) return;

    mutation.clearError();
    setActiveEditor(mode);
  }

  return (
    <div className="space-y-4">
      <SharedSection title="Schedule assignment">
        {assignment.label && (
          <h4 className="break-words font-semibold text-foreground">
            {assignment.label}
          </h4>
        )}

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

      {activeEditor === null && mutation.error && (
        <p role="alert" className="text-sm text-danger">
          {mutation.error}
        </p>
      )}

      {activeEditor === null && updatedAt !== null && (
        <div className="flex flex-wrap gap-2">
          {eligibility.canEditAssignment && (
            <button
              type="button"
              disabled={disabled}
              className="button-secondary"
              onClick={() => openEditor("details")}
            >
              <Pencil size={16} aria-hidden="true" />
              Edit assignment
            </button>
          )}

          {eligibility.canEditRecurrence && (
            <button
              type="button"
              disabled={disabled}
              className="button-secondary"
              onClick={() => openEditor("recurrence")}
            >
              <CalendarDays size={16} aria-hidden="true" />
              Edit recurrence
            </button>
          )}
        </div>
      )}

      {activeEditor !== null && (
        <SharedScheduleAssignmentEditor
          key={activeEditor}
          mode={activeEditor}
          assignment={assignment}
          updatedAt={updatedAt}
          permissions={permissions}
          target={target}
          mutation={mutation}
          disabled={editingDisabled || resourceUnavailable}
          onClose={() => setActiveEditor(null)}
        />
      )}
    </div>
  );
}

export default function SharedScheduleContent({
  resourceUpdatedAt = null,
  resourceType,
  content,
  permissions,
  target,
  mutation,
  editingDisabled,
  resourceUnavailable,
}: {
  resourceUpdatedAt?: string | null;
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

    return (
      <AssignmentWorkspace
        key={JSON.stringify([
          target.grantId,
          target.resource,
        ])}
        assignment={result.data}
        updatedAt={resourceUpdatedAt}
        permissions={permissions}
        target={target}
        mutation={mutation}
        editingDisabled={editingDisabled}
        resourceUnavailable={resourceUnavailable}
      />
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
