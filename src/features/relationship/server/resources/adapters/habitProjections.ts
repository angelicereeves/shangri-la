import type {
  Habit,
  HabitRecord,
  HabitRevision,
} from "@/types/habits";
import type { SharedResourceValue } from "@/types/relationship/sharedResources";
import { getDateKey } from "@/lib/utils/datetime";
import { shiftHabitDate, getHabitWeekRange } from "@/features/habits/utils/calendar";
import { getHabitRevisionForDate } from "@/features/habits/utils/revisions";
import { calculateHabitDailyProgress, calculateHabitWeeklyProgress } from "@/features/habits/utils/progress";
import { calculateHabitStatistics } from "@/features/habits/utils/statistics";

import {
  HABIT_SHARED_HISTORY_DAYS,
} from "../../../shared/collaboration/habitHistoryPolicy";

export { HABIT_SHARED_HISTORY_DAYS };

function projectRecordConcurrency(record: HabitRecord) {
  return {
    version: record.version,
    createdAt: record.createdAt,
  };
}

function projectTracking(habit: Habit): SharedResourceValue {
  return habit.tracking as unknown as SharedResourceValue;
}

export function projectHabitSharedContent(
  habit: Habit,
  revisions: readonly HabitRevision[],
  records: readonly HabitRecord[],
  now = new Date(),
): Record<string, SharedResourceValue> {
  const today = getDateKey(now, habit.timezone);
  const historyStart = shiftHabitDate(today, -(HABIT_SHARED_HISTORY_DAYS - 1));
  const currentRevision = getHabitRevisionForDate(revisions, today);
  const currentRecord = records.find(
    (record) => record.dateKey === today,
  ) ?? null;
  const daily = calculateHabitDailyProgress({
    habitId: habit.id,
    revisions,
    records,
    dateKey: today,
    today,
  });
  const week = currentRevision
    ? getHabitWeekRange(today, currentRevision.recurrence.type === "weekly-frequency" || currentRevision.recurrence.type === "weekly-total"
        ? currentRevision.recurrence.weekStartsOn
        : "monday")
    : null;
  const weekly = week
    ? calculateHabitWeeklyProgress({
        habitId: habit.id,
        revisions,
        records,
        dateKey: today,
        today,
      })
    : null;
  const statistics = calculateHabitStatistics({
    habitId: habit.id,
    revisions,
    records,
    startDate: historyStart,
    endDate: today,
    today,
  });

  return {
    habit: {
      name: habit.name,
      description: habit.description,
      category: habit.category,
      customCategory: habit.customCategory,
      color: habit.color,
      icon: habit.icon,
      tracking: projectTracking(habit),
      recurrence: habit.recurrence as unknown as SharedResourceValue,
      status: habit.status,
      startDate: habit.startDate,
      endDate: habit.endDate,
      timezone: habit.timezone,
    },
    concurrency: {
      version: habit.version,
    },
    currentDay: {
      dateKey: today,
      eligible: daily.eligible,
      status: daily.status,
      value: daily.value,
      target: daily.target,
      progressPercentage: daily.progressPercentage,
      effectiveTracking: currentRevision
        ? currentRevision.tracking as unknown as SharedResourceValue
        : null,
      expectedRecord: currentRecord
        ? projectRecordConcurrency(currentRecord)
        : null,
      recordEditable:
        daily.eligible &&
        habit.status !== "archived" &&
        currentRecord?.source !== "schedule",
    },
    currentWeek: weekly
      ? {
          weekStart: weekly.weekStart,
          weekEnd: weekly.weekEnd,
          eligibleDays: weekly.eligibleDays,
          recordedDays: weekly.recordedDays,
          completedDays: weekly.completedDays,
          totalValue: weekly.totalValue,
          target: weekly.target,
          progressPercentage: weekly.progressPercentage,
          completed: weekly.completed,
          finalized: weekly.finalized,
        }
      : null,
    statistics: {
      eligiblePeriods: statistics.eligiblePeriods,
      completedPeriods: statistics.completedPeriods,
      missedPeriods: statistics.missedPeriods,
      completionRate: statistics.completionRate,
      totalRecords: statistics.totalRecords,
      totalValue: statistics.totalValue,
      averageValue: statistics.averageValue,
      personalBest: statistics.personalBest,
      streaks: statistics.streaks as unknown as SharedResourceValue,
      historyStart,
      historyEnd: today,
      complete: false,
    },
    recentHistory: records
      .filter((record) => record.dateKey >= historyStart && record.dateKey <= today)
      .sort((first, second) => first.dateKey.localeCompare(second.dateKey))
      .map((record) => ({
        dateKey: record.dateKey,
        value: record.value,
        effectiveTracking: (
          getHabitRevisionForDate(revisions, record.dateKey)?.tracking
          ?? null
        ) as unknown as SharedResourceValue,
        expectedRecord: projectRecordConcurrency(record),
        recordEditable:
          habit.status !== "archived" &&
          record.source !== "schedule",
      })),
  };
}
