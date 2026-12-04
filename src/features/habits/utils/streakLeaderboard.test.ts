import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  HabitStatus,
  HabitStreakUnit,
} from "@/types/habits";

import type {
  HabitStatisticsItem,
} from "../hooks/useHabitStatistics";

import {
  createTestHabit,
  createTestHabitRevision,
} from "../testing/fixtures";

import {
  HABIT_STREAK_LEADERBOARD_MODES,
  DEFAULT_HABIT_STREAK_LEADERBOARD_MODE,
  isHabitStreakLeaderboardMode,
  getHabitStreakLeaderboardValue,
  buildHabitStreakLeaderboard,
  hasHabitStreakLeaderboardEntries,
  getHabitStreakLeaderboardTier,
  type HabitStreakLeaderboardMode,
} from "./streakLeaderboard";

/* =========================================================
   Test fixtures
========================================================= */

const LOCALE = "en-US";

interface CreateStatisticsItemOptions {
  id: string;
  name: string;
  current: number;
  longest: number;
  unit?: HabitStreakUnit;
  status?: HabitStatus;
}

function createStatisticsItem({
  id,
  name,
  current,
  longest,
  unit = "days",
  status = "active",
}: CreateStatisticsItemOptions): HabitStatisticsItem {
  const habit = createTestHabit({
    id,
    name,
    status,
  });

  const referenceRevision =
    createTestHabitRevision({
      habitId: id,
      name,
      status,
    });

  return {
    habit,

    referenceRevision,

    statistics: {
      habitId: id,

      eligiblePeriods: 30,
      completedPeriods: 15,
      missedPeriods: 15,

      completionRate: 50,

      totalRecords: 15,
      totalValue: 15,

      averageValue: 1,
      personalBest: null,

      streaks: {
        unit,
        current,
        longest,

        lastCompletedDate:
          longest > 0
            ? "2026-12-04"
            : null,
      },
    },
  };
}

function createLeaderboardItems():
  HabitStatisticsItem[] {
  return [
    createStatisticsItem({
      id: "reading",
      name: "Reading",
      current: 5,
      longest: 12,
    }),

    createStatisticsItem({
      id: "guitar",
      name: "Guitar",
      current: 3,
      longest: 8,
    }),

    createStatisticsItem({
      id: "coding",
      name: "Coding",
      current: 5,
      longest: 15,
    }),

    createStatisticsItem({
      id: "walking",
      name: "Walking",
      current: 0,
      longest: 6,
    }),

    createStatisticsItem({
      id: "exercise",
      name: "Exercise",
      current: 2,
      longest: 4,
      unit: "weeks",
    }),

    createStatisticsItem({
      id: "journaling",
      name: "Journaling",
      current: 1,
      longest: 3,
      unit: "weeks",
    }),
  ];
}

/* =========================================================
   Ranking modes
========================================================= */

describe("habit streak leaderboard modes", () => {
  it("defaults to current streak rankings", () => {
    expect(
      DEFAULT_HABIT_STREAK_LEADERBOARD_MODE
    ).toBe("current");
  });

  it("provides both supported ranking modes", () => {
    expect(
      HABIT_STREAK_LEADERBOARD_MODES.map(
        (mode) => mode.value
      )
    ).toEqual([
      "current",
      "longest",
    ]);
  });

  it.each([
    "current",
    "longest",
  ])("accepts the %s ranking mode", (mode) => {
    expect(
      isHabitStreakLeaderboardMode(mode)
    ).toBe(true);
  });

  it.each([
    null,
    undefined,
    "",
    "invalid",
    "CURRENT",
    1,
    {},
  ])("rejects invalid ranking mode %j", (mode) => {
    expect(
      isHabitStreakLeaderboardMode(mode)
    ).toBe(false);
  });

  it("resolves the requested streak value", () => {
    const item = createStatisticsItem({
      id: "reading",
      name: "Reading",
      current: 4,
      longest: 12,
    });

    expect(
      getHabitStreakLeaderboardValue(
        item,
        "current"
      )
    ).toBe(4);

    expect(
      getHabitStreakLeaderboardValue(
        item,
        "longest"
      )
    ).toBe(12);
  });

  it("rejects an invalid value selection mode", () => {
    const item = createLeaderboardItems()[0];

    expect(() =>
      getHabitStreakLeaderboardValue(
        item,
        "invalid" as HabitStreakLeaderboardMode
      )
    ).toThrow(
      "Invalid habit streak leaderboard mode."
    );
  });
});

/* =========================================================
   Current streak rankings
========================================================= */

describe("current habit streak leaderboard", () => {
  it("ranks daily streaks from highest to lowest", () => {
    const leaderboard =
      buildHabitStreakLeaderboard(
        createLeaderboardItems(),
        "current",
        LOCALE
      );

    expect(
      leaderboard.daily.entries.map(
        (entry) => entry.item.habit.id
      )
    ).toEqual([
      "coding",
      "reading",
      "guitar",
    ]);

    expect(
      leaderboard.daily.entries.map(
        (entry) => entry.value
      )
    ).toEqual([5, 5, 3]);
  });

  it("ranks weekly streaks independently", () => {
    const leaderboard =
      buildHabitStreakLeaderboard(
        createLeaderboardItems(),
        "current",
        LOCALE
      );

    expect(
      leaderboard.weekly.entries.map(
        (entry) => entry.item.habit.id
      )
    ).toEqual([
      "exercise",
      "journaling",
    ]);

    expect(
      leaderboard.weekly.entries.map(
        (entry) => entry.rank
      )
    ).toEqual([1, 2]);
  });

  it("excludes zero-length current streaks", () => {
    const leaderboard =
      buildHabitStreakLeaderboard(
        createLeaderboardItems(),
        "current",
        LOCALE
      );

    expect(
      leaderboard.daily.entries.some(
        (entry) =>
          entry.item.habit.id === "walking"
      )
    ).toBe(false);
  });

  it("returns accurate leaderboard totals", () => {
    const leaderboard =
      buildHabitStreakLeaderboard(
        createLeaderboardItems(),
        "current",
        LOCALE
      );

    expect(leaderboard.mode).toBe("current");

    expect(
      leaderboard.daily.rankedHabits
    ).toBe(3);

    expect(
      leaderboard.weekly.rankedHabits
    ).toBe(2);

    expect(
      leaderboard.totalRankedHabits
    ).toBe(5);

    expect(
      leaderboard.daily.highestStreak
    ).toBe(5);

    expect(
      leaderboard.weekly.highestStreak
    ).toBe(2);
  });
});

/* =========================================================
   Longest streak rankings
========================================================= */

describe("longest habit streak leaderboard", () => {
  it("ranks historical longest streaks", () => {
    const leaderboard =
      buildHabitStreakLeaderboard(
        createLeaderboardItems(),
        "longest",
        LOCALE
      );

    expect(
      leaderboard.daily.entries.map(
        (entry) => entry.item.habit.id
      )
    ).toEqual([
      "coding",
      "reading",
      "guitar",
      "walking",
    ]);

    expect(
      leaderboard.daily.entries.map(
        (entry) => entry.value
      )
    ).toEqual([15, 12, 8, 6]);
  });

  it("includes habits whose current streak has ended", () => {
    const leaderboard =
      buildHabitStreakLeaderboard(
        createLeaderboardItems(),
        "longest",
        LOCALE
      );

    expect(
      leaderboard.daily.entries.find(
        (entry) =>
          entry.item.habit.id === "walking"
      )
    ).toMatchObject({
      rank: 4,
      value: 6,
    });
  });

  it("returns correct longest streak totals", () => {
    const leaderboard =
      buildHabitStreakLeaderboard(
        createLeaderboardItems(),
        "longest",
        LOCALE
      );

    expect(leaderboard.mode).toBe("longest");

    expect(
      leaderboard.totalRankedHabits
    ).toBe(6);

    expect(
      leaderboard.daily.highestStreak
    ).toBe(15);

    expect(
      leaderboard.weekly.highestStreak
    ).toBe(4);
  });
});

/* =========================================================
   Competition ranking and tie resolution
========================================================= */

describe("habit streak competition ranking", () => {
  it("assigns equal ranks to equal streaks", () => {
    const leaderboard =
      buildHabitStreakLeaderboard(
        createLeaderboardItems(),
        "current",
        LOCALE
      );

    expect(
      leaderboard.daily.entries.map(
        (entry) => entry.rank
      )
    ).toEqual([1, 1, 3]);
  });

  it("handles multiple groups of tied ranks", () => {
    const items = [10, 10, 8, 5, 5, 2].map(
      (value, index) =>
        createStatisticsItem({
          id: `habit-${index}`,
          name: `Habit ${index}`,
          current: value,
          longest: value,
        })
    );

    const leaderboard =
      buildHabitStreakLeaderboard(
        items,
        "current",
        LOCALE
      );

    expect(
      leaderboard.daily.entries.map(
        (entry) => entry.rank
      )
    ).toEqual([
      1, 1, 3, 4, 4, 6,
    ]);
  });

  it("orders equal streaks alphabetically", () => {
    const items = [
      createStatisticsItem({
        id: "z",
        name: "Zebra",
        current: 5,
        longest: 5,
      }),

      createStatisticsItem({
        id: "a",
        name: "Apple",
        current: 5,
        longest: 5,
      }),
    ];

    const leaderboard =
      buildHabitStreakLeaderboard(
        items,
        "current",
        LOCALE
      );

    expect(
      leaderboard.daily.entries.map(
        (entry) => entry.item.habit.name
      )
    ).toEqual([
      "Apple",
      "Zebra",
    ]);
  });

  it("uses habit IDs to resolve identical names", () => {
    const items = [
      createStatisticsItem({
        id: "habit-b",
        name: "Reading",
        current: 5,
        longest: 5,
      }),

      createStatisticsItem({
        id: "habit-a",
        name: "Reading",
        current: 5,
        longest: 5,
      }),
    ];

    const leaderboard =
      buildHabitStreakLeaderboard(
        items,
        "current",
        LOCALE
      );

    expect(
      leaderboard.daily.entries.map(
        (entry) => entry.item.habit.id
      )
    ).toEqual([
      "habit-a",
      "habit-b",
    ]);
  });

  it("uses natural numerical name ordering", () => {
    const items = [
      createStatisticsItem({
        id: "habit-10",
        name: "Habit 10",
        current: 3,
        longest: 3,
      }),

      createStatisticsItem({
        id: "habit-2",
        name: "Habit 2",
        current: 3,
        longest: 3,
      }),
    ];

    const leaderboard =
      buildHabitStreakLeaderboard(
        items,
        "current",
        LOCALE
      );

    expect(
      leaderboard.daily.entries.map(
        (entry) => entry.item.habit.name
      )
    ).toEqual([
      "Habit 2",
      "Habit 10",
    ]);
  });
});

/* =========================================================
   Historical and lifecycle behavior
========================================================= */

describe("habit streak leaderboard eligibility", () => {
  it("includes paused and archived habits", () => {
    const items = [
      createStatisticsItem({
        id: "active",
        name: "Active habit",
        current: 2,
        longest: 4,
      }),

      createStatisticsItem({
        id: "paused",
        name: "Paused habit",
        current: 3,
        longest: 6,
        status: "paused",
      }),

      createStatisticsItem({
        id: "archived",
        name: "Archived habit",
        current: 4,
        longest: 8,
        status: "archived",
      }),
    ];

    const leaderboard =
      buildHabitStreakLeaderboard(
        items,
        "longest",
        LOCALE
      );

    expect(
      leaderboard.daily.entries.map(
        (entry) => entry.item.habit.status
      )
    ).toEqual([
      "archived",
      "paused",
      "active",
    ]);
  });

  it("uses the calculated historical streak unit", () => {
    const item = createStatisticsItem({
      id: "historical-weekly",
      name: "Historical weekly habit",
      current: 3,
      longest: 5,
      unit: "weeks",
    });

    expect(
      item.habit.recurrence.type
    ).toBe("daily");

    const leaderboard =
      buildHabitStreakLeaderboard(
        [item],
        "current",
        LOCALE
      );

    expect(
      leaderboard.daily.entries
    ).toHaveLength(0);

    expect(
      leaderboard.weekly.entries
    ).toHaveLength(1);

    expect(
      leaderboard.weekly.entries[0].unit
    ).toBe("weeks");
  });

  it("does not compare daily and weekly values", () => {
    const items = [
      createStatisticsItem({
        id: "daily",
        name: "Daily habit",
        current: 30,
        longest: 30,
      }),

      createStatisticsItem({
        id: "weekly",
        name: "Weekly habit",
        current: 2,
        longest: 2,
        unit: "weeks",
      }),
    ];

    const leaderboard =
      buildHabitStreakLeaderboard(
        items,
        "current",
        LOCALE
      );

    expect(
      leaderboard.daily.entries[0].rank
    ).toBe(1);

    expect(
      leaderboard.weekly.entries[0].rank
    ).toBe(1);
  });
});

/* =========================================================
   Personal best recognition
========================================================= */

describe("habit streak personal best recognition", () => {
  it("recognizes a current streak matching its longest", () => {
    const item = createStatisticsItem({
      id: "personal-best",
      name: "Personal best",
      current: 7,
      longest: 7,
    });

    const leaderboard =
      buildHabitStreakLeaderboard(
        [item],
        "current",
        LOCALE
      );

    expect(
      leaderboard.daily.entries[0].isPersonalBest
    ).toBe(true);
  });

  it("does not recognize a shorter current streak", () => {
    const item = createStatisticsItem({
      id: "shorter",
      name: "Shorter streak",
      current: 3,
      longest: 7,
    });

    const leaderboard =
      buildHabitStreakLeaderboard(
        [item],
        "current",
        LOCALE
      );

    expect(
      leaderboard.daily.entries[0].isPersonalBest
    ).toBe(false);
  });

  it("does not recognize an ended streak as a current personal best", () => {
    const item = createStatisticsItem({
      id: "ended",
      name: "Ended streak",
      current: 0,
      longest: 7,
    });

    const leaderboard =
      buildHabitStreakLeaderboard(
        [item],
        "longest",
        LOCALE
      );

    expect(
      leaderboard.daily.entries[0].isPersonalBest
    ).toBe(false);
  });
});

/* =========================================================
   Empty states
========================================================= */

describe("empty habit streak leaderboards", () => {
  it("returns empty daily and weekly groups", () => {
    const leaderboard =
      buildHabitStreakLeaderboard(
        [],
        "current",
        LOCALE
      );

    expect(leaderboard.daily).toEqual({
      unit: "days",
      entries: [],
      rankedHabits: 0,
      highestStreak: 0,
    });

    expect(leaderboard.weekly).toEqual({
      unit: "weeks",
      entries: [],
      rankedHabits: 0,
      highestStreak: 0,
    });

    expect(
      leaderboard.totalRankedHabits
    ).toBe(0);

    expect(
      hasHabitStreakLeaderboardEntries(
        leaderboard
      )
    ).toBe(false);
  });

  it("returns an empty leaderboard for zero streaks", () => {
    const item = createStatisticsItem({
      id: "new-habit",
      name: "New habit",
      current: 0,
      longest: 0,
    });

    for (const mode of [
      "current",
      "longest",
    ] as const) {
      const leaderboard =
        buildHabitStreakLeaderboard(
          [item],
          mode,
          LOCALE
        );

      expect(
        hasHabitStreakLeaderboardEntries(
          leaderboard
        )
      ).toBe(false);
    }
  });

  it("recognizes a populated leaderboard", () => {
    const leaderboard =
      buildHabitStreakLeaderboard(
        createLeaderboardItems(),
        "current",
        LOCALE
      );

    expect(
      hasHabitStreakLeaderboardEntries(
        leaderboard
      )
    ).toBe(true);
  });
});

/* =========================================================
   Defensive validation
========================================================= */

describe("habit streak leaderboard validation", () => {
  it("rejects invalid ranking modes", () => {
    expect(() =>
      buildHabitStreakLeaderboard(
        [],
        "invalid" as HabitStreakLeaderboardMode,
        LOCALE
      )
    ).toThrow(
      "Invalid habit streak leaderboard mode."
    );
  });

  it("rejects duplicate habit identifiers", () => {
    const item = createLeaderboardItems()[0];

    expect(() =>
      buildHabitStreakLeaderboard(
        [item, item],
        "current",
        LOCALE
      )
    ).toThrow(
      "Duplicate habit in streak leaderboard."
    );
  });

  it.each([
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("excludes invalid streak value %s", (value) => {
    const item = createStatisticsItem({
      id: "invalid-streak",
      name: "Invalid streak",
      current: value,
      longest: value,
    });

    const leaderboard =
      buildHabitStreakLeaderboard(
        [item],
        "current",
        LOCALE
      );

    expect(
      leaderboard.totalRankedHabits
    ).toBe(0);
  });

  it("rejects an invalid unit for a rankable streak", () => {
    const item = createStatisticsItem({
      id: "invalid-unit",
      name: "Invalid unit",
      current: 3,
      longest: 5,
      unit: "months" as HabitStreakUnit,
    });

    expect(() =>
      buildHabitStreakLeaderboard(
        [item],
        "current",
        LOCALE
      )
    ).toThrow(
      "Invalid habit streak leaderboard unit."
    );
  });
});

/* =========================================================
   Achievement tiers
========================================================= */

describe("habit streak leaderboard achievement tiers", () => {
  it.each([
    [1, "gold"],
    [2, "silver"],
    [3, "bronze"],
    [4, "standard"],
    [100, "standard"],
  ] as const)(
    "assigns rank %s the %s tier",
    (rank, tier) => {
      expect(
        getHabitStreakLeaderboardTier(rank)
      ).toBe(tier);
    }
  );

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid rank %s", (rank) => {
    expect(() =>
      getHabitStreakLeaderboardTier(rank)
    ).toThrow(
      "Invalid habit streak leaderboard rank."
    );
  });

  it("gives tied ranks identical achievement tiers", () => {
    const leaderboard =
      buildHabitStreakLeaderboard(
        createLeaderboardItems(),
        "current",
        LOCALE
      );

    expect(
      leaderboard.daily.entries.map(
        (entry) =>
          getHabitStreakLeaderboardTier(
            entry.rank
          )
      )
    ).toEqual([
      "gold",
      "gold",
      "bronze",
    ]);
  });
});

/* =========================================================
   Immutability and result independence
========================================================= */

describe("habit streak leaderboard immutability", () => {
  it("does not mutate the original statistics collection", () => {
    const items = createLeaderboardItems();

    const original = structuredClone(items);

    for (const item of items) {
      Object.freeze(item.habit);
      Object.freeze(item.statistics.streaks);
      Object.freeze(item.statistics);
      Object.freeze(item);
    }

    Object.freeze(items);

    buildHabitStreakLeaderboard(
      items,
      "current",
      LOCALE
    );

    buildHabitStreakLeaderboard(
      items,
      "longest",
      LOCALE
    );

    expect(items).toEqual(original);
  });

  it("creates independent leaderboard result arrays", () => {
    const items = createLeaderboardItems();

    const first =
      buildHabitStreakLeaderboard(
        items,
        "current",
        LOCALE
      );

    const second =
      buildHabitStreakLeaderboard(
        items,
        "current",
        LOCALE
      );

    expect(first).toEqual(second);

    expect(
      first.daily.entries
    ).not.toBe(second.daily.entries);

    expect(
      first.weekly.entries
    ).not.toBe(second.weekly.entries);
  });

  it("preserves references to existing statistics items", () => {
    const items = createLeaderboardItems();

    const leaderboard =
      buildHabitStreakLeaderboard(
        items,
        "current",
        LOCALE
      );

    const entry =
      leaderboard.daily.entries[0];

    const original = items.find(
      (item) =>
        item.habit.id === entry.item.habit.id
    );

    expect(entry.item).toBe(original);
  });
});