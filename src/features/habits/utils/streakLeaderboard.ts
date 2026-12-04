import type {
  HabitStreakUnit,
} from "@/types/habits";

import type {
  HabitStatisticsItem,
} from "../hooks/useHabitStatistics";

/* =========================================================
   Leaderboard ranking modes
========================================================= */

export const HABIT_STREAK_LEADERBOARD_MODES = [
  {
    value: "current",
    label: "Current streak",
  },
  {
    value: "longest",
    label: "Longest streak",
  },
] as const;

export type HabitStreakLeaderboardMode =
  (typeof HABIT_STREAK_LEADERBOARD_MODES)[number]["value"];

export const DEFAULT_HABIT_STREAK_LEADERBOARD_MODE:
  HabitStreakLeaderboardMode = "current";

/* =========================================================
   Leaderboard entry
========================================================= */

export interface HabitStreakLeaderboardEntry {
  rank: number;

  value: number;

  unit: HabitStreakUnit;

  item: HabitStatisticsItem;

  isPersonalBest: boolean;
}

/* =========================================================
   Leaderboard group
========================================================= */

export interface HabitStreakLeaderboardGroup {
  unit: HabitStreakUnit;

  entries: HabitStreakLeaderboardEntry[];

  rankedHabits: number;

  highestStreak: number;
}

/* =========================================================
   Complete leaderboard
========================================================= */

export interface HabitStreakLeaderboard {
  mode: HabitStreakLeaderboardMode;

  daily: HabitStreakLeaderboardGroup;

  weekly: HabitStreakLeaderboardGroup;

  totalRankedHabits: number;
}

/* =========================================================
   Ranking mode validation
========================================================= */

export function isHabitStreakLeaderboardMode(
  value: unknown
): value is HabitStreakLeaderboardMode {
  return HABIT_STREAK_LEADERBOARD_MODES.some(
    (mode) => mode.value === value
  );
}

/* =========================================================
   Resolve ranking value
========================================================= */

export function getHabitStreakLeaderboardValue(
  item: HabitStatisticsItem,
  mode: HabitStreakLeaderboardMode
): number {
  if (!isHabitStreakLeaderboardMode(mode)) {
    throw new Error(
      "Invalid habit streak leaderboard mode."
    );
  }

  return item.statistics.streaks[mode];
}

/* =========================================================
   Validate ranking value
========================================================= */

function isRankableStreak(
  value: number
): boolean {
  return (
    Number.isSafeInteger(value) &&
    value > 0
  );
}

/* =========================================================
   Internal ranking candidate
========================================================= */

interface HabitStreakRankingCandidate {
  item: HabitStatisticsItem;

  value: number;
}

/* =========================================================
   Compare ranking candidates

   Higher streaks appear first.

   Equal streaks are ordered alphabetically, with
   habit identifiers providing a deterministic
   final comparison.
========================================================= */

function compareRankingCandidates(
  first: HabitStreakRankingCandidate,
  second: HabitStreakRankingCandidate,
  collator: Intl.Collator
): number {
  const valueComparison =
    second.value - first.value;

  if (valueComparison !== 0) {
    return valueComparison;
  }

  const nameComparison = collator.compare(
    first.item.habit.name,
    second.item.habit.name
  );

  if (nameComparison !== 0) {
    return nameComparison;
  }

  const firstId = first.item.habit.id;
  const secondId = second.item.habit.id;

  if (firstId === secondId) {
    return 0;
  }

  return firstId < secondId
    ? -1
    : 1;
}

/* =========================================================
   Build an individual leaderboard group

   Daily and weekly streaks must never compete
   directly against one another.

   Equal values receive equal ranks using
   competition ranking:

   1, 1, 3, 4, 4, 6
========================================================= */

function buildHabitStreakLeaderboardGroup(
  candidates: HabitStreakRankingCandidate[],
  unit: HabitStreakUnit,
  collator: Intl.Collator
): HabitStreakLeaderboardGroup {
  const orderedCandidates = [...candidates].sort(
    (first, second) =>
      compareRankingCandidates(
        first,
        second,
        collator
      )
  );

  const entries: HabitStreakLeaderboardEntry[] = [];

  let previousValue: number | null = null;

  let currentRank = 0;

  for (
    let index = 0;
    index < orderedCandidates.length;
    index += 1
  ) {
    const candidate = orderedCandidates[index];

    if (candidate.value !== previousValue) {
      currentRank = index + 1;
    }

    const streaks =
      candidate.item.statistics.streaks;

    entries.push({
      rank: currentRank,

      value: candidate.value,

      unit,

      item: candidate.item,

      isPersonalBest:
        streaks.current > 0 &&
        streaks.current === streaks.longest,
    });

    previousValue = candidate.value;
  }

  return {
    unit,

    entries,

    rankedHabits: entries.length,

    highestStreak:
      entries[0]?.value ?? 0,
  };
}

/* =========================================================
   Build the complete streak leaderboard

   This utility consumes an existing statistics report.

   It does not retrieve records, resolve revisions,
   calculate historical streaks, or mutate the
   supplied statistics collection.
========================================================= */

export function buildHabitStreakLeaderboard(
  items: readonly HabitStatisticsItem[],
  mode: HabitStreakLeaderboardMode,
  locale: string
): HabitStreakLeaderboard {
  if (!isHabitStreakLeaderboardMode(mode)) {
    throw new Error(
      "Invalid habit streak leaderboard mode."
    );
  }

  const collator = new Intl.Collator(locale, {
    sensitivity: "base",
    numeric: true,
  });

  const dailyCandidates:
    HabitStreakRankingCandidate[] = [];

  const weeklyCandidates:
    HabitStreakRankingCandidate[] = [];

  const seenHabitIds = new Set<string>();

  for (const item of items) {
    const habitId = item.habit.id;

    if (seenHabitIds.has(habitId)) {
      throw new Error(
        "Duplicate habit in streak leaderboard."
      );
    }

    seenHabitIds.add(habitId);

    const streaks = item.statistics.streaks;

    const value = getHabitStreakLeaderboardValue(
      item,
      mode
    );

    if (!isRankableStreak(value)) {
      continue;
    }

    const candidate: HabitStreakRankingCandidate = {
      item,
      value,
    };

    switch (streaks.unit) {
      case "days":
        dailyCandidates.push(candidate);

        break;

      case "weeks":
        weeklyCandidates.push(candidate);

        break;

      default:
        throw new Error(
          "Invalid habit streak leaderboard unit."
        );
    }
  }

  const daily =
    buildHabitStreakLeaderboardGroup(
      dailyCandidates,
      "days",
      collator
    );

  const weekly =
    buildHabitStreakLeaderboardGroup(
      weeklyCandidates,
      "weeks",
      collator
    );

  return {
    mode,

    daily,

    weekly,

    totalRankedHabits:
      daily.rankedHabits +
      weekly.rankedHabits,
  };
}

/* =========================================================
   Leaderboard availability
========================================================= */

export function hasHabitStreakLeaderboardEntries(
  leaderboard: HabitStreakLeaderboard
): boolean {
  return leaderboard.totalRankedHabits > 0;
}

/* =========================================================
   Leaderboard achievement tiers
========================================================= */

export type HabitStreakLeaderboardTier =
  | "gold"
  | "silver"
  | "bronze"
  | "standard";

/* =========================================================
   Resolve achievement tier

   Tied ranks receive the same achievement tier.
========================================================= */

export function getHabitStreakLeaderboardTier(
  rank: number
): HabitStreakLeaderboardTier {
  if (
    !Number.isSafeInteger(rank) ||
    rank < 1
  ) {
    throw new Error(
      "Invalid habit streak leaderboard rank."
    );
  }

  switch (rank) {
    case 1:
      return "gold";

    case 2:
      return "silver";

    case 3:
      return "bronze";

    default:
      return "standard";
  }
}