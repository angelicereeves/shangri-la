"use client";

import { useRef, useState } from "react";
import { LoaderCircle, X } from "lucide-react";

import {
  GROWTH_CAREER_EXPERIENCE_TYPES,
  type GrowthCareerHistory,
  type GrowthCareerDirection,
  type GrowthCareerRole,
  type GrowthCareerExperienceType,
} from "@/types/growth/career";

import type { GrowthSkill } from "@/types/growth/skills";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import type {
  OrganizationHierarchy,
} from "../../shared/organizationHierarchy";

import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
} from "../../shared/organizationSelection";

import {
  createCareerHistoryDraft,
  isCareerHistoryDraftDirty,
  buildCreateCareerHistoryRequest,
  buildCorrectCareerHistoryRequest,
  type CareerHistoryDraft,
} from "../../shared/careerHistoryEditorRequests";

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
import CareerDateEditor from "./CareerDateEditor";

interface Props {
  original?: GrowthCareerHistory;
  hierarchy: OrganizationHierarchy;
  skills: readonly GrowthSkill[];
  directions: readonly GrowthCareerDirection[];
  roles: readonly GrowthCareerRole[];
  canSubmit: boolean;
  onClose: () => void;
}

export default function CareerHistoryEditor({
  original,
  hierarchy,
  skills,
  directions,
  roles,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const [initial] = useState(
    () => createCareerHistoryDraft(original),
  );

  const [draft, setDraft] = useState(initial);
  const [reason, setReason] = useState("");

  const [error, setError] =
    useState<string | null>(null);

  const [operationId, setOperationId] =
    useState<string | null>(null);

  const lock = useRef(false);

  const changed =
    isCareerHistoryDraftDirty(initial, draft);

  const dirty = changed || reason.trim().length > 0;

  const saving =
    mutation.isSaving ||
    mutation.hasPendingRetry;

  const disabled = saving || !canSubmit;

  const valid =
    draft.title.trim().length > 0 &&
    (!original || changed);

  const completed = useOperationCompletion({
    operationId,
    completedOperationId: mutation.completedOperationId,
    onComplete: onClose,
  });

  const { canLeave } = useUnsavedDraftProtection({
    dirty: dirty && !completed,
    saving,
    isSubmissionLocked: () =>
      lock.current ||
      mutation.hasUnresolvedOperation(),
    description:
      "Your unsaved professional experience changes will be lost.",
  });

  function update<Field extends keyof CareerHistoryDraft>(
    field: Field,
    value: CareerHistoryDraft[Field],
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
      lock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    if (await canLeave()) onClose();
  }

  async function submit() {
    if (
      disabled ||
      !valid ||
      lock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    setError(null);

    // Validate the complete resulting experience,
    // including date range and current-employment rules.
    const validation = buildCreateCareerHistoryRequest(
      draft,
      reason,
    );

    if (!validation.success) {
      setError(
        validation.error.issues[0]?.message ??
          "Please review your experience details.",
      );

      return;
    }

    const parsed = original
      ? buildCorrectCareerHistoryRequest(
          original,
          draft,
          reason,
        )
      : validation;

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ??
          "Unable to prepare experience changes.",
      );

      return;
    }

    lock.current = true;
    setOperationId(parsed.data.operationId);

    try {
      const request = parsed.data;

      switch (request.operationType) {
        case "career.createHistory":
          await mutation.execute(request);
          break;

        case "career.correctHistory":
          await mutation.execute(request);
          break;
      }
    } finally {
      lock.current = false;
    }
  }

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

  const directionOptions = directions.map(direction => ({
    id: direction.id,
    label: direction.title,
    description: direction.description,
    available: direction.archivedAt === undefined,
  }));

  const roleOptions = roles.map(role => ({
    id: role.id,
    label: role.title,
    description: role.description,
    available: role.archivedAt === undefined,
  }));

  function textField(
    field:
      | "title"
      | "organizationName"
      | "location",
    label: string,
    placeholder: string,
  ) {
    return (
      <label className="block min-w-0 space-y-2">
        <span className="text-sm font-medium">
          {label}
        </span>

        <input
          className="input-field w-full"
          required={field === "title"}
          maxLength={GROWTH_VALIDATION_LIMITS.titleLength}
          value={draft[field]}
          placeholder={placeholder}
          onChange={event =>
            update(field, event.target.value)
          }
        />
      </label>
    );
  }

  function longTextField(
    field:
      | "description"
      | "responsibilities"
      | "accomplishments"
      | "notes",
    label: string,
    placeholder: string,
  ) {
    return (
      <label className="block space-y-2">
        <span className="text-sm font-medium">
          {label}
        </span>

        <textarea
          className="input-field min-h-28 w-full"
          maxLength={
            field === "description"
              ? GROWTH_VALIDATION_LIMITS.descriptionLength
              : GROWTH_VALIDATION_LIMITS.notesLength
          }
          value={draft[field]}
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
            {original
              ? "Edit professional experience"
              : "Record professional experience"}
          </h3>

          <p className="mt-1 text-sm text-muted">
            {original
              ? "Changes preserve the previous revision of this experience."
              : "Document your professional journey, responsibilities and accomplishments."}
          </p>
        </div>

        <button
          type="button"
          className="button-ghost p-2"
          aria-label="Close experience editor"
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
          Saving is temporarily unavailable.
          Your draft has been preserved.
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
          {textField(
            "title",
            "Position or experience title",
            "e.g. Full-stack developer",
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {textField(
              "organizationName",
              "Company or organization",
              "Organization name",
            )}

            <label className="block space-y-2">
              <span className="text-sm font-medium">
                Experience type
              </span>

              <select
                className="input-field w-full"
                value={draft.experienceType}
                onChange={event =>
                  update(
                    "experienceType",
                    event.target.value as GrowthCareerExperienceType,
                  )
                }
              >
                {GROWTH_CAREER_EXPERIENCE_TYPES.map(type => (
                  <option key={type} value={type}>
                    {type.replaceAll("-", " ")}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {textField(
            "location",
            "Location",
            "City, country or remote",
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <CareerDateEditor
              label="Start date"
              value={draft.startDate}
              disabled={disabled}
              onChange={value =>
                update("startDate", value)
              }
            />

            {!draft.isCurrent && (
              <CareerDateEditor
                label="End date"
                value={draft.endDate}
                disabled={disabled}
                onChange={value =>
                  update("endDate", value)
                }
              />
            )}
          </div>

          <label className="flex items-center gap-3 rounded-xl border border-border p-3">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={draft.isCurrent}
              onChange={event =>
                update("isCurrent", event.target.checked)
              }
            />

            <span className="text-sm font-medium">
              This experience is ongoing
            </span>
          </label>

          {longTextField(
            "description",
            "Description",
            "Describe your professional experience.",
          )}

          {longTextField(
            "responsibilities",
            "Responsibilities",
            "What were your primary responsibilities?",
          )}

          {longTextField(
            "accomplishments",
            "Accomplishments",
            "What did you achieve or contribute?",
          )}

          <GrowthMultiSelector
            label="Skills used or developed"
            options={skillOptions}
            selected={draft.skillIds}
            disabled={disabled}
            onChange={value =>
              update("skillIds", [...value])
            }
          />

          <GrowthMultiSelector
            label="Related career directions"
            options={directionOptions}
            selected={draft.directionIds}
            disabled={disabled}
            onChange={value =>
              update("directionIds", [...value])
            }
          />

          <GrowthMultiSelector
            label="Related career roles"
            options={roleOptions}
            selected={draft.roleIds}
            disabled={disabled}
            onChange={value =>
              update("roleIds", [...value])
            }
          />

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

          {longTextField(
            "notes",
            "Notes",
            "Additional details or personal reflections...",
          )}

          {original && (
            <label className="block space-y-2">
              <span className="text-sm font-medium">
                Reason for correction (optional)
              </span>

              <textarea
                className="input-field min-h-20 w-full"
                maxLength={GROWTH_VALIDATION_LIMITS.notesLength}
                value={reason}
                placeholder="Why are you updating this record?"
                onChange={event => {
                  setReason(event.target.value);
                  setError(null);
                }}
              />
            </label>
          )}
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
              : original
                ? "Save changes"
                : "Record experience"}
          </button>
        </div>
      </form>
    </section>
  );
}
