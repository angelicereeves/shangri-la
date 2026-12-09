"use client";

import { useState } from "react";

import {
  Plus,
  Flag,
  ListChecks,
  CheckCircle2,
  Circle,
  Pencil,
  CalendarDays,
  Clock,
  Archive,
} from "lucide-react";

import type {
  Goal,
  GoalMilestone,
  GoalAction,
} from "@/types/goals";

import { useGoalWorkspace } from "../hooks";

import GoalChildEditor, {
  type GoalChildEditorState,
} from "./GoalChildEditor";

import GoalChildOperationDialog, {
  type GoalChildOperationState,
} from "./GoalChildOperationDialog";

import {
  getMilestoneOperations,
  getActionOperations,
  goalChildOperationLabels,
  type GoalChildOperation,
} from "../utils/goalChildActions";

import {
  formatGoalDate,
} from "../utils/goalPresentation";

type Workspace = ReturnType<typeof useGoalWorkspace>;

interface GoalChildrenWorkspaceProps {
  goal: Goal;
  workspace: Workspace;
  kind: "milestone" | "action";
}

type EditorSession = {
  goal: Goal;
  editor: GoalChildEditorState;
};

type OperationSession = {
  goal: Goal;
  selection: GoalChildOperationState;
};

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-primary/15 px-3 py-2 text-sm font-medium hover:bg-primary/10 disabled:opacity-50";

export default function GoalChildrenWorkspace({
  goal,
  workspace,
  kind,
}: GoalChildrenWorkspaceProps) {
  const [editor, setEditor] =
    useState<EditorSession | null>(null);

  const [operation, setOperation] =
    useState<OperationSession | null>(null);

  const [showArchived, setShowArchived] = useState(false);

  const [milestoneFilter, setMilestoneFilter] =
    useState("all");

  const [statusFilter, setStatusFilter] =
    useState("all");

  const isMilestone = kind === "milestone";

  const plural = isMilestone
    ? "Milestones"
    : "Actions";

  const Icon = isMilestone ? Flag : ListChecks;

  const items = isMilestone
    ? showArchived
      ? workspace.allMilestones
      : workspace.milestones
    : showArchived
      ? workspace.allActions
      : workspace.actions;

  const visible = items.filter((item) => {
    if (
      statusFilter !== "all" &&
      item.status !== statusFilter
    ) {
      return false;
    }

    if (
      !isMilestone &&
      milestoneFilter !== "all"
    ) {
      const action = item as GoalAction;

      if (milestoneFilter === "independent") {
        return action.milestoneId === undefined;
      }

      return action.milestoneId === milestoneFilter;
    }

    return true;
  });

  function openEditor(next: GoalChildEditorState) {
    workspace.clearMutationError();
    setEditor({ goal, editor: next });
  }

  function closeEditor() {
    workspace.clearMutationError();
    setEditor(null);
  }

  function openOperation(
    selection: GoalChildOperationState,
  ) {
    workspace.clearMutationError();
    setOperation({ goal, selection });
  }

  function closeOperation() {
    workspace.clearMutationError();
    setOperation(null);
  }

  async function handleSave(
    input: Record<string, unknown>,
  ) {
    if (!editor) return false;

    const originalGoal = editor.goal;
    const selection = editor.editor;

    let result;

    if (selection.kind === "milestone") {
      result = selection.entity
        ? await workspace.changeMilestone(
            originalGoal,
            selection.entity,
            {
              operation: "edit",
              changes: input,
            },
          )
        : await workspace.addMilestone(
            originalGoal,
            input,
            workspace.allMilestones.reduce(
              (maximum, item) =>
                Math.max(maximum, item.order),
              -1,
            ) + 1,
          );
    } else {
      result = selection.entity
        ? await workspace.changeAction(
            originalGoal,
            selection.entity,
            {
              operation: "edit",
              changes: input,
            },
          )
        : await workspace.addAction(
            originalGoal,
            input,
            workspace.allActions.reduce(
              (maximum, item) =>
                Math.max(maximum, item.order),
              -1,
            ) + 1,
          );
    }

    if (result.status !== "success") {
      return false;
    }

    setEditor(null);
    return true;
  }

  async function handleOperation(
    input: Record<string, unknown>,
  ) {
    if (!operation) return false;

    const selection = operation.selection;

    const result =
      selection.kind === "milestone"
        ? await workspace.changeMilestone(
            operation.goal,
            selection.entity,
            input,
          )
        : await workspace.changeAction(
            operation.goal,
            selection.entity,
            input,
          );

    if (result.status !== "success") {
      return false;
    }

    setOperation(null);
    return true;
  }

  function editItem(item: GoalMilestone | GoalAction) {
    if (isMilestone) {
      openEditor({
        kind: "milestone",
        entity: item as GoalMilestone,
      });
    } else {
      openEditor({
        kind: "action",
        entity: item as GoalAction,
      });
    }
  }

  function manageItem(
    item: GoalMilestone | GoalAction,
    nextOperation: GoalChildOperation,
  ) {
    if (isMilestone) {
      openOperation({
        kind: "milestone",
        entity: item as GoalMilestone,
        operation: nextOperation,
      });
    } else {
      openOperation({
        kind: "action",
        entity: item as GoalAction,
        operation: nextOperation,
      });
    }
  }

  return (
    <section className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <Icon className="h-5 w-5 text-primary" />
            {plural}
          </h2>

          <p className="mt-1 text-sm text-muted">
            {isMilestone
              ? "Break your goal into meaningful achievements."
              : "Turn your goal into manageable next steps."}
          </p>
        </div>

        <button
          type="button"
          disabled={
            !workspace.canManageStructure ||
            Boolean(editor)
          }
          onClick={() =>
            openEditor(
              isMilestone
                ? { kind: "milestone" }
                : { kind: "action" },
            )
          }
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Add {kind}
        </button>
      </div>

      {editor && (
        <GoalChildEditor
          key={`${editor.editor.kind}:${editor.editor.entity?.id ?? "new"}`}
          editor={editor.editor}
          milestones={workspace.milestones}
          saving={workspace.isSaving}
          error={workspace.mutationError}
          onCancel={closeEditor}
          onSubmit={handleSave}
        />
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-primary/15 p-4">
        <select
          aria-label={`Filter ${plural.toLowerCase()} by status`}
          value={statusFilter}
          onChange={(event) =>
            setStatusFilter(event.target.value)
          }
          className="rounded-xl border border-primary/15 bg-transparent px-3 py-2 text-sm"
        >
          <option value="all">All statuses</option>
          <option value={isMilestone ? "not_started" : "pending"}>
            Not started
          </option>
          <option value="in_progress">In progress</option>
          <option value="completed">Completed</option>
          <option value="skipped">Skipped</option>
          <option value="cancelled">Cancelled</option>
        </select>

        {!isMilestone && (
          <select
            aria-label="Filter actions by milestone"
            value={milestoneFilter}
            onChange={(event) =>
              setMilestoneFilter(event.target.value)
            }
            className="min-w-0 rounded-xl border border-primary/15 bg-transparent px-3 py-2 text-sm"
          >
            <option value="all">All milestones</option>
            <option value="independent">
              Independent actions
            </option>

            {workspace.allMilestones.map((milestone) => (
              <option
                key={milestone.id}
                value={milestone.id}
              >
                {milestone.title}
              </option>
            ))}
          </select>
        )}

        <label className="flex items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(event) =>
              setShowArchived(event.target.checked)
            }
            className="h-4 w-4 accent-primary"
          />
          Show archived
        </label>
      </div>

      <p className="text-sm text-muted">
        {visible.length} {visible.length === 1
          ? kind
          : plural.toLowerCase()}
      </p>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-primary/20 px-6 py-12 text-center">
          <Icon className="mx-auto h-9 w-9 text-primary" />

          <h3 className="mt-4 font-semibold">
            No {plural.toLowerCase()} to display
          </h3>

          <p className="mt-2 text-sm text-muted">
            Add a {kind} or change your filters.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((item) => {
            const archived = item.archivedAt !== undefined;
            const completed = item.status === "completed";

            const operations = isMilestone
              ? getMilestoneOperations(item as GoalMilestone)
              : getActionOperations(item as GoalAction);

            const canManage =
              workspace.canManageStructure &&
              !editor &&
              !operation;

            const associatedMilestone = !isMilestone
              ? workspace.allMilestones.find(
                  (milestone) =>
                    milestone.id ===
                    (item as GoalAction).milestoneId,
                )
              : undefined;

            const associatedActions = isMilestone
              ? workspace.actions.filter(
                  (action) =>
                    action.milestoneId === item.id,
                )
              : [];

            const dependencyIds = isMilestone
              ? (item as GoalMilestone).dependencyIds
              : [];

            return (
              <article
                key={item.id}
                className={`space-y-4 rounded-2xl border border-primary/15 p-4 sm:p-5 ${
                  archived ? "opacity-75" : ""
                }`}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    aria-label={
                      completed
                        ? `Reopen ${item.title}`
                        : `Complete ${item.title}`
                    }
                    disabled={
                      !canManage ||
                      archived ||
                      !operations.includes(
                        completed ? "reopen" : "complete",
                      )
                    }
                    onClick={() =>
                      manageItem(
                        item,
                        completed ? "reopen" : "complete",
                      )
                    }
                    className="mt-0.5 shrink-0 text-primary disabled:opacity-40"
                  >
                    {completed ? (
                      <CheckCircle2 className="h-6 w-6" />
                    ) : (
                      <Circle className="h-6 w-6" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <h3 className="break-words font-semibold">
                      {item.title}
                    </h3>

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs capitalize text-primary">
                        {item.status.replaceAll("_", " ")}
                      </span>

                      {item.priority && (
                        <span className="rounded-full border border-primary/15 px-2.5 py-1 text-xs capitalize text-muted">
                          {item.priority} priority
                        </span>
                      )}

                      {archived && (
                        <span className="inline-flex items-center gap-1 text-xs text-muted">
                          <Archive className="h-3 w-3" />
                          Archived
                        </span>
                      )}

                      {!isMilestone &&
                        (item as GoalAction).isRequired && (
                          <span className="rounded-full border border-primary/20 px-2.5 py-1 text-xs text-primary">
                            Required
                          </span>
                        )}
                    </div>

                    {item.description && (
                      <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
                        {item.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
                  {item.targetDate && (
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays className="h-3.5 w-3.5" />
                      {formatGoalDate(item.targetDate)}
                    </span>
                  )}

                  {!isMilestone &&
                    (item as GoalAction).estimatedDurationMinutes && (
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" />
                        {(item as GoalAction).estimatedDurationMinutes}
                        {" min"}
                      </span>
                    )}

                  {!isMilestone && (
                    <span className="inline-flex items-center gap-1.5">
                      <Flag className="h-3.5 w-3.5" />
                      {associatedMilestone?.title ??
                        "Independent action"}
                    </span>
                  )}

                  {isMilestone && (
                    <span>
                      {associatedActions.filter(
                        (action) =>
                          action.status === "completed",
                      ).length}
                      {" / "}
                      {associatedActions.length}
                      {" actions completed"}
                    </span>
                  )}

                  {dependencyIds.length > 0 && (
                    <span>
                      {dependencyIds.length} prerequisite
                      {dependencyIds.length === 1 ? "" : "s"}
                    </span>
                  )}
                </div>

                {isMilestone &&
                  (item as GoalMilestone).successCriteria && (
                    <div className="rounded-xl bg-primary/5 p-3">
                      <p className="text-xs font-medium">
                        Success criteria
                      </p>

                      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted">
                        {(item as GoalMilestone).successCriteria}
                      </p>
                    </div>
                  )}

                <div className="flex flex-wrap items-center gap-2 border-t border-primary/10 pt-3">
                  {!archived && (
                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() => editItem(item)}
                      className={buttonClass}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  )}

                  {operations.map((nextOperation) => (
                    <button
                      key={nextOperation}
                      type="button"
                      disabled={!canManage}
                      onClick={() =>
                        manageItem(item, nextOperation)
                      }
                      className={`${buttonClass} ${
                        nextOperation === "complete" ||
                        nextOperation === "start" ||
                        nextOperation === "restore"
                          ? "bg-primary/10 text-primary"
                          : ""
                      }`}
                    >
                      {goalChildOperationLabels[nextOperation]}
                    </button>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {operation && (
        <GoalChildOperationDialog
          key={`${operation.selection.entity.id}:${operation.selection.operation}`}
          selection={operation.selection}
          actions={workspace.actions}
          milestones={workspace.allMilestones}
          saving={workspace.isSaving}
          error={workspace.mutationError}
          onCancel={closeOperation}
          onConfirm={handleOperation}
        />
      )}
    </section>
  );
}
