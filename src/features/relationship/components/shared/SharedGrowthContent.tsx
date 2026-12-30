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
  SharedTruncationNotice,
} from "./SharedResourcePresentation";

function GrowthChildCard({
  title,
  description,
  status,
  detail,
}: {
  title: string;
  description: string | null;
  status: string;
  detail?: string;
}) {
  return (
    <article className="space-y-2 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h4 className="break-words font-semibold">
          {title}
        </h4>

        <span className="badge">
          {formatSharedLabel(status)}
        </span>
      </div>

      {description && (
        <p className="whitespace-pre-wrap break-words text-sm text-muted">
          {description}
        </p>
      )}

      {detail && (
        <p className="text-sm text-muted">{detail}</p>
      )}
    </article>
  );
}

export default function SharedGrowthContent({
  resourceType,
  content,
}: {
  resourceType: string;
  content: unknown;
}) {
  switch (resourceType) {
    case "skill": {
      const result =
        sharedGrowthSkillContentSchema.safeParse(content);

      if (!result.success) break;

      return (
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
      );
    }

    case "interest": {
      const result =
        sharedGrowthInterestContentSchema.safeParse(content);

      if (!result.success) break;

      return (
        <SharedSection title="Interest">
          <p className="whitespace-pre-wrap break-words">
            {result.data.description ?? "No description provided."}
          </p>
        </SharedSection>
      );
    }

    case "development-area": {
      const result =
        sharedGrowthDevelopmentAreaContentSchema.safeParse(content);

      if (!result.success) break;

      return (
        <SharedSection title="Personal development">
          <p className="whitespace-pre-wrap break-words">
            {result.data.description ?? "No description provided."}
          </p>
        </SharedSection>
      );
    }

    case "career-direction": {
      const result =
        sharedGrowthCareerDirectionContentSchema.safeParse(content);

      if (!result.success) break;

      return (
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
      );
    }

    case "career-role": {
      const result =
        sharedGrowthCareerRoleContentSchema.safeParse(content);

      if (!result.success) break;

      return (
        <SharedSection title="Career role">
          <p className="whitespace-pre-wrap break-words">
            {result.data.description ?? "No description provided."}
          </p>
        </SharedSection>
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

          <SharedSection title="Learning units">
            {item.units.items.length === 0 && (
              <SharedEmpty>No shared learning units.</SharedEmpty>
            )}

            {item.units.items.map((unit) => (
              <GrowthChildCard
                key={unit.id}
                title={unit.title}
                description={unit.description}
                status={unit.status}
                detail={unit.estimatedDurationMs === null
                  ? undefined
                  : `Estimated duration: ${Math.round(
                      unit.estimatedDurationMs / 60000
                    )} minutes`}
              />
            ))}

            {item.units.hasMore && <SharedTruncationNotice />}
          </SharedSection>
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

          <SharedSection title="Development steps">
            {path.steps.items.length === 0 && (
              <SharedEmpty>No shared development steps.</SharedEmpty>
            )}

            {path.steps.items.map((step) => (
              <GrowthChildCard
                key={step.id}
                title={step.title}
                description={step.description}
                status={step.status}
                detail={step.targetCompletionDate
                  ? `Target: ${step.targetCompletionDate}`
                  : undefined}
              />
            ))}

            {path.steps.hasMore && <SharedTruncationNotice />}
          </SharedSection>
        </div>
      );
    }
  }

  return <SharedEmpty>Growth content unavailable.</SharedEmpty>;
}
