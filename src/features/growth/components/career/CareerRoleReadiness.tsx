"use client";

import { useMemo } from "react";

import {
  CheckCircle2,
  TrendingUp,
  CircleHelp,
  AlertCircle,
} from "lucide-react";

import type {
  GrowthCareerRole,
} from "@/types/growth/career";

import type {
  GrowthSkill,
} from "@/types/growth/skills";

import {
  calculateGrowthCareerRoleReadiness,
} from "../../shared/careerRoleReadiness";

interface Props {
  role: GrowthCareerRole;
  skills: readonly GrowthSkill[];
  ready: boolean;
}

function formatPercentage(value: number | undefined) {
  return value === undefined
    ? "—"
    : `${Math.round(value)}%`;
}

export default function CareerRoleReadiness({
  role,
  skills,
  ready,
}: Props) {
  const readiness = useMemo(
    () => ready
      ? calculateGrowthCareerRoleReadiness(role, skills)
      : null,
    [role, skills, ready],
  );

  if (!readiness) {
    return (
      <p className="text-sm text-muted" role="status">
        Skill readiness is currently unavailable.
      </p>
    );
  }

  const { counts, metrics, requirements } = readiness;

  if (counts.totalRequirements === 0) {
    return (
      <div className="rounded-xl border border-border p-4">
        <p className="text-sm text-muted">
          Add skill requirements to evaluate your readiness
          for this role.
        </p>
      </div>
    );
  }

  const satisfaction =
    metrics.requirementSatisfactionPercentage ?? 0;

  return (
    <section className="space-y-4 rounded-2xl border border-border p-4">
      <div className="flex items-center gap-2">
        <TrendingUp
          className="h-5 w-5 text-primary"
          aria-hidden="true"
        />
        <h3 className="font-semibold">
          Skill readiness
        </h3>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-primary/5 p-3">
          <p className="text-xs text-muted">
            Requirements satisfied
          </p>
          <p className="mt-1 text-2xl font-semibold">
            {formatPercentage(
              metrics.requirementSatisfactionPercentage,
            )}
          </p>
        </div>

        <div className="rounded-xl bg-primary/5 p-3">
          <p className="text-xs text-muted">
            Assessment coverage
          </p>
          <p className="mt-1 text-2xl font-semibold">
            {formatPercentage(
              metrics.assessmentCoveragePercentage,
            )}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between gap-2 text-sm">
          <span>
            {counts.satisfiedRequirements} of{" "}
            {counts.totalRequirements} requirements met
          </span>
          <span>{Math.round(satisfaction)}%</span>
        </div>

        <div
          role="progressbar"
          aria-label="Skill requirements satisfied"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={satisfaction}
          className="h-2 overflow-hidden rounded-full bg-primary/10"
        >
          <div
            className="h-full rounded-full bg-primary transition-all motion-reduce:transition-none"
            style={{ width: `${satisfaction}%` }}
          />
        </div>
      </div>

      <div className="space-y-2">
        {requirements.map(requirement => {
          const satisfied =
            requirement.status === "met" ||
            requirement.status === "exceeded";

          const Icon = satisfied
            ? CheckCircle2
            : requirement.status === "below-requirement"
              ? TrendingUp
              : requirement.status === "unassessed"
                ? CircleHelp
                : AlertCircle;

          return (
            <div
              key={requirement.skillId}
              className="flex items-start gap-3 rounded-xl border border-border p-3"
            >
              <Icon
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  satisfied ? "text-primary" : "text-muted"
                }`}
                aria-hidden="true"
              />

              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-medium">
                  {requirement.skillTitle ??
                    "Unavailable skill"}
                </p>

                <p className="mt-1 text-xs text-muted">
                  Required: {requirement.requiredProficiency}
                  {" · "}
                  Current: {
                    requirement.currentProficiency === undefined
                      ? "Unknown"
                      : requirement.currentProficiency === 0
                        ? "Unassessed"
                        : requirement.currentProficiency
                  }
                </p>
              </div>

              <span className="text-right text-xs capitalize text-muted">
                {requirement.status.replaceAll("-", " ")}
              </span>
            </div>
          );
        })}
      </div>

      <p className="text-xs leading-relaxed text-muted">
        Readiness reflects your recorded skill assessments
        and selected requirements, not your probability
        of being hired.
      </p>
    </section>
  );
}
