import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("@/lib/firebase/client", () => ({
  db: {},
}));

import {
  buildInitialHabitDocuments,
  HabitConflictError,
  HabitNotFoundError,
  HabitCreationVerificationError,
  type BuildInitialHabitDocumentsParameters,
} from "./habitService";

import {
  assertCompleteHabitRevisionHistory,
} from "./habitRevisionService";

import {
  createTestHabitConfiguration,
  TEST_USER_ID,
  TEST_HABIT_ID,
  TEST_REVISION_ID,
  TEST_TIMESTAMP,
} from "@/features/habits/testing/fixtures";

import type {
  CreateHabitInput,
} from "@/types/habits";

/* =========================================================
   Test helpers
========================================================= */

function createParameters(
  overrides: Partial<BuildInitialHabitDocumentsParameters> = {}
): BuildInitialHabitDocumentsParameters {
  return {
    uid: TEST_USER_ID,

    habitId: TEST_HABIT_ID,

    revisionId: TEST_REVISION_ID,

    input: createTestHabitConfiguration(),

    timestamp: TEST_TIMESTAMP,

    ...overrides,
  };
}

/* =========================================================
   Initial habit construction
========================================================= */

describe("Initial habit document construction", () => {
  it("constructs a habit and its initial revision", () => {
    const result = buildInitialHabitDocuments(
      createParameters()
    );

    expect(result.habit).toBeDefined();

    expect(result.revision).toBeDefined();
  });

  it("assigns the supplied habit identifier", () => {
    const { habit } = buildInitialHabitDocuments(
      createParameters()
    );

    expect(habit.id).toBe(TEST_HABIT_ID);
  });

  it("assigns the correct owner", () => {
    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters()
      );

    expect(habit.userId).toBe(TEST_USER_ID);

    expect(revision.userId).toBe(TEST_USER_ID);
  });

  it("initializes new habits as active", () => {
    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters()
      );

    expect(habit.status).toBe("active");

    expect(revision.status).toBe("active");
  });

  it("initializes the habit at version one", () => {
    const { habit } = buildInitialHabitDocuments(
      createParameters()
    );

    expect(habit.version).toBe(1);
  });

  it("initializes the first revision at revision number one", () => {
    const { revision } =
      buildInitialHabitDocuments(
        createParameters()
      );

    expect(revision.revisionNumber).toBe(1);
  });

  it("links the habit to its initial revision", () => {
    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters()
      );

    expect(habit.currentRevisionId).toBe(
      revision.id
    );
  });

  it("links the revision to its parent habit", () => {
    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters()
      );

    expect(revision.habitId).toBe(habit.id);
  });

  it("preserves the supplied revision identifier", () => {
    const { revision } =
      buildInitialHabitDocuments(
        createParameters()
      );

    expect(revision.id).toBe(
      TEST_REVISION_ID
    );
  });

  it("produces a valid complete revision history", () => {
    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters()
      );

    expect(
      assertCompleteHabitRevisionHistory(
        habit,
        [revision]
      )
    ).toEqual([revision]);
  });
});

/* =========================================================
   Configuration preservation
========================================================= */

describe("Habit configuration preservation", () => {
  it("preserves the habit name and description", () => {
    const input = createTestHabitConfiguration({
      name: "Practice Guitar",

      description: "Practice guitar every day.",
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.name).toBe(input.name);

    expect(habit.description).toBe(
      input.description
    );

    expect(revision.name).toBe(input.name);

    expect(revision.description).toBe(
      input.description
    );
  });

  it("preserves the selected category", () => {
    const input = createTestHabitConfiguration({
      category: "professional-growth",
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.category).toBe(
      "professional-growth"
    );

    expect(revision.category).toBe(
      "professional-growth"
    );
  });

  it("preserves a custom category", () => {
    const input = createTestHabitConfiguration({
      category: "custom",

      customCategory: "Creative Projects",
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.customCategory).toBe(
      "Creative Projects"
    );

    expect(revision.customCategory).toBe(
      "Creative Projects"
    );
  });

  it("preserves the selected color and icon", () => {
    const input = createTestHabitConfiguration({
      color: "purple",

      icon: "guitar",
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.color).toBe("purple");

    expect(habit.icon).toBe("guitar");

    expect(revision.color).toBe("purple");

    expect(revision.icon).toBe("guitar");
  });

  it("preserves the selected timezone", () => {
    const input = createTestHabitConfiguration({
      timezone: "America/Chicago",
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.timezone).toBe(
      "America/Chicago"
    );

    expect(revision.timezone).toBe(
      "America/Chicago"
    );
  });

  it("does not mutate the supplied configuration", () => {
    const input = createTestHabitConfiguration();

    const original = structuredClone(input);

    buildInitialHabitDocuments(
      createParameters({ input })
    );

    expect(input).toEqual(original);
  });

  it("does not retain mutable tracking references", () => {
    const input = createTestHabitConfiguration({
      tracking: {
        type: "quantity",

        target: 10,

        unit: "pages",
      },
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    if (input.tracking.type === "quantity") {
      input.tracking.target = 50;
    }

    expect(habit.tracking).toEqual({
      type: "quantity",

      target: 10,

      unit: "pages",
    });

    expect(revision.tracking).toEqual({
      type: "quantity",

      target: 10,

      unit: "pages",
    });
  });

  it("does not retain mutable recurrence references", () => {
    const input = createTestHabitConfiguration({
      recurrence: {
        type: "selected-days",

        days: ["monday", "friday"],
      },
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    if (
      input.recurrence.type === "selected-days"
    ) {
      input.recurrence.days.push("sunday");
    }

    expect(habit.recurrence).toEqual({
      type: "selected-days",

      days: ["monday", "friday"],
    });

    expect(revision.recurrence).toEqual({
      type: "selected-days",

      days: ["monday", "friday"],
    });
  });
});

/* =========================================================
   Tracking methods
========================================================= */

describe("Initial habit tracking methods", () => {
  it("supports boolean tracking", () => {
    const input = createTestHabitConfiguration({
      tracking: {
        type: "boolean",
      },
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.tracking).toEqual(
      input.tracking
    );

    expect(revision.tracking).toEqual(
      input.tracking
    );
  });

  it("supports quantity tracking", () => {
    const input = createTestHabitConfiguration({
      tracking: {
        type: "quantity",

        target: 20,

        unit: "pages",
      },
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.tracking).toEqual(
      input.tracking
    );

    expect(revision.tracking).toEqual(
      input.tracking
    );
  });

  it("supports duration tracking", () => {
    const input = createTestHabitConfiguration({
      tracking: {
        type: "duration",

        target: 30,
      },
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.tracking).toEqual(
      input.tracking
    );

    expect(revision.tracking).toEqual(
      input.tracking
    );
  });

  it("supports limit tracking with a zero target", () => {
    const input = createTestHabitConfiguration({
      tracking: {
        type: "limit",

        target: 0,

        unit: "cigarettes",
      },
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.tracking).toEqual(
      input.tracking
    );

    expect(revision.tracking).toEqual(
      input.tracking
    );
  });

  it("supports decimal quantity targets", () => {
    const input = createTestHabitConfiguration({
      tracking: {
        type: "quantity",

        target: 2.5,

        unit: "liters",
      },
    });

    const { habit } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.tracking).toEqual(
      input.tracking
    );
  });
});

/* =========================================================
   Recurrence methods
========================================================= */

describe("Initial habit recurrence methods", () => {
  it("supports daily recurrence", () => {
    const input = createTestHabitConfiguration({
      recurrence: {
        type: "daily",
      },
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.recurrence).toEqual(
      input.recurrence
    );

    expect(revision.recurrence).toEqual(
      input.recurrence
    );
  });

  it("supports selected weekdays", () => {
    const input = createTestHabitConfiguration({
      recurrence: {
        type: "selected-days",

        days: [
          "monday",
          "wednesday",
          "friday",
        ],
      },
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.recurrence).toEqual(
      input.recurrence
    );

    expect(revision.recurrence).toEqual(
      input.recurrence
    );
  });

  it("supports weekly frequency", () => {
    const input = createTestHabitConfiguration({
      recurrence: {
        type: "weekly-frequency",

        targetDays: 3,

        weekStartsOn: "monday",
      },
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.recurrence).toEqual(
      input.recurrence
    );

    expect(revision.recurrence).toEqual(
      input.recurrence
    );
  });

  it("supports weekly cumulative targets", () => {
    const input = createTestHabitConfiguration({
      tracking: {
        type: "duration",

        target: 150,
      },

      recurrence: {
        type: "weekly-total",

        weekStartsOn: "monday",
      },
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.recurrence).toEqual(
      input.recurrence
    );

    expect(revision.tracking).toEqual(
      input.tracking
    );
  });

  it("supports weekly cumulative limits", () => {
    const input = createTestHabitConfiguration({
      tracking: {
        type: "limit",

        target: 5,

        unit: "hours",
      },

      recurrence: {
        type: "weekly-total",

        weekStartsOn: "sunday",
      },
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.tracking).toEqual(
      input.tracking
    );

    expect(revision.recurrence).toEqual(
      input.recurrence
    );
  });

  it("preserves regional week starting preferences", () => {
    const input = createTestHabitConfiguration({
      recurrence: {
        type: "weekly-frequency",

        targetDays: 4,

        weekStartsOn: "sunday",
      },
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.recurrence).toEqual(
      input.recurrence
    );

    expect(revision.recurrence).toEqual(
      input.recurrence
    );
  });
});

/* =========================================================
   Dates and timestamps
========================================================= */

describe("Initial habit dates and timestamps", () => {
  it("preserves the original starting date", () => {
    const input = createTestHabitConfiguration({
      startDate: "2026-12-01",
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.startDate).toBe(
      "2026-12-01"
    );

    expect(revision.startDate).toBe(
      "2026-12-01"
    );
  });

  it("makes the initial revision effective on the start date", () => {
    const input = createTestHabitConfiguration({
      startDate: "2026-12-01",
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(revision.effectiveFrom).toBe(
      habit.startDate
    );
  });

  it("supports future starting dates", () => {
    const input = createTestHabitConfiguration({
      startDate: "2027-01-01",
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.startDate).toBe(
      "2027-01-01"
    );

    expect(revision.effectiveFrom).toBe(
      "2027-01-01"
    );
  });

  it("supports historical starting dates", () => {
    const input = createTestHabitConfiguration({
      startDate: "2026-01-01",
    });

    const { revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(revision.effectiveFrom).toBe(
      "2026-01-01"
    );
  });

  it("preserves an optional ending date", () => {
    const input = createTestHabitConfiguration({
      endDate: "2026-12-31",
    });

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.endDate).toBe(
      "2026-12-31"
    );

    expect(revision.endDate).toBe(
      "2026-12-31"
    );
  });

  it("supports habits without an ending date", () => {
    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters()
      );

    expect(habit.endDate).toBeNull();

    expect(revision.endDate).toBeNull();
  });

  it("supports a single-day habit", () => {
    const input = createTestHabitConfiguration({
      startDate: "2026-12-04",

      endDate: "2026-12-04",
    });

    const { habit } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.startDate).toBe(
      habit.endDate
    );
  });

  it("initializes matching creation and update timestamps", () => {
    const { habit } =
      buildInitialHabitDocuments(
        createParameters()
      );

    expect(habit.createdAt).toBe(
      TEST_TIMESTAMP
    );

    expect(habit.updatedAt).toBe(
      TEST_TIMESTAMP
    );
  });

  it("initializes the revision creation timestamp", () => {
    const { revision } =
      buildInitialHabitDocuments(
        createParameters()
      );

    expect(revision.createdAt).toBe(
      TEST_TIMESTAMP
    );
  });
});

/* =========================================================
   Invalid creation inputs
========================================================= */

describe("Invalid initial habit inputs", () => {
  it.each([
    "",
    ".",
    "..",
    "invalid/user",
    "a".repeat(151),
  ])("rejects invalid user identifier %s", (uid) => {
    expect(() =>
      buildInitialHabitDocuments(
        createParameters({ uid })
      )
    ).toThrow();
  });

  it.each([
    "",
    ".",
    "..",
    "invalid/habit",
    "a".repeat(151),
  ])(
    "rejects invalid habit identifier %s",
    (habitId) => {
      expect(() =>
        buildInitialHabitDocuments(
          createParameters({ habitId })
        )
      ).toThrow();
    }
  );

  it.each([
    "",
    ".",
    "..",
    "invalid/revision",
    "a".repeat(151),
  ])(
    "rejects invalid revision identifier %s",
    (revisionId) => {
      expect(() =>
        buildInitialHabitDocuments(
          createParameters({ revisionId })
        )
      ).toThrow();
    }
  );

  it("rejects an invalid timestamp", () => {
    expect(() =>
      buildInitialHabitDocuments(
        createParameters({
          timestamp: "invalid-timestamp",
        })
      )
    ).toThrow();
  });

  it("rejects an empty habit name", () => {
    const input = {
      ...createTestHabitConfiguration(),

      name: "   ",
    };

    expect(() =>
      buildInitialHabitDocuments(
        createParameters({ input })
      )
    ).toThrow();
  });

  it("rejects an invalid timezone", () => {
    const input = {
      ...createTestHabitConfiguration(),

      timezone: "Invalid/Timezone",
    };

    expect(() =>
      buildInitialHabitDocuments(
        createParameters({ input })
      )
    ).toThrow();
  });

  it("rejects an ending date before the starting date", () => {
    const input = {
      ...createTestHabitConfiguration(),

      startDate: "2026-12-04",

      endDate: "2026-12-01",
    };

    expect(() =>
      buildInitialHabitDocuments(
        createParameters({ input })
      )
    ).toThrow();
  });

  it("rejects boolean tracking with weekly totals", () => {
    const input: CreateHabitInput = {
      ...createTestHabitConfiguration(),

      tracking: {
        type: "boolean",
      },

      recurrence: {
        type: "weekly-total",

        weekStartsOn: "monday",
      },
    };

    expect(() =>
      buildInitialHabitDocuments(
        createParameters({ input })
      )
    ).toThrow();
  });

  it("rejects a custom category without a name", () => {
    const input: CreateHabitInput = {
      ...createTestHabitConfiguration(),

      category: "custom",

      customCategory: null,
    };

    expect(() =>
      buildInitialHabitDocuments(
        createParameters({ input })
      )
    ).toThrow();
  });

  it("rejects unexpected document metadata in creation input", () => {
    const input = {
      ...createTestHabitConfiguration(),

      userId: "another-user",

      version: 50,

      status: "archived",
    };

    expect(() =>
      buildInitialHabitDocuments(
        createParameters({ input })
      )
    ).toThrow();
  });

  it("normalizes surrounding whitespace in habit names", () => {
    const input = {
      ...createTestHabitConfiguration(),

      name: "  Daily Reading  ",
    };

    const { habit, revision } =
      buildInitialHabitDocuments(
        createParameters({ input })
      );

    expect(habit.name).toBe(
      "Daily Reading"
    );

    expect(revision.name).toBe(
      "Daily Reading"
    );
  });
});

/* =========================================================
   Habit service errors
========================================================= */

describe("Habit service error contracts", () => {
  it("provides a recognizable conflict error", () => {
    const error = new HabitConflictError();

    expect(error).toBeInstanceOf(Error);

    expect(error.name).toBe(
      "HabitConflictError"
    );

    expect(error.message).toContain(
      "Please refresh"
    );
  });

  it("supports custom conflict messages", () => {
    const error = new HabitConflictError(
      "Duplicate habit identifier."
    );

    expect(error.message).toBe(
      "Duplicate habit identifier."
    );
  });

  it("provides a recognizable not-found error", () => {
    const error = new HabitNotFoundError();

    expect(error).toBeInstanceOf(Error);

    expect(error.name).toBe(
      "HabitNotFoundError"
    );

    expect(error.message).toContain(
      "does not exist"
    );
  });

  it("provides a recognizable creation verification error", () => {
    const error =
      new HabitCreationVerificationError(
        TEST_HABIT_ID
      );

    expect(error).toBeInstanceOf(Error);

    expect(error.name).toBe(
      "HabitCreationVerificationError"
    );
  });

  it("preserves the identifier of an unverified created habit", () => {
    const error =
      new HabitCreationVerificationError(
        TEST_HABIT_ID
      );

    expect(error.habitId).toBe(
      TEST_HABIT_ID
    );
  });

  it("warns against immediately repeating an unverified creation", () => {
    const error =
      new HabitCreationVerificationError(
        TEST_HABIT_ID
      );

    expect(error.message).toContain(
      "transaction completed"
    );

    expect(error.message).toContain(
      "Refresh your habits"
    );
  });

  it("distinguishes creation verification failures from conflicts", () => {
    const error =
      new HabitCreationVerificationError(
        TEST_HABIT_ID
      );

    expect(error).not.toBeInstanceOf(
      HabitConflictError
    );
  });
});