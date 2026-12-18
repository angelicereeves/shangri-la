"use client";

import ScrollSection from "@/components/shared/ScrollSection";

import { useToast } from "@/components/shared/ToastProvider";

import HabitDuplicateDialog from "./HabitDuplicateDialog";

import {
  duplicateHabit,
} from "@/services/habitDuplicationService";

import { useEffect, useState } from "react";

import {
  AlertCircle,
  CheckCircle2,
  CalendarClock,
  RefreshCw,
  X,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useRegionalClock } from "@/hooks/useRegionalClock";

import FeatureGate from "@/components/shared/FeatureGate";
import LoadingScreen from "@/components/shared/LoadingScreen";

import { getDateKey } from "@/lib/utils/datetime";

import {
  createHabit,
  listHabits,
  updateHabit,
  HabitConflictError,
  HabitUpdateVerificationError,
  HabitCreationVerificationError,
} from "@/services/habitService";

import type {
  CreateHabitInput,
  UpdateHabitInput,
  Habit,
} from "@/types/habits";

import HabitsHeader from "./HabitsHeader";
import HabitsNavigation from "./HabitsNavigation";
import HabitCreateForm from "./HabitCreateForm";
import HabitsToday from "./HabitsToday";
import HabitsManage from "./HabitsManage";
import HabitsHistory from "./HabitsHistory";
import HabitsStatistics from "./HabitsStatistics";
import HabitLifecycleDialog from "./HabitLifecycleDialog";

import {
  transitionHabitLifecycle,
  HabitLifecycleVerificationError,
} from "@/services/habitLifecycleService";

import {
  canApplyHabitLifecycleAction,
  type HabitLifecycleAction,
} from "../utils/lifecycle";

import {
  HabitPendingRevisionError,
  HabitUpdateConflictError,
} from "../utils/updates";

import type { HabitsView } from "./HabitsNavigation";

/* =========================================================
   Workspace types
========================================================= */

interface AuthenticatedHabitsWorkspaceProps {
  userId: string;
}

type HabitFormState =
  | { mode: "create" }
  | { mode: "edit"; habit: Habit }
  | null;

interface HabitLifecycleState {
  habit: Habit;
  action: HabitLifecycleAction;
}

interface WorkspaceNotice {
  type: "success" | "scheduled" | "warning";
  title: string;
  message: string;
}

/* =========================================================
   Authenticated workspace
========================================================= */

function AuthenticatedHabitsWorkspace({
  userId,
}: AuthenticatedHabitsWorkspaceProps) {
  const { notify } = useToast();
  const {
    dateKey,
    timezone,
    locale,
  } = useRegionalClock();

  const [activeView, setActiveView] =
    useState<HabitsView>("today");

  const [historyInteractionActive, setHistoryInteractionActive] =
    useState(false);

  const [habits, setHabits] =
    useState<Habit[]>([]);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState<string | null>(null);

  const [refreshVersion, setRefreshVersion] =
    useState(0);

  const [form, setForm] =
    useState<HabitFormState>(null);

  const [notice, setNotice] =
    useState<WorkspaceNotice | null>(null);

  const [duplicateSource, setDuplicateSource] =
    useState<Habit | null>(null);

  const [lifecycle, setLifecycle] =
    useState<HabitLifecycleState | null>(null);

  /* =======================================================
     Load habit collection
  ======================================================= */

  useEffect(() => {
    let cancelled = false;

    async function loadHabits() {
      try {
        const result = await listHabits(userId);

        if (!cancelled) {
          setHabits(result);
          setError(null);
        }
      } catch (error) {
        if (!cancelled) {
          setError(
            error instanceof Error
              ? error.message
              : "Unable to load your habits."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadHabits();

    return () => {
      cancelled = true;
    };
  }, [userId, refreshVersion]);

  /* =======================================================
     Refresh collection
  ======================================================= */

  function refresh() {
    setLoading(true);
    setError(null);

    setRefreshVersion(
      (previous) => previous + 1
    );
  }

  function returnToManagement() {
    setForm(null);
    setLifecycle(null);
    setActiveView("manage");
    refresh();
  }

  /* =======================================================
     Date formatting
  ======================================================= */

  function formatEffectiveDate(value: string) {
    return new Intl.DateTimeFormat(locale, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${value}T12:00:00Z`));
  }

  /* =======================================================
     Open creation form
  ======================================================= */

  function handleCreate() {
    if (!dateKey || historyInteractionActive) {
      return;
    }

    setNotice(null);

    setForm({
      mode: "create",
    });
  }

  /* =======================================================
     Open editing form
  ======================================================= */

  function handleEdit(habit: Habit) {
    if (
      !dateKey ||
      habit.userId !== userId ||
      habit.status === "archived"
    ) {
      return;
    }

    setNotice(null);

    setForm({
      mode: "edit",
      habit,
    });
  }

  /* =======================================================
     Create habit
  ======================================================= */

  async function handleCreateSubmit(
    input: CreateHabitInput
  ) {
    try {
      await createHabit(userId, input);

      notify({
          tone: "success",
          title: "Habit created",
          description: `${input.name} has been added to your habits.`,
        });

      returnToManagement();
    } catch (error) {
      if (
        error instanceof HabitCreationVerificationError
      ) {
        setNotice({
          type: "warning",
          title: "Creation could not be confirmed",
          message:
            "Your habit may have been saved. " +
            "Check the refreshed collection before " +
            "attempting to create it again.",
        });

        returnToManagement();

        return;
      }

      throw error;
    }
  }

  /* =======================================================
     Update habit
  ======================================================= */

  async function handleEditSubmit(
    habit: Habit,
    input: CreateHabitInput
  ) {
    if (habit.userId !== userId) {
      throw new Error(
        "You cannot edit another user's habit."
      );
    }

    if (input.startDate !== habit.startDate) {
      throw new Error(
        "The original start date cannot be changed."
      );
    }

    if (input.timezone !== habit.timezone) {
      throw new Error(
        "The original habit timezone must be preserved."
      );
    }

    const updates: UpdateHabitInput = {
      name: input.name,
      description: input.description,
      category: input.category,
      customCategory: input.customCategory,
      color: input.color,
      icon: input.icon,
      tracking: input.tracking,
      recurrence: input.recurrence,
      endDate: input.endDate,
    };

    try {
      const result = await updateHabit(
        userId,
        habit.id,
        {
          updates,
          expectedVersion: habit.version,
        }
      );

      if (!result.changed) {
        notify({
          tone: "success",
          title: "Already up to date",
          description: "No changes were needed. Your habit " +
            "configuration remains unchanged.",
        });

        returnToManagement();

        return;
      }

      const today = getDateKey(
        new Date(),
        result.habit.timezone
      );

      const scheduled =
        result.effectiveFrom > today;

      if (scheduled) {
        setNotice({
          type: "scheduled",
          title: "Habit changes scheduled",
          message:
            `${result.habit.name} has been updated. ` +
            `Your new configuration takes effect on ` +
            `${formatEffectiveDate(result.effectiveFrom)}. ` +
            "Until then, check-ins continue using " +
            "the currently effective configuration.",
        });
      } else {
        notify({
          tone: "success",
          title: "Habit updated",
          description: `${result.habit.name} has been updated successfully. ` +
            "Your previous check-ins have been preserved.",
        });
      }

      returnToManagement();
    } catch (error) {
      if (
        error instanceof HabitUpdateVerificationError
      ) {
        setNotice({
          type: "warning",
          title: "Update could not be confirmed",
          message:
            "Your changes may have been saved. " +
            "The collection will be refreshed so you " +
            "can review the latest configuration before " +
            "attempting another edit.",
        });

        returnToManagement();

        return;
      }

      if (error instanceof HabitConflictError) {
        setNotice({
          type: "warning",
          title: "This habit has changed",
          message:
            "A newer version of this habit exists. " +
            "Your outdated edit was not applied. " +
            "Open the refreshed habit to try again.",
        });

        returnToManagement();

        return;
      }

      throw error;
    }
  }

  /* =======================================================
     Habit lifecycle management
  ======================================================= */

  function handleDuplicate(habit: Habit) {
    if (
      !dateKey ||
      habit.userId !== userId ||
      duplicateSource ||
      lifecycle ||
      form
    ) {
      return;
    }

    setNotice(null);
    setDuplicateSource(habit);
  }

  async function handleDuplicateConfirm(name: string) {
    if (
      !duplicateSource ||
      duplicateSource.userId !== userId
    ) {
      throw new Error("No valid source habit selected.");
    }

    try {
      const duplicate = await duplicateHabit(
        userId,
        duplicateSource.id,
        {
          expectedVersion: duplicateSource.version,
          name,
        }
      );

      notify({
          tone: "success",
          title: "Habit duplicated",
          description: duplicate.name +
          " was created as a new active habit. Your original habit and its history remain unchanged.",
        });

      setDuplicateSource(null);
      returnToManagement();
    } catch (error) {
      if (error instanceof HabitCreationVerificationError) {
        setNotice({
          type: "warning",
          title: "Duplication requires verification",
          message:
            "Your duplicate may have been created, but we could not verify the saved result. Check your habits before trying again.",
        });

        setDuplicateSource(null);
        returnToManagement();
        return;
      }

      if (error instanceof HabitConflictError) {
        setNotice({
          type: "warning",
          title: "Original habit changed",
          message:
            "The original habit changed while you were duplicating it. Review its latest configuration before trying again.",
        });

        setDuplicateSource(null);
        returnToManagement();
        return;
      }

      throw error;
    }
  }

  function handleLifecycle(
    habit: Habit,
    action: HabitLifecycleAction
  ) {
    if (
      habit.userId !== userId ||
      !dateKey ||
      lifecycle !== null ||
      !canApplyHabitLifecycleAction(habit.status, action)
    ) {
      return;
    }

    setNotice(null);

    setLifecycle({
      habit,
      action,
    });
  }

  async function handleLifecycleConfirm() {
    if (!lifecycle) {
      throw new Error(
        "No habit lifecycle action has been selected."
      );
    }

    const { habit, action } = lifecycle;

    if (habit.userId !== userId) {
      throw new Error(
        "You cannot manage another user's habit."
      );
    }

    const actionLabels = {
      pause: "paused",
      resume: "resumed",
      archive: "archived",
      restore: "restored",
    } as const;

    try {
      const result = await transitionHabitLifecycle(
        userId,
        habit.id,
        {
          action,
          expectedVersion: habit.version,
        }
      );

      const today = getDateKey(
        new Date(),
        result.habit.timezone
      );

      const scheduled =
        result.effectiveFrom > today;

      const completedAction =
        actionLabels[action];

      if (scheduled) {
        setNotice({
          type: "scheduled",
          title: "Habit transition scheduled",
          message:
            result.habit.name +
            " will be " +
            completedAction +
            " on " +
            formatEffectiveDate(result.effectiveFrom) +
            ". Until then, its currently effective status " +
            "remains in place. Your previous check-ins " +
            "have been preserved.",
        });
      } else {
        notify({
          tone: "success",
          title: "Habit " + completedAction,
          description: result.habit.name +
            " has been " +
            completedAction +
            " successfully. Your previous check-ins " +
            "have been preserved.",
        });
      }

      returnToManagement();
    } catch (error) {
      if (
        error instanceof HabitLifecycleVerificationError
      ) {
        setNotice({
          type: "warning",
          title: "Transition could not be confirmed",
          message:
            "The transition transaction completed, but " +
            "the saved documents could not be verified. " +
            "Review the refreshed habit before attempting " +
            "another lifecycle action.",
        });

        returnToManagement();

        return;
      }

      if (
        error instanceof HabitConflictError ||
        error instanceof HabitUpdateConflictError
      ) {
        setNotice({
          type: "warning",
          title: "This habit has changed",
          message:
            "A newer version of this habit exists. " +
            "Your outdated action was not applied. " +
            "Review the refreshed habit before trying again.",
        });

        returnToManagement();

        return;
      }

      if (
        error instanceof HabitPendingRevisionError
      ) {
        setNotice({
          type: "warning",
          title: "Changes already scheduled",
          message:
            "This habit already has changes scheduled for " +
            formatEffectiveDate(error.effectiveFrom) +
            ". Wait until those changes become effective " +
            "before performing another lifecycle action.",
        });

        returnToManagement();

        return;
      }

      throw error;
    }
  }

  /* =======================================================
     Shared create/edit form
  ======================================================= */

  if (duplicateSource) {
    return (
      <HabitDuplicateDialog
        key={duplicateSource.id + ":" + duplicateSource.version}
        habit={duplicateSource}
        onConfirm={handleDuplicateConfirm}
        onCancel={() => setDuplicateSource(null)}
      />
    );
  }

  if (form && dateKey) {
    const initialHabit =
      form.mode === "edit"
        ? form.habit
        : undefined;

    const formToday = initialHabit
      ? getDateKey(
          new Date(),
          initialHabit.timezone
        )
      : dateKey;

    return (
      <div className="mx-auto max-w-4xl pb-8">
        <ScrollSection trigger={true}>
          <HabitCreateForm
            key={
              initialHabit
                ? `${initialHabit.id}:${initialHabit.version}`
                : "create"
            }
            today={formToday}
            timezone={
              initialHabit?.timezone ?? timezone
            }
            initialHabit={initialHabit}
            onSubmit={
              form.mode === "edit"
                ? (input) =>
                    handleEditSubmit(form.habit, input)
                : handleCreateSubmit
            }
            onCancel={() => setForm(null)}
          />
        </ScrollSection>
      </div>
    );
  }

  /* =======================================================
     Main workspace
  ======================================================= */

  return (
    <div className="space-y-6 pb-8">
      <HabitsHeader
        onCreate={handleCreate}
        disabled={loading || !dateKey || historyInteractionActive}
      />

      <HabitsNavigation
        activeView={activeView}
        disabled={historyInteractionActive}
        onChange={setActiveView}
      />

      {/* Lifecycle confirmation */}

      {lifecycle && (
        <HabitLifecycleDialog
          key={
            lifecycle.habit.id +
            ":" +
            lifecycle.habit.version +
            ":" +
            lifecycle.action
          }
          habit={lifecycle.habit}
          action={lifecycle.action}
          onConfirm={handleLifecycleConfirm}
          onCancel={() => setLifecycle(null)}
        />
      )}

      {/* Operation feedback */}

      {notice && (
        <div
          role={
            notice.type === "warning"
              ? "alert"
              : "status"
          }
          className={`flex items-start gap-3 rounded-2xl border p-4 sm:p-5 ${
            notice.type === "warning"
              ? "border-amber-500/20 bg-amber-500/5"
              : notice.type === "scheduled"
                ? "border-primary/20 bg-primary/5"
                : "border-emerald-500/20 bg-emerald-500/5"
          }`}
        >
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              notice.type === "warning"
                ? "bg-amber-500/10 text-amber-500"
                : notice.type === "scheduled"
                  ? "bg-primary/10 text-primary"
                  : "bg-emerald-500/10 text-emerald-500"
            }`}
          >
            {notice.type === "warning" ? (
              <AlertCircle className="h-5 w-5" />
            ) : notice.type === "scheduled" ? (
              <CalendarClock className="h-5 w-5" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold">
              {notice.title}
            </h3>

            <p className="mt-1 wrap-break-word text-sm leading-relaxed text-muted">
              {notice.message}
            </p>
          </div>

          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotice(null)}
            className="shrink-0 rounded-lg p-1 text-muted transition-colors hover:bg-current/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Collection loading */}

      <ScrollSection trigger={activeView} scrollOnMount={false} className="space-y-6">
        {loading ? (
          <div
            role="status"
            className="flex items-center justify-center gap-3 rounded-2xl border border-primary/10 py-16 text-muted"
          >
            <RefreshCw className="h-5 w-5 animate-spin motion-reduce:animate-none" />

            Loading your habits...
          </div>
        ) : error ? (
          <section
            role="alert"
            className="rounded-2xl border border-danger/20 bg-danger/5 p-6"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />

              <div>
                <h2 className="font-semibold">
                  Unable to load habits
                </h2>

                <p className="mt-2 text-sm text-muted">
                  {error}
                </p>

                <button
                  type="button"
                  onClick={refresh}
                  className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
                >
                  <RefreshCw className="h-4 w-4" />

                  Try again
                </button>
              </div>
            </div>
          </section>
        ) : (
          <>
            {/* Today */}

            {activeView === "today" && (
              <HabitsToday
                hasHabits={habits.length > 0}
                onCreate={handleCreate}
              />
            )}

            {/* My Habits */}

            {activeView === "manage" && (
              <HabitsManage
                habits={habits}
                onCreate={
                  dateKey ? handleCreate : undefined
                }
                onEdit={
                  dateKey ? handleEdit : undefined
                }
                onDuplicate={
                  dateKey ? handleDuplicate : undefined
                }
                onLifecycle={
                  dateKey ? handleLifecycle : undefined
                }
              />
            )}

            {/* History */}

            {activeView === "history" && (
              <HabitsHistory
                onInteractionChange={setHistoryInteractionActive}
              />
            )}

            {/* Statistics */}

            {activeView === "statistics" && (
              <HabitsStatistics
                onCreate={
                  dateKey ? handleCreate : undefined
                }
              />
            )}
          </>
        )}
      </ScrollSection>

    </div>
  );
}

/* =========================================================
   Authentication and feature protection
========================================================= */

export default function HabitsWorkspace() {
  const { user } = useAuth();

  if (!user) {
    return <LoadingScreen />;
  }

  return (
    <FeatureGate feature="habits">
      <AuthenticatedHabitsWorkspace
        key={user.uid}
        userId={user.uid}
      />
    </FeatureGate>
  );
}