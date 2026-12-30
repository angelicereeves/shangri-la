"use client";

import SharedGrowthWorkspace from "./SharedGrowthWorkspace";

import SharedGrowthConfigurationWorkspace
  from "./SharedGrowthConfigurationWorkspace";

import type {
  ComponentProps,
} from "react";

type ConfigurationWorkspaceProps =
  ComponentProps<typeof SharedGrowthConfigurationWorkspace>;

import {
  sharedGrowthSkillContentSchema,
  sharedGrowthInterestContentSchema,
  sharedGrowthDevelopmentAreaContentSchema,
  sharedGrowthCareerDirectionContentSchema,
  sharedGrowthCareerRoleContentSchema,
  sharedGrowthLearningContentSchema,
  sharedGrowthPathContentSchema,
} from "@/lib/validation/relationship/projections/growth";

import {
  formatSharedLabel,
  SharedSection,
  SharedMetric,
  SharedProgress,
  SharedEmpty,
} from "./SharedResourcePresentation";

export default function SharedGrowthContent({
  resourceType,
  content,
  permissions,
  target,
  mutation,
  editingDisabled = false,
}: {
  resourceType: string;
  content: unknown;
  permissions?: ConfigurationWorkspaceProps["permissions"];
  target?: ConfigurationWorkspaceProps["target"];
  mutation?: ConfigurationWorkspaceProps["mutation"];
  editingDisabled?: boolean;
}) {
  switch (resourceType) {
    case "skill": {
      const result =
        sharedGrowthSkillContentSchema.safeParse(content);

      if (!result.success) break;

      return (
        <div className="space-y-4">
          <SharedSection title="Skill development">
          <div className="grid gap-3 sm:grid-cols-2">
            <SharedMetric
              label="Current proficiency"
              value={formatSharedLabel(
                String(result.data.currentProficiency)
              )}
            />

            <SharedMetric
              label="Target proficiency"
              value={result.data.targetProficiency === null
                ? "Not set"
                : formatSharedLabel(
                    String(result.data.targetProficiency)
                  )}
            />
          </div>
          </SharedSection>

          <SharedGrowthConfigurationWorkspace
            resourceType="skill"
            resourceLabel="skill"
            content={result.data}
            permissions={permissions}
            target={target}
            mutation={mutation}
            editingDisabled={editingDisabled}
          />
        </div>
      );
    }

    case "interest": {
      const result =
        sharedGrowthInterestContentSchema.safeParse(content);

      if (!result.success) break;

      return (
        <div className="space-y-4">
          <SharedSection title="Interest">
          <p className="whitespace-pre-wrap break-words">
            {result.data.description ?? "No description provided."}
          </p>
          </SharedSection>

          <SharedGrowthConfigurationWorkspace
            resourceType="interest"
            resourceLabel="interest"
            content={result.data}
            permissions={permissions}
            target={target}
            mutation={mutation}
            editingDisabled={editingDisabled}
          />
        </div>
      );
    }

    case "development-area": {
      const result =
        sharedGrowthDevelopmentAreaContentSchema.safeParse(content);

      if (!result.success) break;

      return (
        <div className="space-y-4">
          <SharedSection title="Personal development">
          <p className="whitespace-pre-wrap break-words">
            {result.data.description ?? "No description provided."}
          </p>
          </SharedSection>

          <SharedGrowthConfigurationWorkspace
            resourceType="development-area"
            resourceLabel="development area"
            content={result.data}
            permissions={permissions}
            target={target}
            mutation={mutation}
            editingDisabled={editingDisabled}
          />
        </div>
      );
    }

    case "career-direction": {
      const result =
        sharedGrowthCareerDirectionContentSchema.safeParse(content);

      if (!result.success) break;

      return (
        <div className="space-y-4">
          <SharedSection title="Career direction">
          <div className="grid gap-3 sm:grid-cols-2">
            <SharedMetric
              label="Status"
              value={formatSharedLabel(result.data.status)}
            />

            <SharedMetric
              label="Target date"
              value={result.data.targetDate ?? "Not set"}
            />
          </div>
          </SharedSection>

          <SharedGrowthConfigurationWorkspace
            resourceType="career-direction"
            resourceLabel="career direction"
            content={result.data}
            permissions={permissions}
            target={target}
            mutation={mutation}
            editingDisabled={editingDisabled}
          />
        </div>
      );
    }

    case "career-role": {
      const result =
        sharedGrowthCareerRoleContentSchema.safeParse(content);

      if (!result.success) break;

      return (
        <div className="space-y-4">
          <SharedSection title="Career role">
          <p className="whitespace-pre-wrap break-words">
            {result.data.description ?? "No description provided."}
          </p>
          </SharedSection>

          <SharedGrowthConfigurationWorkspace
            resourceType="career-role"
            resourceLabel="career role"
            content={result.data}
            permissions={permissions}
            target={target}
            mutation={mutation}
            editingDisabled={editingDisabled}
          />
        </div>
      );
    }

    case "learning-item": {
      const result =
        sharedGrowthLearningContentSchema.safeParse(content);

      if (!result.success) break;

      const item = result.data;

      return (
        <div className="space-y-4">
          <SharedSection title="Learning progress">
            <SharedProgress
              label="Overall progress"
              percentage={item.progress.progressBasisPoints / 100}
            />

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <SharedMetric
                label="Type"
                value={formatSharedLabel(item.type)}
              />

              <SharedMetric
                label="Status"
                value={formatSharedLabel(item.status)}
              />

              <SharedMetric
                label="Completed units"
                value={`${item.progress.completedUnits} / ${item.progress.totalUnits}`}
              />

              <SharedMetric
                label="Target date"
                value={item.targetCompletionDate ?? "Not set"}
              />
            </div>
          </SharedSection>

          <SharedGrowthWorkspace
            resourceType="learning-item"
            content={item}
            permissions={permissions}
            target={target}
            mutation={mutation}
            editingDisabled={editingDisabled}
          />
        </div>
      );
    }

    case "path": {
      const result =
        sharedGrowthPathContentSchema.safeParse(content);

      if (!result.success) break;

      const path = result.data;

      return (
        <div className="space-y-4">
          <SharedSection title="Development path progress">
            <SharedProgress
              label="Overall progress"
              percentage={path.progress.progressBasisPoints / 100}
            />

            <div className="grid gap-3 sm:grid-cols-3">
              <SharedMetric
                label="Status"
                value={formatSharedLabel(path.status)}
              />

              <SharedMetric
                label="Completed steps"
                value={`${path.progress.completedSteps} / ${path.progress.totalSteps}`}
              />

              <SharedMetric
                label="Target date"
                value={path.targetCompletionDate ?? "Not set"}
              />
            </div>
          </SharedSection>

          <SharedGrowthWorkspace
            resourceType="path"
            content={path}
            permissions={permissions}
            target={target}
            mutation={mutation}
            editingDisabled={editingDisabled}
          />
        </div>
      );
    }
  }

  return <SharedEmpty>Growth content unavailable.</SharedEmpty>;
}
