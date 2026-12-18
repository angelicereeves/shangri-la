"use client";

import ScrollSection from "@/components/shared/ScrollSection";

import { useState } from "react";
import GuardedLink from "@/components/shared/GuardedLink";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";

import {
  ArrowLeft,
  RefreshCw,
  LoaderCircle,
  Star,
  Pin,
  Pencil,
} from "lucide-react";

import type { Goal } from "@/types/goals";

import { useAuth } from "@/hooks/useAuth";
import { useRegionalClock } from "@/hooks/useRegionalClock";

import FeatureGate from "@/components/shared/FeatureGate";
import LoadingScreen from "@/components/shared/LoadingScreen";

import { useGoalWorkspace } from "../hooks";

import {
  getGoalManagementActions,
  goalActionLabels,
  type GoalManagementAction,
} from "../utils/goalLifecycleActions";

import {
  goalStatusLabels,
  goalMeasurementLabels,
} from "../utils/goalPresentation";

import GoalEditForm from "./GoalEditForm";
import GoalLifecycleDialog from "./GoalLifecycleDialog";
import GoalDetailOverview from "./GoalDetailOverview";
import GoalChildrenWorkspace from "./GoalChildrenWorkspace";
import GoalProgressForm from "./GoalProgressForm";
import GoalProgressHistory from "./GoalProgressHistory";
import GoalPersonalWritingWorkspace from "./GoalPersonalWritingWorkspace";

import GoalDetailNavigation, {
  type GoalDetailView,
} from "./GoalDetailNavigation";

interface GoalDetailWorkspaceProps {
  goalId: string;
}

interface LifecycleState {
  goal: Goal;
  action: GoalManagementAction;
}

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-primary/15 px-3 py-2 text-sm font-medium transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50";

function AuthenticatedGoalDetailWorkspace({
  goalId,
}: GoalDetailWorkspaceProps) {
  const [activeView, setActiveView] =
    useState<GoalDetailView>("overview");

  const [editingGoal, setEditingGoal] =
    useState<Goal | null>(null);

  const [lifecycle, setLifecycle] =
    useState<LifecycleState | null>(null);

  const workspace = useGoalWorkspace(goalId, {
    includeHistory: activeView === "history",
  });

  const goal = workspace.goal;
  const { dateKey } = useRegionalClock();
  const { requestNavigation } = useNavigationGuard();

  function openEditForm(goal: Goal) {
    workspace.clearMutationError();
    setEditingGoal(goal);
  }

  function closeEditForm() {
    workspace.clearMutationError();
    setEditingGoal(null);
  }

  async function handleEdit(input: unknown) {
    if (!editingGoal) {
      return false;
    }

    const result = await workspace.edit(
      editingGoal,
      input,
    );

    if (result.status !== "success") {
      return false;
    }

    setEditingGoal(null);

    return true;
  }

  async function handleMeasurementEdit(configuration: unknown) {
    if (!editingGoal) return false;

    const result = await workspace.editMeasurement(
      editingGoal,
      configuration,
    );

    if (result.status !== "success") return false;

    setEditingGoal(null);

    return true;
  }

  function openLifecycle(
    goal: Goal,
    action: GoalManagementAction,
  ) {
    workspace.clearMutationError();
    setLifecycle({ goal, action });
  }

  function closeLifecycle() {
    workspace.clearMutationError();
    setLifecycle(null);
  }

  async function handleLifecycle(
    completionOverride: boolean,
  ) {
    if (!lifecycle) {
      return false;
    }

    const { goal, action } = lifecycle;

    const result =
      action === "archive" || action === "restore"
        ? await workspace.changeArchival(goal, action)
        : await workspace.changeLifecycle(goal, {
            operation: action,
            ...(action === "complete" && completionOverride
              ? { completionOverride: true }
              : {}),
          });

    if (result.status !== "success") {
      return false;
    }

    setLifecycle(null);

    return true;
  }

  if (editingGoal) {
    return (
      <GoalEditForm
        key={editingGoal.id}
        goal={editingGoal}
        onSubmit={handleEdit}
        onSaveMeasurement={handleMeasurementEdit}
        onCancel={closeEditForm}
        saving={workspace.isSaving}
        error={workspace.mutationError}
      />
    );
  }

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <GuardedLink
          href="/goals"
          className="inline-flex items-center gap-2 text-sm font-medium text-muted transition-colors hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to goals
        </GuardedLink>

        <button
          type="button"
          disabled={workspace.isBusy}
          onClick={workspace.refresh}
          className={buttonClass}
        >
          <RefreshCw
            className={`h-4 w-4 ${
              workspace.loading ? "animate-spin" : ""
            }`}
          />
          Refresh
        </button>
      </div>

      {workspace.mutationError && !lifecycle && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-danger/20 bg-danger/5 p-4"
        >
          <p className="text-sm text-danger">
            {workspace.mutationError}
          </p>

          <button
            type="button"
            onClick={workspace.clearMutationError}
            className="text-xs font-medium text-muted"
          >
            Dismiss
          </button>
        </div>
      )}

      {goal && workspace.loading && (
        <p role="status" className="text-sm text-muted">
          Refreshing goal…
        </p>
      )}

      {goal && workspace.error && (
        <div role="alert" className="rounded-xl border border-danger/20 p-4 text-sm">
          <p>Unable to refresh goal. {workspace.error}</p>
          <button type="button" className="mt-2 text-primary" onClick={workspace.refresh}>
            Try again
          </button>
        </div>
      )}

      {!goal && workspace.loading ? (
        <div
          role="status"
          className="flex min-h-64 items-center justify-center gap-3 text-sm text-muted"
        >
          <LoaderCircle className="h-5 w-5 animate-spin text-primary" />
          Loading goal...
        </div>
      ) : !goal ? (
        <section className="rounded-2xl border border-primary/15 p-8 text-center">
          <h1 className="text-lg font-semibold">
            Unable to load goal
          </h1>

          <p className="mt-3 text-sm text-muted">
            {workspace.error ?? "This goal could not be found."}
          </p>

          <button
            type="button"
            onClick={workspace.refresh}
            className={`${buttonClass} mt-5`}
          >
            Try again
          </button>
        </section>
      ) : (
        <>
          <header className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                    {goalStatusLabels[goal.status]}
                  </span>

                  <span className="rounded-full border border-primary/15 px-3 py-1 text-xs text-muted">
                    {goalMeasurementLabels[goal.measurement.type]}
                  </span>

                  {workspace.isArchived && (
                    <span className="rounded-full border border-primary/15 px-3 py-1 text-xs text-muted">
                      Archived
                    </span>
                  )}
                </div>

                <h1 className="mt-3 break-words text-2xl font-bold sm:text-3xl">
                  {goal.title}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!workspace.canEdit}
                  aria-label={
                    goal.isFavorite
                      ? "Remove from favorites"
                      : "Add to favorites"
                  }
                  aria-pressed={goal.isFavorite}
                  onClick={() => {
                    void workspace.edit(goal, {
                      isFavorite: !goal.isFavorite,
                    });
                  }}
                  className={buttonClass}
                >
                  <Star
                    className={`h-4 w-4 ${
                      goal.isFavorite
                        ? "fill-primary text-primary"
                        : "text-muted"
                    }`}
                  />
                </button>

                <button
                  type="button"
                  disabled={!workspace.canEdit}
                  aria-label={
                    goal.isPinned ? "Unpin goal" : "Pin goal"
                  }
                  aria-pressed={goal.isPinned}
                  onClick={() => {
                    void workspace.edit(goal, {
                      isPinned: !goal.isPinned,
                    });
                  }}
                  className={buttonClass}
                >
                  <Pin
                    className={`h-4 w-4 ${
                      goal.isPinned
                        ? "fill-primary text-primary"
                        : "text-muted"
                    }`}
                  />
                </button>

                <button
                  type="button"
                  disabled={!workspace.canEdit}
                  onClick={() => void requestNavigation(() => openEditForm(goal))}
                  className={buttonClass}
                >
                  <Pencil className="h-4 w-4" />
                  Edit goal
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {getGoalManagementActions(goal).map((action) => (
                <button
                  key={action}
                  type="button"
                  disabled={workspace.isBusy || !workspace.isReady}
                  onClick={() => openLifecycle(goal, action)}
                  className={`${buttonClass} ${
                    action === "complete" ||
                    action === "start" ||
                    action === "resume" ||
                    action === "restore"
                      ? "bg-primary/10 text-primary"
                      : ""
                  }`}
                >
                  {goalActionLabels[action]}
                </button>
              ))}
            </div>
          </header>

          <GoalDetailNavigation
            activeView={activeView}
            onChange={(view) => {
              if (view !== activeView) {
                void requestNavigation(() => setActiveView(view));
              }
            }}
          />

          <ScrollSection trigger={activeView} scrollOnMount={false} className="space-y-6">
            {activeView === "overview" && (
              <div className="space-y-6">
                {workspace.canRecordProgress && dateKey !== null && (
                  <GoalProgressForm
                    key={`${goal.id}:${goal.measurementRevision}`}
                    goal={goal}
                    today={dateKey}
                    saving={workspace.isSaving}
                    onSubmit={async (input) => {
                      const result =
                        await workspace.addProgress(goal, input);

                      return result.status === "success";
                    }}
                  />
                )}

                <GoalDetailOverview
                goal={goal}
                milestoneCount={workspace.milestones.length}
                completedMilestoneCount={
                  workspace.completedMilestones.length
                }
                actionCount={workspace.actions.length}
                completedActionCount={
                  workspace.completedActions.length
                }
                />
              </div>
            )}

            {activeView === "milestones" && (
              <GoalChildrenWorkspace
                key="milestones"
                kind="milestone"
                goal={goal}
                workspace={workspace}
              />
            )}

            {activeView === "actions" && (
              <GoalChildrenWorkspace
                key="actions"
                kind="action"
                goal={goal}
                workspace={workspace}
              />
            )}

            {activeView === "writing" && dateKey !== null && (
              <GoalPersonalWritingWorkspace
                goal={goal}
                today={dateKey}
                parentReady={workspace.isReady && !workspace.isBusy}
                onParentChanged={workspace.refresh}
              />
            )}

            {activeView === "history" && dateKey !== null && (
              <GoalProgressHistory
                goal={goal}
                workspace={workspace}
                today={dateKey}
              />
            )}
          </ScrollSection>

        </>
      )}

      {lifecycle && (
        <GoalLifecycleDialog
          key={`${lifecycle.goal.id}:${lifecycle.action}`}
          goal={lifecycle.goal}
          action={lifecycle.action}
          saving={workspace.isSaving}
          error={workspace.mutationError}
          onCancel={closeLifecycle}
          onConfirm={handleLifecycle}
        />
      )}
    </div>
  );
}

export default function GoalDetailWorkspace({
  goalId,
}: GoalDetailWorkspaceProps) {
  const { user } = useAuth();

  if (!user) {
    return <LoadingScreen />;
  }

  return (
    <FeatureGate feature="goals">
      <AuthenticatedGoalDetailWorkspace
        key={`${user.uid}:${goalId}`}
        goalId={goalId}
      />
    </FeatureGate>
  );
}
