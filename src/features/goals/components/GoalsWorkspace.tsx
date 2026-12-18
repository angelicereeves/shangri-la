"use client";

import ScrollSection from "@/components/shared/ScrollSection";

import { useState } from "react";
import { useRouter } from "next/navigation";

import {
  AlertCircle,
  RefreshCw,
  LoaderCircle,
  } from "lucide-react";

import type { Goal } from "@/types/goals";

import { useAuth } from "@/hooks/useAuth";
import { useRegionalClock } from "@/hooks/useRegionalClock";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";

import FeatureGate from "@/components/shared/FeatureGate";
import LoadingScreen from "@/components/shared/LoadingScreen";

import { useGoalsWorkspace } from "../hooks";
import { useGoalCategories } from "../hooks/useGoalOrganization";

import GoalsHeader from "./GoalsHeader";
import GoalsNavigation, {
  type GoalsView,
} from "./GoalsNavigation";
import GoalsOverview from "./GoalsOverview";
import GoalsHistory from "./GoalsHistory";
import GoalsStatistics from "./GoalsStatistics";
import GoalsManage from "./GoalsManage";
import GoalOrganizationWorkspace from "./GoalOrganizationWorkspace";
import GoalRecurringWorkspace from "./GoalRecurringWorkspace";
import GoalCreateForm from "./GoalCreateForm";
import GoalEditForm from "./GoalEditForm";
import GoalLifecycleDialog from "./GoalLifecycleDialog";

import type {
  GoalManagementAction,
} from "../utils/goalLifecycleActions";

type GoalFormState =
  | { type: "create" }
  | { type: "edit"; goal: Goal }
  | null;

interface LifecycleState {
  goal: Goal;
  action: GoalManagementAction;
}

function AuthenticatedGoalsWorkspace() {
  const workspace = useGoalsWorkspace();
  const router = useRouter();
  const { dateKey } = useRegionalClock();
  const { requestNavigation } = useNavigationGuard();
  const nextOrder = workspace.allGoals.reduce(
    (maximum, goal) => Math.max(maximum, goal.order),
    -1,
  ) + 1;

  const [activeView, setActiveView] =
    useState<GoalsView>("overview");
  const categories = useGoalCategories(
    activeView === "overview" || activeView === "manage",
  );

  const [form, setForm] =
    useState<GoalFormState>(null);

  const [lifecycle, setLifecycle] =
    useState<LifecycleState | null>(null);

  function openCreateForm() {
    workspace.clearMutationError();
    setForm({ type: "create" });
  }

  function openEditForm(goal: Goal) {
    workspace.clearMutationError();
    setForm({ type: "edit", goal });
  }

  function closeForm() {
    workspace.clearMutationError();
    setForm(null);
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

  async function handleCreate(input: unknown) {
    const result = await workspace.create(input, nextOrder);

    if (result.status !== "success") {
      return false;
    }

    setForm(null);
    setActiveView("overview");

    return true;
  }

  async function handleEdit(input: unknown) {
    if (form?.type !== "edit") {
      return false;
    }

    const result = await workspace.edit(
      form.goal,
      input,
    );

    if (result.status !== "success") {
      return false;
    }

    setForm(null);

    return true;
  }

  async function handleMeasurementEdit(configuration: unknown) {
    if (form?.type !== "edit") return false;

    const result = await workspace.editMeasurement(
      form.goal,
      configuration,
    );

    if (result.status !== "success") return false;

    setForm(null);

    return true;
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

  function openGoal(goal: Goal) {
    router.push(`/goals/${encodeURIComponent(goal.id)}`);
  }

  function toggleFavorite(goal: Goal) {
    void workspace.edit(goal, {
      isFavorite: !goal.isFavorite,
    });
  }

  function togglePin(goal: Goal) {
    void workspace.edit(goal, {
      isPinned: !goal.isPinned,
    });
  }

  if (form?.type === "create") {
    return (
      <GoalCreateForm
        onSubmit={handleCreate}
        onCancel={closeForm}
        saving={workspace.isSaving}
        error={workspace.mutationError}
      />
    );
  }

  if (form?.type === "edit") {
    return (
      <GoalEditForm
        key={form.goal.id}
        goal={form.goal}
        onSubmit={handleEdit}
        onSaveMeasurement={handleMeasurementEdit}
        onCancel={closeForm}
        saving={workspace.isSaving}
        error={workspace.mutationError}
      />
    );
  }

  const createHandler = workspace.canCreate
    ? openCreateForm
    : undefined;

  return (
    <div className="min-w-0 space-y-6">
      <GoalsHeader
        onCreate={createHandler && (() => void requestNavigation(createHandler))}
        onRefresh={() => {
          workspace.refresh();
          categories.refresh();
        }}
        busy={workspace.isBusy}
      />

      <GoalsNavigation
        activeView={activeView}
        onChange={(view) => {
          if (view !== activeView) {
            void requestNavigation(() => setActiveView(view));
          }
        }}
      />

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
            className="shrink-0 text-xs font-medium text-muted"
          >
            Dismiss
          </button>
        </div>
      )}

      <ScrollSection trigger={activeView} scrollOnMount={false} className="space-y-6">
        {activeView === "organization" ? (
          <GoalOrganizationWorkspace />
        ) : activeView === "recurring" ? (
          dateKey === null ? (
            <p role="status" className="text-sm text-muted">Loading regional date…</p>
          ) : (
            <GoalRecurringWorkspace
              today={dateKey}
              nextOrder={workspace.isReady ? nextOrder : null}
              onGoalGenerated={workspace.refresh}
            />
          )
        ) : workspace.loading ? (
          <div
            role="status"
            className="flex min-h-64 items-center justify-center gap-3 text-sm text-muted"
          >
            <LoaderCircle className="h-5 w-5 animate-spin text-primary" />
            Loading your goals...
          </div>
        ) : workspace.error ? (
          <section className="rounded-2xl border border-danger/20 p-5">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 text-danger" />

              <div>
                <h2 className="font-semibold">
                  Unable to load goals
                </h2>

                <p className="mt-2 text-sm text-muted">
                  {workspace.error}
                </p>

                <button
                  type="button"
                  onClick={workspace.refresh}
                  className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary"
                >
                  <RefreshCw className="h-4 w-4" />
                  Try again
                </button>
              </div>
            </div>
          </section>
        ) : (
          <>
            {activeView === "overview" && (
              <GoalsOverview
                goals={workspace.goals}
                summary={workspace.summary}
                categoryNames={categories.entitiesById}
                onOpen={openGoal}
                onCreate={createHandler}
                busy={workspace.isBusy}
                onFavorite={toggleFavorite}
                onPin={togglePin}
              />
            )}

            {activeView === "manage" && (
              <GoalsManage
                goals={workspace.allGoals}
                categories={categories}
                busy={workspace.isBusy}
                onCreate={createHandler}
                onEdit={openEditForm}
                onOpen={openGoal}
                onFavorite={toggleFavorite}
                onPin={togglePin}
                onAction={openLifecycle}
              />
            )}

            {activeView === "history" && (
              <GoalsHistory
                goals={workspace.allGoals}
                onOpen={openGoal}
              />
            )}

            {activeView === "statistics" && (
              <GoalsStatistics
                goals={workspace.allGoals}
                onOpen={openGoal}
              />
            )}
          </>
        )}
      </ScrollSection>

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

export default function GoalsWorkspace() {
  const { user } = useAuth();

  if (!user) {
    return <LoadingScreen />;
  }

  return (
    <FeatureGate feature="goals">
      <AuthenticatedGoalsWorkspace key={user.uid} />
    </FeatureGate>
  );
}
