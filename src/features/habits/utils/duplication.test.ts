import {
  describe,
  expect,
  it,
} from "vitest";

import { HABIT_LIMITS } from "@/config/habits";

import {
  createHabitSchema,
} from "@/lib/validation/habits";

import {
  createTestHabit,
  createBooleanHabitFixture,
  createQuantityHabitFixture,
  createDurationHabitFixture,
  createLimitHabitFixture,
  createWeeklyFrequencyHabitFixture,
  createWeeklyTotalHabitFixture,
  TEST_TODAY,
} from "@/features/habits/testing/fixtures";

import {
  HABIT_COPY_SUFFIX,
  getDuplicateHabitName,
  buildDuplicateHabitConfiguration,
} from "./duplication";

import {
  extractHabitConfiguration,
} from "./revisions";

import type {
  Habit,
  HabitStatus,
} from "@/types/habits";

/* =========================================================
   Duplicate name generation
========================================================= */

describe("Duplicate habit name generation", () => {
  it("appends the copy suffix", () => {
    expect(
      getDuplicateHabitName("Daily Exercise")
    ).toBe("Daily Exercise (Copy)");
  });

  it("trims the original habit name", () => {
    expect(
      getDuplicateHabitName("  Daily Reading  ")
    ).toBe("Daily Reading (Copy)");
  });

  it("supports single-character names", () => {
    expect(
      getDuplicateHabitName("A")
    ).toBe("A (Copy)");
  });

  it("preserves Unicode characters", () => {
    expect(
      getDuplicateHabitName("Mëngjes 🌿")
    ).toBe("Mëngjes 🌿 (Copy)");
  });

  it("supports duplicating an existing copy", () => {
    expect(
      getDuplicateHabitName("Reading (Copy)")
    ).toBe("Reading (Copy) (Copy)");
  });

  it("preserves names that fit exactly within the limit", () => {
    const originalName = "A".repeat(
      HABIT_LIMITS.NAME_LENGTH -
        HABIT_COPY_SUFFIX.length
    );

    expect(
      getDuplicateHabitName(originalName)
    ).toBe(
      originalName + HABIT_COPY_SUFFIX
    );
  });

  it("truncates names that exceed the available copy length", () => {
    const originalName = "A".repeat(
      HABIT_LIMITS.NAME_LENGTH
    );

    const result =
      getDuplicateHabitName(originalName);

    expect(result.length).toBe(
      HABIT_LIMITS.NAME_LENGTH
    );

    expect(result.endsWith(
      HABIT_COPY_SUFFIX
    )).toBe(true);
  });

  it("preserves the complete suffix after truncation", () => {
    const originalName = "B".repeat(
      HABIT_LIMITS.NAME_LENGTH
    );

    const result =
      getDuplicateHabitName(originalName);

    expect(result).toBe(
      "B".repeat(
        HABIT_LIMITS.NAME_LENGTH -
          HABIT_COPY_SUFFIX.length
      ) + HABIT_COPY_SUFFIX
    );
  });

  it("removes trailing whitespace introduced by truncation", () => {
    const availableLength =
      HABIT_LIMITS.NAME_LENGTH -
      HABIT_COPY_SUFFIX.length;

    const originalName =
      "A".repeat(availableLength - 1) +
      " B";

    const result =
      getDuplicateHabitName(originalName);

    expect(result).toBe(
      "A".repeat(availableLength - 1) +
        HABIT_COPY_SUFFIX
    );
  });

  it("does not split Unicode surrogate pairs", () => {
    const availableLength =
      HABIT_LIMITS.NAME_LENGTH -
      HABIT_COPY_SUFFIX.length;

    const originalName =
      "A".repeat(availableLength - 1) +
      "🌿";

    const result =
      getDuplicateHabitName(originalName);

    expect(result).toBe(
      "A".repeat(availableLength - 1) +
        HABIT_COPY_SUFFIX
    );

    expect(result.length).toBeLessThanOrEqual(
      HABIT_LIMITS.NAME_LENGTH
    );
  });

  it("supports long emoji-based names", () => {
    const originalName = "🌿".repeat(50);

    const result =
      getDuplicateHabitName(originalName);

    expect(result.length).toBeLessThanOrEqual(
      HABIT_LIMITS.NAME_LENGTH
    );

    expect(result.endsWith(
      HABIT_COPY_SUFFIX
    )).toBe(true);
  });

  it.each([
    "",
    " ",
    "   ",
    "\n",
    "\t",
  ])("rejects an empty original name: %j", (name) => {
    expect(() =>
      getDuplicateHabitName(name)
    ).toThrow();
  });

  it("rejects an original name exceeding the supported limit", () => {
    expect(() =>
      getDuplicateHabitName(
        "A".repeat(
          HABIT_LIMITS.NAME_LENGTH + 1
        )
      )
    ).toThrow();
  });
});

/* =========================================================
   Basic duplication configuration
========================================================= */

describe("Duplicate habit configuration", () => {
  it("creates a valid habit creation input", () => {
    const result =
      buildDuplicateHabitConfiguration({
        habit: createTestHabit(),
        today: TEST_TODAY,
      });

    expect(
      createHabitSchema.safeParse(result)
        .success
    ).toBe(true);
  });

  it("copies all configuration fields except the name and lifespan", () => {
    const habit = createTestHabit();

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result).toEqual({
      ...extractHabitConfiguration(habit),

      name: `${habit.name} (Copy)`,

      startDate: TEST_TODAY,

      endDate: null,
    });
  });

  it("preserves the description", () => {
    const habit = createTestHabit({
      description:
        "Read every morning before work.",
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.description).toBe(
      habit.description
    );
  });

  it("preserves the category", () => {
    const habit = createTestHabit({
      category: "professional-growth",
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.category).toBe(
      "professional-growth"
    );
  });

  it("preserves custom categories", () => {
    const habit = createTestHabit({
      category: "custom",
      customCategory: "Creative Projects",
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.category).toBe("custom");

    expect(result.customCategory).toBe(
      "Creative Projects"
    );
  });

  it("preserves the color and icon", () => {
    const habit = createTestHabit({
      color: "purple",
      icon: "guitar",
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.color).toBe("purple");

    expect(result.icon).toBe("guitar");
  });

  it("preserves the original timezone", () => {
    const habit = createTestHabit({
      timezone: "America/Chicago",
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.timezone).toBe(
      "America/Chicago"
    );
  });
});

/* =========================================================
   Custom duplicate names
========================================================= */

describe("Custom duplicate habit names", () => {
  it("accepts a custom duplicate name", () => {
    const result =
      buildDuplicateHabitConfiguration({
        habit: createTestHabit(),

        today: TEST_TODAY,

        name: "Evening Exercise",
      });

    expect(result.name).toBe(
      "Evening Exercise"
    );
  });

  it("does not append a suffix to a custom name", () => {
    const result =
      buildDuplicateHabitConfiguration({
        habit: createTestHabit(),

        today: TEST_TODAY,

        name: "My New Habit",
      });

    expect(result.name).toBe(
      "My New Habit"
    );
  });

  it("trims custom names", () => {
    const result =
      buildDuplicateHabitConfiguration({
        habit: createTestHabit(),

        today: TEST_TODAY,

        name: "  Evening Reading  ",
      });

    expect(result.name).toBe(
      "Evening Reading"
    );
  });

  it("accepts a custom name at the maximum length", () => {
    const name = "A".repeat(
      HABIT_LIMITS.NAME_LENGTH
    );

    const result =
      buildDuplicateHabitConfiguration({
        habit: createTestHabit(),

        today: TEST_TODAY,

        name,
      });

    expect(result.name).toBe(name);
  });

  it.each([
    "",
    " ",
    "   ",
  ])("rejects an empty custom name: %j", (name) => {
    expect(() =>
      buildDuplicateHabitConfiguration({
        habit: createTestHabit(),

        today: TEST_TODAY,

        name,
      })
    ).toThrow();
  });

  it("rejects a custom name exceeding the maximum length", () => {
    expect(() =>
      buildDuplicateHabitConfiguration({
        habit: createTestHabit(),

        today: TEST_TODAY,

        name: "A".repeat(
          HABIT_LIMITS.NAME_LENGTH + 1
        ),
      })
    ).toThrow();
  });
});

/* =========================================================
   Tracking configuration preservation
========================================================= */

describe("Duplicate habit tracking configurations", () => {
  const fixtures = [
    {
      label: "boolean",
      habit: createBooleanHabitFixture().habit,
    },
    {
      label: "quantity",
      habit: createQuantityHabitFixture(
        25,
        "pages"
      ).habit,
    },
    {
      label: "duration",
      habit: createDurationHabitFixture(
        45
      ).habit,
    },
    {
      label: "limit",
      habit: createLimitHabitFixture(
        2,
        "cups"
      ).habit,
    },
    {
      label: "zero limit",
      habit: createLimitHabitFixture(
        0,
        "cigarettes"
      ).habit,
    },
  ];

  it.each(fixtures)(
    "preserves $label tracking",
    ({ habit }) => {
      const result =
        buildDuplicateHabitConfiguration({
          habit,
          today: TEST_TODAY,
        });

      expect(result.tracking).toEqual(
        habit.tracking
      );
    }
  );

  it("preserves decimal targets", () => {
    const habit =
      createQuantityHabitFixture(
        2.5,
        "liters"
      ).habit;

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.tracking).toEqual({
      type: "quantity",
      target: 2.5,
      unit: "liters",
    });
  });
});

/* =========================================================
   Recurrence configuration preservation
========================================================= */

describe("Duplicate habit recurrence configurations", () => {
  const fixtures = [
    {
      label: "daily",

      habit: createTestHabit({
        recurrence: {
          type: "daily",
        },
      }),
    },
    {
      label: "selected weekdays",

      habit: createTestHabit({
        recurrence: {
          type: "selected-days",

          days: [
            "monday",
            "wednesday",
            "friday",
          ],
        },
      }),
    },
    {
      label: "weekly frequency",

      habit:
        createWeeklyFrequencyHabitFixture(
          4
        ).habit,
    },
    {
      label: "weekly total",

      habit:
        createWeeklyTotalHabitFixture(
          180
        ).habit,
    },
  ];

  it.each(fixtures)(
    "preserves $label recurrence",
    ({ habit }) => {
      const result =
        buildDuplicateHabitConfiguration({
          habit,
          today: TEST_TODAY,
        });

      expect(result.recurrence).toEqual(
        habit.recurrence
      );
    }
  );

  it("preserves a Sunday-based tracking week", () => {
    const habit = createTestHabit({
      recurrence: {
        type: "weekly-frequency",

        targetDays: 3,

        weekStartsOn: "sunday",
      },
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.recurrence).toEqual({
      type: "weekly-frequency",

      targetDays: 3,

      weekStartsOn: "sunday",
    });
  });

  it("preserves weekly numerical limits", () => {
    const habit = createTestHabit({
      tracking: {
        type: "limit",

        target: 5,

        unit: "cups",
      },

      recurrence: {
        type: "weekly-total",

        weekStartsOn: "monday",
      },
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.tracking).toEqual(
      habit.tracking
    );

    expect(result.recurrence).toEqual(
      habit.recurrence
    );
  });
});

/* =========================================================
   Lifespan reset
========================================================= */

describe("Duplicate habit lifespan", () => {
  it("starts the duplicate on the supplied current date", () => {
    const habit = createTestHabit({
      startDate: "2026-01-01",
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.startDate).toBe(
      TEST_TODAY
    );
  });

  it("resets an existing future end date", () => {
    const habit = createTestHabit({
      endDate: "2027-01-01",
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.endDate).toBeNull();
  });

  it("preserves an unlimited lifespan", () => {
    const habit = createTestHabit({
      endDate: null,
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.endDate).toBeNull();
  });

  it("allows duplicating an expired habit", () => {
    const habit = createTestHabit({
      startDate: "2026-01-01",

      endDate: "2026-01-31",
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.startDate).toBe(
      TEST_TODAY
    );

    expect(result.endDate).toBeNull();
  });

  it("allows duplicating a future habit", () => {
    const habit = createTestHabit({
      startDate: "2027-01-01",

      endDate: "2027-02-01",
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.startDate).toBe(
      TEST_TODAY
    );

    expect(result.endDate).toBeNull();
  });

  it("supports leap-day starting dates", () => {
    const result =
      buildDuplicateHabitConfiguration({
        habit: createTestHabit(),

        today: "2028-02-29",
      });

    expect(result.startDate).toBe(
      "2028-02-29"
    );
  });
});

/* =========================================================
   Lifecycle status independence
========================================================= */

describe("Duplicate habit lifecycle independence", () => {
  const statuses: HabitStatus[] = [
    "active",
    "paused",
    "archived",
  ];

  it.each(statuses)(
    "allows duplicating a %s habit",
    (status) => {
      const habit = createTestHabit({
        status,
      });

      const result =
        buildDuplicateHabitConfiguration({
          habit,
          today: TEST_TODAY,
        });

      expect(
        createHabitSchema.safeParse(result)
          .success
      ).toBe(true);

      expect(result).not.toHaveProperty(
        "status"
      );
    }
  );

  it("does not carry the original lifecycle status into the duplicate", () => {
    const habit = createTestHabit({
      status: "archived",
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result).not.toHaveProperty(
      "status"
    );
  });
});

/* =========================================================
   Latest saved configuration
========================================================= */

describe("Duplicate latest saved configuration", () => {
  it("uses the latest saved tracking target", () => {
    const habit = createTestHabit({
      version: 3,

      currentRevisionId:
        "latest-saved-revision",

      tracking: {
        type: "quantity",

        target: 50,

        unit: "pages",
      },
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.tracking).toEqual({
      type: "quantity",

      target: 50,

      unit: "pages",
    });
  });

  it("uses the latest saved recurrence configuration", () => {
    const habit = createTestHabit({
      version: 4,

      currentRevisionId:
        "latest-saved-revision",

      recurrence: {
        type: "weekly-frequency",

        targetDays: 5,

        weekStartsOn: "monday",
      },
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.recurrence).toEqual(
      habit.recurrence
    );
  });
});

/* =========================================================
   Document metadata isolation
========================================================= */

describe("Duplicate habit metadata isolation", () => {
  const excludedFields = [
    "id",
    "userId",
    "status",
    "currentRevisionId",
    "version",
    "createdAt",
    "updatedAt",
    "habitId",
    "revisionNumber",
    "effectiveFrom",
    "records",
    "revisions",
    "streaks",
    "statistics",
  ];

  it.each(excludedFields)(
    "does not copy the %s field",
    (field) => {
      const result =
        buildDuplicateHabitConfiguration({
          habit: createTestHabit(),

          today: TEST_TODAY,
        });

      expect(result).not.toHaveProperty(
        field
      );
    }
  );

  it("returns only the supported configuration fields", () => {
    const result =
      buildDuplicateHabitConfiguration({
        habit: createTestHabit(),

        today: TEST_TODAY,
      });

    expect(
      Object.keys(result).sort()
    ).toEqual(
      [
        "name",
        "description",
        "category",
        "customCategory",
        "color",
        "icon",
        "tracking",
        "recurrence",
        "startDate",
        "endDate",
        "timezone",
      ].sort()
    );
  });
});

/* =========================================================
   Immutability
========================================================= */

describe("Duplicate habit immutability", () => {
  it("does not mutate the original habit", () => {
    const habit = createTestHabit({
      status: "archived",

      endDate: "2026-12-31",

      tracking: {
        type: "quantity",

        target: 20,

        unit: "pages",
      },

      recurrence: {
        type: "selected-days",

        days: ["monday", "friday"],
      },
    });

    const original = structuredClone(habit);

    buildDuplicateHabitConfiguration({
      habit,
      today: TEST_TODAY,
    });

    expect(habit).toEqual(original);
  });

  it("creates an independent tracking configuration", () => {
    const habit =
      createQuantityHabitFixture(10).habit;

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.tracking).not.toBe(
      habit.tracking
    );

    if (result.tracking.type === "quantity") {
      result.tracking.target = 50;
    }

    expect(habit.tracking).toEqual({
      type: "quantity",

      target: 10,

      unit: "pages",
    });
  });

  it("creates an independent recurrence configuration", () => {
    const habit = createTestHabit({
      recurrence: {
        type: "selected-days",

        days: ["monday", "friday"],
      },
    });

    const result =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(result.recurrence).not.toBe(
      habit.recurrence
    );

    if (
      result.recurrence.type ===
      "selected-days"
    ) {
      result.recurrence.days.push(
        "wednesday"
      );
    }

    expect(habit.recurrence).toEqual({
      type: "selected-days",

      days: ["monday", "friday"],
    });
  });

  it("creates independent configurations across repeated duplications", () => {
    const habit = createTestHabit();

    const first =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    const second =
      buildDuplicateHabitConfiguration({
        habit,
        today: TEST_TODAY,
      });

    expect(first).toEqual(second);

    expect(first).not.toBe(second);

    expect(first.tracking).not.toBe(
      second.tracking
    );

    expect(first.recurrence).not.toBe(
      second.recurrence
    );
  });
});

/* =========================================================
   Invalid duplication inputs
========================================================= */

describe("Invalid habit duplication inputs", () => {
  it.each([
    "",
    "invalid-date",
    "2026-02-29",
    "2026-13-01",
    "2026-12-32",
    "2026-12-4",
    "2026-12-04T10:00:00Z",
  ])("rejects invalid current date %j", (today) => {
    expect(() =>
      buildDuplicateHabitConfiguration({
        habit: createTestHabit(),

        today,
      })
    ).toThrow();
  });

  it("rejects an invalid original habit identifier", () => {
    const habit: Habit = {
      ...createTestHabit(),

      id: "invalid/habit",
    };

    expect(() =>
      buildDuplicateHabitConfiguration({
        habit,

        today: TEST_TODAY,
      })
    ).toThrow();
  });

  it("rejects an invalid original habit version", () => {
    const habit: Habit = {
      ...createTestHabit(),

      version: 0,
    };

    expect(() =>
      buildDuplicateHabitConfiguration({
        habit,

        today: TEST_TODAY,
      })
    ).toThrow();
  });

  it("rejects an invalid original timezone", () => {
    const habit: Habit = {
      ...createTestHabit(),

      timezone: "Invalid/Timezone",
    };

    expect(() =>
      buildDuplicateHabitConfiguration({
        habit,

        today: TEST_TODAY,
      })
    ).toThrow();
  });

  it("rejects an invalid original tracking configuration", () => {
    const habit: Habit = {
      ...createTestHabit(),

      tracking: {
        type: "quantity",

        target: -10,

        unit: "pages",
      },
    };

    expect(() =>
      buildDuplicateHabitConfiguration({
        habit,

        today: TEST_TODAY,
      })
    ).toThrow();
  });

  it("rejects an invalid original lifespan", () => {
    const habit: Habit = {
      ...createTestHabit(),

      startDate: "2026-12-01",

      endDate: "2026-11-01",
    };

    expect(() =>
      buildDuplicateHabitConfiguration({
        habit,

        today: TEST_TODAY,
      })
    ).toThrow();
  });

  it("rejects an incompatible weekly tracking configuration", () => {
    const habit: Habit = {
      ...createTestHabit(),

      tracking: {
        type: "boolean",
      },

      recurrence: {
        type: "weekly-total",

        weekStartsOn: "monday",
      },
    };

    expect(() =>
      buildDuplicateHabitConfiguration({
        habit,

        today: TEST_TODAY,
      })
    ).toThrow();
  });
});