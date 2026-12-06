import { describe, expect, it } from "vitest";

import {
  buildHabitRecordId,
  resolveHabitRecordRevision,
  assertHabitRecordOwnership,
  assertExistingHabitRecordCompatibility,
  assertHabitRecordExpectedVersion,
  hasHabitRecordChanged,
  buildNewHabitRecord,
  planHabitRecordSave,
  HabitRecordEligibilityError,
  HabitRecordIntegrityError,
  HabitRecordConflictError,
} from "./records";

import type {
  HabitConfiguration,
  HabitRevision,
  SaveHabitRecordInput,
} from "@/types/habits";

import type {
  BuildHabitRecordInput,
  PlanHabitRecordSaveInput,
} from "./records";

import {
  createTestHabit,
  createTestHabitRevision,
  createTestHabitRecord,
  TEST_USER_ID,
  TEST_HABIT_ID,
  TEST_REVISION_ID,
  TEST_TIMEZONE,
  TEST_START_DATE,
  TEST_TODAY,
  TEST_TIMESTAMP,
} from "../testing/fixtures";

/* =========================================================
   Shared test data
========================================================= */

const SAVE_TIMESTAMP = "2026-12-04T10:00:00.000Z";

const SECOND_REVISION_ID = "test-revision-002";

const SECOND_REVISION_DATE = "2026-12-02";

function createSaveInput(
  overrides: Partial<SaveHabitRecordInput> = {}
): SaveHabitRecordInput {
  return {
    habitId: TEST_HABIT_ID,
    dateKey: TEST_START_DATE,
    value: 1,
    notes: "",
    source: "manual",
    ...overrides,
  };
}

function createBuildParameters(
  overrides: Partial<BuildHabitRecordInput> = {}
): BuildHabitRecordInput {
  return {
    habit: createTestHabit(),
    revisions: [createTestHabitRevision()],
    input: createSaveInput(),
    today: TEST_TODAY,
    timestamp: SAVE_TIMESTAMP,
    ...overrides,
  };
}

function createPlanParameters(
  overrides: Partial<PlanHabitRecordSaveInput> = {}
): PlanHabitRecordSaveInput {
  return {
    ...createBuildParameters(),
    existingRecord: null,
    expectedVersion: null,
    ...overrides,
  };
}

function createUpdateParameters(
  overrides: Partial<PlanHabitRecordSaveInput> = {}
): PlanHabitRecordSaveInput {
  return createPlanParameters({
    existingRecord: createTestHabitRecord(),
    expectedVersion: 1,
    ...overrides,
  });
}

function createConfiguredHistory(
  configuration: Partial<HabitConfiguration> = {}
) {
  const habit = createTestHabit(configuration);

  const revision = createTestHabitRevision(
    configuration
  );

  return {
    habit,
    revision,
    revisions: [revision],
  };
}

function createTwoRevisionHistory(
  overrides: Partial<HabitRevision> = {}
) {
  const originalRevision = createTestHabitRevision();

  const secondRevision = createTestHabitRevision({
    id: SECOND_REVISION_ID,
    effectiveFrom: SECOND_REVISION_DATE,
    revisionNumber: 2,
    createdAt: SAVE_TIMESTAMP,
    ...overrides,
  });

  const habit = createTestHabit({
    name: secondRevision.name,
    description: secondRevision.description,
    category: secondRevision.category,
    customCategory: secondRevision.customCategory,
    color: secondRevision.color,
    icon: secondRevision.icon,
    tracking: secondRevision.tracking,
    recurrence: secondRevision.recurrence,
    startDate: secondRevision.startDate,
    endDate: secondRevision.endDate,
    timezone: secondRevision.timezone,
    status: secondRevision.status,
    currentRevisionId: secondRevision.id,
    version: 2,
    updatedAt: SAVE_TIMESTAMP,
  });

  return {
    habit,
    originalRevision,
    secondRevision,
    revisions: [
      originalRevision,
      secondRevision,
    ],
  };
}

/* =========================================================
   Record identifiers
========================================================= */

describe("buildHabitRecordId", () => {
  it("creates a deterministic record identifier", () => {
    expect(
      buildHabitRecordId(
        TEST_HABIT_ID,
        TEST_START_DATE
      )
    ).toBe(`${TEST_HABIT_ID}_${TEST_START_DATE}`);
  });

  it("returns the same identifier for identical inputs", () => {
    expect(
      buildHabitRecordId(TEST_HABIT_ID, TEST_TODAY)
    ).toBe(
      buildHabitRecordId(TEST_HABIT_ID, TEST_TODAY)
    );
  });

  it("creates different identifiers for different dates", () => {
    expect(
      buildHabitRecordId(TEST_HABIT_ID, TEST_START_DATE)
    ).not.toBe(
      buildHabitRecordId(TEST_HABIT_ID, TEST_TODAY)
    );
  });

  it("creates different identifiers for different habits", () => {
    expect(
      buildHabitRecordId("habit-one", TEST_TODAY)
    ).not.toBe(
      buildHabitRecordId("habit-two", TEST_TODAY)
    );
  });

  it("accepts identifiers containing underscores", () => {
    expect(
      buildHabitRecordId("habit_one", TEST_TODAY)
    ).toBe(`habit_one_${TEST_TODAY}`);
  });

  it("accepts the maximum supported habit identifier length", () => {
    const habitId = "a".repeat(150);

    const recordId = buildHabitRecordId(
      habitId,
      TEST_TODAY
    );

    expect(recordId).toBe(`${habitId}_${TEST_TODAY}`);
    expect(recordId).toHaveLength(161);
  });

  it("rejects identifiers exceeding the habit identifier limit", () => {
    expect(() =>
      buildHabitRecordId("a".repeat(151), TEST_TODAY)
    ).toThrow();
  });

  it.each([
    "",
    ".",
    "..",
    "habit/one",
    "a".repeat(151),
  ])("rejects invalid habit identifier %s", (habitId) => {
    expect(() =>
      buildHabitRecordId(habitId, TEST_TODAY)
    ).toThrow();
  });

  it.each([
    "",
    "2026-12-4",
    "2026-02-30",
    "2026-13-01",
    "2026-00-01",
    "not-a-date",
    "2026-12-04T10:00:00Z",
  ])("rejects invalid date %s", (dateKey) => {
    expect(() =>
      buildHabitRecordId(TEST_HABIT_ID, dateKey)
    ).toThrow();
  });

  it("accepts a valid leap day", () => {
    expect(
      buildHabitRecordId(TEST_HABIT_ID, "2028-02-29")
    ).toBe(`${TEST_HABIT_ID}_2028-02-29`);
  });
});

/* =========================================================
   Historical revision resolution
========================================================= */

describe("resolveHabitRecordRevision", () => {
  function resolve(
    habit = createTestHabit(),
    revisions: readonly HabitRevision[] = [
      createTestHabitRevision(),
    ],
    dateKey = TEST_START_DATE,
    today = TEST_TODAY
  ) {
    return resolveHabitRecordRevision({
      habit,
      revisions,
      dateKey,
      today,
    });
  }

  it("resolves the initial revision", () => {
    expect(resolve().id).toBe(TEST_REVISION_ID);
  });

  it("allows a record on the habit start date", () => {
    expect(
      resolve().effectiveFrom
    ).toBe(TEST_START_DATE);
  });

  it("allows a record for today", () => {
    expect(
      resolve(
        createTestHabit(),
        [createTestHabitRevision()],
        TEST_TODAY
      ).id
    ).toBe(TEST_REVISION_ID);
  });

  it("resolves an older revision for a historical date", () => {
    const history = createTwoRevisionHistory({
      name: "Updated Habit",
    });

    expect(
      resolve(
        history.habit,
        history.revisions,
        "2026-12-01"
      ).id
    ).toBe(TEST_REVISION_ID);
  });

  it("resolves the new revision on its effective date", () => {
    const history = createTwoRevisionHistory();

    expect(
      resolve(
        history.habit,
        history.revisions,
        SECOND_REVISION_DATE
      ).id
    ).toBe(SECOND_REVISION_ID);
  });

  it("resolves the latest effective revision after its start date", () => {
    const history = createTwoRevisionHistory();

    expect(
      resolve(
        history.habit,
        history.revisions,
        TEST_TODAY
      ).id
    ).toBe(SECOND_REVISION_ID);
  });

  it("handles unsorted revision history", () => {
    const history = createTwoRevisionHistory();

    expect(
      resolve(
        history.habit,
        [...history.revisions].reverse(),
        TEST_TODAY
      ).id
    ).toBe(SECOND_REVISION_ID);
  });

  it("selects the highest revision number on the same effective date", () => {
    const history = createTwoRevisionHistory({
      effectiveFrom: TEST_START_DATE,
    });

    expect(
      resolve(
        history.habit,
        history.revisions
      ).id
    ).toBe(SECOND_REVISION_ID);
  });

  it("does not apply a pending revision prematurely", () => {
    const history = createTwoRevisionHistory({
      effectiveFrom: "2026-12-05",
      status: "paused",
    });

    expect(
      resolve(
        history.habit,
        history.revisions,
        TEST_TODAY
      ).status
    ).toBe("active");
  });

  it("rejects future check-ins", () => {
    expect(() =>
      resolve(
        createTestHabit(),
        [createTestHabitRevision()],
        "2026-12-05"
      )
    ).toThrow(HabitRecordEligibilityError);
  });

  it("reports the future eligibility reason", () => {
    expect(() =>
      resolve(
        createTestHabit(),
        [createTestHabitRevision()],
        "2026-12-05"
      )
    ).toThrow("future");
  });

  it("rejects dates before the first revision", () => {
    expect(() =>
      resolve(
        createTestHabit(),
        [createTestHabitRevision()],
        "2026-11-29"
      )
    ).toThrow(HabitRecordEligibilityError);
  });

  it("rejects missing revision history", () => {
    expect(() =>
      resolve(createTestHabit(), [])
    ).toThrow(HabitRecordEligibilityError);
  });

  it("rejects dates after the habit end date", () => {
    const history = createConfiguredHistory({
      endDate: "2026-12-02",
    });

    expect(() =>
      resolve(
        history.habit,
        history.revisions,
        "2026-12-03"
      )
    ).toThrow("after-end");
  });

  it("allows records on the habit end date", () => {
    const history = createConfiguredHistory({
      endDate: "2026-12-02",
    });

    expect(
      resolve(
        history.habit,
        history.revisions,
        "2026-12-02"
      ).id
    ).toBe(TEST_REVISION_ID);
  });

  it("rejects records during paused periods", () => {
    const history = createTwoRevisionHistory({
      status: "paused",
    });

    expect(() =>
      resolve(
        history.habit,
        history.revisions,
        TEST_TODAY
      )
    ).toThrow("paused");
  });

  it("allows historical records before a pause", () => {
    const history = createTwoRevisionHistory({
      status: "paused",
    });

    expect(
      resolve(
        history.habit,
        history.revisions,
        TEST_START_DATE
      ).status
    ).toBe("active");
  });

  it("rejects records during archived periods", () => {
    const history = createTwoRevisionHistory({
      status: "archived",
    });

    expect(() =>
      resolve(
        history.habit,
        history.revisions,
        TEST_TODAY
      )
    ).toThrow("archived");
  });

  it("allows historical records before archival", () => {
    const history = createTwoRevisionHistory({
      status: "archived",
    });

    expect(
      resolve(
        history.habit,
        history.revisions,
        TEST_START_DATE
      ).status
    ).toBe("active");
  });

  it("allows selected weekdays", () => {
    const history = createConfiguredHistory({
      recurrence: {
        type: "selected-days",
        days: ["monday", "wednesday"],
      },
    });

    expect(
      resolve(
        history.habit,
        history.revisions,
        "2026-12-02"
      ).id
    ).toBe(TEST_REVISION_ID);
  });

  it("rejects unselected weekdays", () => {
    const history = createConfiguredHistory({
      recurrence: {
        type: "selected-days",
        days: ["monday", "wednesday"],
      },
    });

    expect(() =>
      resolve(
        history.habit,
        history.revisions,
        "2026-12-01"
      )
    ).toThrow("not-scheduled");
  });

  it("allows daily check-ins for weekly frequency habits", () => {
    const history = createConfiguredHistory({
      recurrence: {
        type: "weekly-frequency",
        targetDays: 3,
        weekStartsOn: "monday",
      },
    });

    expect(
      resolve(
        history.habit,
        history.revisions,
        TEST_TODAY
      ).id
    ).toBe(TEST_REVISION_ID);
  });

  it("allows daily contributions to weekly total habits", () => {
    const history = createConfiguredHistory({
      tracking: {
        type: "duration",
        target: 150,
      },
      recurrence: {
        type: "weekly-total",
        weekStartsOn: "monday",
      },
    });

    expect(
      resolve(
        history.habit,
        history.revisions,
        TEST_TODAY
      ).id
    ).toBe(TEST_REVISION_ID);
  });

  it("rejects revision history belonging to another user", () => {
    expect(() =>
      resolve(
        createTestHabit(),
        [
          createTestHabitRevision({
            userId: "another-user",
          }),
        ]
      )
    ).toThrow();
  });

  it("rejects revision history belonging to another habit", () => {
    expect(() =>
      resolve(
        createTestHabit(),
        [
          createTestHabitRevision({
            habitId: "another-habit",
          }),
        ]
      )
    ).toThrow();
  });

  it("rejects duplicate revision identifiers", () => {
    expect(() =>
      resolve(
        createTestHabit(),
        [
          createTestHabitRevision(),
          createTestHabitRevision({
            revisionNumber: 2,
          }),
        ]
      )
    ).toThrow();
  });

  it("rejects duplicate revision numbers", () => {
    expect(() =>
      resolve(
        createTestHabit(),
        [
          createTestHabitRevision(),
          createTestHabitRevision({
            id: SECOND_REVISION_ID,
          }),
        ]
      )
    ).toThrow();
  });

  it("rejects an invalid requested date", () => {
    expect(() =>
      resolve(
        createTestHabit(),
        [createTestHabitRevision()],
        "invalid-date"
      )
    ).toThrow();
  });

  it("rejects an invalid current date", () => {
    expect(() =>
      resolve(
        createTestHabit(),
        [createTestHabitRevision()],
        TEST_START_DATE,
        "invalid-date"
      )
    ).toThrow();
  });
});

/* =========================================================
   Record ownership
========================================================= */

describe("assertHabitRecordOwnership", () => {
  const habit = createTestHabit();

  it("accepts a correctly owned record", () => {
    expect(() =>
      assertHabitRecordOwnership(
        createTestHabitRecord(),
        habit,
        TEST_START_DATE
      )
    ).not.toThrow();
  });

  it.each([
    {
      field: "identifier",
      overrides: {
        id: `another-habit_${TEST_START_DATE}`,
      },
    },
    {
      field: "user",
      overrides: {
        userId: "another-user",
      },
    },
    {
      field: "habit",
      overrides: {
        habitId: "another-habit",
        id: `${TEST_HABIT_ID}_${TEST_START_DATE}`,
      },
    },
    {
      field: "date",
      overrides: {
        dateKey: TEST_TODAY,
        id: `${TEST_HABIT_ID}_${TEST_START_DATE}`,
      },
    },
  ])("rejects an incorrect $field", ({ overrides }) => {
    expect(() =>
      assertHabitRecordOwnership(
        {
          ...createTestHabitRecord(),
          ...overrides,
        },
        habit,
        TEST_START_DATE
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("rejects a malformed record", () => {
    const record = {
      ...createTestHabitRecord(),
      version: 0,
    };

    expect(() =>
      assertHabitRecordOwnership(
        record,
        habit,
        TEST_START_DATE
      )
    ).toThrow();
  });

  it("rejects an invalid requested date", () => {
    expect(() =>
      assertHabitRecordOwnership(
        createTestHabitRecord(),
        habit,
        "invalid-date"
      )
    ).toThrow();
  });
});

/* =========================================================
   Historical record compatibility
========================================================= */

describe("assertExistingHabitRecordCompatibility", () => {
  function assertCompatible(
    record = createTestHabitRecord(),
    habit = createTestHabit(),
    revisions: readonly HabitRevision[] = [
      createTestHabitRevision(),
    ],
    effectiveRevision = createTestHabitRevision(),
    dateKey = TEST_START_DATE
  ) {
    return assertExistingHabitRecordCompatibility(
      record,
      habit,
      revisions,
      effectiveRevision,
      dateKey
    );
  }

  it("accepts a record matching its original revision", () => {
    expect(() =>
      assertCompatible()
    ).not.toThrow();
  });

  it("rejects an incorrectly owned record", () => {
    expect(() =>
      assertCompatible(
        createTestHabitRecord({
          userId: "another-user",
        })
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("rejects a missing original revision", () => {
    expect(() =>
      assertCompatible(
        createTestHabitRecord({
          habitRevisionId: "missing-revision",
        })
      )
    ).toThrow("original habit record revision is missing");
  });

  it.each([
    {
      userId: "another-user",
    },
    {
      habitId: "another-habit",
    },
  ])("rejects an incorrectly owned effective revision", (overrides) => {
    expect(() =>
      assertCompatible(
        createTestHabitRecord(),
        createTestHabit(),
        [createTestHabitRevision()],
        createTestHabitRevision(overrides)
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it.each([
    {
      userId: "another-user",
    },
    {
      habitId: "another-habit",
    },
  ])("rejects an incorrectly owned original revision", (overrides) => {
    expect(() =>
      assertCompatible(
        createTestHabitRecord(),
        createTestHabit(),
        [createTestHabitRevision(overrides)]
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("rejects an effective revision beginning after the record date", () => {
    expect(() =>
      assertCompatible(
        createTestHabitRecord(),
        createTestHabit(),
        [createTestHabitRevision()],
        createTestHabitRevision({
          effectiveFrom: "2026-12-01",
        })
      )
    ).toThrow("effective revision begins after");
  });

  it("rejects an original revision beginning after the record date", () => {
    expect(() =>
      assertCompatible(
        createTestHabitRecord(),
        createTestHabit(),
        [
          createTestHabitRevision({
            effectiveFrom: "2026-12-01",
          }),
        ]
      )
    ).toThrow("original revision begins after");
  });

  it("rejects a record timezone that differs from its original revision", () => {
    expect(() =>
      assertCompatible(
        createTestHabitRecord({
          timezone: "America/New_York",
        })
      )
    ).toThrow("timezone does not match");
  });

  it("rejects an incompatible effective timezone", () => {
    const history = createTwoRevisionHistory({
      timezone: "America/New_York",
    });

    expect(() =>
      assertCompatible(
        createTestHabitRecord({
          dateKey: TEST_TODAY,
        }),
        history.habit,
        history.revisions,
        history.secondRevision,
        TEST_TODAY
      )
    ).toThrow("timezone is incompatible");
  });

  it("rejects an incompatible tracking type", () => {
    const history = createTwoRevisionHistory({
      tracking: {
        type: "quantity",
        target: 10,
        unit: "pages",
      },
    });

    expect(() =>
      assertCompatible(
        createTestHabitRecord({
          dateKey: TEST_TODAY,
        }),
        history.habit,
        history.revisions,
        history.secondRevision,
        TEST_TODAY
      )
    ).toThrow("tracking configuration is incompatible");
  });

  it("rejects an incompatible quantity target", () => {
    const original = createTestHabitRevision({
      tracking: {
        type: "quantity",
        target: 10,
        unit: "pages",
      },
    });

    const history = createTwoRevisionHistory({
      tracking: {
        type: "quantity",
        target: 20,
        unit: "pages",
      },
    });

    expect(() =>
      assertCompatible(
        createTestHabitRecord({
          dateKey: TEST_TODAY,
          value: 10,
        }),
        history.habit,
        [original, history.secondRevision],
        history.secondRevision,
        TEST_TODAY
      )
    ).toThrow("tracking configuration is incompatible");
  });

  it("rejects an incompatible measurement unit", () => {
    const original = createTestHabitRevision({
      tracking: {
        type: "quantity",
        target: 10,
        unit: "pages",
      },
    });

    const history = createTwoRevisionHistory({
      tracking: {
        type: "quantity",
        target: 10,
        unit: "chapters",
      },
    });

    expect(() =>
      assertCompatible(
        createTestHabitRecord({
          dateKey: TEST_TODAY,
          value: 10,
        }),
        history.habit,
        [original, history.secondRevision],
        history.secondRevision,
        TEST_TODAY
      )
    ).toThrow("tracking configuration is incompatible");
  });

  it("rejects an incompatible recurrence", () => {
    const history = createTwoRevisionHistory({
      recurrence: {
        type: "selected-days",
        days: ["friday"],
      },
    });

    expect(() =>
      assertCompatible(
        createTestHabitRecord({
          dateKey: TEST_TODAY,
        }),
        history.habit,
        history.revisions,
        history.secondRevision,
        TEST_TODAY
      )
    ).toThrow("recurrence is incompatible");
  });

  it("accepts reordered selected weekdays", () => {
    const original = createTestHabitRevision({
      recurrence: {
        type: "selected-days",
        days: ["monday", "friday"],
      },
    });

    const history = createTwoRevisionHistory({
      recurrence: {
        type: "selected-days",
        days: ["friday", "monday"],
      },
    });

    expect(() =>
      assertCompatible(
        createTestHabitRecord({
          dateKey: TEST_TODAY,
        }),
        history.habit,
        [original, history.secondRevision],
        history.secondRevision,
        TEST_TODAY
      )
    ).not.toThrow();
  });

  it("accepts a presentation-only revision", () => {
    const history = createTwoRevisionHistory({
      name: "Renamed Habit",
      description: "Updated description",
      color: "purple",
      icon: "heart",
    });

    expect(() =>
      assertCompatible(
        createTestHabitRecord({
          dateKey: TEST_TODAY,
        }),
        history.habit,
        history.revisions,
        history.secondRevision,
        TEST_TODAY
      )
    ).not.toThrow();
  });

  it("rejects a stored value incompatible with boolean tracking", () => {
    expect(() =>
      assertCompatible(
        createTestHabitRecord({
          value: 2,
        })
      )
    ).toThrow();
  });
});

/* =========================================================
   Optimistic concurrency
========================================================= */

describe("assertHabitRecordExpectedVersion", () => {
  it("allows creation when no record exists", () => {
    expect(() =>
      assertHabitRecordExpectedVersion(null, null)
    ).not.toThrow();
  });

  it("allows an update with the correct version", () => {
    expect(() =>
      assertHabitRecordExpectedVersion(
        createTestHabitRecord(),
        1
      )
    ).not.toThrow();
  });

  it("allows an update to a higher record version", () => {
    expect(() =>
      assertHabitRecordExpectedVersion(
        createTestHabitRecord({
          version: 7,
        }),
        7
      )
    ).not.toThrow();
  });

  it("rejects creation when a record already exists", () => {
    expect(() =>
      assertHabitRecordExpectedVersion(
        createTestHabitRecord(),
        null
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("rejects an update when the record no longer exists", () => {
    expect(() =>
      assertHabitRecordExpectedVersion(null, 1)
    ).toThrow(HabitRecordConflictError);
  });

  it("rejects a stale version", () => {
    expect(() =>
      assertHabitRecordExpectedVersion(
        createTestHabitRecord({
          version: 2,
        }),
        1
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("rejects an unexpectedly high version", () => {
    expect(() =>
      assertHabitRecordExpectedVersion(
        createTestHabitRecord(),
        2
      )
    ).toThrow(HabitRecordConflictError);
  });

  it.each([
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid expected version %s", (version) => {
    expect(() =>
      assertHabitRecordExpectedVersion(
        createTestHabitRecord(),
        version
      )
    ).toThrow();
  });

  it("accepts the maximum safe version", () => {
    expect(() =>
      assertHabitRecordExpectedVersion(
        createTestHabitRecord({
          version: Number.MAX_SAFE_INTEGER,
        }),
        Number.MAX_SAFE_INTEGER
      )
    ).not.toThrow();
  });
});

/* =========================================================
   Change detection
========================================================= */

describe("hasHabitRecordChanged", () => {
  it("detects an unchanged record", () => {
    expect(
      hasHabitRecordChanged(
        createTestHabitRecord(),
        createSaveInput()
      )
    ).toBe(false);
  });

  it.each([
    {
      field: "value",
      overrides: {
        value: 0,
      },
    },
    {
      field: "notes",
      overrides: {
        notes: "Completed this morning.",
      },
    },
    {
      field: "source",
      overrides: {
        source: "schedule" as const,
      },
    },
  ])("detects a changed $field", ({ overrides }) => {
    expect(
      hasHabitRecordChanged(
        createTestHabitRecord(),
        createSaveInput(overrides)
      )
    ).toBe(true);
  });

  it("detects clearing existing notes", () => {
    expect(
      hasHabitRecordChanged(
        createTestHabitRecord({
          notes: "Existing notes",
        }),
        createSaveInput({
          notes: "",
        })
      )
    ).toBe(true);
  });

  it("does not treat an explicit zero as missing", () => {
    expect(
      hasHabitRecordChanged(
        createTestHabitRecord({
          value: 0,
        }),
        createSaveInput({
          value: 0,
        })
      )
    ).toBe(false);
  });

  it("rejects a save input for another habit", () => {
    expect(() =>
      hasHabitRecordChanged(
        createTestHabitRecord(),
        createSaveInput({
          habitId: "another-habit",
        })
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("rejects a save input for another date", () => {
    expect(() =>
      hasHabitRecordChanged(
        createTestHabitRecord(),
        createSaveInput({
          dateKey: TEST_TODAY,
        })
      )
    ).toThrow(HabitRecordIntegrityError);
  });
});

/* =========================================================
   New record construction
========================================================= */

describe("buildNewHabitRecord", () => {
  it("constructs a complete new record", () => {
    expect(
      buildNewHabitRecord(createBuildParameters())
    ).toEqual({
      id: `${TEST_HABIT_ID}_${TEST_START_DATE}`,
      userId: TEST_USER_ID,
      habitId: TEST_HABIT_ID,
      habitRevisionId: TEST_REVISION_ID,
      dateKey: TEST_START_DATE,
      timezone: TEST_TIMEZONE,
      value: 1,
      notes: "",
      source: "manual",
      version: 1,
      createdAt: SAVE_TIMESTAMP,
      updatedAt: SAVE_TIMESTAMP,
    });
  });

  it("assigns ownership from the habit", () => {
    const userId = "different-user";

    const record = buildNewHabitRecord(
      createBuildParameters({
        habit: createTestHabit({ userId }),
        revisions: [
          createTestHabitRevision({ userId }),
        ],
      })
    );

    expect(record.userId).toBe(userId);
  });

  it("uses the effective historical revision", () => {
    const history = createTwoRevisionHistory({
      name: "New Name",
    });

    const record = buildNewHabitRecord(
      createBuildParameters({
        habit: history.habit,
        revisions: history.revisions,
      })
    );

    expect(record.habitRevisionId).toBe(
      TEST_REVISION_ID
    );
  });

  it("uses the newer revision for a newer date", () => {
    const history = createTwoRevisionHistory();

    const record = buildNewHabitRecord(
      createBuildParameters({
        habit: history.habit,
        revisions: history.revisions,
        input: createSaveInput({
          dateKey: TEST_TODAY,
        }),
      })
    );

    expect(record.habitRevisionId).toBe(
      SECOND_REVISION_ID
    );
  });

  it("uses the historical revision timezone", () => {
    const history = createTwoRevisionHistory({
      timezone: "America/New_York",
    });

    const record = buildNewHabitRecord(
      createBuildParameters({
        habit: history.habit,
        revisions: history.revisions,
      })
    );

    expect(record.timezone).toBe(TEST_TIMEZONE);
  });

  it("preserves notes", () => {
    const record = buildNewHabitRecord(
      createBuildParameters({
        input: createSaveInput({
          notes: "A productive morning.",
        }),
      })
    );

    expect(record.notes).toBe(
      "A productive morning."
    );
  });

  it("preserves the schedule record source", () => {
    const record = buildNewHabitRecord(
      createBuildParameters({
        input: createSaveInput({
          source: "schedule",
        }),
      })
    );

    expect(record.source).toBe("schedule");
  });

  it("rejects an input belonging to another habit", () => {
    expect(() =>
      buildNewHabitRecord(
        createBuildParameters({
          input: createSaveInput({
            habitId: "another-habit",
          }),
        })
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("rejects a future record", () => {
    expect(() =>
      buildNewHabitRecord(
        createBuildParameters({
          input: createSaveInput({
            dateKey: "2026-12-05",
          }),
        })
      )
    ).toThrow(HabitRecordEligibilityError);
  });

  it("rejects an invalid timestamp", () => {
    expect(() =>
      buildNewHabitRecord(
        createBuildParameters({
          timestamp: "invalid-timestamp",
        })
      )
    ).toThrow();
  });

  it("does not mutate the supplied habit or revision", () => {
    const parameters = createBuildParameters();

    const original = JSON.stringify(parameters);

    buildNewHabitRecord(parameters);

    expect(JSON.stringify(parameters)).toBe(
      original
    );
  });
});

/* =========================================================
   Tracking value validation
========================================================= */

describe("habit record tracking values", () => {
  function buildWithValue(
    tracking: HabitConfiguration["tracking"],
    value: number
  ) {
    const history = createConfiguredHistory({
      tracking,
    });

    return buildNewHabitRecord(
      createBuildParameters({
        habit: history.habit,
        revisions: history.revisions,
        input: createSaveInput({ value }),
      })
    );
  }

  describe("boolean tracking", () => {
    it.each([0, 1])("accepts value %s", (value) => {
      expect(
        buildWithValue(
          { type: "boolean" },
          value
        ).value
      ).toBe(value);
    });

    it.each([
      -1,
      0.5,
      1.5,
      2,
      100,
    ])("rejects value %s", (value) => {
      expect(() =>
        buildWithValue(
          { type: "boolean" },
          value
        )
      ).toThrow();
    });
  });

  describe("quantity tracking", () => {
    const tracking = {
      type: "quantity",
      target: 10,
      unit: "pages",
    } as const;

    it.each([
      0,
      0.5,
      5,
      10,
      25,
      1000000,
    ])("accepts value %s", (value) => {
      expect(
        buildWithValue(tracking, value).value
      ).toBe(value);
    });

    it.each([
      -1,
      1000001,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ])("rejects value %s", (value) => {
      expect(() =>
        buildWithValue(tracking, value)
      ).toThrow();
    });
  });

  describe("duration tracking", () => {
    const tracking = {
      type: "duration",
      target: 30,
    } as const;

    it.each([
      0,
      0.5,
      15,
      30,
      60,
      1000000,
    ])("accepts value %s", (value) => {
      expect(
        buildWithValue(tracking, value).value
      ).toBe(value);
    });

    it.each([
      -1,
      1000001,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ])("rejects value %s", (value) => {
      expect(() =>
        buildWithValue(tracking, value)
      ).toThrow();
    });
  });

  describe("limit tracking", () => {
    const tracking = {
      type: "limit",
      target: 0,
      unit: "cigarettes",
    } as const;

    it.each([
      0,
      0.5,
      1,
      5,
      100,
    ])("accepts value %s", (value) => {
      expect(
        buildWithValue(tracking, value).value
      ).toBe(value);
    });

    it("preserves an explicit zero-value abstinence check-in", () => {
      const record = buildWithValue(tracking, 0);

      expect(record.value).toBe(0);

      expect(record.version).toBe(1);

      expect(record.id).toBe(
        `${TEST_HABIT_ID}_${TEST_START_DATE}`
      );
    });

    it("allows recording values above the configured limit", () => {
      expect(
        buildWithValue(tracking, 3).value
      ).toBe(3);
    });

    it.each([
      -1,
      1000001,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ])("rejects value %s", (value) => {
      expect(() =>
        buildWithValue(tracking, value)
      ).toThrow();
    });
  });
});

/* =========================================================
   Save planning: creation
========================================================= */

describe("planHabitRecordSave creation", () => {
  it("plans a new record", () => {
    const result = planHabitRecordSave(
      createPlanParameters()
    );

    expect(result.changed).toBe(true);
    expect(result.operation).toBe("create");
    expect(result.record.version).toBe(1);
    expect(result.revision.id).toBe(TEST_REVISION_ID);
  });

  it("returns the same record as the construction utility", () => {
    const parameters = createPlanParameters();

    expect(
      planHabitRecordSave(parameters).record
    ).toEqual(
      buildNewHabitRecord(parameters)
    );
  });

  it("sets both initial timestamps", () => {
    const result = planHabitRecordSave(
      createPlanParameters()
    );

    expect(result.record.createdAt).toBe(
      SAVE_TIMESTAMP
    );

    expect(result.record.updatedAt).toBe(
      SAVE_TIMESTAMP
    );
  });

  it("creates an explicit zero-value record", () => {
    const result = planHabitRecordSave(
      createPlanParameters({
        input: createSaveInput({
          value: 0,
        }),
      })
    );

    expect(result.operation).toBe("create");
    expect(result.record.value).toBe(0);
  });

  it("rejects creation when a record already exists", () => {
    expect(() =>
      planHabitRecordSave(
        createPlanParameters({
          existingRecord: createTestHabitRecord(),
        })
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("rejects a missing record when an existing version is expected", () => {
    expect(() =>
      planHabitRecordSave(
        createPlanParameters({
          expectedVersion: 1,
        })
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("rejects an input for another habit", () => {
    expect(() =>
      planHabitRecordSave(
        createPlanParameters({
          input: createSaveInput({
            habitId: "another-habit",
          }),
        })
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("rejects creation during a paused period", () => {
    const history = createTwoRevisionHistory({
      status: "paused",
    });

    expect(() =>
      planHabitRecordSave(
        createPlanParameters({
          habit: history.habit,
          revisions: history.revisions,
          input: createSaveInput({
            dateKey: TEST_TODAY,
          }),
        })
      )
    ).toThrow(HabitRecordEligibilityError);
  });

  it("allows historical creation for an archived habit", () => {
    const history = createTwoRevisionHistory({
      status: "archived",
    });

    const result = planHabitRecordSave(
      createPlanParameters({
        habit: history.habit,
        revisions: history.revisions,
      })
    );

    expect(result.operation).toBe("create");

    expect(result.revision.status).toBe("active");
  });
});

/* =========================================================
   Save planning: updates
========================================================= */

describe("planHabitRecordSave updates", () => {
  it("plans an update when the value changes", () => {
    const result = planHabitRecordSave(
      createUpdateParameters({
        input: createSaveInput({
          value: 0,
        }),
      })
    );

    expect(result.changed).toBe(true);
    expect(result.operation).toBe("update");
    expect(result.record.value).toBe(0);
    expect(result.record.version).toBe(2);
  });

  it("updates notes without changing the value", () => {
    const result = planHabitRecordSave(
      createUpdateParameters({
        input: createSaveInput({
          notes: "Updated notes",
        }),
      })
    );

    expect(result.operation).toBe("update");
    expect(result.record.notes).toBe("Updated notes");
    expect(result.record.value).toBe(1);
  });

  it("updates the record source", () => {
    const result = planHabitRecordSave(
      createUpdateParameters({
        input: createSaveInput({
          source: "schedule",
        }),
      })
    );

    expect(result.operation).toBe("update");
    expect(result.record.source).toBe("schedule");
  });

  it("clears existing notes", () => {
    const result = planHabitRecordSave(
      createUpdateParameters({
        existingRecord: createTestHabitRecord({
          notes: "Previous notes",
        }),
      })
    );

    expect(result.operation).toBe("update");
    expect(result.record.notes).toBe("");
  });

  it("increments a higher record version", () => {
    const result = planHabitRecordSave(
      createUpdateParameters({
        existingRecord: createTestHabitRecord({
          version: 8,
        }),
        expectedVersion: 8,
        input: createSaveInput({
          value: 0,
        }),
      })
    );

    expect(result.record.version).toBe(9);
  });

  it("preserves the original creation timestamp", () => {
    const result = planHabitRecordSave(
      createUpdateParameters({
        input: createSaveInput({
          value: 0,
        }),
      })
    );

    expect(result.record.createdAt).toBe(
      TEST_TIMESTAMP
    );
  });

  it("sets the new update timestamp", () => {
    const result = planHabitRecordSave(
      createUpdateParameters({
        input: createSaveInput({
          value: 0,
        }),
      })
    );

    expect(result.record.updatedAt).toBe(
      SAVE_TIMESTAMP
    );
  });

  const immutableFields = [
    "id",
    "userId",
    "habitId",
    "habitRevisionId",
    "dateKey",
    "timezone",
    "createdAt",
  ] as const;

  it.each(immutableFields)(
    "preserves immutable field %s",
    (field) => {
      const existingRecord = createTestHabitRecord();

      const result = planHabitRecordSave(
        createUpdateParameters({
          existingRecord,
          input: createSaveInput({
            value: 0,
            notes: "Updated",
            source: "schedule",
          }),
        })
      );

      expect(result.record[field]).toEqual(
        existingRecord[field]
      );
    }
  );

  it("rejects stale updates", () => {
    expect(() =>
      planHabitRecordSave(
        createUpdateParameters({
          existingRecord: createTestHabitRecord({
            version: 2,
          }),
          expectedVersion: 1,
        })
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("rejects a record belonging to another user", () => {
    expect(() =>
      planHabitRecordSave(
        createUpdateParameters({
          existingRecord: createTestHabitRecord({
            userId: "another-user",
          }),
        })
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("rejects a record for another date", () => {
    expect(() =>
      planHabitRecordSave(
        createUpdateParameters({
          existingRecord: createTestHabitRecord({
            dateKey: TEST_TODAY,
          }),
        })
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("rejects a record with a missing original revision", () => {
    expect(() =>
      planHabitRecordSave(
        createUpdateParameters({
          existingRecord: createTestHabitRecord({
            habitRevisionId: "missing-revision",
          }),
        })
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("rejects an invalid replacement value", () => {
    expect(() =>
      planHabitRecordSave(
        createUpdateParameters({
          input: createSaveInput({
            value: 2,
          }),
        })
      )
    ).toThrow();
  });

  it("rejects version overflow", () => {
    expect(() =>
      planHabitRecordSave(
        createUpdateParameters({
          existingRecord: createTestHabitRecord({
            version: Number.MAX_SAFE_INTEGER,
          }),
          expectedVersion: Number.MAX_SAFE_INTEGER,
          input: createSaveInput({
            value: 0,
          }),
        })
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("allows incrementing to the maximum safe version", () => {
    const version = Number.MAX_SAFE_INTEGER - 1;

    const result = planHabitRecordSave(
      createUpdateParameters({
        existingRecord: createTestHabitRecord({
          version,
        }),
        expectedVersion: version,
        input: createSaveInput({
          value: 0,
        }),
      })
    );

    expect(result.record.version).toBe(
      Number.MAX_SAFE_INTEGER
    );
  });

  it("rejects an invalid update timestamp", () => {
    expect(() =>
      planHabitRecordSave(
        createUpdateParameters({
          timestamp: "invalid-timestamp",
          input: createSaveInput({
            value: 0,
          }),
        })
      )
    ).toThrow();
  });

  it("does not mutate the existing record", () => {
    const existingRecord = createTestHabitRecord();

    const original = JSON.stringify(existingRecord);

    planHabitRecordSave(
      createUpdateParameters({
        existingRecord,
        input: createSaveInput({
          value: 0,
          notes: "Changed",
        }),
      })
    );

    expect(JSON.stringify(existingRecord)).toBe(
      original
    );
  });
});

/* =========================================================
   Save planning: unchanged records
========================================================= */

describe("planHabitRecordSave unchanged records", () => {
  it("returns an unchanged plan for identical data", () => {
    const result = planHabitRecordSave(
      createUpdateParameters()
    );

    expect(result.changed).toBe(false);
    expect(result.operation).toBe("unchanged");
  });

  it("preserves the existing record exactly", () => {
    const existingRecord = createTestHabitRecord();

    const result = planHabitRecordSave(
      createUpdateParameters({
        existingRecord,
      })
    );

    expect(result.record).toEqual(existingRecord);
  });

  it("does not increment the version", () => {
    const result = planHabitRecordSave(
      createUpdateParameters({
        existingRecord: createTestHabitRecord({
          version: 5,
        }),
        expectedVersion: 5,
      })
    );

    expect(result.record.version).toBe(5);
  });

  it("does not modify the update timestamp", () => {
    const result = planHabitRecordSave(
      createUpdateParameters()
    );

    expect(result.record.updatedAt).toBe(
      TEST_TIMESTAMP
    );
  });

  it("preserves an unchanged zero-value record", () => {
    const result = planHabitRecordSave(
      createUpdateParameters({
        existingRecord: createTestHabitRecord({
          value: 0,
        }),
        input: createSaveInput({
          value: 0,
        }),
      })
    );

    expect(result.operation).toBe("unchanged");
    expect(result.record.value).toBe(0);
  });

  it("allows unchanged records at the maximum version", () => {
    const result = planHabitRecordSave(
      createUpdateParameters({
        existingRecord: createTestHabitRecord({
          version: Number.MAX_SAFE_INTEGER,
        }),
        expectedVersion: Number.MAX_SAFE_INTEGER,
      })
    );

    expect(result.operation).toBe("unchanged");

    expect(result.record.version).toBe(
      Number.MAX_SAFE_INTEGER
    );
  });

  it("still checks optimistic concurrency", () => {
    expect(() =>
      planHabitRecordSave(
        createUpdateParameters({
          expectedVersion: 2,
        })
      )
    ).toThrow(HabitRecordConflictError);
  });

  it("still checks record ownership", () => {
    expect(() =>
      planHabitRecordSave(
        createUpdateParameters({
          existingRecord: createTestHabitRecord({
            userId: "another-user",
          }),
        })
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("still checks historical compatibility", () => {
    expect(() =>
      planHabitRecordSave(
        createUpdateParameters({
          existingRecord: createTestHabitRecord({
            habitRevisionId: "missing-revision",
          }),
        })
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("still checks date eligibility", () => {
    const history = createTwoRevisionHistory({
      status: "paused",
    });

    expect(() =>
      planHabitRecordSave(
        createUpdateParameters({
          habit: history.habit,
          revisions: history.revisions,
          existingRecord: createTestHabitRecord({
            dateKey: TEST_TODAY,
          }),
          input: createSaveInput({
            dateKey: TEST_TODAY,
          }),
        })
      )
    ).toThrow(HabitRecordEligibilityError);
  });
});

/* =========================================================
   Historical save behavior
========================================================= */

describe("historical habit record saves", () => {
  it("uses historical tracking rather than the latest saved target", () => {
    const history = createTwoRevisionHistory({
      tracking: {
        type: "quantity",
        target: 10,
        unit: "pages",
      },
    });

    const result = planHabitRecordSave(
      createPlanParameters({
        habit: history.habit,
        revisions: history.revisions,
        input: createSaveInput({
          value: 1,
        }),
      })
    );

    expect(result.revision.tracking).toEqual({
      type: "boolean",
    });
  });

  it("rejects a historical value invalid under its original tracking type", () => {
    const history = createTwoRevisionHistory({
      tracking: {
        type: "quantity",
        target: 10,
        unit: "pages",
      },
    });

    expect(() =>
      planHabitRecordSave(
        createPlanParameters({
          habit: history.habit,
          revisions: history.revisions,
          input: createSaveInput({
            value: 10,
          }),
        })
      )
    ).toThrow();
  });

  it("allows historical updates after a structural revision", () => {
    const history = createTwoRevisionHistory({
      tracking: {
        type: "duration",
        target: 30,
      },
    });

    const result = planHabitRecordSave(
      createUpdateParameters({
        habit: history.habit,
        revisions: history.revisions,
        input: createSaveInput({
          value: 0,
        }),
      })
    );

    expect(result.operation).toBe("update");

    expect(result.record.habitRevisionId).toBe(
      TEST_REVISION_ID
    );

    expect(result.revision.tracking.type).toBe(
      "boolean"
    );
  });

  it("allows an update following a presentation-only revision", () => {
    const history = createTwoRevisionHistory({
      name: "Updated Name",
      color: "purple",
    });

    const result = planHabitRecordSave(
      createUpdateParameters({
        habit: history.habit,
        revisions: history.revisions,
        existingRecord: createTestHabitRecord({
          dateKey: TEST_TODAY,
        }),
        input: createSaveInput({
          dateKey: TEST_TODAY,
          notes: "Updated notes",
        }),
      })
    );

    expect(result.operation).toBe("update");

    expect(result.revision.id).toBe(
      SECOND_REVISION_ID
    );

    expect(result.record.habitRevisionId).toBe(
      TEST_REVISION_ID
    );
  });

  it("preserves the original revision for an unchanged historical record", () => {
    const history = createTwoRevisionHistory({
      name: "Updated Name",
    });

    const result = planHabitRecordSave(
      createUpdateParameters({
        habit: history.habit,
        revisions: history.revisions,
        existingRecord: createTestHabitRecord({
          dateKey: TEST_TODAY,
        }),
        input: createSaveInput({
          dateKey: TEST_TODAY,
        }),
      })
    );

    expect(result.operation).toBe("unchanged");

    expect(result.record.habitRevisionId).toBe(
      TEST_REVISION_ID
    );
  });

  it("rejects an existing record incompatible with a structural revision", () => {
    const history = createTwoRevisionHistory({
      tracking: {
        type: "duration",
        target: 30,
      },
    });

    expect(() =>
      planHabitRecordSave(
        createUpdateParameters({
          habit: history.habit,
          revisions: history.revisions,
          existingRecord: createTestHabitRecord({
            dateKey: TEST_TODAY,
          }),
          input: createSaveInput({
            dateKey: TEST_TODAY,
            value: 30,
          }),
        })
      )
    ).toThrow(HabitRecordIntegrityError);
  });

  it("allows historical updates while the habit is currently paused", () => {
    const history = createTwoRevisionHistory({
      status: "paused",
    });

    const result = planHabitRecordSave(
      createUpdateParameters({
        habit: history.habit,
        revisions: history.revisions,
        input: createSaveInput({
          notes: "Historical notes",
        }),
      })
    );

    expect(result.operation).toBe("update");

    expect(result.revision.status).toBe("active");
  });

  it("allows historical updates while the habit is currently archived", () => {
    const history = createTwoRevisionHistory({
      status: "archived",
    });

    const result = planHabitRecordSave(
      createUpdateParameters({
        habit: history.habit,
        revisions: history.revisions,
        input: createSaveInput({
          notes: "Historical notes",
        }),
      })
    );

    expect(result.operation).toBe("update");
  });

  it("does not mutate historical revision snapshots", () => {
    const history = createTwoRevisionHistory({
      name: "Updated Name",
    });

    const original = JSON.stringify(history);

    planHabitRecordSave(
      createUpdateParameters({
        habit: history.habit,
        revisions: history.revisions,
        input: createSaveInput({
          notes: "Historical notes",
        }),
      })
    );

    expect(JSON.stringify(history)).toBe(original);
  });
});

/* =========================================================
   Weekly habit records
========================================================= */

describe("weekly habit record saves", () => {
  it("creates a boolean check-in for a weekly frequency habit", () => {
    const history = createConfiguredHistory({
      recurrence: {
        type: "weekly-frequency",
        targetDays: 3,
        weekStartsOn: "monday",
      },
    });

    const result = planHabitRecordSave(
      createPlanParameters({
        habit: history.habit,
        revisions: history.revisions,
      })
    );

    expect(result.operation).toBe("create");
    expect(result.record.value).toBe(1);
  });

  it("creates a partial contribution to a weekly duration target", () => {
    const history = createConfiguredHistory({
      tracking: {
        type: "duration",
        target: 150,
      },
      recurrence: {
        type: "weekly-total",
        weekStartsOn: "monday",
      },
    });

    const result = planHabitRecordSave(
      createPlanParameters({
        habit: history.habit,
        revisions: history.revisions,
        input: createSaveInput({
          value: 30,
        }),
      })
    );

    expect(result.record.value).toBe(30);
  });

  it("allows a contribution exceeding the weekly target", () => {
    const history = createConfiguredHistory({
      tracking: {
        type: "quantity",
        target: 50,
        unit: "pages",
      },
      recurrence: {
        type: "weekly-total",
        weekStartsOn: "monday",
      },
    });

    const result = planHabitRecordSave(
      createPlanParameters({
        habit: history.habit,
        revisions: history.revisions,
        input: createSaveInput({
          value: 75,
        }),
      })
    );

    expect(result.record.value).toBe(75);
  });

  it("preserves zero-value weekly limit check-ins", () => {
    const history = createConfiguredHistory({
      tracking: {
        type: "limit",
        target: 0,
        unit: "cigarettes",
      },
      recurrence: {
        type: "weekly-total",
        weekStartsOn: "monday",
      },
    });

    const result = planHabitRecordSave(
      createPlanParameters({
        habit: history.habit,
        revisions: history.revisions,
        input: createSaveInput({
          value: 0,
        }),
      })
    );

    expect(result.operation).toBe("create");
    expect(result.record.value).toBe(0);
  });

  it("stores separate records for different days of the same week", () => {
    const history = createConfiguredHistory({
      recurrence: {
        type: "weekly-frequency",
        targetDays: 3,
        weekStartsOn: "monday",
      },
    });

    const first = planHabitRecordSave(
      createPlanParameters({
        habit: history.habit,
        revisions: history.revisions,
      })
    );

    const second = planHabitRecordSave(
      createPlanParameters({
        habit: history.habit,
        revisions: history.revisions,
        input: createSaveInput({
          dateKey: "2026-12-01",
        }),
      })
    );

    expect(first.record.id).not.toBe(
      second.record.id
    );
  });
});

/* =========================================================
   Error contracts
========================================================= */

describe("habit record error contracts", () => {
  it("provides eligibility error metadata", () => {
    const error = new HabitRecordEligibilityError(
      TEST_TODAY,
      "paused"
    );

    expect(error.name).toBe(
      "HabitRecordEligibilityError"
    );

    expect(error.dateKey).toBe(TEST_TODAY);
    expect(error.reason).toBe("paused");
    expect(error.message).toContain(TEST_TODAY);
    expect(error.message).toContain("paused");
    expect(error).toBeInstanceOf(Error);
  });

  it("provides integrity error metadata", () => {
    const error = new HabitRecordIntegrityError(
      "Invalid record"
    );

    expect(error.name).toBe(
      "HabitRecordIntegrityError"
    );

    expect(error.message).toBe("Invalid record");
    expect(error).toBeInstanceOf(Error);
  });

  it("provides a default conflict message", () => {
    const error = new HabitRecordConflictError();

    expect(error.name).toBe(
      "HabitRecordConflictError"
    );

    expect(error.message).toContain("Refresh");
    expect(error).toBeInstanceOf(Error);
  });

  it("supports custom conflict messages", () => {
    const error = new HabitRecordConflictError(
      "Record already exists"
    );

    expect(error.message).toBe(
      "Record already exists"
    );
  });
});