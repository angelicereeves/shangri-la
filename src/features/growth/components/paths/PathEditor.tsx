"use client";

import { useMemo, useRef, useState } from "react";
import { LoaderCircle, X } from "lucide-react";

import type { GrowthPath } from "@/types/growth/paths";
import type { GrowthSkill } from "@/types/growth/skills";

import type {
  OrganizationHierarchy,
} from "../../shared/organizationHierarchy";

import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
} from "../../shared/organizationSelection";

import GrowthOrganizationSelector from "../shared/GrowthOrganizationSelector";
import GrowthMultiSelector from "../shared/GrowthMultiSelector";

import { useUnsavedDraftProtection } from "@/hooks/useUnsavedDraftProtection";
import { useOperationCompletion } from "@/hooks/useOperationCompletion";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  createPathDraft,
  isPathDraftDirty,
  buildCreatePathRequest,
  buildUpdatePathRequest,
  getPathChanges,
  type PathDraft,
} from "../../shared/pathEditorRequests";

interface Props {
  original?: GrowthPath;
  hierarchy: OrganizationHierarchy;
  skills: readonly GrowthSkill[];
  associationsReady: boolean;
  onClose: () => void;
}

const inputClass =
  "w-full rounded-xl border border-border bg-surface-secondary px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";

export default function PathEditor({
  original,
  hierarchy,
  skills,
  associationsReady,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const [initial] = useState(() => createPathDraft(original));
  const [draft, setDraft] = useState(() => createPathDraft(original));
  const [error, setError] = useState<string | null>(null);
  const [operationId, setOperationId] = useState<string | null>(null);

  const submissionLock = useRef(false);

  const dirty = isPathDraftDirty(initial, draft);

  const saving =
    mutation.isSaving || mutation.hasPendingRetry;

  const disabled = saving || !associationsReady;

  const hasChanges = original
    ? Object.keys(getPathChanges(original, draft)).length > 0
    : draft.title.trim().length > 0;

  const { canLeave } = useUnsavedDraftProtection({
    dirty,
    saving,
    isSubmissionLocked: () => submissionLock.current,
    description: "Your development path changes have not been saved.",
  });

  useOperationCompletion({
    operationId,
    completedOperationId: mutation.completedOperationId,
    onComplete: onClose,
  });

  const organizationOptions = useMemo(
    () => getGrowthOrganizationOptions(hierarchy),
    [hierarchy],
  );

  const tagOptions = useMemo(
    () => getGrowthTagOptions(hierarchy).map((tag) => ({
      id: tag.id,
      label: tag.name,
      color: tag.color,
      available: tag.available,
    })),
    [hierarchy],
  );

  const skillOptions = useMemo(
    () => skills.map((skill) => ({
      id: skill.id,
      label: skill.title,
      description: skill.description,
      available: skill.archivedAt === undefined,
    })),
    [skills],
  );

  function update<K extends keyof PathDraft>(
    key: K,
    value: PathDraft[K],
  ) {
    setDraft((current) => ({ ...current, [key]: value }));
    setError(null);
  }

  async function close() {
    if (await canLeave()) {
      onClose();
    }
  }

  async function submit() {
    if (
      disabled ||
      !hasChanges ||
      submissionLock.current ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    const parsed = original
      ? buildUpdatePathRequest(original, draft)
      : buildCreatePathRequest(draft);

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ??
        "Please review your development path.",
      );
      return;
    }

    submissionLock.current = true;
    setError(null);

    try {
      const request = parsed.data;

      setOperationId(request.operationId);

      switch (request.operationType) {
        case "path.createPath":
          await mutation.execute(request);
          break;

        case "path.updatePath":
          await mutation.execute(request);
          break;
      }
    } finally {
      submissionLock.current = false;
    }
  }

  return (
    <section className="min-w-0 space-y-5 rounded-3xl border border-border bg-surface p-5 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-semibold">
            {original ? "Edit development path" : "Create development path"}
          </h3>

          <p className="mt-1 text-sm text-muted">
            Define what you want to accomplish and connect it to your growth.
          </p>
        </div>

        <button
          type="button"
          className="button-ghost p-2"
          aria-label="Close development path editor"
          disabled={saving}
          onClick={() => void close()}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {!associationsReady && (
        <p role="status" className="text-sm text-warning">
          Association information is unavailable. Your draft will be preserved.
        </p>
      )}

      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={disabled} className="min-w-0 space-y-5">
          <label className="block space-y-2">
            <span className="text-sm font-medium">Path title</span>

            <input
              required
              maxLength={200}
              className={inputClass}
              value={draft.title}
              placeholder="e.g. Become fluent in Albanian"
              onChange={(event) => update("title", event.target.value)}
            />
          </label>

          <label className="block space-y-2">
            <span className="text-sm font-medium">Description</span>

            <textarea
              rows={3}
              maxLength={5000}
              className={inputClass}
              value={draft.description}
              placeholder="What would you like to achieve?"
              onChange={(event) => update("description", event.target.value)}
            />
          </label>

          <label className="block space-y-2">
            <span className="text-sm font-medium">
              Target completion date
            </span>

            <input
              type="date"
              className={inputClass}
              value={draft.targetCompletionDate}
              onChange={(event) =>
                update("targetCompletionDate", event.target.value)
              }
            />
          </label>

          <GrowthOrganizationSelector
            value={draft.organization}
            options={organizationOptions}
            onChange={(value) => update("organization", value)}
          />

          <GrowthMultiSelector
            label="Related skills"
            description="Skills you want to develop through this path."
            options={skillOptions}
            selected={draft.skillIds}
            onChange={(value) => update("skillIds", [...value])}
          />

          <GrowthMultiSelector
            label="Tags"
            options={tagOptions}
            selected={draft.tagIds}
            onChange={(value) => update("tagIds", [...value])}
          />

          <label className="block space-y-2">
            <span className="text-sm font-medium">Notes</span>

            <textarea
              rows={4}
              maxLength={10000}
              className={inputClass}
              value={draft.notes}
              onChange={(event) => update("notes", event.target.value)}
            />
          </label>

          <label className="flex items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={draft.favorite}
              onChange={(event) => update("favorite", event.target.checked)}
            />
            Add to favorites
          </label>
        </fieldset>

        {error && (
          <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">
          <button
            type="button"
            className="button-secondary"
            disabled={saving}
            onClick={() => void close()}
          >
            Cancel
          </button>

          <button
            type="submit"
            className="button-primary inline-flex items-center gap-2"
            disabled={disabled || !hasChanges}
          >
            {mutation.isSaving && (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            )}

            {original ? "Save changes" : "Create path"}
          </button>
        </div>
      </form>
    </section>
  );
}
