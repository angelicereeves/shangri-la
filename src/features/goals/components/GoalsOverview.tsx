import {
  Target,
  Pin,
  Plus,
  Sprout,
} from "lucide-react";

import type { Goal } from "@/types/goals";
import type { GoalCollectionSummary } from "../hooks";

import GoalCard from "./GoalCard";
import GoalSummaryCards from "./GoalSummaryCards";

import {
  getAverageGoalProgress,
} from "../utils/goalPresentation";

interface GoalsOverviewProps {
  goals: Goal[];
  summary: GoalCollectionSummary;
  categoryNames: ReadonlyMap<string, { name: string }>;
  onCreate?: () => void;
  onOpen?: (goal: Goal) => void;
  onFavorite: (goal: Goal) => void;
  onPin: (goal: Goal) => void;
  busy: boolean;
}

export default function GoalsOverview({
  goals,
  summary,
  categoryNames,
  onCreate,
  onOpen,
  onFavorite,
  onPin,
  busy,
}: GoalsOverviewProps) {
  const pinnedGoals = goals.filter(
    (goal) => goal.isPinned,
  );

  const remainingGoals = goals.filter(
    (goal) => !goal.isPinned,
  );

  const averageProgress = getAverageGoalProgress(goals);

  function renderCards(items: Goal[]) {
    return (
      <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {items.map((goal) => (
          <GoalCard
            key={goal.id}
            goal={goal}
            categoryName={categoryNames.get(goal.associations.categoryId ?? "")?.name}
            onOpen={onOpen}
            onFavorite={onFavorite}
            onPin={onPin}
            disabled={busy}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <GoalSummaryCards
        summary={summary}
        averageProgress={averageProgress}
      />

      {goals.length === 0 ? (
        <section className="flex flex-col items-center rounded-2xl border border-dashed border-primary/25 px-6 py-14 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Sprout className="h-8 w-8" aria-hidden="true" />
          </div>

          <h2 className="mt-5 text-xl font-semibold">
            Every achievement starts with a goal
          </h2>

          <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
            Think about what you want to accomplish.
            Set your first goal and start taking small,
            meaningful steps toward it.
          </p>

          <button
            type="button"
            disabled={!onCreate || busy}
            onClick={onCreate}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-on-primary disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Create your first goal
          </button>
        </section>
      ) : (
        <>
          {pinnedGoals.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <Pin className="h-5 w-5 text-primary" aria-hidden="true" />
                <h2 className="text-lg font-semibold">
                  Pinned goals
                </h2>
              </div>

              {renderCards(pinnedGoals)}
            </section>
          )}

          {remainingGoals.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <Target className="h-5 w-5 text-primary" aria-hidden="true" />
                <h2 className="text-lg font-semibold">
                  {pinnedGoals.length > 0 ? "Other goals" : "Your goals"}
                </h2>
              </div>

              {renderCards(remainingGoals)}
            </section>
          )}
        </>
      )}
    </div>
  );
}
