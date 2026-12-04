import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  Habit,
  HabitRevision,
  HabitRecord,
} from "@/types/habits";

import type {
  HabitHistoryItem,
} from "../hooks/useHabitHistory";

import {
  getHabitHistoryResult,
  getHistoryStatus,
  HABIT_HISTORY_RESULT_OPTIONS,
} from "./historyStatus";

import {
  createDefaultHabitHistoryAdvancedFilters,
  normalizeHabitHistorySearch,
  getHabitHistorySearchTokens,
  getHabitHistorySearchText,
  matchesHabitHistorySearch,
  getHabitHistoryCategoryLabel,
  getHabitHistoryCustomCategories,
  matchesHabitHistoryCategory,
  matchesHabitHistoryNotes,
  matchesHabitHistoryAdvancedFilters,
  filterHabitHistoryItems,
  sortFilteredHabitHistoryItems,
  groupFilteredHabitHistoryByDate,
  calculateFilteredHabitHistorySummary,
  countActiveHabitHistoryAdvancedFilters,
  hasActiveHabitHistoryAdvancedFilters,
  buildFilteredHabitHistory,
  type HabitHistoryAdvancedFilters,
} from "./historyFilters";

/* =========================================================
   Test fixtures
========================================================= */

interface HistoryFixtureOptions {
  id?: string;
  habit?: Partial<Habit>;
  revision?: Partial<HabitRevision>;
  record?: Partial<HabitRecord>;
}

function createHistoryItem(
  options: HistoryFixtureOptions = {}
): HabitHistoryItem {
  const id = options.id ?? "habit-1";

  const timestamp =
    "2026-12-01T12:00:00.000Z";

  const habit: Habit = {
    id,
    userId: "user-1",
    name: "Practice Guitar",
    description: "",
    category: "personal-growth",
    customCategory: null,
    color: "emerald",
    icon: "target",

    tracking: {
      type: "duration",
      target: 30,
    },

    recurrence: {
      type: "daily",
    },

    startDate: "2026-12-01",
    endDate: null,
    timezone: "Europe/Tirane",
    status: "active",
    currentRevisionId: `${id}-revision-1`,
    version: 1,
    createdAt: timestamp,
    updatedAt: timestamp,

    ...options.habit,
  };

  const revision: HabitRevision = {
    id: `${id}-revision-1`,
    userId: habit.userId,
    habitId: habit.id,
    name: habit.name,
    description: habit.description,
    category: habit.category,
    customCategory: habit.customCategory,
    color: habit.color,
    icon: habit.icon,
    tracking: habit.tracking,
    recurrence: habit.recurrence,
    startDate: habit.startDate,
    endDate: habit.endDate,
    timezone: habit.timezone,
    status: habit.status,
    effectiveFrom: habit.startDate,
    revisionNumber: 1,
    createdAt: timestamp,

    ...options.revision,
  };

  const dateKey =
    options.record?.dateKey ?? "2026-12-04";

  const record: HabitRecord = {
    id: `${id}_${dateKey}`,
    userId: habit.userId,
    habitId: habit.id,
    habitRevisionId: revision.id,
    dateKey,
    timezone: revision.timezone,
    value: 30,
    notes: "",
    source: "manual",
    version: 1,
    createdAt: timestamp,
    updatedAt: timestamp,

    ...options.record,
  };

  return {
    habit,
    revision,
    record,
  };
}

function createFilters(
  overrides: Partial<HabitHistoryAdvancedFilters> = {}
): HabitHistoryAdvancedFilters {
  return {
    ...createDefaultHabitHistoryAdvancedFilters(),
    ...overrides,
  };
}

/* =========================================================
   Historical result classification
========================================================= */

describe("getHabitHistoryResult", () => {
  it.each([
    [0, "not-completed"],
    [1, "completed"],
  ] as const)(
    "classifies boolean value %s as %s",
    (value, expected) => {
      const item = createHistoryItem({
        revision: {
          tracking: {
            type: "boolean",
          },
        },
        record: { value },
      });

      expect(
        getHabitHistoryResult(item)
      ).toBe(expected);
    }
  );

  it.each([
    [0, "below-target"],
    [29, "below-target"],
    [30, "target-reached"],
    [31, "target-reached"],
    [120, "target-reached"],
  ] as const)(
    "classifies duration %s as %s",
    (value, expected) => {
      const item = createHistoryItem({
        record: { value },
      });

      expect(
        getHabitHistoryResult(item)
      ).toBe(expected);
    }
  );

  it.each([
    [0, "below-target"],
    [9.5, "below-target"],
    [10, "target-reached"],
    [10.5, "target-reached"],
  ] as const)(
    "classifies quantity %s as %s",
    (value, expected) => {
      const item = createHistoryItem({
        revision: {
          tracking: {
            type: "quantity",
            target: 10,
            unit: "pages",
          },
        },
        record: { value },
      });

      expect(
        getHabitHistoryResult(item)
      ).toBe(expected);
    }
  );

  it.each([
    [0, "within-limit"],
    [4, "within-limit"],
    [5, "within-limit"],
    [5.1, "limit-exceeded"],
    [10, "limit-exceeded"],
  ] as const)(
    "classifies limit value %s as %s",
    (value, expected) => {
      const item = createHistoryItem({
        revision: {
          tracking: {
            type: "limit",
            target: 5,
            unit: "cigarettes",
          },
        },
        record: { value },
      });

      expect(
        getHabitHistoryResult(item)
      ).toBe(expected);
    }
  );

  it("uses the historical target instead of the latest target", () => {
    const item = createHistoryItem({
      habit: {
        tracking: {
          type: "duration",
          target: 60,
        },
      },
      revision: {
        tracking: {
          type: "duration",
          target: 30,
        },
      },
      record: {
        value: 40,
      },
    });

    expect(
      getHabitHistoryResult(item)
    ).toBe("target-reached");
  });

  it.each([0, 10, 30, 100, 1000])(
    "treats weekly-total duration %s as a contribution",
    (value) => {
      const item = createHistoryItem({
        revision: {
          recurrence: {
            type: "weekly-total",
            weekStartsOn: "monday",
          },
        },
        record: { value },
      });

      expect(
        getHabitHistoryResult(item)
      ).toBe("contribution-recorded");
    }
  );

  it("does not classify an individual weekly limit as exceeded", () => {
    const item = createHistoryItem({
      revision: {
        tracking: {
          type: "limit",
          target: 5,
          unit: "items",
        },
        recurrence: {
          type: "weekly-total",
          weekStartsOn: "monday",
        },
      },
      record: {
        value: 10,
      },
    });

    expect(
      getHabitHistoryResult(item)
    ).toBe("contribution-recorded");
  });

  it("classifies weekly-frequency boolean check-ins individually", () => {
    const item = createHistoryItem({
      revision: {
        tracking: {
          type: "boolean",
        },
        recurrence: {
          type: "weekly-frequency",
          targetDays: 3,
          weekStartsOn: "monday",
        },
      },
      record: {
        value: 1,
      },
    });

    expect(
      getHabitHistoryResult(item)
    ).toBe("completed");
  });
});

/* =========================================================
   Presentation status
========================================================= */

describe("getHistoryStatus", () => {
  it("returns the successful target status", () => {
    expect(
      getHistoryStatus(createHistoryItem())
    ).toEqual({
      result: "target-reached",
      label: "Target reached",
      tone: "success",
    });
  });

  it("returns a neutral status below target", () => {
    const item = createHistoryItem({
      record: {
        value: 15,
      },
    });

    expect(getHistoryStatus(item)).toEqual({
      result: "below-target",
      label: "Below target",
      tone: "neutral",
    });
  });

  it("returns a warning when a limit is exceeded", () => {
    const item = createHistoryItem({
      revision: {
        tracking: {
          type: "limit",
          target: 2,
          unit: "items",
        },
      },
      record: {
        value: 3,
      },
    });

    expect(getHistoryStatus(item)).toEqual({
      result: "limit-exceeded",
      label: "Limit exceeded",
      tone: "warning",
    });
  });

  it("returns independent status objects", () => {
    const item = createHistoryItem();

    const first = getHistoryStatus(item);
    const second = getHistoryStatus(item);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it("provides seven unique result identifiers", () => {
    const values =
      HABIT_HISTORY_RESULT_OPTIONS.map(
        (option) => option.value
      );

    expect(values).toHaveLength(7);
    expect(new Set(values).size).toBe(7);
  });
});

/* =========================================================
   Default advanced filters
========================================================= */

describe("createDefaultHabitHistoryAdvancedFilters", () => {
  it("returns unrestricted default filters", () => {
    expect(
      createDefaultHabitHistoryAdvancedFilters()
    ).toEqual({
      search: "",
      category: "all",
      customCategory: null,
      status: "all",
      trackingType: "all",
      recurrence: "all",
      result: "all",
      notes: "all",
      sortOrder: "newest-first",
    });
  });

  it("returns independent filter objects", () => {
    const first =
      createDefaultHabitHistoryAdvancedFilters();

    first.search = "guitar";

    expect(
      createDefaultHabitHistoryAdvancedFilters()
        .search
    ).toBe("");
  });
});

/* =========================================================
   Search normalization
========================================================= */

describe("normalizeHabitHistorySearch", () => {
  it.each([
    ["GUITAR", "guitar"],
    ["  Guitar  ", "guitar"],
    ["Café", "cafe"],
    ["Sarandë", "sarande"],
    ["Përshëndetje", "pershendetje"],
    ["one   two", "one two"],
    ["one\n\ttwo", "one two"],
    ["", ""],
    ["   ", ""],
  ])(
    "normalizes %j to %j",
    (input, expected) => {
      expect(
        normalizeHabitHistorySearch(input)
      ).toBe(expected);
    }
  );
});

describe("getHabitHistorySearchTokens", () => {
  it("splits normalized search terms", () => {
    expect(
      getHabitHistorySearchTokens(
        "  Practice GUITAR  "
      )
    ).toEqual(["practice", "guitar"]);
  });

  it("removes duplicate normalized tokens", () => {
    expect(
      getHabitHistorySearchTokens(
        "guitar GUITAR Guitar"
      )
    ).toEqual(["guitar"]);
  });

  it("returns no tokens for blank searches", () => {
    expect(
      getHabitHistorySearchTokens("   ")
    ).toEqual([]);
  });
});

/* =========================================================
   Historical text searching
========================================================= */

describe("historical search", () => {
  const item = createHistoryItem({
    habit: {
      name: "Music Practice",
    },
    revision: {
      name: "Practice Guitar",
    },
    record: {
      notes: "Learned a new chord at the café.",
    },
  });

  it("includes original name, latest name and notes", () => {
    const text =
      getHabitHistorySearchText(item);

    expect(text).toContain("practice guitar");
    expect(text).toContain("music practice");
    expect(text).toContain("new chord");
    expect(text).toContain("cafe");
  });

  it.each([
    "guitar",
    "MUSIC",
    "practice",
    "chord",
    "cafe",
    "guit",
    "music guitar",
    "guitar chord",
    "music cafe chord",
  ])("matches search %j", (search) => {
    expect(
      matchesHabitHistorySearch(
        item,
        getHabitHistorySearchTokens(search)
      )
    ).toBe(true);
  });

  it.each([
    "piano",
    "guitar piano",
    "music swimming",
  ])("rejects search %j", (search) => {
    expect(
      matchesHabitHistorySearch(
        item,
        getHabitHistorySearchTokens(search)
      )
    ).toBe(false);
  });

  it("matches an empty search", () => {
    expect(
      matchesHabitHistorySearch(item, [])
    ).toBe(true);
  });
});

/* =========================================================
   Category filtering
========================================================= */

describe("historical category filtering", () => {
  const item = createHistoryItem({
    habit: {
      category: "professional-growth",
    },
    revision: {
      category: "personal-growth",
    },
  });

  it("matches the original historical category", () => {
    expect(
      matchesHabitHistoryCategory(
        item,
        createFilters({
          category: "personal-growth",
        })
      )
    ).toBe(true);
  });

  it("does not use the latest category", () => {
    expect(
      matchesHabitHistoryCategory(
        item,
        createFilters({
          category: "professional-growth",
        })
      )
    ).toBe(false);
  });

  it("matches all categories by default", () => {
    expect(
      matchesHabitHistoryCategory(
        item,
        createFilters()
      )
    ).toBe(true);
  });

  it("formats standard category labels", () => {
    expect(
      getHabitHistoryCategoryLabel(item)
    ).toBe("Personal Growth");
  });

  it("formats custom category labels", () => {
    const custom = createHistoryItem({
      revision: {
        category: "custom",
        customCategory: "  Music  ",
      },
    });

    expect(
      getHabitHistoryCategoryLabel(custom)
    ).toBe("Music");
  });

  it("falls back to Custom when the label is missing", () => {
    const custom = createHistoryItem({
      revision: {
        category: "custom",
        customCategory: null,
      },
    });

    expect(
      getHabitHistoryCategoryLabel(custom)
    ).toBe("Custom");
  });
});

/* =========================================================
   Custom category filtering
========================================================= */

describe("custom historical categories", () => {
  function customItem(
    id: string,
    customCategory: string | null
  ) {
    return createHistoryItem({
      id,
      revision: {
        category: "custom",
        customCategory,
      },
    });
  }

  const items = [
    customItem("1", "Music"),
    customItem("2", "MUSIC"),
    customItem("3", "Café"),
    customItem("4", "Cafe"),
    customItem("5", "Art"),
    customItem("6", null),
    customItem("7", "   "),
    createHistoryItem({
      id: "8",
    }),
  ];

  it("returns unique normalized custom categories", () => {
    expect(
      getHabitHistoryCustomCategories(items)
    ).toEqual([
      {
        value: "art",
        label: "Art",
      },
      {
        value: "cafe",
        label: "Café",
      },
      {
        value: "music",
        label: "Music",
      },
    ]);
  });

  it("matches all custom categories", () => {
    expect(
      filterHabitHistoryItems(
        items,
        createFilters({
          category: "custom",
        })
      )
    ).toHaveLength(7);
  });

  it("matches one normalized custom category", () => {
    expect(
      filterHabitHistoryItems(
        items,
        createFilters({
          category: "custom",
          customCategory: "CAFE",
        })
      ).map((item) => item.habit.id)
    ).toEqual(["3", "4"]);
  });

  it("ignores stale custom selection outside Custom", () => {
    expect(
      filterHabitHistoryItems(
        items,
        createFilters({
          category: "all",
          customCategory: "music",
        })
      )
    ).toHaveLength(items.length);
  });

  it("returns no matches for an unavailable custom category", () => {
    expect(
      filterHabitHistoryItems(
        items,
        createFilters({
          category: "custom",
          customCategory: "unknown",
        })
      )
    ).toEqual([]);
  });
});

/* =========================================================
   Notes filtering
========================================================= */

describe("matchesHabitHistoryNotes", () => {
  it.each([
    "",
    " ",
    "\n\t ",
  ])(
    "treats %j as empty notes",
    (notes) => {
      const item = createHistoryItem({
        record: { notes },
      });

      expect(
        matchesHabitHistoryNotes(
          item,
          "without-notes"
        )
      ).toBe(true);

      expect(
        matchesHabitHistoryNotes(
          item,
          "with-notes"
        )
      ).toBe(false);
    }
  );

  it.each([
    "Good progress",
    "  Good progress  ",
    "0",
    "🎸",
  ])(
    "recognizes %j as populated notes",
    (notes) => {
      const item = createHistoryItem({
        record: { notes },
      });

      expect(
        matchesHabitHistoryNotes(
          item,
          "with-notes"
        )
      ).toBe(true);

      expect(
        matchesHabitHistoryNotes(
          item,
          "without-notes"
        )
      ).toBe(false);
    }
  );

  it("matches all notes by default", () => {
    expect(
      matchesHabitHistoryNotes(
        createHistoryItem(),
        "all"
      )
    ).toBe(true);
  });
});

/* =========================================================
   Lifecycle, tracking and recurrence
========================================================= */

describe("historical configuration filters", () => {
  const item = createHistoryItem({
    habit: {
      status: "archived",
      tracking: {
        type: "boolean",
      },
      recurrence: {
        type: "selected-days",
        days: ["monday"],
      },
    },

    revision: {
      status: "active",
      tracking: {
        type: "duration",
        target: 30,
      },
      recurrence: {
        type: "daily",
      },
    },
  });

  it("uses the latest saved lifecycle status", () => {
    expect(
      matchesHabitHistoryAdvancedFilters(
        item,
        createFilters({
          status: "archived",
        })
      )
    ).toBe(true);

    expect(
      matchesHabitHistoryAdvancedFilters(
        item,
        createFilters({
          status: "active",
        })
      )
    ).toBe(false);
  });

  it("uses the original tracking type", () => {
    expect(
      matchesHabitHistoryAdvancedFilters(
        item,
        createFilters({
          trackingType: "duration",
        })
      )
    ).toBe(true);

    expect(
      matchesHabitHistoryAdvancedFilters(
        item,
        createFilters({
          trackingType: "boolean",
        })
      )
    ).toBe(false);
  });

  it("uses the original recurrence", () => {
    expect(
      matchesHabitHistoryAdvancedFilters(
        item,
        createFilters({
          recurrence: "daily",
        })
      )
    ).toBe(true);

    expect(
      matchesHabitHistoryAdvancedFilters(
        item,
        createFilters({
          recurrence: "selected-days",
        })
      )
    ).toBe(false);
  });

  it("uses the original check-in result", () => {
    expect(
      matchesHabitHistoryAdvancedFilters(
        item,
        createFilters({
          result: "target-reached",
        })
      )
    ).toBe(true);

    expect(
      matchesHabitHistoryAdvancedFilters(
        item,
        createFilters({
          result: "completed",
        })
      )
    ).toBe(false);
  });
});

/* =========================================================
   Combined filters
========================================================= */

describe("combined historical filters", () => {
  const item = createHistoryItem({
    record: {
      value: 45,
      notes: "Practiced new chords",
    },
  });

  const matchingFilters = createFilters({
    search: "guitar chords",
    category: "personal-growth",
    status: "active",
    trackingType: "duration",
    recurrence: "daily",
    result: "target-reached",
    notes: "with-notes",
  });

  it("matches when every condition is satisfied", () => {
    expect(
      matchesHabitHistoryAdvancedFilters(
        item,
        matchingFilters
      )
    ).toBe(true);
  });

  const nonMatchingFilters: [
    string,
    Partial<HabitHistoryAdvancedFilters>,
  ][] = [
    ["search", { search: "piano" }],
    ["category", { category: "nutrition" }],
    ["status", { status: "paused" }],
    ["tracking", { trackingType: "boolean" }],
    ["recurrence", { recurrence: "weekly-total" }],
    ["result", { result: "below-target" }],
    ["notes", { notes: "without-notes" }],
  ];

  it.each(nonMatchingFilters)(
    "rejects a mismatched %s condition",
    (_, overrides) => {
      expect(
        matchesHabitHistoryAdvancedFilters(
          item,
          {
            ...matchingFilters,
            ...overrides,
          }
        )
      ).toBe(false);
    }
  );

  it("returns all records with default filters", () => {
    const items = [
      item,
      createHistoryItem({
        id: "another-habit",
      }),
    ];

    expect(
      filterHabitHistoryItems(
        items,
        createFilters()
      )
    ).toEqual(items);
  });

  it("returns an empty result for empty input", () => {
    expect(
      filterHabitHistoryItems(
        [],
        matchingFilters
      )
    ).toEqual([]);
  });
});

/* =========================================================
   Historical sorting
========================================================= */

describe("sortFilteredHabitHistoryItems", () => {
  const items = [
    createHistoryItem({
      id: "b",
      revision: {
        name: "Habit 10",
      },
      record: {
        dateKey: "2026-12-04",
      },
    }),

    createHistoryItem({
      id: "a",
      revision: {
        name: "Habit 2",
      },
      record: {
        dateKey: "2026-12-04",
      },
    }),

    createHistoryItem({
      id: "c",
      record: {
        dateKey: "2026-12-01",
      },
    }),
  ];

  it("sorts newest dates first", () => {
    expect(
      sortFilteredHabitHistoryItems(
        items,
        "newest-first"
      ).map((item) => item.habit.id)
    ).toEqual(["a", "b", "c"]);
  });

  it("sorts oldest dates first", () => {
    expect(
      sortFilteredHabitHistoryItems(
        items,
        "oldest-first"
      ).map((item) => item.habit.id)
    ).toEqual(["c", "a", "b"]);
  });

  it("uses deterministic record identifiers for equal names", () => {
    const sameNames = [
      createHistoryItem({
        id: "z",
      }),
      createHistoryItem({
        id: "a",
      }),
    ];

    expect(
      sortFilteredHabitHistoryItems(
        sameNames,
        "newest-first"
      ).map((item) => item.habit.id)
    ).toEqual(["a", "z"]);
  });

  it("does not mutate the original array", () => {
    const originalOrder =
      items.map((item) => item.habit.id);

    sortFilteredHabitHistoryItems(
      items,
      "oldest-first"
    );

    expect(
      items.map((item) => item.habit.id)
    ).toEqual(originalOrder);
  });
});

/* =========================================================
   Historical grouping
========================================================= */

describe("groupFilteredHabitHistoryByDate", () => {
  const items = [
    createHistoryItem({
      id: "a",
      record: {
        dateKey: "2026-12-01",
      },
    }),

    createHistoryItem({
      id: "b",
      record: {
        dateKey: "2026-12-01",
      },
    }),

    createHistoryItem({
      id: "c",
      record: {
        dateKey: "2026-12-04",
      },
    }),
  ];

  it("groups records sharing the same date", () => {
    const groups =
      groupFilteredHabitHistoryByDate(items);

    expect(groups).toHaveLength(2);
    expect(groups[0].items).toHaveLength(2);
    expect(groups[1].items).toHaveLength(1);
  });

  it("preserves ascending chronological order", () => {
    const groups =
      groupFilteredHabitHistoryByDate(
        sortFilteredHabitHistoryItems(
          items,
          "oldest-first"
        )
      );

    expect(
      groups.map((group) => group.dateKey)
    ).toEqual([
      "2026-12-01",
      "2026-12-04",
    ]);
  });

  it("preserves descending chronological order", () => {
    const groups =
      groupFilteredHabitHistoryByDate(
        sortFilteredHabitHistoryItems(
          items,
          "newest-first"
        )
      );

    expect(
      groups.map((group) => group.dateKey)
    ).toEqual([
      "2026-12-04",
      "2026-12-01",
    ]);
  });

  it("returns no groups for empty input", () => {
    expect(
      groupFilteredHabitHistoryByDate([])
    ).toEqual([]);
  });
});

/* =========================================================
   Filtered summaries
========================================================= */

describe("calculateFilteredHabitHistorySummary", () => {
  it("counts records, unique days and unique habits", () => {
    const items = [
      createHistoryItem({
        id: "a",
        record: {
          dateKey: "2026-12-01",
        },
      }),

      createHistoryItem({
        id: "a",
        record: {
          dateKey: "2026-12-02",
        },
      }),

      createHistoryItem({
        id: "b",
        record: {
          dateKey: "2026-12-02",
        },
      }),
    ];

    expect(
      calculateFilteredHabitHistorySummary(items)
    ).toEqual({
      totalRecords: 3,
      recordedDays: 2,
      recordedHabits: 2,
    });
  });

  it("returns zero totals for empty results", () => {
    expect(
      calculateFilteredHabitHistorySummary([])
    ).toEqual({
      totalRecords: 0,
      recordedDays: 0,
      recordedHabits: 0,
    });
  });
});

/* =========================================================
   Active filter indicators
========================================================= */

describe("active historical filters", () => {
  it("counts no default advanced filters", () => {
    expect(
      countActiveHabitHistoryAdvancedFilters(
        createFilters()
      )
    ).toBe(0);
  });

  it("does not count search in the advanced badge", () => {
    expect(
      countActiveHabitHistoryAdvancedFilters(
        createFilters({
          search: "guitar",
        })
      )
    ).toBe(0);
  });

  it("recognizes search as active filtering", () => {
    expect(
      hasActiveHabitHistoryAdvancedFilters(
        createFilters({
          search: "guitar",
        })
      )
    ).toBe(true);
  });

  it("ignores whitespace-only searches", () => {
    expect(
      hasActiveHabitHistoryAdvancedFilters(
        createFilters({
          search: "   ",
        })
      )
    ).toBe(false);
  });

  it("counts a custom category as one category filter", () => {
    expect(
      countActiveHabitHistoryAdvancedFilters(
        createFilters({
          category: "custom",
          customCategory: "music",
        })
      )
    ).toBe(1);
  });

  it("counts all seven advanced settings", () => {
    expect(
      countActiveHabitHistoryAdvancedFilters(
        createFilters({
          category: "personal-growth",
          status: "active",
          trackingType: "duration",
          recurrence: "daily",
          result: "target-reached",
          notes: "with-notes",
          sortOrder: "oldest-first",
        })
      )
    ).toBe(7);
  });

  it("recognizes nondefault sorting as active", () => {
    expect(
      hasActiveHabitHistoryAdvancedFilters(
        createFilters({
          sortOrder: "oldest-first",
        })
      )
    ).toBe(true);
  });

  it("recognizes unrestricted defaults", () => {
    expect(
      hasActiveHabitHistoryAdvancedFilters(
        createFilters()
      )
    ).toBe(false);
  });
});

/* =========================================================
   Complete filtering pipeline
========================================================= */

describe("buildFilteredHabitHistory", () => {
  const items = [
    createHistoryItem({
      id: "guitar",
      record: {
        dateKey: "2026-12-01",
        value: 30,
        notes: "Learned chords",
      },
    }),

    createHistoryItem({
      id: "guitar",
      record: {
        dateKey: "2026-12-02",
        value: 15,
      },
    }),

    createHistoryItem({
      id: "reading",
      habit: {
        name: "Read Books",
      },
      record: {
        dateKey: "2026-12-02",
        value: 45,
      },
    }),
  ];

  it("returns consistent filtered results and totals", () => {
    const result = buildFilteredHabitHistory(
      items,
      createFilters({
        search: "guitar",
        result: "target-reached",
      })
    );

    expect(result.totalAvailableRecords).toBe(3);
    expect(result.matchingRecords).toBe(1);
    expect(result.excludedRecords).toBe(2);

    expect(result.items).toHaveLength(1);
    expect(result.days).toHaveLength(1);

    expect(result.summary).toEqual({
      totalRecords: 1,
      recordedDays: 1,
      recordedHabits: 1,
    });
  });

  it("handles no matching records", () => {
    const result = buildFilteredHabitHistory(
      items,
      createFilters({
        search: "swimming",
      })
    );

    expect(result.items).toEqual([]);
    expect(result.days).toEqual([]);
    expect(result.matchingRecords).toBe(0);
    expect(result.excludedRecords).toBe(3);

    expect(result.summary).toEqual({
      totalRecords: 0,
      recordedDays: 0,
      recordedHabits: 0,
    });
  });

  it("preserves chronological sorting through grouping", () => {
    const result = buildFilteredHabitHistory(
      items,
      createFilters({
        sortOrder: "oldest-first",
      })
    );

    expect(
      result.days.map((day) => day.dateKey)
    ).toEqual([
      "2026-12-01",
      "2026-12-02",
    ]);
  });

  it("does not mutate input records or configurations", () => {
    const original = JSON.stringify(items);

    buildFilteredHabitHistory(
      items,
      createFilters({
        search: "guitar",
        sortOrder: "oldest-first",
      })
    );

    expect(JSON.stringify(items)).toBe(original);
  });
});

/* =========================================================
   Large historical datasets
========================================================= */

describe("large historical datasets", () => {
  const HABIT_COUNT = 130;
  const DAY_COUNT = 365;

  const items: HabitHistoryItem[] = [];

  for (
    let day = 0;
    day < DAY_COUNT;
    day += 1
  ) {
    const date = new Date(
      Date.UTC(2026, 0, day + 1)
    );

    const dateKey =
      date.toISOString().slice(0, 10);

    for (
      let index = 0;
      index < HABIT_COUNT;
      index += 1
    ) {
      items.push(
        createHistoryItem({
          id: `habit-${index}`,

          habit: {
            name: `Habit ${index}`,
            startDate: "2026-01-01",
            category:
              index % 2 === 0
                ? "personal-growth"
                : "physical-wellness",
          },

          record: {
            dateKey,
            value:
              index % 2 === 0
                ? 30
                : 15,

            notes:
              index % 10 === 0
                ? "Progress recorded"
                : "",
          },
        })
      );
    }
  }

  it("handles 47,450 historical check-ins", () => {
    expect(items).toHaveLength(47450);

    const result = buildFilteredHabitHistory(
      items,
      createFilters()
    );

    expect(result.summary).toEqual({
      totalRecords: 47450,
      recordedDays: 365,
      recordedHabits: 130,
    });

    expect(result.days).toHaveLength(365);

    expect(
      result.days.every(
        (day) => day.items.length === 130
      )
    ).toBe(true);
  });

  it("filters historical categories across a full year", () => {
    const result = buildFilteredHabitHistory(
      items,
      createFilters({
        category: "personal-growth",
      })
    );

    expect(result.matchingRecords).toBe(23725);
    expect(result.excludedRecords).toBe(23725);
    expect(result.summary.recordedHabits).toBe(65);
    expect(result.summary.recordedDays).toBe(365);
  });

  it("filters records containing notes", () => {
    const result = buildFilteredHabitHistory(
      items,
      createFilters({
        notes: "with-notes",
      })
    );

    expect(result.matchingRecords).toBe(4745);
    expect(result.summary.recordedHabits).toBe(13);
  });

  it("combines multiple filters across a full year", () => {
    const result = buildFilteredHabitHistory(
      items,
      createFilters({
        category: "personal-growth",
        result: "target-reached",
        notes: "with-notes",
        search: "progress recorded",
      })
    );

    expect(result.matchingRecords).toBe(4745);
    expect(result.summary.recordedDays).toBe(365);
    expect(result.summary.recordedHabits).toBe(13);
  });

  it("sorts a full year from oldest to newest", () => {
    const result = buildFilteredHabitHistory(
      items,
      createFilters({
        sortOrder: "oldest-first",
      })
    );

    expect(result.days[0].dateKey)
      .toBe("2026-01-01");

    expect(
      result.days[result.days.length - 1].dateKey
    ).toBe("2026-12-31");
  });

  it("sorts a full year from newest to oldest", () => {
    const result = buildFilteredHabitHistory(
      items,
      createFilters()
    );

    expect(result.days[0].dateKey)
      .toBe("2026-12-31");

    expect(
      result.days[result.days.length - 1].dateKey
    ).toBe("2026-01-01");
  });
});