import type {
  HabitHistoryItem,
} from "../hooks/useHabitHistory";

/* =========================================================
   Historical check-in results
========================================================= */

export const HABIT_HISTORY_RESULT_OPTIONS = [
  {
    value: "completed",
    label: "Completed",
  },
  {
    value: "not-completed",
    label: "Not completed",
  },
  {
    value: "target-reached",
    label: "Target reached",
  },
  {
    value: "below-target",
    label: "Below target",
  },
  {
    value: "within-limit",
    label: "Within limit",
  },
  {
    value: "limit-exceeded",
    label: "Limit exceeded",
  },
  {
    value: "contribution-recorded",
    label: "Contribution recorded",
  },
] as const;

export type HabitHistoryResult =
  (typeof HABIT_HISTORY_RESULT_OPTIONS)[number]["value"];

export interface HistoryStatus {
  result: HabitHistoryResult;
  label: string;
  tone: "success" | "neutral" | "warning";
}

/* =========================================================
   Shared historical status definitions
========================================================= */

const HISTORY_STATUSES: Record<
  HabitHistoryResult,
  HistoryStatus
> = {
  completed: {
    result: "completed",
    label: "Completed",
    tone: "success",
  },

  "not-completed": {
    result: "not-completed",
    label: "Not completed",
    tone: "neutral",
  },

  "target-reached": {
    result: "target-reached",
    label: "Target reached",
    tone: "success",
  },

  "below-target": {
    result: "below-target",
    label: "Below target",
    tone: "neutral",
  },

  "within-limit": {
    result: "within-limit",
    label: "Within limit",
    tone: "success",
  },

  "limit-exceeded": {
    result: "limit-exceeded",
    label: "Limit exceeded",
    tone: "warning",
  },

  "contribution-recorded": {
    result: "contribution-recorded",
    label: "Contribution recorded",
    tone: "neutral",
  },
};

/* =========================================================
   Resolve historical check-in result
========================================================= */

export function getHabitHistoryResult(
  item: HabitHistoryItem
): HabitHistoryResult {
  const { revision, record } = item;

  const { tracking, recurrence } = revision;

  /*
   * Individual weekly-total records represent
   * contributions, not finalized weekly outcomes.
   */

  if (recurrence.type === "weekly-total") {
    return "contribution-recorded";
  }

  switch (tracking.type) {
    case "boolean":
      return record.value === 1
        ? "completed"
        : "not-completed";

    case "quantity":
    case "duration":
      return record.value >= tracking.target
        ? "target-reached"
        : "below-target";

    case "limit":
      return record.value <= tracking.target
        ? "within-limit"
        : "limit-exceeded";
  }
}

/* =========================================================
   Resolve presentation status
========================================================= */

export function getHistoryStatus(
  item: HabitHistoryItem
): HistoryStatus {
  const result = getHabitHistoryResult(item);

  return {
    ...HISTORY_STATUSES[result],
  };
}