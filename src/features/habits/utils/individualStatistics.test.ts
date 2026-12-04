import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  Habit,
  HabitStatistics,
} from "@/types/habits";

import type {
  HabitStatisticsItem,
} from "../hooks/useHabitStatistics";

import {
  createTestHabit,
  createTestHabitRevision,
} from "../testing/fixtures";

import {
  HABIT_STATISTICS_STATUS_FILTERS,
  HABIT_STATISTICS_SORT_OPTIONS,
  DEFAULT_INDIVIDUAL_STATISTICS_FILTERS,
  isHabitStatisticsStatusFilter,
  isHabitStatisticsSortOption,
  createDefaultIndividualStatisticsFilters,
  normalizeHabitStatisticsSearch,
  filterIndividualHabitStatistics,
  getIndividualHabitStatisticsStatusCounts,
  hasIndividualHabitStatisticsFilters,
  areIndividualStatisticsFiltersEqual,
  type IndividualHabitStatisticsFilters,
  type HabitStatisticsStatusFilter,
  type HabitStatisticsSortOption,
} from "./individualStatistics";

/* =========================================================
   Test configuration
========================================================= */

const LOCALE = "en-US";

/* =========================================================
   Statistics fixtures
========================================================= */

interface StatisticsFixtureOptions {
  id: string;
  name: string;
  status?: Habit["status"];
  completionRate?: number | null;
  totalRecords?: number;
  currentStreak?: number;
  longestStreak?: number;
  streakUnit?: "days" | "weeks";
}

function createStatisticsItem({
  id,
  name,
  status = "active",
  completionRate = null,
  totalRecords = 0,
  currentStreak = 0,
  longestStreak = currentStreak,
  streakUnit = "days",
}: StatisticsFixtureOptions): HabitStatisticsItem {
  const revision = createTestHabitRevision({
    id: `${id}-revision-1`,
    habitId: id,
    name,
    status,
  });

  const habit = createTestHabit({
    id,
    name,
    status,
    currentRevisionId: revision.id,
  });

  const statistics: HabitStatistics = {
    habitId: id,

    eligiblePeriods:
      completionRate === null ? 0 : 100,

    completedPeriods:
      completionRate ?? 0,

    missedPeriods:
      completionRate === null
        ? 0
        : 100 - completionRate,

    completionRate,

    totalRecords,
    totalValue: 0,
    averageValue: null,
    personalBest: null,

    streaks: {
      unit: streakUnit,
      current: currentStreak,
      longest: longestStreak,
      lastCompletedDate: null,
    },
  };

  return {
    habit,
    referenceRevision: revision,
    statistics,
  };
}

/* =========================================================
   Shared collection
========================================================= */

function createCollection(): HabitStatisticsItem[] {
  return [
    createStatisticsItem({
      id: "reading",
      name: "Reading",
      completionRate: 90,
      totalRecords: 20,
      currentStreak: 5,
      longestStreak: 12,
    }),

    createStatisticsItem({
      id: "exercise",
      name: "Morning Exercise",
      completionRate: 60,
      totalRecords: 15,
      currentStreak: 3,
      longestStreak: 8,
    }),

    createStatisticsItem({
      id: "guitar",
      name: "Guitar Practice",
      status: "paused",
      completionRate: 0,
      totalRecords: 4,
      currentStreak: 0,
      longestStreak: 0,
    }),

    createStatisticsItem({
      id: "meditation",
      name: "Meditation",
      status: "archived",
      completionRate: null,
      totalRecords: 0,
    }),

    createStatisticsItem({
      id: "coffee",
      name: "Café Journaling",
      completionRate: 60,
      totalRecords: 15,
      currentStreak: 3,
      longestStreak: 8,
    }),

    createStatisticsItem({
      id: "weekly",
      name: "Weekly Planning",
      completionRate: 100,
      totalRecords: 8,
      currentStreak: 4,
      longestStreak: 6,
      streakUnit: "weeks",
    }),
  ];
}

function createFilters(
  overrides: Partial<IndividualHabitStatisticsFilters> = {}
): IndividualHabitStatisticsFilters {
  return {
    ...createDefaultIndividualStatisticsFilters(),
    ...overrides,
  };
}

function getIds(
  items: readonly HabitStatisticsItem[]
): string[] {
  return items.map((item) => item.habit.id);
}

/* =========================================================
   Filter configuration
========================================================= */

describe("individual statistics filter configuration", () => {
  it("provides all four status filters", () => {
    expect(
      HABIT_STATISTICS_STATUS_FILTERS.map(
        (filter) => filter.value
      )
    ).toEqual([
      "all",
      "active",
      "paused",
      "archived",
    ]);
  });

  it("provides all seven sorting options", () => {
    expect(
      HABIT_STATISTICS_SORT_OPTIONS.map(
        (option) => option.value
      )
    ).toEqual([
      "name",
      "completion-high",
      "completion-low",
      "current-streak",
      "longest-streak",
      "most-check-ins",
      "least-check-ins",
    ]);
  });

  it("creates the expected default filters", () => {
    expect(
      createDefaultIndividualStatisticsFilters()
    ).toEqual({
      search: "",
      status: "all",
      sort: "name",
    });
  });

  it("returns independent default filter objects", () => {
    const first =
      createDefaultIndividualStatisticsFilters();

    const second =
      createDefaultIndividualStatisticsFilters();

    first.search = "reading";

    expect(second.search).toBe("");
    expect(first).not.toBe(second);
  });

  it("protects the default configuration", () => {
    expect(
      Object.isFrozen(
        DEFAULT_INDIVIDUAL_STATISTICS_FILTERS
      )
    ).toBe(true);
  });
});

/* =========================================================
   Filter validation
========================================================= */

describe("individual statistics filter validation", () => {
  it.each([
    "all",
    "active",
    "paused",
    "archived",
  ])("accepts status filter %s", (value) => {
    expect(
      isHabitStatisticsStatusFilter(value)
    ).toBe(true);
  });

  it.each([
    "",
    "deleted",
    "ACTIVE",
    null,
    undefined,
    1,
    {},
  ])("rejects invalid status filter %s", (value) => {
    expect(
      isHabitStatisticsStatusFilter(value)
    ).toBe(false);
  });

  it.each([
    "name",
    "completion-high",
    "completion-low",
    "current-streak",
    "longest-streak",
    "most-check-ins",
    "least-check-ins",
  ])("accepts sorting option %s", (value) => {
    expect(
      isHabitStatisticsSortOption(value)
    ).toBe(true);
  });

  it.each([
    "",
    "unknown",
    "NAME",
    null,
    undefined,
    1,
    {},
  ])("rejects invalid sorting option %s", (value) => {
    expect(
      isHabitStatisticsSortOption(value)
    ).toBe(false);
  });

  it("rejects an invalid status during filtering", () => {
    expect(() =>
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          status:
            "invalid" as HabitStatisticsStatusFilter,
        }),
        LOCALE
      )
    ).toThrow(
      "Invalid individual habit statistics status filter."
    );
  });

  it("rejects an invalid sorting option during filtering", () => {
    expect(() =>
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          sort:
            "invalid" as HabitStatisticsSortOption,
        }),
        LOCALE
      )
    ).toThrow(
      "Invalid individual habit statistics sort option."
    );
  });
});

/* =========================================================
   Search normalization
========================================================= */

describe("normalizeHabitStatisticsSearch", () => {
  it("normalizes uppercase characters", () => {
    expect(
      normalizeHabitStatisticsSearch(
        "READING",
        LOCALE
      )
    ).toBe("reading");
  });

  it("removes surrounding whitespace", () => {
    expect(
      normalizeHabitStatisticsSearch(
        "  Reading  ",
        LOCALE
      )
    ).toBe("reading");
  });

  it("normalizes repeated internal whitespace", () => {
    expect(
      normalizeHabitStatisticsSearch(
        "Morning   Exercise",
        LOCALE
      )
    ).toBe("morning exercise");
  });

  it("normalizes tabs and line breaks", () => {
    expect(
      normalizeHabitStatisticsSearch(
        "Morning\t\nExercise",
        LOCALE
      )
    ).toBe("morning exercise");
  });

  it("removes diacritical marks", () => {
    expect(
      normalizeHabitStatisticsSearch(
        "Café",
        LOCALE
      )
    ).toBe("cafe");
  });

  it("normalizes Albanian accented characters", () => {
    expect(
      normalizeHabitStatisticsSearch(
        "Shëndet",
        LOCALE
      )
    ).toBe("shendet");
  });

  it("handles an empty search", () => {
    expect(
      normalizeHabitStatisticsSearch(
        "",
        LOCALE
      )
    ).toBe("");
  });

  it("handles whitespace-only searches", () => {
    expect(
      normalizeHabitStatisticsSearch(
        " \t\n ",
        LOCALE
      )
    ).toBe("");
  });
});

/* =========================================================
   Search behavior
========================================================= */

describe("individual statistics search", () => {
  it("matches a complete habit name", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          search: "Reading",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "reading",
    ]);
  });

  it("matches a partial habit name", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          search: "exer",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "exercise",
    ]);
  });

  it("matches names without case sensitivity", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          search: "GUITAR",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "guitar",
    ]);
  });

  it("matches accented names using unaccented searches", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          search: "cafe",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "coffee",
    ]);
  });

  it("matches multiple search terms", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          search: "morning exercise",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "exercise",
    ]);
  });

  it("matches search terms in a different order", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          search: "exercise morning",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "exercise",
    ]);
  });

  it("requires every search term to match", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          search: "morning guitar",
        }),
        LOCALE
      );

    expect(result).toEqual([]);
  });

  it("returns an empty collection when nothing matches", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          search: "nonexistent habit",
        }),
        LOCALE
      );

    expect(result).toEqual([]);
  });

  it("treats whitespace-only searches as empty", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          search: "   ",
        }),
        LOCALE
      );

    expect(result).toHaveLength(6);
  });
});

/* =========================================================
   Status filtering
========================================================= */

describe("individual statistics status filtering", () => {
  it("includes every lifecycle status by default", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters(),
        LOCALE
      );

    expect(result).toHaveLength(6);
  });

  it("includes only active habits", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          status: "active",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "coffee",
      "exercise",
      "reading",
      "weekly",
    ]);
  });

  it("includes only paused habits", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          status: "paused",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "guitar",
    ]);
  });

  it("includes only archived habits", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          status: "archived",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "meditation",
    ]);
  });

  it("combines status and name search", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          search: "guitar",
          status: "paused",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "guitar",
    ]);
  });

  it("excludes name matches with a different status", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          search: "guitar",
          status: "active",
        }),
        LOCALE
      );

    expect(result).toEqual([]);
  });

  it("uses current rather than historical lifecycle status", () => {
    const item = createStatisticsItem({
      id: "historical",
      name: "Historical Habit",
      status: "archived",
    });

    const historicalItem: HabitStatisticsItem = {
      ...item,

      referenceRevision:
        createTestHabitRevision({
          id: "historical-revision-1",
          habitId: "historical",
          name: "Historical Habit",
          status: "active",
        }),
    };

    const result =
      filterIndividualHabitStatistics(
        [historicalItem],
        createFilters({
          status: "archived",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "historical",
    ]);
  });
});

/* =========================================================
   Alphabetical sorting
========================================================= */

describe("individual statistics alphabetical sorting", () => {
  it("sorts habit names alphabetically", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          sort: "name",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "coffee",
      "guitar",
      "meditation",
      "exercise",
      "reading",
      "weekly",
    ]);
  });

  it("sorts numerical habit names naturally", () => {
    const items = [
      createStatisticsItem({
        id: "ten",
        name: "Habit 10",
      }),

      createStatisticsItem({
        id: "two",
        name: "Habit 2",
      }),

      createStatisticsItem({
        id: "one",
        name: "Habit 1",
      }),
    ];

    const result =
      filterIndividualHabitStatistics(
        items,
        createFilters(),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "one",
      "two",
      "ten",
    ]);
  });

  it("uses habit IDs to break identical name ties", () => {
    const items = [
      createStatisticsItem({
        id: "habit-b",
        name: "Reading",
      }),

      createStatisticsItem({
        id: "habit-a",
        name: "Reading",
      }),
    ];

    const result =
      filterIndividualHabitStatistics(
        items,
        createFilters(),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "habit-a",
      "habit-b",
    ]);
  });
});

/* =========================================================
   Completion sorting
========================================================= */

describe("individual statistics completion sorting", () => {
  it("sorts highest completion rates first", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          sort: "completion-high",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "weekly",
      "reading",
      "coffee",
      "exercise",
      "guitar",
      "meditation",
    ]);
  });

  it("sorts lowest completion rates first", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          sort: "completion-low",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "guitar",
      "coffee",
      "exercise",
      "reading",
      "weekly",
      "meditation",
    ]);
  });

  it.each([
    "completion-high",
    "completion-low",
  ] as const)(
    "places unavailable completion rates last for %s",
    (sort) => {
      const result =
        filterIndividualHabitStatistics(
          createCollection(),
          createFilters({ sort }),
          LOCALE
        );

      expect(
        result.at(-1)?.statistics.completionRate
      ).toBeNull();
    }
  );

  it("distinguishes zero completion from unavailable completion", () => {
    const items = [
      createStatisticsItem({
        id: "missing",
        name: "A Missing Habit",
        completionRate: null,
      }),

      createStatisticsItem({
        id: "zero",
        name: "Z Zero Habit",
        completionRate: 0,
      }),
    ];

    const result =
      filterIndividualHabitStatistics(
        items,
        createFilters({
          sort: "completion-low",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "zero",
      "missing",
    ]);
  });

  it("breaks equal completion rates alphabetically", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          sort: "completion-high",
        }),
        LOCALE
      );

    const tiedItems = result.filter(
      (item) =>
        item.statistics.completionRate === 60
    );

    expect(getIds(tiedItems)).toEqual([
      "coffee",
      "exercise",
    ]);
  });

  it("sorts unavailable rates alphabetically when all are unavailable", () => {
    const items = [
      createStatisticsItem({
        id: "z",
        name: "Z Habit",
      }),

      createStatisticsItem({
        id: "a",
        name: "A Habit",
      }),
    ];

    const result =
      filterIndividualHabitStatistics(
        items,
        createFilters({
          sort: "completion-high",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "a",
      "z",
    ]);
  });
});

/* =========================================================
   Streak sorting
========================================================= */

describe("individual statistics streak sorting", () => {
  it("sorts current daily streaks in descending order", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          sort: "current-streak",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "reading",
      "coffee",
      "exercise",
      "guitar",
      "meditation",
      "weekly",
    ]);
  });

  it("sorts longest daily streaks in descending order", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          sort: "longest-streak",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "reading",
      "coffee",
      "exercise",
      "guitar",
      "meditation",
      "weekly",
    ]);
  });

  it("keeps daily and weekly streak units separate", () => {
    const items = [
      createStatisticsItem({
        id: "weekly-long",
        name: "Weekly Long",
        currentStreak: 20,
        streakUnit: "weeks",
      }),

      createStatisticsItem({
        id: "daily-short",
        name: "Daily Short",
        currentStreak: 1,
        streakUnit: "days",
      }),

      createStatisticsItem({
        id: "weekly-short",
        name: "Weekly Short",
        currentStreak: 2,
        streakUnit: "weeks",
      }),

      createStatisticsItem({
        id: "daily-long",
        name: "Daily Long",
        currentStreak: 10,
        streakUnit: "days",
      }),
    ];

    const result =
      filterIndividualHabitStatistics(
        items,
        createFilters({
          sort: "current-streak",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "daily-long",
      "daily-short",
      "weekly-long",
      "weekly-short",
    ]);
  });

  it("distinguishes current and longest streak sorting", () => {
    const items = [
      createStatisticsItem({
        id: "current",
        name: "Current Leader",
        currentStreak: 8,
        longestStreak: 8,
      }),

      createStatisticsItem({
        id: "longest",
        name: "Longest Leader",
        currentStreak: 2,
        longestStreak: 20,
      }),
    ];

    const currentResult =
      filterIndividualHabitStatistics(
        items,
        createFilters({
          sort: "current-streak",
        }),
        LOCALE
      );

    const longestResult =
      filterIndividualHabitStatistics(
        items,
        createFilters({
          sort: "longest-streak",
        }),
        LOCALE
      );

    expect(getIds(currentResult)).toEqual([
      "current",
      "longest",
    ]);

    expect(getIds(longestResult)).toEqual([
      "longest",
      "current",
    ]);
  });
});

/* =========================================================
   Check-in sorting
========================================================= */

describe("individual statistics check-in sorting", () => {
  it("sorts most check-ins first", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          sort: "most-check-ins",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "reading",
      "coffee",
      "exercise",
      "weekly",
      "guitar",
      "meditation",
    ]);
  });

  it("sorts fewest check-ins first", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          sort: "least-check-ins",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "meditation",
      "guitar",
      "weekly",
      "coffee",
      "exercise",
      "reading",
    ]);
  });

  it("breaks equal record counts alphabetically", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          sort: "most-check-ins",
        }),
        LOCALE
      );

    const tiedItems = result.filter(
      (item) =>
        item.statistics.totalRecords === 15
    );

    expect(getIds(tiedItems)).toEqual([
      "coffee",
      "exercise",
    ]);
  });

  it("combines sorting with status filtering", () => {
    const result =
      filterIndividualHabitStatistics(
        createCollection(),
        createFilters({
          status: "active",
          sort: "most-check-ins",
        }),
        LOCALE
      );

    expect(getIds(result)).toEqual([
      "reading",
      "coffee",
      "exercise",
      "weekly",
    ]);
  });
});

/* =========================================================
   Status counts
========================================================= */

describe("getIndividualHabitStatisticsStatusCounts", () => {
  it("counts all lifecycle statuses", () => {
    expect(
      getIndividualHabitStatisticsStatusCounts(
        createCollection()
      )
    ).toEqual({
      all: 6,
      active: 4,
      paused: 1,
      archived: 1,
    });
  });

  it("returns zero counts for an empty collection", () => {
    expect(
      getIndividualHabitStatisticsStatusCounts([])
    ).toEqual({
      all: 0,
      active: 0,
      paused: 0,
      archived: 0,
    });
  });

  it("counts collections containing only active habits", () => {
    const items = [
      createStatisticsItem({
        id: "first",
        name: "First",
      }),

      createStatisticsItem({
        id: "second",
        name: "Second",
      }),
    ];

    expect(
      getIndividualHabitStatisticsStatusCounts(
        items
      )
    ).toEqual({
      all: 2,
      active: 2,
      paused: 0,
      archived: 0,
    });
  });
});

/* =========================================================
   Active filter detection
========================================================= */

describe("hasIndividualHabitStatisticsFilters", () => {
  it("returns false for default filters", () => {
    expect(
      hasIndividualHabitStatisticsFilters(
        createFilters()
      )
    ).toBe(false);
  });

  it("detects an active search", () => {
    expect(
      hasIndividualHabitStatisticsFilters(
        createFilters({
          search: "reading",
        })
      )
    ).toBe(true);
  });

  it("ignores whitespace-only searches", () => {
    expect(
      hasIndividualHabitStatisticsFilters(
        createFilters({
          search: "   ",
        })
      )
    ).toBe(false);
  });

  it("detects a non-default status", () => {
    expect(
      hasIndividualHabitStatisticsFilters(
        createFilters({
          status: "paused",
        })
      )
    ).toBe(true);
  });

  it("detects a non-default sorting option", () => {
    expect(
      hasIndividualHabitStatisticsFilters(
        createFilters({
          sort: "completion-high",
        })
      )
    ).toBe(true);
  });
});

/* =========================================================
   Filter equality
========================================================= */

describe("areIndividualStatisticsFiltersEqual", () => {
  it("recognizes equivalent filter configurations", () => {
    expect(
      areIndividualStatisticsFiltersEqual(
        createFilters(),
        createFilters()
      )
    ).toBe(true);
  });

  it("detects different search values", () => {
    expect(
      areIndividualStatisticsFiltersEqual(
        createFilters({
          search: "reading",
        }),
        createFilters({
          search: "guitar",
        })
      )
    ).toBe(false);
  });

  it("detects different status filters", () => {
    expect(
      areIndividualStatisticsFiltersEqual(
        createFilters({
          status: "active",
        }),
        createFilters({
          status: "paused",
        })
      )
    ).toBe(false);
  });

  it("detects different sorting options", () => {
    expect(
      areIndividualStatisticsFiltersEqual(
        createFilters({
          sort: "name",
        }),
        createFilters({
          sort: "completion-high",
        })
      )
    ).toBe(false);
  });
});

/* =========================================================
   Collection safety
========================================================= */

describe("individual statistics collection safety", () => {
  it("handles an empty collection", () => {
    expect(
      filterIndividualHabitStatistics(
        [],
        createFilters(),
        LOCALE
      )
    ).toEqual([]);
  });

  it("handles a single habit", () => {
    const item = createStatisticsItem({
      id: "single",
      name: "Single Habit",
    });

    expect(
      filterIndividualHabitStatistics(
        [item],
        createFilters(),
        LOCALE
      )
    ).toEqual([item]);
  });

  it("does not mutate the original collection", () => {
    const items = createCollection();

    const original = structuredClone(items);

    filterIndividualHabitStatistics(
      items,
      createFilters({
        sort: "completion-high",
      }),
      LOCALE
    );

    expect(items).toEqual(original);
  });

  it("does not mutate filter configuration", () => {
    const filters = createFilters({
      search: "  READING  ",
      status: "active",
      sort: "completion-high",
    });

    const original = {
      ...filters,
    };

    filterIndividualHabitStatistics(
      createCollection(),
      filters,
      LOCALE
    );

    expect(filters).toEqual(original);
  });

  it("supports a frozen input collection", () => {
    const items = Object.freeze(
      createCollection()
    );

    expect(() =>
      filterIndividualHabitStatistics(
        items,
        createFilters({
          sort: "completion-high",
        }),
        LOCALE
      )
    ).not.toThrow();
  });

  it("returns an independent result array", () => {
    const items = createCollection();

    const result =
      filterIndividualHabitStatistics(
        items,
        createFilters(),
        LOCALE
      );

    expect(result).not.toBe(items);

    result.pop();

    expect(items).toHaveLength(6);
    expect(result).toHaveLength(5);
  });

  it("produces deterministic ordering across repeated calls", () => {
    const items = createCollection();

    const filters = createFilters({
      sort: "completion-high",
    });

    const first =
      filterIndividualHabitStatistics(
        items,
        filters,
        LOCALE
      );

    const second =
      filterIndividualHabitStatistics(
        [...items].reverse(),
        filters,
        LOCALE
      );

    expect(getIds(first)).toEqual(
      getIds(second)
    );
  });
});