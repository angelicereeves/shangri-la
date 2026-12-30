"use client";

import { useState, type ComponentProps } from "react";

import type {
  GrowthChild,
  GrowthChildResourceType,
} from "../../client/collaboration/growthChildForm";

import {
  canAdvanceGrowthVersion,
  canEditGrowthLearningProgress,
  canManageGrowthChildren,
  canProgressGrowthChildren,
  type GrowthWorkspaceContent,
} from "../../client/collaboration/growthWorkspaceEligibility";

import SharedGrowthConfigurationWorkspace
  from "./SharedGrowthConfigurationWorkspace";

import SharedGrowthLearningProgressEditor
  from "./SharedGrowthLearningProgressEditor";

import SharedGrowthChildEditor, {
  type GrowthChildEditorMode,
} from "./SharedGrowthChildEditor";

import {
  formatSharedLabel,
  SharedSection,
  SharedEmpty,
  SharedTruncationNotice,
} from "./SharedResourcePresentation";

type ConfigurationProps =
  ComponentProps<typeof SharedGrowthConfigurationWorkspace>;

interface Props {
  resourceType: GrowthChildResourceType;
  content: GrowthWorkspaceContent;
  permissions?: ConfigurationProps["permissions"];
  target?: ConfigurationProps["target"];
  mutation?: ConfigurationProps["mutation"];
  editingDisabled?: boolean;
}

type ActiveEditor =
  | { kind: "configuration" }
  | { kind: "progress" }
  | {
      kind: "child";
      mode: GrowthChildEditorMode;
      child: GrowthChild | null;
    };

export default function SharedGrowthWorkspace({
  resourceType,
  content,
  permissions = {
    canCollaborate: false,
    capabilities: [],
  },
  target,
  mutation,
  editingDisabled = false,
}: Props) {
  const [active, setActive] =
    useState<ActiveEditor | null>(null);

  const learning = "units" in content ? content : null;
  const page = "units" in content
    ? content.units
    : content.steps;

  const children: readonly GrowthChild[] = page.items;

  const label = resourceType === "learning-item"
    ? "learning unit"
    : "path step";

  const resourceLabel = resourceType === "learning-item"
    ? "learning item"
    : "development path";

  const canManage =
    canManageGrowthChildren(permissions, content);

  const canProgress =
    canProgressGrowthChildren(permissions, content);

  const canOpen =
    !active &&
    !editingDisabled &&
    target !== undefined &&
    mutation !== undefined &&
    !mutation.busy &&
    !mutation.uncertain &&
    !mutation.isLocked();

  const nextOrder = children.length === 0
    ? 0
    : Math.max(...children.map(child => child.order)) + 1;

  function open(editor: ActiveEditor) {
    if (!canOpen || !mutation) return;

    mutation.clearError();
    setActive(editor);
  }

  function close() {
    setActive(null);
  }

  const selectedChild =
    active?.kind === "child" && active.child
      ? children.find(child => child.id === active.child?.id)
      : undefined;

  return (
    <div className="space-y-4">
      <SharedGrowthConfigurationWorkspace
        resourceType={resourceType}
        resourceLabel={resourceLabel}
        content={content}
        permissions={permissions}
        target={target}
        mutation={mutation}
        editingDisabled={editingDisabled}
        otherEditorActive={
          active !== null &&
          active.kind !== "configuration"
        }
        onEditorChange={editing =>
          setActive(
            editing ? { kind: "configuration" } : null,
          )
        }
      />

      {learning &&
        target &&
        mutation &&
        canEditGrowthLearningProgress(
          permissions,
          learning,
        ) && (
          <button
            type="button"
            className="btn-secondary"
            disabled={!canOpen}
            onClick={() => open({ kind: "progress" })}
          >
            Update learning progress
          </button>
        )}

      {active?.kind === "progress" &&
        learning &&
        target &&
        mutation && (
          <SharedGrowthLearningProgressEditor
            content={learning}
            permissions={permissions}
            target={target}
            mutation={mutation}
            disabled={editingDisabled}
            onClose={close}
          />
        )}

      <SharedSection
        title={learning
          ? "Learning units"
          : "Development steps"}
      >

        {permissions.canCollaborate &&
          (
            permissions.capabilities.includes("children.manage") ||
            permissions.capabilities.includes("children.progress")
          ) &&
          (
            content.status === "abandoned" ||
            (!learning && content.status === "completed")
          ) && (
            <p
              role="status"
              className="rounded-xl border border-border p-3 text-sm text-muted"
            >
              {learning
                ? "The owner must resume this learning item before its units can be modified."
                : "The owner must reopen this development path before its steps can be modified."}
            </p>
          )}

        {canManage && target && mutation && (
          <button
            type="button"
            className="btn-secondary"
            disabled={!canOpen || page.hasMore}
            onClick={() => open({
              kind: "child",
              mode: "create",
              child: null,
            })}
          >
            Add {label}
          </button>
        )}

        {children.length === 0 && (
          <SharedEmpty>
            No shared {label}s.
          </SharedEmpty>
        )}

        {children.map(child => (
          <article
            key={child.id}
            className="space-y-3 rounded-xl border border-border p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h4 className="break-words font-semibold">
                {child.title}
              </h4>

              <span className="badge">
                {formatSharedLabel(child.status)}
              </span>
            </div>

            {child.description && (
              <p className="whitespace-pre-wrap break-words text-sm text-muted">
                {child.description}
              </p>
            )}

            {"estimatedDurationMs" in child &&
              child.estimatedDurationMs !== null && (
                <p className="text-sm text-muted">
                  Estimated duration: {
                    Math.round(
                      child.estimatedDurationMs / 60000,
                    )
                  } minutes
                </p>
              )}

            {"targetCompletionDate" in child &&
              child.targetCompletionDate && (
                <p className="text-sm text-muted">
                  Target: {child.targetCompletionDate}
                </p>
              )}

            {target && mutation &&
              canAdvanceGrowthVersion(child.version) && (
                <div className="flex flex-wrap gap-2">
                  {canManage && (
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={!canOpen}
                      aria-label={`Edit ${child.title}`}
                      onClick={() => open({
                        kind: "child",
                        mode: "edit",
                        child,
                      })}
                    >
                      Edit
                    </button>
                  )}

                  {canProgress && (
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={!canOpen}
                      aria-label={`Update status for ${child.title}`}
                      onClick={() => open({
                        kind: "child",
                        mode: "progress",
                        child,
                      })}
                    >
                      Update status
                    </button>
                  )}

                  {canManage && !learning && (
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={!canOpen || page.hasMore}
                      aria-label={`Reorder ${child.title}`}
                      onClick={() => open({
                        kind: "child",
                        mode: "reorder",
                        child,
                      })}
                    >
                      Reorder
                    </button>
                  )}
                </div>
              )}
          </article>
        ))}

        {page.hasMore && <SharedTruncationNotice />}
      </SharedSection>

      {active?.kind === "child" &&
        target &&
        mutation && (
          <SharedGrowthChildEditor
            resourceType={resourceType}
            content={content}
            child={selectedChild ?? active.child}
            childAvailable={
              active.mode === "create" ||
              selectedChild !== undefined
            }
            mode={active.mode}
            nextOrder={nextOrder}
            permissions={permissions}
            target={target}
            mutation={mutation}
            disabled={editingDisabled}
            onClose={close}
          />
        )}
    </div>
  );
}
