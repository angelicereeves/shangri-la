"use client";

import { useState } from "react";

import { GROWTH_VALIDATION_LIMITS } from "@/config/growth";

import type {
  SharedGrowthPathStep,
} from "@/lib/validation/relationship/projections/growth";

import type {
  CollaborativeMutationTarget,
  CollaborativeMutationDraft,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import type {
  GrowthCollaborationPermissions,
} from "../../client/collaboration/growthConfigurationEligibility";

import {
  buildGrowthChildCreateDraft,
  buildGrowthChildUpdateDraft,
  buildGrowthChildProgressDraft,
  buildGrowthPathReorderDraft,
  createInitialGrowthChildForm,
  isGrowthChildFormDirty,
  type GrowthChild,
  type GrowthChildForm,
  type GrowthChildStatus,
  type GrowthChildResourceType,
} from "../../client/collaboration/growthChildForm";

import {
  canAdvanceGrowthVersion,
  canManageGrowthChildren,
  canProgressGrowthChildren,
  getGrowthWorkspaceFingerprint,
  type GrowthWorkspaceContent,
} from "../../client/collaboration/growthWorkspaceEligibility";

import SharedCollaborativeEditorShell
  from "./SharedCollaborativeEditorShell";

export type GrowthChildEditorMode =
  | "create"
  | "edit"
  | "progress"
  | "reorder";

interface Props {
  resourceType: GrowthChildResourceType;
  content: GrowthWorkspaceContent;
  child: GrowthChild | null;
  childAvailable: boolean;
  mode: GrowthChildEditorMode;
  nextOrder: number;
  permissions: GrowthCollaborationPermissions;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  disabled: boolean;
  onClose: () => void;
}

export default function SharedGrowthChildEditor({
  resourceType,
  content,
  child,
  childAvailable,
  mode,
  nextOrder,
  permissions,
  target,
  mutation,
  disabled,
  onClose,
}: Props) {
  const isLearning = resourceType === "learning-item";
  const label = isLearning ? "learning unit" : "path step";

  const [original] = useState(() => ({
    parent: {
      id: target.resource.resourceId,
      version: content.version,
    },
    child: child ? { ...child } : null,
    form: createInitialGrowthChildForm(child, nextOrder),
  }));

  const [form, setForm] = useState(original.form);

  const [status, setStatus] = useState<GrowthChildStatus>(
    (original.child?.status ?? "not-started") as GrowthChildStatus,
  );

  function update<K extends keyof GrowthChildForm>(
    field: K,
    value: GrowthChildForm[K],
  ) {
    setForm(previous => ({
      ...previous,
      [field]: value,
    }));
  }

  const dirty = mode === "progress"
    ? status !== original.child?.status
    : isGrowthChildFormDirty(form, original.form);

  const eligible =
    (mode === "progress"
      ? canProgressGrowthChildren(permissions, content)
      : canManageGrowthChildren(permissions, content)) &&
    (mode === "create" ||
      (
        childAvailable &&
        child !== null &&
        canAdvanceGrowthVersion(child.version)
      ));

  function createDraft(): CollaborativeMutationDraft {
    if (mode === "create") {
      return buildGrowthChildCreateDraft(
        resourceType,
        original.parent,
        form,
      );
    }

    if (!original.child) {
      throw new Error("The selected child is unavailable.");
    }

    if (mode === "edit") {
      return buildGrowthChildUpdateDraft(
        resourceType,
        original.parent,
        original.child,
        form,
      );
    }

    if (mode === "progress") {
      return buildGrowthChildProgressDraft(
        resourceType,
        original.parent,
        original.child,
        status,
      );
    }

    if (resourceType !== "path") {
      throw new Error("Invalid reorder operation.");
    }

    if (!/^\d+$/.test(form.order.trim())) {
      throw new Error("Enter a valid position.");
    }

    return buildGrowthPathReorderDraft(
      original.parent,
      original.child as SharedGrowthPathStep,
      Number(form.order),
    );
  }

  let error: string | null = null;

  try {
    createDraft();
  } catch (cause) {
    error = cause instanceof Error
      ? cause.message
      : "Invalid child changes.";
  }

  const title = {
    create: `Add ${label}`,
    edit: `Edit ${label}`,
    progress: `Update ${label} status`,
    reorder: `Reorder ${label}`,
  }[mode];

  return (
    <SharedCollaborativeEditorShell
      resourceLabel={label}
      title={title}
      description={
        original.child
          ? original.child.title
          : `Create a new shared ${label}.`
      }
      target={target}
      mutation={mutation}
      eligible={eligible}
      disabled={disabled}
      dirty={dirty}
      valid={error === null}
      resourceFingerprint={JSON.stringify({
        parent: getGrowthWorkspaceFingerprint(content),
        child,
        childAvailable,
      })}
      draftFingerprint={JSON.stringify({ form, status })}
      createDraft={createDraft}
      successTitle={`${label[0].toUpperCase()}${label.slice(1)} updated`}
      onClose={onClose}
    >
      {(mode === "create" || mode === "edit") && (
        <>
          <label className="block space-y-1">
            <span className="text-sm font-medium">
              Title
            </span>
            <input
              type="text"
              className="input w-full"
              maxLength={GROWTH_VALIDATION_LIMITS.titleLength}
              value={form.title}
              onChange={event =>
                update("title", event.target.value)
              }
              required
            />
          </label>

          <label className="block space-y-1">
            <span className="text-sm font-medium">
              Description
            </span>
            <textarea
              className="input w-full resize-y"
              rows={4}
              maxLength={GROWTH_VALIDATION_LIMITS.descriptionLength}
              value={form.description}
              onChange={event =>
                update("description", event.target.value)
              }
            />
          </label>
        </>
      )}

      {(
        mode === "reorder" ||
        (
          isLearning &&
          (mode === "create" || mode === "edit")
        )
      ) && (
        <label className="block space-y-1">
          <span className="text-sm font-medium">
            Order
          </span>
          <input
            type="number"
            className="input w-full"
            min={0}
            step={1}
            value={form.order}
            onChange={event =>
              update("order", event.target.value)
            }
            required
          />
          <span className="text-xs text-muted">
            Ordering starts at zero.
          </span>
        </label>
      )}

      {isLearning && mode === "create" && (
        <label className="block space-y-1">
          <span className="text-sm font-medium">
            Estimated duration in minutes
          </span>
          <input
            type="number"
            className="input w-full"
            min={0}
            step="any"
            value={form.estimatedDurationMinutes}
            onChange={event =>
              update(
                "estimatedDurationMinutes",
                event.target.value,
              )
            }
            placeholder="Optional"
          />
        </label>
      )}

      {mode === "progress" && (
        <label className="block space-y-1">
          <span className="text-sm font-medium">
            Status
          </span>

          <select
            className="input w-full"
            value={status}
            onChange={event =>
              setStatus(
                event.target.value as GrowthChildStatus,
              )
            }
          >
            <option value="not-started">Not started</option>
            <option value="in-progress">In progress</option>
            <option value="completed">Completed</option>
          </select>
        </label>
      )}

      {!childAvailable && mode !== "create" && (
        <p role="alert" className="text-sm text-danger">
          This item is no longer available. Your draft
          has been preserved.
        </p>
      )}

      {!isLearning && mode === "progress" && (
        <p className="text-xs text-muted">
          Existing path requirements may restrict
          status changes.
        </p>
      )}

      {dirty && error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </SharedCollaborativeEditorShell>
  );
}
