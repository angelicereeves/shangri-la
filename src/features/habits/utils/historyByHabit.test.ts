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
  HABIT_HISTORY_GROUP_PAGE_SIZE,
  HABIT_HISTORY_GROUP_RECORD_PAGE_SIZE,
  DEFAULT_HABIT_HISTORY_GROUP_SORT_ORDER,
  isHabitHistoryGroupSortOrder,
  indexHabitHistoryItemsByHabit,
  resolveHabitHistoryGroupHabit,
  getHabitHistoryGroupNames,
  hasHabitHistoryGroupNameChanges,
  calculateHabitHistoryGroupSummary,
  buildHabitHistoryGroup,
  sortHabitHistoryGroups,
  calculateHabitHistoryGroupedSummary,
  buildHabitHistoryGroups,
} from "./historyByHabit";

/* =========================================================
   Test fixtures
========================================================= */

const USER_ID = "test-user";

const TIMESTAMP = "2026-01-01T00:00:00.000Z";

function createHabit(
  id: string,
  name: string,
  overrides: Partial<Habit> = {}
): Habit {
  return {
    id,
    userId: USER_ID,

    name,
    description: "",

    category: "personal-growth",
    customCategory: null,

    color: "emerald",
    icon: "target",

    tracking: {
      type: "boolean",
    },

    recurrence: {
      type: "daily",
    },

    startDate: "2026-01-01",
    endDate: null,

    timezone: "UTC",

    status: "active",

    currentRevisionId: `${id}-revision-1`,

    version: 1,

    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,

    ...overrides,
  };
}

function createRevision(
  habit: Habit,
  overrides: Partial<HabitRevision> = {}
): HabitRevision {
  return {
    id: `${habit.id}-revision-1`,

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

    createdAt: TIMESTAMP,

    ...overrides,
  };
}

function createItem(
  habit: Habit,
  dateKey: string,
  options: {
    notes?: string;
    value?: number;
    revision?: Partial<HabitRevision>;
    record?: Partial<HabitRecord>;
  } = {}
): HabitHistoryItem {
  const revision = createRevision(
    habit,
    options.revision
  );

  const record: HabitRecord = {
    id: `${habit.id}-${dateKey}`,

    userId: habit.userId,
    habitId: habit.id,
    habitRevisionId: revision.id,

    dateKey,

    timezone: revision.timezone,

    value: options.value ?? 1,

    notes: options.notes ?? "",

    source: "manual",

    version: 1,

    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,

    ...options.record,
  };

  return {
    habit,
    revision,
    record,
  };
}

function createExampleItems(): HabitHistoryItem[] {
  const reading = createHabit(
    "reading",
    "Reading"
  );

  const stretching = createHabit(
    "stretching",
    "Stretching"
  );

  const guitar = createHabit(
    "guitar",
    "Guitar"
  );

  return [
    createItem(
      reading,
      "2026-11-01"
    ),

    createItem(
      stretching,
      "2026-11-02"
    ),

    createItem(
      guitar,
      "2026-11-03"
    ),

    createItem(
      reading,
      "2026-11-04",
      {
        notes: "Finished a chapter.",
      }
    ),

    createItem(
      stretching,
      "2026-11-05"
    ),

    createItem(
      reading,
      "2026-11-06"
    ),
  ];
}

/* =========================================================
   Configuration
========================================================= */

describe("By Habit configuration", () => {
  it("initially displays fifteen habit groups", () => {
    expect(
      HABIT_HISTORY_GROUP_PAGE_SIZE
    ).toBe(15);
  });

  it("initially displays twenty records per group", () => {
    expect(
      HABIT_HISTORY_GROUP_RECORD_PAGE_SIZE
    ).toBe(20);
  });

  it("defaults to alphabetical group sorting", () => {
    expect(
      DEFAULT_HABIT_HISTORY_GROUP_SORT_ORDER
    ).toBe("alphabetical");
  });
});

/* =========================================================
   Group sort validation
========================================================= */

describe("isHabitHistoryGroupSortOrder", () => {
  it.each([
    "alphabetical",
    "recently-recorded",
    "most-recorded",
  ])("accepts %s", (value) => {
    expect(
      isHabitHistoryGroupSortOrder(value)
    ).toBe(true);
  });

  it.each([
    "",
    "newest-first",
    "oldest-first",
    "Alphabetical",
    "invalid",
    null,
    undefined,
    1,
    true,
    {},
  ])("rejects %j", (value) => {
    expect(
      isHabitHistoryGroupSortOrder(value)
    ).toBe(false);
  });
});

/* =========================================================
   Habit indexing
========================================================= */

describe("indexHabitHistoryItemsByHabit", () => {
  it("groups records by permanent habit ID", () => {
    const indexed =
      indexHabitHistoryItemsByHabit(
        createExampleItems()
      );

    expect(indexed.size).toBe(3);

    expect(
      indexed.get("reading")
    ).toHaveLength(3);

    expect(
      indexed.get("stretching")
    ).toHaveLength(2);

    expect(
      indexed.get("guitar")
    ).toHaveLength(1);
  });

  it("supports empty historical data", () => {
    expect(
      indexHabitHistoryItemsByHabit([])
        .size
    ).toBe(0);
  });

  it("keeps different habits with identical names separate", () => {
    const first = createHabit(
      "first",
      "Exercise"
    );

    const second = createHabit(
      "second",
      "Exercise"
    );

    const indexed =
      indexHabitHistoryItemsByHabit([
        createItem(
          first,
          "2026-11-01"
        ),

        createItem(
          second,
          "2026-11-01"
        ),
      ]);

    expect(indexed.size).toBe(2);

    expect(
      indexed.get("first")
    ).toHaveLength(1);

    expect(
      indexed.get("second")
    ).toHaveLength(1);
  });

  it("keeps renamed habits in the same group", () => {
    const habit = createHabit(
      "exercise",
      "Daily mobility"
    );

    const indexed =
      indexHabitHistoryItemsByHabit([
        createItem(
          habit,
          "2026-11-01",
          {
            revision: {
              name: "Morning exercise",
            },
          }
        ),

        createItem(
          habit,
          "2026-11-02",
          {
            revision: {
              name: "Morning stretching",
            },
          }
        ),

        createItem(
          habit,
          "2026-11-03"
        ),
      ]);

    expect(indexed.size).toBe(1);

    expect(
      indexed.get("exercise")
    ).toHaveLength(3);
  });

  it("rejects mismatched record ownership", () => {
    const habit = createHabit(
      "reading",
      "Reading"
    );

    const item = createItem(
      habit,
      "2026-11-01",
      {
        record: {
          habitId: "different-habit",
        },
      }
    );

    expect(() =>
      indexHabitHistoryItemsByHabit([
        item,
      ])
    ).toThrow(
      "Historical record does not belong to habit"
    );
  });

  it("rejects mismatched revision ownership", () => {
    const habit = createHabit(
      "reading",
      "Reading"
    );

    const item = createItem(
      habit,
      "2026-11-01",
      {
        revision: {
          habitId: "different-habit",
        },
      }
    );

    expect(() =>
      indexHabitHistoryItemsByHabit([
        item,
      ])
    ).toThrow(
      "Historical record does not belong to habit"
    );
  });
});

/* =========================================================
   Current habit resolution
========================================================= */

describe("resolveHabitHistoryGroupHabit", () => {
  it("returns the current habit snapshot", () => {
    const habit = createHabit(
      "reading",
      "Reading"
    );

    expect(
      resolveHabitHistoryGroupHabit([
        createItem(
          habit,
          "2026-11-01"
        ),
      ])
    ).toBe(habit);
  });

  it("prefers the highest available habit version", () => {
    const older = createHabit(
      "reading",
      "Read books",
      {
        version: 1,
      }
    );

    const newer = createHabit(
      "reading",
      "Daily reading",
      {
        version: 3,
        status: "paused",
      }
    );

    const intermediate = createHabit(
      "reading",
      "Reading",
      {
        version: 2,
      }
    );

    const resolved =
      resolveHabitHistoryGroupHabit([
        createItem(
          older,
          "2026-11-01"
        ),

        createItem(
          newer,
          "2026-11-02"
        ),

        createItem(
          intermediate,
          "2026-11-03"
        ),
      ]);

    expect(resolved).toBe(newer);

    expect(resolved.name)
      .toBe("Daily reading");

    expect(resolved.status)
      .toBe("paused");
  });

  it("rejects empty groups", () => {
    expect(() =>
      resolveHabitHistoryGroupHabit([])
    ).toThrow(
      "Cannot resolve a habit from an empty history group"
    );
  });

  it("rejects groups containing different habit IDs", () => {
    const first = createHabit(
      "first",
      "Reading"
    );

    const second = createHabit(
      "second",
      "Reading"
    );

    expect(() =>
      resolveHabitHistoryGroupHabit([
        createItem(
          first,
          "2026-11-01"
        ),

        createItem(
          second,
          "2026-11-02"
        ),
      ])
    ).toThrow(
      "History group contains different habits"
    );
  });

  it("rejects mixed user ownership", () => {
    const first = createHabit(
      "reading",
      "Reading"
    );

    const second = createHabit(
      "reading",
      "Reading",
      {
        userId: "different-user",
      }
    );

    expect(() =>
      resolveHabitHistoryGroupHabit([
        createItem(
          first,
          "2026-11-01"
        ),

        createItem(
          second,
          "2026-11-02"
        ),
      ])
    ).toThrow(
      "History group contains different habits"
    );
  });
});

/* =========================================================
   Historical names
========================================================= */

describe("Historical habit names", () => {
  const habit = createHabit(
    "exercise",
    "Daily mobility"
  );

  it("returns unique historical names", () => {
    const items = [
      createItem(
        habit,
        "2026-11-01",
        {
          revision: {
            name: "Morning exercise",
          },
        }
      ),

      createItem(
        habit,
        "2026-11-02",
        {
          revision: {
            name: "Morning exercise",
          },
        }
      ),

      createItem(
        habit,
        "2026-11-03",
        {
          revision: {
            name: "Morning stretching",
          },
        }
      ),

      createItem(
        habit,
        "2026-11-04"
      ),
    ];

    expect(
      getHabitHistoryGroupNames(items)
    ).toEqual([
      "Daily mobility",
      "Morning exercise",
      "Morning stretching",
    ]);
  });

  it("trims historical names", () => {
    const items = [
      createItem(
        habit,
        "2026-11-01",
        {
          revision: {
            name: "  Morning exercise  ",
          },
        }
      ),
    ];

    expect(
      getHabitHistoryGroupNames(items)
    ).toEqual([
      "Morning exercise",
    ]);
  });

  it("ignores empty historical names", () => {
    const items = [
      createItem(
        habit,
        "2026-11-01",
        {
          revision: {
            name: "   ",
          },
        }
      ),
    ];

    expect(
      getHabitHistoryGroupNames(items)
    ).toEqual([]);
  });

  it("detects previous habit names", () => {
    expect(
      hasHabitHistoryGroupNameChanges(
        habit,
        [
          "Morning exercise",
          "Daily mobility",
        ]
      )
    ).toBe(true);
  });

  it("does not report a change when names match", () => {
    expect(
      hasHabitHistoryGroupNameChanges(
        habit,
        [
          "Daily mobility",
        ]
      )
    ).toBe(false);
  });

  it("does not report a change for empty names", () => {
    expect(
      hasHabitHistoryGroupNameChanges(
        habit,
        []
      )
    ).toBe(false);
  });

  it("preserves case-only historical name changes", () => {
    expect(
      hasHabitHistoryGroupNameChanges(
        habit,
        [
          "daily mobility",
        ]
      )
    ).toBe(true);
  });
});

/* =========================================================
   Individual group summaries
========================================================= */

describe("calculateHabitHistoryGroupSummary", () => {
  const habit = createHabit(
    "reading",
    "Reading"
  );

  it("calculates record counts and date boundaries", () => {
    const summary =
      calculateHabitHistoryGroupSummary([
        createItem(
          habit,
          "2026-11-20"
        ),

        createItem(
          habit,
          "2026-11-01",
          {
            notes: "First note",
          }
        ),

        createItem(
          habit,
          "2026-11-10",
          {
            notes: "Second note",
          }
        ),
      ]);

    expect(summary).toEqual({
      totalRecords: 3,
      recordedDays: 3,
      recordsWithNotes: 2,
      firstRecordedDate: "2026-11-01",
      lastRecordedDate: "2026-11-20",
    });
  });

  it("counts unique recorded dates", () => {
    const summary =
      calculateHabitHistoryGroupSummary([
        createItem(
          habit,
          "2026-11-01"
        ),

        createItem(
          habit,
          "2026-11-01",
          {
            record: {
              id: "synthetic-second-record",
            },
          }
        ),
      ]);

    expect(summary.totalRecords)
      .toBe(2);

    expect(summary.recordedDays)
      .toBe(1);
  });

  it("ignores whitespace-only notes", () => {
    const summary =
      calculateHabitHistoryGroupSummary([
        createItem(
          habit,
          "2026-11-01",
          {
            notes: " ",
          }
        ),

        createItem(
          habit,
          "2026-11-02",
          {
            notes: "\n\t",
          }
        ),

        createItem(
          habit,
          "2026-11-03",
          {
            notes: "Actual note",
          }
        ),
      ]);

    expect(summary.recordsWithNotes)
      .toBe(1);
  });

  it("counts recorded check-ins regardless of completion", () => {
    const summary =
      calculateHabitHistoryGroupSummary([
        createItem(
          habit,
          "2026-11-01",
          {
            value: 0,
          }
        ),

        createItem(
          habit,
          "2026-11-02",
          {
            value: 1,
          }
        ),
      ]);

    expect(summary.totalRecords)
      .toBe(2);

    expect(summary.recordedDays)
      .toBe(2);
  });

  it("supports a single historical record", () => {
    const summary =
      calculateHabitHistoryGroupSummary([
        createItem(
          habit,
          "2026-11-01"
        ),
      ]);

    expect(summary).toEqual({
      totalRecords: 1,
      recordedDays: 1,
      recordsWithNotes: 0,
      firstRecordedDate: "2026-11-01",
      lastRecordedDate: "2026-11-01",
    });
  });

  it("rejects empty groups", () => {
    expect(() =>
      calculateHabitHistoryGroupSummary([])
    ).toThrow(
      "Cannot summarize an empty habit history group"
    );
  });
});

/* =========================================================
   Individual group construction
========================================================= */

describe("buildHabitHistoryGroup", () => {
  const habit = createHabit(
    "reading",
    "Reading"
  );

  const items = [
    createItem(
      habit,
      "2026-11-02"
    ),

    createItem(
      habit,
      "2026-11-01"
    ),

    createItem(
      habit,
      "2026-11-03"
    ),
  ];

  it("builds a complete habit group", () => {
    const group =
      buildHabitHistoryGroup(items);

    expect(group.habitId)
      .toBe(habit.id);

    expect(group.habit)
      .toBe(habit);

    expect(group.items)
      .toHaveLength(3);

    expect(group.days)
      .toHaveLength(3);

    expect(group.summary.totalRecords)
      .toBe(3);

    expect(group.historicalNames)
      .toEqual(["Reading"]);

    expect(group.hasHistoricalNameChanges)
      .toBe(false);
  });

  it("sorts records newest first by default", () => {
    const group =
      buildHabitHistoryGroup(items);

    expect(
      group.items.map(
        (item) => item.record.dateKey
      )
    ).toEqual([
      "2026-11-03",
      "2026-11-02",
      "2026-11-01",
    ]);
  });

  it("supports oldest-first record sorting", () => {
    const group =
      buildHabitHistoryGroup(
        items,
        "oldest-first"
      );

    expect(
      group.items.map(
        (item) => item.record.dateKey
      )
    ).toEqual([
      "2026-11-01",
      "2026-11-02",
      "2026-11-03",
    ]);
  });

  it("preserves the selected order in daily groups", () => {
    const group =
      buildHabitHistoryGroup(
        items,
        "oldest-first"
      );

    expect(
      group.days.map(
        (day) => day.dateKey
      )
    ).toEqual([
      "2026-11-01",
      "2026-11-02",
      "2026-11-03",
    ]);
  });

  it("preserves original historical revisions", () => {
    const item = createItem(
      habit,
      "2026-11-01",
      {
        revision: {
          name: "Read ten pages",

          tracking: {
            type: "quantity",
            target: 10,
            unit: "pages",
          },
        },

        value: 12,
      }
    );

    const group =
      buildHabitHistoryGroup([item]);

    expect(group.habit.name)
      .toBe("Reading");

    expect(group.items[0])
      .toBe(item);

    expect(group.items[0].revision.name)
      .toBe("Read ten pages");

    expect(group.items[0].revision.tracking)
      .toEqual({
        type: "quantity",
        target: 10,
        unit: "pages",
      });

    expect(group.hasHistoricalNameChanges)
      .toBe(true);
  });

  it("does not mutate the original record order", () => {
    const original =
      items.map(
        (item) => item.record.id
      );

    buildHabitHistoryGroup(items);

    expect(
      items.map(
        (item) => item.record.id
      )
    ).toEqual(original);
  });
});

/* =========================================================
   Group sorting
========================================================= */

describe("sortHabitHistoryGroups", () => {
  const { groups } =
    buildHabitHistoryGroups({
      items: createExampleItems(),
    });

  it("sorts alphabetically", () => {
    const sorted =
      sortHabitHistoryGroups(
        groups,
        "alphabetical"
      );

    expect(
      sorted.map(
        (group) => group.habit.name
      )
    ).toEqual([
      "Guitar",
      "Reading",
      "Stretching",
    ]);
  });

  it("sorts by most recently recorded", () => {
    const sorted =
      sortHabitHistoryGroups(
        groups,
        "recently-recorded"
      );

    expect(
      sorted.map(
        (group) => group.habitId
      )
    ).toEqual([
      "reading",
      "stretching",
      "guitar",
    ]);
  });

  it("sorts by most recorded check-ins", () => {
    const sorted =
      sortHabitHistoryGroups(
        groups,
        "most-recorded"
      );

    expect(
      sorted.map(
        (group) => group.habitId
      )
    ).toEqual([
      "reading",
      "stretching",
      "guitar",
    ]);
  });

  it("uses alphabetical sorting when record counts tie", () => {
    const first = createHabit(
      "zebra",
      "Zebra"
    );

    const second = createHabit(
      "apple",
      "Apple"
    );

    const result =
      buildHabitHistoryGroups({
        items: [
          createItem(
            first,
            "2026-11-01"
          ),

          createItem(
            second,
            "2026-11-02"
          ),
        ],

        groupSortOrder: "most-recorded",
      });

    expect(
      result.groups.map(
        (group) => group.habitId
      )
    ).toEqual([
      "apple",
      "zebra",
    ]);
  });

  it("uses alphabetical sorting when recent dates tie", () => {
    const first = createHabit(
      "zebra",
      "Zebra"
    );

    const second = createHabit(
      "apple",
      "Apple"
    );

    const result =
      buildHabitHistoryGroups({
        items: [
          createItem(
            first,
            "2026-11-01"
          ),

          createItem(
            second,
            "2026-11-01"
          ),
        ],

        groupSortOrder:
          "recently-recorded",
      });

    expect(
      result.groups.map(
        (group) => group.habitId
      )
    ).toEqual([
      "apple",
      "zebra",
    ]);
  });

  it("uses permanent habit IDs to resolve identical names", () => {
    const first = createHabit(
      "habit-b",
      "Reading"
    );

    const second = createHabit(
      "habit-a",
      "Reading"
    );

    const result =
      buildHabitHistoryGroups({
        items: [
          createItem(
            first,
            "2026-11-01"
          ),

          createItem(
            second,
            "2026-11-01"
          ),
        ],
      });

    expect(
      result.groups.map(
        (group) => group.habitId
      )
    ).toEqual([
      "habit-a",
      "habit-b",
    ]);
  });

  it("supports natural numeric name sorting", () => {
    const names = [
      "Habit 10",
      "Habit 2",
      "Habit 1",
    ];

    const result =
      buildHabitHistoryGroups({
        items: names.map(
          (name, index) =>
            createItem(
              createHabit(
                `habit-${index}`,
                name
              ),

              "2026-11-01"
            )
        ),
      });

    expect(
      result.groups.map(
        (group) => group.habit.name
      )
    ).toEqual([
      "Habit 1",
      "Habit 2",
      "Habit 10",
    ]);
  });

  it("does not mutate the original group order", () => {
    const original =
      groups.map(
        (group) => group.habitId
      );

    sortHabitHistoryGroups(
      groups,
      "most-recorded"
    );

    expect(
      groups.map(
        (group) => group.habitId
      )
    ).toEqual(original);
  });

  it("rejects invalid group sorting values", () => {
    expect(() =>
      sortHabitHistoryGroups(
        groups,

        "invalid" as
          Parameters<
            typeof sortHabitHistoryGroups
          >[1]
      )
    ).toThrow(
      "Invalid habit history group sort order"
    );
  });
});

/* =========================================================
   Combined history summaries
========================================================= */

describe("calculateHabitHistoryGroupedSummary", () => {
  it("returns an empty summary for empty groups", () => {
    expect(
      calculateHabitHistoryGroupedSummary([])
    ).toEqual({
      totalHabits: 0,
      totalRecords: 0,
      recordedDays: 0,
      recordsWithNotes: 0,
      activeHabits: 0,
      pausedHabits: 0,
      archivedHabits: 0,
    });
  });

  it("calculates totals across multiple habits", () => {
    const { groups } =
      buildHabitHistoryGroups({
        items: createExampleItems(),
      });

    expect(
      calculateHabitHistoryGroupedSummary(
        groups
      )
    ).toEqual({
      totalHabits: 3,
      totalRecords: 6,
      recordedDays: 6,
      recordsWithNotes: 1,
      activeHabits: 3,
      pausedHabits: 0,
      archivedHabits: 0,
    });
  });

  it("counts unique dates across different habits", () => {
    const first = createHabit(
      "reading",
      "Reading"
    );

    const second = createHabit(
      "guitar",
      "Guitar"
    );

    const result =
      buildHabitHistoryGroups({
        items: [
          createItem(
            first,
            "2026-11-01"
          ),

          createItem(
            second,
            "2026-11-01"
          ),

          createItem(
            first,
            "2026-11-02"
          ),
        ],
      });

    expect(result.summary.totalRecords)
      .toBe(3);

    expect(result.summary.recordedDays)
      .toBe(2);
  });

  it("counts each current lifecycle status", () => {
    const active = createHabit(
      "active",
      "Active habit"
    );

    const paused = createHabit(
      "paused",
      "Paused habit",
      {
        status: "paused",
      }
    );

    const archived = createHabit(
      "archived",
      "Archived habit",
      {
        status: "archived",
      }
    );

    const result =
      buildHabitHistoryGroups({
        items: [
          createItem(
            active,
            "2026-11-01"
          ),

          createItem(
            paused,
            "2026-11-01"
          ),

          createItem(
            archived,
            "2026-11-01"
          ),
        ],
      });

    expect(result.summary.activeHabits)
      .toBe(1);

    expect(result.summary.pausedHabits)
      .toBe(1);

    expect(result.summary.archivedHabits)
      .toBe(1);
  });

  it("uses current status instead of historical revision status", () => {
    const habit = createHabit(
      "reading",
      "Reading",
      {
        status: "archived",
      }
    );

    const result =
      buildHabitHistoryGroups({
        items: [
          createItem(
            habit,
            "2026-11-01",
            {
              revision: {
                status: "active",
              },
            }
          ),
        ],
      });

    expect(result.summary.activeHabits)
      .toBe(0);

    expect(result.summary.archivedHabits)
      .toBe(1);
  });
});

/* =========================================================
   Complete grouped history
========================================================= */

describe("buildHabitHistoryGroups", () => {
  it("supports empty filtered history", () => {
    const result =
      buildHabitHistoryGroups({
        items: [],
      });

    expect(result.groups).toEqual([]);

    expect(result.summary.totalHabits)
      .toBe(0);

    expect(result.summary.totalRecords)
      .toBe(0);
  });

  it("only includes habits represented in the input", () => {
    const items =
      createExampleItems().filter(
        (item) =>
          item.habit.id === "reading"
      );

    const result =
      buildHabitHistoryGroups({
        items,
      });

    expect(result.groups)
      .toHaveLength(1);

    expect(result.groups[0].habitId)
      .toBe("reading");

    expect(result.summary.totalRecords)
      .toBe(3);
  });

  it("supports independent group and record sorting", () => {
    const result =
      buildHabitHistoryGroups({
        items: createExampleItems(),

        groupSortOrder: "most-recorded",

        recordSortOrder: "oldest-first",
      });

    expect(
      result.groups.map(
        (group) => group.habitId
      )
    ).toEqual([
      "reading",
      "stretching",
      "guitar",
    ]);

    expect(
      result.groups[0].items.map(
        (item) => item.record.dateKey
      )
    ).toEqual([
      "2026-11-01",
      "2026-11-04",
      "2026-11-06",
    ]);
  });

  it("does not mutate input records or habit snapshots", () => {
    const items =
      createExampleItems();

    const original =
      JSON.stringify(items);

    buildHabitHistoryGroups({
      items,

      groupSortOrder:
        "recently-recorded",

      recordSortOrder:
        "oldest-first",
    });

    expect(JSON.stringify(items))
      .toBe(original);
  });

  it("produces consistent results regardless of input order", () => {
    const items =
      createExampleItems();

    const first =
      buildHabitHistoryGroups({
        items,
      });

    const second =
      buildHabitHistoryGroups({
        items: [...items].reverse(),
      });

    expect(first).toEqual(second);
  });
});

/* =========================================================
   Large historical datasets
========================================================= */

describe("By Habit large datasets", () => {
  const HABIT_COUNT = 130;

  const DAYS_PER_HABIT = 365;

  function createLargeDataset(): HabitHistoryItem[] {
    const dates = Array.from(
      { length: DAYS_PER_HABIT },

      (_, index) => {
        const date = new Date(
          Date.UTC(2025, 0, 1 + index)
        );

        return date
          .toISOString()
          .slice(0, 10);
      }
    );

    const items: HabitHistoryItem[] = [];

    for (
      let habitIndex = 0;
      habitIndex < HABIT_COUNT;
      habitIndex += 1
    ) {
      const status: Habit["status"] =
        habitIndex < 100
          ? "active"
          : habitIndex < 120
            ? "paused"
            : "archived";

      const habit = createHabit(
        `habit-${habitIndex + 1}`,

        `Habit ${habitIndex + 1}`,

        {
          status,

          startDate: "2025-01-01",

          createdAt:
            "2025-01-01T00:00:00.000Z",
        }
      );

      for (
        let dayIndex = 0;
        dayIndex < dates.length;
        dayIndex += 1
      ) {
        items.push(
          createItem(
            habit,
            dates[dayIndex],

            {
              value:
                dayIndex % 5 === 0
                  ? 0
                  : 1,

              notes:
                dayIndex % 10 === 0
                  ? "Historical note"
                  : "",

              revision: {
                status: "active",
              },
            }
          )
        );
      }
    }

    return items;
  }

  it("groups 47,450 historical check-ins into 130 habits", () => {
    const items =
      createLargeDataset();

    expect(items).toHaveLength(47450);

    const result =
      buildHabitHistoryGroups({
        items,
      });

    expect(result.groups)
      .toHaveLength(130);

    expect(result.summary).toEqual({
      totalHabits: 130,
      totalRecords: 47450,
      recordedDays: 365,
      recordsWithNotes: 4810,
      activeHabits: 100,
      pausedHabits: 20,
      archivedHabits: 10,
    });

    for (const group of result.groups) {
      expect(group.items)
        .toHaveLength(365);

      expect(group.days)
        .toHaveLength(365);

      expect(group.summary.totalRecords)
        .toBe(365);

      expect(group.summary.recordedDays)
        .toBe(365);

      expect(group.summary.recordsWithNotes)
        .toBe(37);

      expect(group.summary.firstRecordedDate)
        .toBe("2025-01-01");

      expect(group.summary.lastRecordedDate)
        .toBe("2025-12-31");
    }

    expect(result.groups[0].habit.name)
      .toBe("Habit 1");

    expect(result.groups[129].habit.name)
      .toBe("Habit 130");
  });

  it("supports a large filtered subset", () => {
    const items =
      createLargeDataset().filter(
        (item) =>
          item.record.notes.trim() !== ""
      );

    const result =
      buildHabitHistoryGroups({
        items,

        groupSortOrder:
          "most-recorded",
      });

    expect(result.groups)
      .toHaveLength(130);

    expect(result.summary.totalRecords)
      .toBe(4810);

    expect(result.summary.recordsWithNotes)
      .toBe(4810);

    expect(result.summary.recordedDays)
      .toBe(37);

    expect(
      result.groups.every(
        (group) =>
          group.summary.totalRecords === 37
      )
    ).toBe(true);
  });

  it("supports initial rendering limits independently of total data", () => {
    const result =
      buildHabitHistoryGroups({
        items: createLargeDataset(),
      });

    const visibleGroups =
      result.groups.slice(
        0,
        HABIT_HISTORY_GROUP_PAGE_SIZE
      );

    const visibleRecords =
      visibleGroups[0].items.slice(
        0,
        HABIT_HISTORY_GROUP_RECORD_PAGE_SIZE
      );

    expect(visibleGroups)
      .toHaveLength(15);

    expect(visibleRecords)
      .toHaveLength(20);

    expect(result.groups)
      .toHaveLength(130);

    expect(result.summary.totalRecords)
      .toBe(47450);
  });
});