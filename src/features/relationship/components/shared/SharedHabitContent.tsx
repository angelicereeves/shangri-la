"use client";


import { useState } from "react";

import {
  getHabitCollaborationEligibility,
  getHabitHistoryEligibility,
  type HabitCollaborationPermissions,
} from "../../client/collaboration/habitEligibility";

import type {
  CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import SharedHabitConfigurationEditor
  from "./SharedHabitConfigurationEditor";

import SharedHabitProgressEditor
  from "./SharedHabitProgressEditor";

import {
  sharedHabitContentSchema,
} from "@/lib/validation/relationship/projections/habits";

import {
  formatSharedLabel,
  SharedSection,
  SharedMetric,
  SharedProgress,
  SharedEmpty,
} from "./SharedResourcePresentation";

type ActiveEditor =
  | { mode: "configuration" }
  | { mode: "daily" | "history"; dateKey: string };

export default function SharedHabitContent({
  content,
  permissions,
  target,
  mutation,
  editingDisabled = false,
}: {
  content: unknown;
  permissions?: HabitCollaborationPermissions;
  target?: CollaborativeMutationTarget;
  mutation?: CollaborativeMutationController;
  editingDisabled?: boolean;
}) {
  const [activeEditor, setActiveEditor] =
    useState<ActiveEditor | null>(null);

  const result = sharedHabitContentSchema.safeParse(content);

  if (!result.success) {
    return <SharedEmpty>Habit content unavailable.</SharedEmpty>;
  }

  const {
    habit,
    currentDay,
    currentWeek,
    statistics,
    recentHistory,
  } = result.data;

  const eligibility = getHabitCollaborationEligibility(
    permissions ?? {
      canCollaborate: false,
      capabilities: [],
    },
    result.data,
  );

  const canOpenEditor =
    !activeEditor &&
    !editingDisabled &&
    target !== undefined &&
    mutation !== undefined &&
    !mutation.busy &&
    !mutation.uncertain;

  const closeEditor = () => setActiveEditor(null);

  const parsedContent = result.data;

  function canCorrectHistory(dateKey: string) {
    return permissions !== undefined &&
      getHabitHistoryEligibility(
        permissions,
        parsedContent,
        dateKey,
      );
  }

  const activeProgressRecord =
    activeEditor?.mode === "daily"
      ? currentDay.dateKey === activeEditor.dateKey
        ? currentDay
        : null
      : activeEditor?.mode === "history"
        ? recentHistory.find(
            (record) =>
              record.dateKey === activeEditor.dateKey,
          ) ?? null
        : null;

  return (
    <div className="space-y-4">
      <SharedSection title="Habit overview">
        {canOpenEditor && eligibility.canEditConfiguration && (
          <button
            type="button"
            className="button-secondary"
            onClick={() =>
              setActiveEditor({ mode: "configuration" })
            }
          >
            Edit configuration
          </button>
        )}

        {activeEditor?.mode === "configuration" &&
          target && mutation && (
            <SharedHabitConfigurationEditor
              content={result.data}
              target={target}
              mutation={mutation}
              eligible={eligibility.canEditConfiguration}
              disabled={editingDisabled}
              onClose={closeEditor}
            />
          )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SharedMetric
            label="Status"
            value={formatSharedLabel(habit.status)}
          />

          <SharedMetric
            label="Tracking"
            value={formatSharedLabel(habit.tracking.type)}
          />

          <SharedMetric
            label="Recurrence"
            value={formatSharedLabel(habit.recurrence.type)}
          />

          <SharedMetric
            label="Category"
            value={
              habit.customCategory ??
              formatSharedLabel(habit.category)
            }
          />
        </div>
      </SharedSection>

      <SharedSection title="Current day">
        {canOpenEditor && eligibility.canEditProgress && (
          <button
            type="button"
            className="button-secondary"
            onClick={() =>
              setActiveEditor({
                mode: "daily",
                dateKey: currentDay.dateKey,
              })
            }
          >
            Update progress
          </button>
        )}

        {activeEditor?.mode === "daily" &&
          target && mutation && (
            <SharedHabitProgressEditor
              mode="daily"
              record={activeProgressRecord}
              target={target}
              mutation={mutation}
              eligible={
                eligibility.canEditProgress &&
                activeProgressRecord !== null
              }
              disabled={editingDisabled}
              onClose={closeEditor}
            />
          )}
        <p className="text-sm text-muted">
          {currentDay.dateKey} · {habit.timezone}
        </p>

        <SharedProgress
          label="Daily progress"
          percentage={currentDay.progressPercentage}
        />

        <div className="grid gap-3 sm:grid-cols-3">
          <SharedMetric
            label="Status"
            value={formatSharedLabel(currentDay.status)}
          />

          <SharedMetric
            label="Recorded value"
            value={currentDay.value ?? "Not recorded"}
          />

          <SharedMetric
            label="Target"
            value={currentDay.target}
          />
        </div>
      </SharedSection>

      {currentWeek && (
        <SharedSection title="Current week">
          <p className="text-sm text-muted">
            {currentWeek.weekStart} – {currentWeek.weekEnd}
          </p>

          <SharedProgress
            label="Weekly progress"
            percentage={currentWeek.progressPercentage}
          />

          <div className="grid gap-3 sm:grid-cols-3">
            <SharedMetric
              label="Completed days"
              value={currentWeek.completedDays}
            />

            <SharedMetric
              label="Eligible days"
              value={currentWeek.eligibleDays}
            />

            <SharedMetric
              label="Total recorded"
              value={currentWeek.totalValue}
            />
          </div>
        </SharedSection>
      )}

      <SharedSection title="Shared statistics">
        <p className="text-sm text-muted">
          {statistics.historyStart} – {statistics.historyEnd}.
          Statistics cover the shared history window,
          not the owner&apos;s complete history.
        </p>

        <SharedProgress
          label="Completion rate"
          percentage={statistics.completionRate}
        />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SharedMetric
            label="Current streak"
            value={`${statistics.streaks.current} ${statistics.streaks.unit}`}
          />

          <SharedMetric
            label="Longest streak"
            value={`${statistics.streaks.longest} ${statistics.streaks.unit}`}
          />

          <SharedMetric
            label="Completed periods"
            value={statistics.completedPeriods}
          />

          <SharedMetric
            label="Missed periods"
            value={statistics.missedPeriods}
          />

          <SharedMetric
            label="Total records"
            value={statistics.totalRecords}
          />

          <SharedMetric
            label="Total value"
            value={statistics.totalValue}
          />

          <SharedMetric
            label="Average"
            value={statistics.averageValue === null
              ? null
              : Number(statistics.averageValue.toFixed(2))}
          />

          <SharedMetric
            label="Personal best"
            value={statistics.personalBest}
          />
        </div>
      </SharedSection>

      <SharedSection title="Recent history">
        {activeEditor?.mode === "history" &&
          target && mutation && (
            <SharedHabitProgressEditor
              mode="history"
              record={activeProgressRecord}
              target={target}
              mutation={mutation}
              eligible={
                canCorrectHistory(activeEditor.dateKey)
              }
              disabled={editingDisabled}
              onClose={closeEditor}
            />
          )}
        {recentHistory.length === 0 ? (
          <SharedEmpty>No shared records yet.</SharedEmpty>
        ) : (
          <div className="divide-y divide-border">
            {[...recentHistory].reverse().map((record) => (
              <div
                key={record.dateKey}
                className="flex items-center justify-between gap-4 py-3"
              >
                <span>{record.dateKey}</span>

                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold">
                    {record.value}
                  </span>

                  {canOpenEditor &&
                    canCorrectHistory(record.dateKey) && (
                      <button
                        type="button"
                        className="button-secondary"
                        aria-label={`Correct progress for ${record.dateKey}`}
                        onClick={() =>
                          setActiveEditor({
                            mode: "history",
                            dateKey: record.dateKey,
                          })
                        }
                      >
                        Correct
                      </button>
                    )}
                </div>
              </div>
            ))}
          </div>
        )}
      </SharedSection>
    </div>
  );
}
