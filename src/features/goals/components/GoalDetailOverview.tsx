import type { Goal } from "@/types/goals";
import GoalAssociationSummary from "./GoalAssociationSummary";

import {
  Target,
  Flag,
  ListChecks,
  CalendarDays,
} from "lucide-react";

import {
  formatGoalDate,
  formatGoalProgress,
  getGoalDisplayProgress,
  goalMeasurementLabels,
  goalStatusLabels,
} from "../utils/goalPresentation";

interface GoalDetailOverviewProps {
  goal: Goal;
  milestoneCount: number;
  completedMilestoneCount: number;
  actionCount: number;
  completedActionCount: number;
}

export default function GoalDetailOverview({
  goal,
  milestoneCount,
  completedMilestoneCount,
  actionCount,
  completedActionCount,
}: GoalDetailOverviewProps) {
  const progress = getGoalDisplayProgress(goal);

  const information = [
    {
      label: "Status",
      value: goalStatusLabels[goal.status],
    },
    {
      label: "Measurement",
      value: goalMeasurementLabels[goal.measurement.type],
    },
    {
      label: "Priority",
      value: goal.priority ?? "Not specified",
    },
    {
      label: "Planning period",
      value: goal.planning.type.replaceAll("_", " "),
    },
    {
      label: "Planned start",
      value: goal.planning.plannedStartDate
        ? formatGoalDate(goal.planning.plannedStartDate)
        : "Not specified",
    },
    {
      label: "Target date",
      value: goal.planning.targetDate
        ? formatGoalDate(goal.planning.targetDate)
        : "No target date",
    },
  ];

  const descriptions = [
    {
      title: "Description",
      value: goal.description,
      empty: "No description has been added.",
    },
    {
      title: "Motivation",
      value: goal.motivation,
      empty: "Why is this goal important to you?",
    },
    {
      title: "Success criteria",
      value: goal.successCriteria,
      empty: "What will achieving this goal look like?",
    },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-primary/15 bg-primary/5 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Target className="h-6 w-6 text-primary" />

            <div>
              <h2 className="font-semibold">
                Overall progress
              </h2>

              <p className="text-sm text-muted">
                {goalMeasurementLabels[goal.measurement.type]}
              </p>
            </div>
          </div>

          <span className="text-2xl font-bold text-primary sm:text-3xl">
            {progress === null
              ? "—"
              : formatGoalProgress(progress)}
          </span>
        </div>

        {progress !== null ? (
          <div
            role="progressbar"
            aria-label="Goal progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="mt-5 h-3 overflow-hidden rounded-full bg-primary/10"
          >
            <div
              className="h-full rounded-full bg-primary transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
        ) : (
          <p className="mt-5 text-sm text-muted">
            Progress is not currently available for this goal.
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <section className="rounded-2xl border border-primary/15 p-5">
          <div className="flex items-center gap-2 text-sm text-muted">
            <Flag className="h-4 w-4 text-primary" />
            Milestones completed
          </div>

          <p className="mt-3 text-2xl font-semibold">
            {completedMilestoneCount}
            <span className="text-base font-normal text-muted">
              {" / "}{milestoneCount}
            </span>
          </p>
        </section>

        <section className="rounded-2xl border border-primary/15 p-5">
          <div className="flex items-center gap-2 text-sm text-muted">
            <ListChecks className="h-4 w-4 text-primary" />
            Actions completed
          </div>

          <p className="mt-3 text-2xl font-semibold">
            {completedActionCount}
            <span className="text-base font-normal text-muted">
              {" / "}{actionCount}
            </span>
          </p>
        </section>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          {descriptions.map(({ title, value, empty }) => (
            <section
              key={title}
              className="rounded-2xl border border-primary/15 p-5"
            >
              <h2 className="font-semibold">{title}</h2>

              <p
                className={`mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed ${
                  value ? "" : "text-muted"
                }`}
              >
                {value || empty}
              </p>
            </section>
          ))}
        </div>

        <section className="rounded-2xl border border-primary/15 p-5">
          <h2 className="flex items-center gap-2 font-semibold">
            <CalendarDays className="h-5 w-5 text-primary" />
            Goal information
          </h2>

          <dl className="mt-4 divide-y divide-primary/10">
            {information.map(({ label, value }) => (
              <div
                key={label}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
              >
                <dt className="text-muted">{label}</dt>

                <dd className="font-medium capitalize">
                  {value}
                </dd>
              </div>
            ))}
          </dl>

          <GoalAssociationSummary goal={goal} />

          {goal.associations.tags.length > 0 && (
            <div className="mt-4 border-t border-primary/10 pt-4">
              <h3 className="text-sm font-medium">Tags</h3>

              <div className="mt-3 flex flex-wrap gap-2">
                {goal.associations.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-primary/10 px-3 py-1 text-xs text-primary"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
