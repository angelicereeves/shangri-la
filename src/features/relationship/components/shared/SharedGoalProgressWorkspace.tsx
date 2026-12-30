"use client";

import { useState } from "react";

import type {
  SharedGoalContent,
} from "@/lib/validation/relationship/projections/goals";

import type {
  CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import {
  getGoalProgressEligibility,
  getGoalProgressRecordEligibility,
  type GoalCollaborationPermissions,
  type GoalProgressContext,
} from "../../client/collaboration/goalProgressEligibility";

import SharedGoalProgressEditor, {
  type GoalProgressEditorMode,
} from "./SharedGoalProgressEditor";

import {
  formatSharedLabel,
  SharedSection,
  SharedEmpty,
  SharedTruncationNotice,
} from "./SharedResourcePresentation";

interface Props {
  content: SharedGoalContent;
  permissions?: GoalCollaborationPermissions;
  target?: CollaborativeMutationTarget;
  mutation?: CollaborativeMutationController;
  editingDisabled?: boolean;
  otherEditorActive?: boolean;
  onEditorChange?: (active: boolean) => void;
}

type EditorSelection =
  | { mode: "record" }
  | {
      mode: Exclude<GoalProgressEditorMode, "record">;
      recordId: string;
    };

export default function SharedGoalProgressWorkspace({
  content,
  permissions,
  target,
  mutation,
  editingDisabled = false,
  otherEditorActive = false,
  onEditorChange,
}: Props) {
  const [activeEditor, setActiveEditor] =
    useState<EditorSelection | null>(null);

  const effectivePermissions = permissions ?? {
    canCollaborate: false,
    capabilities: [],
  };

  const context: GoalProgressContext = {
    status: content.goal.status,
    measurement: content.measurement,
    concurrency: content.concurrency,
  };

  const eligibility = getGoalProgressEligibility(
    effectivePermissions,
    context,
  );

  const canOpenEditor =
    !activeEditor &&
    !otherEditorActive &&
    !editingDisabled &&
    target !== undefined &&
    mutation !== undefined &&
    !mutation.busy &&
    !mutation.uncertain &&
    !mutation.isLocked();

  function openEditor(selection: EditorSelection) {
    if (!canOpenEditor) {
      return;
    }

    mutation?.clearError();
    setActiveEditor(selection);
    onEditorChange?.(true);
  }

  function closeEditor() {
    setActiveEditor(null);
    onEditorChange?.(false);
  }

  const activeRecord =
    activeEditor && activeEditor.mode !== "record"
      ? content.progressHistory.items.find(
          (record) =>
            record.id === activeEditor.recordId,
        ) ?? null
      : null;

  return (
    <SharedSection title="Progress history">
      {eligibility.canRecordProgress &&
        target &&
        mutation && (
          <button
            type="button"
            className="button-primary"
            disabled={!canOpenEditor}
            onClick={() =>
              openEditor({ mode: "record" })
            }
          >
            Record progress
          </button>
        )}

      {activeEditor && target && mutation && (
        <SharedGoalProgressEditor
          mode={activeEditor.mode}
          context={context}
          record={activeRecord}
          permissions={effectivePermissions}
          target={target}
          mutation={mutation}
          disabled={editingDisabled || otherEditorActive}
          onClose={closeEditor}
        />
      )}

      {content.progressHistory.items.length === 0 && (
        <SharedEmpty>
          No shared progress records.
        </SharedEmpty>
      )}

      <div className="divide-y divide-border">
        {content.progressHistory.items.map((record) => {
          const recordEligibility =
            getGoalProgressRecordEligibility(
              effectivePermissions,
              context,
              record,
            );

          return (
            <article
              key={record.id}
              className="space-y-3 py-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium">
                    {record.effectiveDateKey}
                  </p>

                  <p className="text-sm text-muted">
                    {formatSharedLabel(record.status)}
                  </p>
                </div>

                <span className="font-semibold">
                  {record.formattedValue ?? "—"}
                </span>
              </div>

              {target && mutation && (
                <div className="flex flex-wrap gap-2">
                  {recordEligibility.canCorrect && (
                    <button
                      type="button"
                      className="button-secondary"
                      disabled={!canOpenEditor}
                      onClick={() =>
                        openEditor({
                          mode: "correct",
                          recordId: record.id,
                        })
                      }
                    >
                      Correct
                    </button>
                  )}

                  {recordEligibility.canVoid && (
                    <button
                      type="button"
                      className="button-secondary"
                      disabled={!canOpenEditor}
                      onClick={() =>
                        openEditor({
                          mode: "void",
                          recordId: record.id,
                        })
                      }
                    >
                      Void
                    </button>
                  )}

                  {recordEligibility.canRestore && (
                    <button
                      type="button"
                      className="button-secondary"
                      disabled={!canOpenEditor}
                      onClick={() =>
                        openEditor({
                          mode: "restore",
                          recordId: record.id,
                        })
                      }
                    >
                      Restore
                    </button>
                  )}
                </div>
              )}

              {recordEligibility.requiresHistoricalMeasurement && (
                <p className="text-xs text-muted">
                  Correction requires the historical
                  measurement configuration.
                </p>
              )}
            </article>
          );
        })}
      </div>

      {content.progressHistory.hasMore && (
        <SharedTruncationNotice />
      )}
    </SharedSection>
  );
}
