import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalProgressReplayRecord,
} from "@/types/goalProgress";

import {
  createMeasurementRevision,
} from "../testing/revisionIntegrityFixtures";

import {
  validateGoalAssessmentHistoryCompleteness,
  type GoalAssessmentHistoryExpectation,
} from "./goalAssessmentHistoryCompleteness";

/* =========================================================
   Test fixtures
   ========================================================= */

function createRevision(
  revision: number,
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createMeasurementRevision({
    id: `measurement-${revision}`,
    userId: "user-1",
    goalId: "goal-1",
    revision,
    previousRevision:
      revision === 1 ? null : revision - 1,
    ...overrides,
  });
}

function createRecord(
  sequence: number,
  overrides: Partial<GoalProgressReplayRecord> = {},
): GoalProgressReplayRecord {
  return {
    id: `record-${sequence}`,
    sequence,
    measurementRevision: 1,
    effectiveDateKey: "2026-12-08",
    operation: {
      type: "record_observation",
      value: 6500,
      assessmentSlotKey: "2026-12-08",
    },
    status: "effective",
    ...overrides,
  };
}

function createExpectation(
  overrides:
    Partial<GoalAssessmentHistoryExpectation> = {},
): GoalAssessmentHistoryExpectation {
  return {
    userId: "user-1",
    goalId: "goal-1",
    measurementRevision: 1,
    progressRecordCount: 0,
    ...overrides,
  };
}

/* =========================================================
   Complete historical collections
   ========================================================= */

describe("validateGoalAssessmentHistoryCompleteness", () => {
  it("accepts complete history with no progress records", () => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation(),
        [createRevision(1)],
        [],
      ),
    ).toEqual({
      status: "success",
    });
  });

  it("accepts complete revision and progress collections", () => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({
          measurementRevision: 3,
          progressRecordCount: 2,
        }),
        [
          createRevision(1),
          createRevision(2),
          createRevision(3),
        ],
        [
          createRecord(1),
          createRecord(2),
        ],
      ),
    ).toEqual({
      status: "success",
    });
  });

  it("accepts unsorted revision input", () => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({
          measurementRevision: 3,
        }),
        [
          createRevision(3),
          createRevision(1),
          createRevision(2),
        ],
        [],
      ),
    ).toEqual({
      status: "success",
    });
  });

  it("includes voided records in completeness counts", () => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({
          progressRecordCount: 2,
        }),
        [createRevision(1)],
        [
          createRecord(1),
          createRecord(2, {
            status: "voided",
          }),
        ],
      ),
    ).toEqual({
      status: "success",
    });
  });

  it("includes non-observation records in completeness counts", () => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({
          progressRecordCount: 1,
        }),
        [createRevision(1)],
        [
          createRecord(1, {
            operation: {
              type: "set_value",
              value: 100,
            },
          }),
        ],
      ),
    ).toEqual({
      status: "success",
    });
  });

  /* ---------------------------------------------------------
     Missing and unexpected revisions
     --------------------------------------------------------- */

  it.each([
    {
      name: "initial revision",
      revisions: [2, 3],
    },
    {
      name: "intermediate revision",
      revisions: [1, 3],
    },
    {
      name: "trailing revision",
      revisions: [1, 2],
    },
    {
      name: "entire revision collection",
      revisions: [],
    },
  ])("rejects missing $name", ({ revisions }) => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({
          measurementRevision: 3,
        }),
        revisions.map((revision) =>
          createRevision(revision),
        ),
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "incomplete_revision_history",
    });
  });

  it("rejects unexpected additional revisions", () => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation(),
        [
          createRevision(1),
          createRevision(2),
        ],
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "unexpected_revision_history",
    });
  });

  it("rejects duplicates masking missing revisions", () => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({
          measurementRevision: 3,
        }),
        [
          createRevision(1),
          createRevision(2),
          createRevision(2),
        ],
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });

  it("rejects out-of-range revision numbers", () => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({
          measurementRevision: 2,
        }),
        [
          createRevision(1),
          createRevision(3),
        ],
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });

  it("rejects broken predecessor references", () => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({
          measurementRevision: 2,
        }),
        [
          createRevision(1),
          createRevision(2, {
            previousRevision: null,
          }),
        ],
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });

  /* ---------------------------------------------------------
     Ownership and identity
     --------------------------------------------------------- */

  it("rejects revisions belonging to another user", () => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation(),
        [
          createRevision(1, {
            userId: "another-user",
          }),
        ],
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });

  it("rejects revisions belonging to another goal", () => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation(),
        [
          createRevision(1, {
            goalId: "another-goal",
          }),
        ],
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });

  /* ---------------------------------------------------------
     Progress record completeness
     --------------------------------------------------------- */

  it("rejects partially retrieved progress history", () => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({
          progressRecordCount: 3,
        }),
        [createRevision(1)],
        [
          createRecord(1),
          createRecord(2),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "incomplete_progress_history",
    });
  });

  it("rejects an empty incomplete progress collection", () => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({
          progressRecordCount: 1,
        }),
        [createRevision(1)],
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "incomplete_progress_history",
    });
  });

  it("rejects unexpected additional progress records", () => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation(),
        [createRevision(1)],
        [createRecord(1)],
      ),
    ).toEqual({
      status: "error",
      errorCode: "unexpected_progress_history",
    });
  });

  /* ---------------------------------------------------------
     Invalid authoritative expectations
     --------------------------------------------------------- */

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid expected revision %s", (value) => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({
          measurementRevision: value,
        }),
        [],
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_history_expectation",
    });
  });

  it.each([
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid expected record count %s", (value) => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({
          progressRecordCount: value,
        }),
        [createRevision(1)],
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_history_expectation",
    });
  });

  it.each([
    "",
    " ",
  ])("rejects invalid user identity %j", (userId) => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({ userId }),
        [createRevision(1)],
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_history_expectation",
    });
  });

  it.each([
    "",
    " ",
  ])("rejects invalid goal identity %j", (goalId) => {
    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({ goalId }),
        [createRevision(1)],
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_history_expectation",
    });
  });

  /* ---------------------------------------------------------
     Immutability and large collections
     --------------------------------------------------------- */

  it("does not mutate frozen inputs", () => {
    const expectation = Object.freeze(
      createExpectation({
        measurementRevision: 2,
        progressRecordCount: 1,
      }),
    );

    const revisions = Object.freeze([
      Object.freeze(createRevision(2)),
      Object.freeze(createRevision(1)),
    ]);

    const records = Object.freeze([
      Object.freeze(createRecord(1)),
    ]);

    const original = JSON.stringify({
      expectation,
      revisions,
      records,
    });

    expect(
      validateGoalAssessmentHistoryCompleteness(
        expectation,
        revisions,
        records,
      ),
    ).toEqual({
      status: "success",
    });

    expect(
      JSON.stringify({
        expectation,
        revisions,
        records,
      }),
    ).toBe(original);
  });

  it("supports large historical collections", () => {
    const revisionCount = 10000;
    const recordCount = 50000;

    const revisions = Array.from(
      { length: revisionCount },
      (_, index) => createRevision(index + 1),
    );

    const records = Array.from(
      { length: recordCount },
      (_, index) => createRecord(index + 1),
    );

    expect(
      validateGoalAssessmentHistoryCompleteness(
        createExpectation({
          measurementRevision: revisionCount,
          progressRecordCount: recordCount,
        }),
        revisions,
        records,
      ),
    ).toEqual({
      status: "success",
    });
  });
});