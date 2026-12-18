"use client";

import { useRef, useState } from "react";
import { X, LoaderCircle } from "lucide-react";

import type {
  GrowthCareerDirection,
  GrowthCareerRole,
} from "@/types/growth/career";

import type { GrowthSkill } from "@/types/growth/skills";
import type { GrowthPath } from "@/types/growth/paths";

import type {
  OrganizationHierarchy,
} from "../../shared/organizationHierarchy";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
} from "../../shared/organizationSelection";

import {
  createCareerDirectionDraft,
  createCareerRoleDraft,
  getCareerDirectionChanges,
  getCareerRoleChanges,
  hasCareerChanges,
  buildCreateCareerDirectionRequest,
  buildUpdateCareerDirectionRequest,
  buildCreateCareerRoleRequest,
  buildUpdateCareerRoleRequest,
  type CareerDirectionDraft,
  type CareerRoleDraft,
} from "../../shared/careerEditorRequests";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useUnsavedDraftProtection,
} from "@/hooks/useUnsavedDraftProtection";

import {
  useOperationCompletion,
} from "@/hooks/useOperationCompletion";

import GrowthOrganizationSelector from "../shared/GrowthOrganizationSelector";
import GrowthMultiSelector from "../shared/GrowthMultiSelector";
import CareerSkillRequirementsEditor from "./CareerSkillRequirementsEditor";

type Selection =
  | {
      kind: "direction";
      original?: GrowthCareerDirection;
    }
  | {
      kind: "role";
      original?: GrowthCareerRole;
    };

interface Props {
  selection: Selection;
  hierarchy: OrganizationHierarchy;
  skills: readonly GrowthSkill[];
  paths: readonly GrowthPath[];
  directions: readonly GrowthCareerDirection[];
  canSubmit: boolean;
  onClose: () => void;
}

type Draft =
  CareerDirectionDraft & CareerRoleDraft;

function createDraft(selection: Selection): Draft {
  return {
    ...createCareerDirectionDraft(
      selection.kind === "direction"
        ? selection.original
        : undefined,
    ),
    ...createCareerRoleDraft(
      selection.kind === "role"
        ? selection.original
        : undefined,
    ),
    ...(selection.kind === "direction"
      ? createCareerDirectionDraft(selection.original)
      : createCareerRoleDraft(selection.original)),
  };
}

export default function CareerPlanningEditor({
  selection,
  hierarchy,
  skills,
  paths,
  directions,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const [initial] = useState(
    () => createDraft(selection),
  );

  const [draft, setDraft] = useState(initial);

  const [error, setError] =
    useState<string | null>(null);

  const [operationId, setOperationId] =
    useState<string | null>(null);

  const submissionLock = useRef(false);

  const dirty =
    JSON.stringify(initial) !== JSON.stringify(draft);

  const saving =
    mutation.isSaving ||
    mutation.hasPendingRetry;

  const disabled = saving || !canSubmit;

  const hasChanges = selection.original
    ? selection.kind === "direction"
      ? hasCareerChanges(
          getCareerDirectionChanges(
            selection.original,
            draft,
          ),
        )
      : hasCareerChanges(
          getCareerRoleChanges(
            selection.original,
            draft,
          ),
        )
    : true;

  const valid =
    draft.title.trim().length > 0 &&
    hasChanges;

  const completed = useOperationCompletion({
    operationId,
    completedOperationId: mutation.completedOperationId,
    onComplete: onClose,
  });

  const { canLeave } = useUnsavedDraftProtection({
    dirty: dirty && !completed,
    saving,
    isSubmissionLocked: () =>
      submissionLock.current ||
      mutation.hasUnresolvedOperation(),
    description:
      "Your unsaved career planning changes will be lost.",
  });

  function update<Field extends keyof Draft>(
    field: Field,
    value: Draft[Field],
  ) {
    setDraft(current => ({
      ...current,
      [field]: value,
    }));

    setError(null);
  }

  async function close() {
    if (
      saving ||
      submissionLock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    if (await canLeave()) {
      onClose();
    }
  }

  async function submit() {
    if (
      disabled ||
      !valid ||
      submissionLock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    setError(null);

    const parsed =
      selection.kind === "direction"
        ? selection.original
          ? buildUpdateCareerDirectionRequest(
              selection.original,
              draft,
            )
          : buildCreateCareerDirectionRequest(draft)
        : selection.original
          ? buildUpdateCareerRoleRequest(
              selection.original,
              draft,
            )
          : buildCreateCareerRoleRequest(draft);

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ??
          "Please review your changes.",
      );

      return;
    }

    submissionLock.current = true;
    setOperationId(parsed.data.operationId);

    try {
      const request = parsed.data;

      switch (request.operationType) {
        case "career.createDirection":
          await mutation.execute(request);
          break;

        case "career.updateDirection":
          await mutation.execute(request);
          break;

        case "career.createRole":
          await mutation.execute(request);
          break;

        case "career.updateRole":
          await mutation.execute(request);
          break;
      }
    } finally {
      submissionLock.current = false;
    }
  }

  const label =
    selection.kind === "direction"
      ? "career direction"
      : "career role";

  const organizationOptions =
    getGrowthOrganizationOptions(hierarchy);

  const tagOptions =
    getGrowthTagOptions(hierarchy).map(tag => ({
      id: tag.id,
      label: tag.name,
      color: tag.color,
      available: tag.available,
    }));

  const skillOptions = skills.map(skill => ({
    id: skill.id,
    label: skill.title,
    description: skill.description,
    available: skill.archivedAt === undefined,
  }));

  const pathOptions = paths.map(path => ({
    id: path.id,
    label: path.title,
    description: path.description,
    available: path.archivedAt === undefined,
  }));

  const directionOptions = directions.map(direction => ({
    id: direction.id,
    label: direction.title,
    description: direction.description,
    available: direction.archivedAt === undefined,
  }));

  function textField(
    field:
      | "description"
      | "motivation"
      | "desiredOutcome"
      | "responsibilities"
      | "qualifications"
      | "notes",
    title: string,
    placeholder: string,
  ) {
    return (
      <label className="block space-y-2">
        <span className="text-sm font-medium">
          {title}
        </span>

        <textarea
          className="input-field min-h-28 w-full"
          value={draft[field]}
          maxLength={
            field === "notes"
              ? GROWTH_VALIDATION_LIMITS.notesLength
              : GROWTH_VALIDATION_LIMITS.descriptionLength
          }
          placeholder={placeholder}
          onChange={event =>
            update(field, event.target.value)
          }
        />
      </label>
    );
  }

  return (
    <section className="min-w-0 space-y-5 rounded-3xl border border-border bg-surface p-5 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-semibold">
            {selection.original ? "Edit" : "New"} {label}
          </h3>

          <p className="mt-1 text-sm text-muted">
            {selection.kind === "direction"
              ? "Define where you want your professional life to go."
              : "Identify a target role and the skills needed to pursue it."}
          </p>
        </div>

        <button
          type="button"
          className="button-ghost p-2"
          aria-label="Close career editor"
          disabled={saving}
          onClick={() => void close()}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {!canSubmit && (
        <p
          role="status"
          className="rounded-xl bg-warning/10 p-3 text-sm text-warning"
        >
          Saving is temporarily unavailable. Your draft
          has been preserved. Refresh the workspace or
          reopen the editor if the record has changed.
        </p>
      )}

      <form
        className="space-y-5"
        onSubmit={event => {
          event.preventDefault();
          void submit();
        }}
      >
        <fieldset
          disabled={disabled}
          className="space-y-5"
        >
          <label className="block space-y-2">
            <span className="text-sm font-medium">
              Title
            </span>

            <input
              required
              maxLength={GROWTH_VALIDATION_LIMITS.titleLength}
              className="input-field w-full"
              value={draft.title}
              placeholder={
                selection.kind === "direction"
                  ? "e.g. Software engineering"
                  : "e.g. Full-stack developer"
              }
              onChange={event =>
                update("title", event.target.value)
              }
            />
          </label>

          {textField(
            "description",
            "Description",
            "Describe this professional ambition.",
          )}

          {selection.kind === "direction" ? (
            <>
              {textField(
                "motivation",
                "Motivation",
                "Why is this career direction meaningful to you?",
              )}

              {textField(
                "desiredOutcome",
                "Desired outcome",
                "What would success look like?",
              )}

              <label className="block space-y-2">
                <span className="text-sm font-medium">
                  Target date
                </span>

                <input
                  type="date"
                  className="input-field w-full"
                  value={draft.targetDate}
                  onChange={event =>
                    update("targetDate", event.target.value)
                  }
                />
              </label>

              <GrowthMultiSelector
                label="Associated skills"
                options={skillOptions}
                selected={draft.skillIds}
                disabled={disabled}
                onChange={value =>
                  update("skillIds", [...value])
                }
              />

              <GrowthMultiSelector
                label="Development paths"
                options={pathOptions}
                selected={draft.pathIds}
                disabled={disabled}
                onChange={value =>
                  update("pathIds", [...value])
                }
              />
            </>
          ) : (
            <>
              {textField(
                "responsibilities",
                "Responsibilities",
                "What would this role involve?",
              )}

              {textField(
                "qualifications",
                "Qualifications",
                "What experience or qualifications are expected?",
              )}

              <GrowthMultiSelector
                label="Career directions"
                options={directionOptions}
                selected={draft.directionIds}
                disabled={disabled}
                onChange={value =>
                  update("directionIds", [...value])
                }
              />

              <CareerSkillRequirementsEditor
                requirements={draft.skillRequirements}
                skills={skills}
                disabled={disabled}
                onChange={value =>
                  update("skillRequirements", value)
                }
              />
            </>
          )}

          <GrowthOrganizationSelector
            value={draft.organization}
            options={organizationOptions}
            disabled={disabled}
            onChange={value =>
              update("organization", value)
            }
          />

          <GrowthMultiSelector
            label="Tags"
            options={tagOptions}
            selected={draft.tagIds}
            disabled={disabled}
            onChange={value =>
              update("tagIds", [...value])
            }
          />

          {textField(
            "notes",
            "Notes",
            "Additional thoughts, research or reminders...",
          )}

          <label className="flex items-center gap-3 rounded-xl border border-border p-3">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={draft.favorite}
              onChange={event =>
                update("favorite", event.target.checked)
              }
            />

            <span className="text-sm font-medium">
              Mark as favorite
            </span>
          </label>
        </fieldset>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-danger/10 p-3 text-sm text-danger"
          >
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
            disabled={disabled || !valid}
          >
            {saving && (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            )}

            {saving
              ? "Saving..."
              : selection.original
                ? "Save changes"
                : `Create ${label}`}
          </button>
        </div>
      </form>
    </section>
  );
}
