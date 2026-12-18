import {
  Archive,
  Layers,
  RotateCcw,
  Brain,
  CheckCircle2,
  ClipboardCheck,
  GitBranch,
  Pencil,
  Star,
  Target,
} from "lucide-react";

import type {
  GrowthSkill,
} from "@/types/growth/skills";

import {
  getSkillTargetProgress,
  MAX_SKILL_PROFICIENCY,
} from "../../shared/skillPresentation";

import {
  GROWTH_PROFICIENCY_LABELS,
} from "@/config/growth";

import type {
  GrowthOrganizationOption,
  GrowthTagOption,
} from "../../shared/organizationSelection";

import {
  getOrganizationReferenceLabel,
} from "../../shared/organizationSelection";

export default function SkillCard({
  skill,
  actionsDisabled = false,
  onEdit,
  onAssessments,
  onLifecycle,
  organizationOptions,
  tagOptions,
}: {
  skill: GrowthSkill;
  actionsDisabled?: boolean;
  onEdit: (skill: GrowthSkill) => void;
  onAssessments: (skill: GrowthSkill) => void;
  onLifecycle: (skill: GrowthSkill) => void;
  organizationOptions: readonly GrowthOrganizationOption[];
  tagOptions: readonly GrowthTagOption[];
}) {
  const archived = skill.archivedAt !== undefined;

  const targetProgress =
    getSkillTargetProgress(skill);

  const targetReached =
    skill.targetProficiency !== undefined &&
    skill.currentProficiency >=
      skill.targetProficiency;

  return (
    <article className="flex min-w-0 flex-col gap-5 rounded-2xl border border-border bg-surface p-5 transition-shadow hover:shadow-sm">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Brain className="h-5 w-5" aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1">
          <h3 className="break-words font-semibold">
            {skill.title}
          </h3>

          <p className="mt-1 text-xs text-muted">
            {GROWTH_PROFICIENCY_LABELS[
              skill.currentProficiency
            ]}
          </p>
        </div>

        {skill.favorite && (
          <Star
            className="h-5 w-5 shrink-0 fill-current text-warning"
            aria-label="Favorite"
          />
        )}
      </div>

      {skill.organization && (
        <p className="flex items-start gap-2 text-xs text-muted">
          <Layers className="h-4 w-4 shrink-0 text-primary" />

          <span className="break-words">
            {getOrganizationReferenceLabel(
              organizationOptions,
              skill.organization,
            )}
          </span>
        </p>
      )}

      {skill.description && (
        <p className="line-clamp-3 break-words text-sm leading-relaxed text-muted">
          {skill.description}
        </p>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium">
            Current proficiency
          </span>

          <span className="text-muted">
            {skill.currentProficiency}/
            {MAX_SKILL_PROFICIENCY}
          </span>
        </div>

        <div
          className="flex gap-1.5"
          role="progressbar"
          aria-label="Current proficiency"
          aria-valuemin={0}
          aria-valuemax={MAX_SKILL_PROFICIENCY}
          aria-valuenow={skill.currentProficiency}
        >
          {Array.from(
            { length: MAX_SKILL_PROFICIENCY },
            (_, index) => (
              <div
                key={index}
                className={`h-2.5 flex-1 rounded-full ${
                  index < skill.currentProficiency
                    ? "bg-primary"
                    : "bg-surface-secondary"
                }`}
              />
            ),
          )}
        </div>

        {skill.targetProficiency !== undefined ? (
          <div className="rounded-xl bg-surface-secondary p-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-1.5">
                <Target className="h-4 w-4 text-primary" />
                Target: {GROWTH_PROFICIENCY_LABELS[
                  skill.targetProficiency
                ]}
              </span>

              <span className="font-medium">
                {skill.currentProficiency}/{skill.targetProficiency}
              </span>
            </div>

            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-border"
              role="progressbar"
              aria-label="Target proficiency progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={targetProgress ?? 0}
            >
              <div
                className="h-full rounded-full bg-primary"
                style={{
                  width: `${targetProgress ?? 0}%`,
                }}
              />
            </div>

            {targetReached && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-success">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Target reached
              </p>
            )}
          </div>
        ) : (
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Target className="h-4 w-4" />
            No proficiency target set
          </p>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-4">
        {skill.dependencyIds.length > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface-secondary px-2.5 py-1.5 text-xs text-muted">
            <GitBranch className="h-3.5 w-3.5" />
            {skill.dependencyIds.length} dependencies
          </span>
        )}

        {skill.tagIds.map((id) => {
          const tag = tagOptions.find(
            (option) => option.id === id,
          );

          return (
            <span
              key={id}
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-surface-secondary px-2.5 py-1.5 text-xs"
            >
              {tag?.color && (
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: tag.color }}
                />
              )}

              <span className="break-all">
                {tag?.name ?? "Unavailable tag"}
                {tag && !tag.available ? " (archived)" : ""}
              </span>
            </span>
          );
        })}

        {archived ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface-secondary px-2.5 py-1.5 text-xs text-muted">
            <Archive className="h-3.5 w-3.5" />
            Archived
          </span>
        ) : (
          <span className="rounded-lg bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary">
            Active
          </span>
        )}
      </div>

      <button
        type="button"
        disabled={actionsDisabled}
        onClick={() => onAssessments(skill)}
        className="button-secondary inline-flex w-full items-center justify-center gap-2"
      >
        <ClipboardCheck className="h-4 w-4" />
        Assessments
      </button>

      {!archived && (
        <button
          type="button"
          disabled={actionsDisabled}
          onClick={() => onEdit(skill)}
          className="button-secondary inline-flex w-full items-center justify-center gap-2"
        >
          <Pencil className="h-4 w-4" />
          Edit skill
        </button>
      )}
      <button
        type="button"
        disabled={actionsDisabled}
        onClick={() => onLifecycle(skill)}
        className="button-ghost inline-flex w-full items-center justify-center gap-2 text-sm text-muted"
      >
        {archived
          ? <RotateCcw className="h-4 w-4" />
          : <Archive className="h-4 w-4" />}

        {archived ? "Restore skill" : "Archive skill"}
      </button>
    </article>
  );
}
