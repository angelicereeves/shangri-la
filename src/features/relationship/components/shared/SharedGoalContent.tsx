import {
  sharedGoalContentSchema,
} from "@/lib/validation/relationship/projections/goals";

import {
  formatSharedLabel,
  SharedSection,
  SharedMetric,
  SharedProgress,
  SharedEmpty,
  SharedTruncationNotice,
} from "./SharedResourcePresentation";

export default function SharedGoalContent({
  content,
}: {
  content: unknown;
}) {
  const result = sharedGoalContentSchema.safeParse(content);

  if (!result.success) {
    return <SharedEmpty>Goal content unavailable.</SharedEmpty>;
  }

  const {
    goal,
    progress,
    calculatedProgress,
    planning,
    milestones,
    actions,
    progressHistory,
  } = result.data;

  return (
    <div className="space-y-4">
      <SharedSection title="Goal overview">
        <SharedProgress
          label="Goal progress"
          percentage={calculatedProgress.displayPercentage}
        />

        {!progress.available && (
          <p className="text-sm text-muted">
            Progress status: {formatSharedLabel(progress.status)}
          </p>
        )}

        {calculatedProgress.targetReached === true && (
          <p className="font-medium text-success">
            Target reached
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SharedMetric
            label="Status"
            value={formatSharedLabel(goal.status)}
          />

          <SharedMetric
            label="Priority"
            value={goal.priority === null
              ? "Not set"
              : formatSharedLabel(String(goal.priority))}
          />

          <SharedMetric
            label="Measurement"
            value={formatSharedLabel(goal.measurementType)}
          />

          <SharedMetric
            label="Planning"
            value={formatSharedLabel(goal.planningType)}
          />
        </div>
      </SharedSection>

      <SharedSection title="Planning">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <SharedMetric
            label="Planned start"
            value={planning.plannedStartDate ?? "Not set"}
          />

          <SharedMetric
            label="Target date"
            value={planning.targetDate ?? "Not set"}
          />

          <SharedMetric
            label="Linear pacing"
            value={planning.linearPacingEnabled
              ? "Enabled"
              : "Disabled"}
          />
        </div>
      </SharedSection>

      <SharedSection title="Milestones">
        {milestones.items.length === 0 && (
          <SharedEmpty>No shared milestones.</SharedEmpty>
        )}

        {milestones.items.map((milestone) => (
          <article
            key={milestone.id}
            className="space-y-2 rounded-xl border border-border p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="break-words font-semibold">
                {milestone.title}
              </h4>

              <span className="badge">
                {formatSharedLabel(milestone.status)}
              </span>
            </div>

            {milestone.targetDate && (
              <p className="text-sm text-muted">
                Target: {milestone.targetDate}
              </p>
            )}
          </article>
        ))}

        {milestones.hasMore && <SharedTruncationNotice />}
      </SharedSection>

      <SharedSection title="Actions">
        {actions.items.length === 0 && (
          <SharedEmpty>No shared actions.</SharedEmpty>
        )}

        {actions.items.map((action) => (
          <article
            key={action.id}
            className="space-y-2 rounded-xl border border-border p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="break-words font-semibold">
                {action.title}
              </h4>

              <span className="badge">
                {formatSharedLabel(action.status)}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <span className="badge">
                {action.isRequired ? "Required" : "Optional"}
              </span>

              {action.targetDate && (
                <span className="badge">
                  Due {action.targetDate}
                </span>
              )}

              {action.estimatedDurationMinutes !== null && (
                <span className="badge">
                  {action.estimatedDurationMinutes} min
                </span>
              )}
            </div>
          </article>
        ))}

        {actions.hasMore && <SharedTruncationNotice />}
      </SharedSection>

      <SharedSection title="Progress history">
        {progressHistory.items.length === 0 && (
          <SharedEmpty>No shared progress records.</SharedEmpty>
        )}

        <div className="divide-y divide-border">
          {progressHistory.items.map((record) => (
            <div
              key={record.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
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
          ))}
        </div>

        {progressHistory.hasMore && <SharedTruncationNotice />}
      </SharedSection>
    </div>
  );
}
