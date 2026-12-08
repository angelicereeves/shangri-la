import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  DateKey,
} from "@/types/common";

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
  aggregateGoalObservations,
} from "./goalObservationAggregation";

import type {
  GoalAssessmentHistoryExpectation,
} from "./goalAssessmentHistoryCompleteness";

import type {
  GoalMaintainRangeConfiguration,
} from "./goalAssessmentPeriods";

import {
  getGoalAssessmentSlotKey,
  shiftGoalAssessmentSlot,
  type GoalAssessmentPeriod,
  type GoalAssessmentFrequency,
} from "./goalAssessmentSlots";

/* =========================================================
   Test fixtures
   ========================================================= */

function createConfiguration(
  overrides: Partial<GoalMaintainRangeConfiguration> = {},
): GoalMaintainRangeConfiguration {
  return {
    type: "numerical",
    mode: "maintain_range",
    unit: "kg",
    decimalPlaces: 2,
    minimum: 6000,
    maximum: 7000,
    assessmentFrequency: "daily",
    ...overrides,
  };
}

function createRevision(
  revision = 1,
  effectiveDateKey: DateKey = "2026-12-01",
  configuration:
    GoalMeasurementRevision["configuration"] =
      createConfiguration(),
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createMeasurementRevision({
    id: `measurement-${revision}`,
    operationId: `measurement-operation-${revision}`,
    userId: "user-1",
    goalId: "goal-1",
    revision,
    previousRevision:
      revision === 1 ? null : revision - 1,
    effectiveDateKey,
    configuration,
    ...overrides,
  });
}

function createRecord(
  sequence = 1,
  effectiveDateKey: DateKey = "2026-12-08",
  value = 6500,
  measurementRevision = 1,
  frequency: GoalAssessmentFrequency = "daily",
  overrides: Partial<GoalProgressReplayRecord> = {},
): GoalProgressReplayRecord {
  return {
    id: `record-${sequence}`,
    sequence,
    measurementRevision,
    effectiveDateKey,
    operation: {
      type: "record_observation",
      value,
      assessmentSlotKey:
        getGoalAssessmentSlotKey(
          effectiveDateKey,
          frequency,
        ),
    },
    status: "effective",
    ...overrides,
  };
}

function createPeriod(
  startDateKey: DateKey = "2026-12-01",
  endDateKey: DateKey = "2026-12-31",
  asOfDateKey: DateKey = endDateKey,
): GoalAssessmentPeriod {
  return {
    startDateKey,
    endDateKey,
    asOfDateKey,
  };
}

function createExpectation(
  measurementRevision = 1,
  progressRecordCount = 0,
  overrides:
    Partial<GoalAssessmentHistoryExpectation> = {},
): GoalAssessmentHistoryExpectation {
  return {
    userId: "user-1",
    goalId: "goal-1",
    measurementRevision,
    progressRecordCount,
    ...overrides,
  };
}

function aggregateSuccessfully(
  period: Readonly<GoalAssessmentPeriod>,
  revisions:
    readonly Readonly<GoalMeasurementRevision>[],
  records:
    readonly Readonly<GoalProgressReplayRecord>[],
  expectation:
    Readonly<GoalAssessmentHistoryExpectation>,
) {
  const result = aggregateGoalObservations(
    period,
    revisions,
    records,
    expectation,
  );

  expect(result.status).toBe("success");

  if (result.status !== "success") {
    throw new Error(result.errorCode);
  }

  return result;
}

/* =========================================================
   Observation classification and aggregate counts
   ========================================================= */

describe("goal observation aggregation", () => {
  it("counts expected observations without recorded progress", () => {
    const result = aggregateSuccessfully(
      createPeriod(),
      [createRevision()],
      [],
      createExpectation(),
    );

    expect(result.counts).toEqual({
      expectedObservationCount: 31,
      validObservationCount: 0,
      missingObservationCount: 31,
      withinRangeCount: 0,
      belowRangeCount: 0,
      aboveRangeCount: 0,
    });
  });

  it("classifies observations and calculates missing counts", () => {
    const result = aggregateSuccessfully(
      createPeriod(
        "2026-12-01",
        "2026-12-10",
      ),
      [createRevision()],
      [
        createRecord(1, "2026-12-01", 6500),
        createRecord(2, "2026-12-02", 6000),
        createRecord(3, "2026-12-03", 7000),
        createRecord(4, "2026-12-04", 5999),
        createRecord(5, "2026-12-05", 7001),
      ],
      createExpectation(1, 5),
    );

    expect(result.counts).toEqual({
      expectedObservationCount: 10,
      validObservationCount: 5,
      missingObservationCount: 5,
      withinRangeCount: 3,
      belowRangeCount: 1,
      aboveRangeCount: 1,
    });

    expect(
      result.observations.map(
        (observation) => observation.classification,
      ),
    ).toEqual([
      "within_range",
      "within_range",
      "within_range",
      "below_range",
      "above_range",
    ]);
  });

  it.each([
    { value: 5999, classification: "below_range" },
    { value: 6000, classification: "within_range" },
    { value: 6500, classification: "within_range" },
    { value: 7000, classification: "within_range" },
    { value: 7001, classification: "above_range" },
  ])(
    "classifies $value as $classification",
    ({ value, classification }) => {
      const result = aggregateSuccessfully(
        createPeriod(),
        [createRevision()],
        [createRecord(1, "2026-12-08", value)],
        createExpectation(1, 1),
      );

      expect(
        result.observations[0].classification,
      ).toBe(classification);
    },
  );

  it("supports zero-width measurement ranges", () => {
    const result = aggregateSuccessfully(
      createPeriod(),
      [
        createRevision(
          1,
          "2026-12-01",
          createConfiguration({
            minimum: 0,
            maximum: 0,
          }),
        ),
      ],
      [
        createRecord(1, "2026-12-01", -1),
        createRecord(2, "2026-12-02", 0),
        createRecord(3, "2026-12-03", 1),
      ],
      createExpectation(1, 3),
    );

    expect(result.counts.withinRangeCount).toBe(1);
    expect(result.counts.belowRangeCount).toBe(1);
    expect(result.counts.aboveRangeCount).toBe(1);
  });

  it("supports negative measurement ranges", () => {
    const result = aggregateSuccessfully(
      createPeriod(),
      [
        createRevision(
          1,
          "2026-12-01",
          createConfiguration({
            minimum: -100,
            maximum: -50,
          }),
        ),
      ],
      [
        createRecord(1, "2026-12-01", -101),
        createRecord(2, "2026-12-02", -75),
        createRecord(3, "2026-12-03", -49),
      ],
      createExpectation(1, 3),
    );

    expect(result.counts.withinRangeCount).toBe(1);
    expect(result.counts.belowRangeCount).toBe(1);
    expect(result.counts.aboveRangeCount).toBe(1);
  });

  it("supports extreme scaled measurement values", () => {
    const result = aggregateSuccessfully(
      createPeriod(),
      [
        createRevision(
          1,
          "2026-12-01",
          createConfiguration({
            minimum: -1_000_000_000_000,
            maximum: 1_000_000_000_000,
          }),
        ),
      ],
      [
        createRecord(
          1,
          "2026-12-01",
          -1_000_000_000_000,
        ),
        createRecord(
          2,
          "2026-12-02",
          1_000_000_000_000,
        ),
      ],
      createExpectation(1, 2),
    );

    expect(result.counts.withinRangeCount).toBe(2);
  });
});

/* =========================================================
   Assessment frequencies and calendar boundaries
   ========================================================= */

describe("assessment frequency aggregation", () => {
  it.each([
    { frequency: "daily" as const, expected: 31 },
    { frequency: "weekly" as const, expected: 5 },
    { frequency: "monthly" as const, expected: 1 },
  ])(
    "counts December $frequency assessment slots",
    ({ frequency, expected }) => {
      const result = aggregateSuccessfully(
        createPeriod(),
        [
          createRevision(
            1,
            "2026-12-01",
            createConfiguration({
              assessmentFrequency: frequency,
            }),
          ),
        ],
        [],
        createExpectation(),
      );

      expect(
        result.counts.expectedObservationCount,
      ).toBe(expected);
    },
  );

  it("counts partial weekly assessment periods", () => {
    const result = aggregateSuccessfully(
      createPeriod(
        "2026-12-02",
        "2026-12-04",
      ),
      [
        createRevision(
          1,
          "2026-12-02",
          createConfiguration({
            assessmentFrequency: "weekly",
          }),
        ),
      ],
      [
        createRecord(
          1,
          "2026-12-03",
          6500,
          1,
          "weekly",
        ),
      ],
      createExpectation(1, 1),
    );

    expect(result.counts.expectedObservationCount).toBe(1);
    expect(result.counts.validObservationCount).toBe(1);
    expect(result.counts.missingObservationCount).toBe(0);
  });

  it("counts partial monthly assessment periods", () => {
    const result = aggregateSuccessfully(
      createPeriod(
        "2026-12-15",
        "2026-12-20",
      ),
      [
        createRevision(
          1,
          "2026-12-15",
          createConfiguration({
            assessmentFrequency: "monthly",
          }),
        ),
      ],
      [
        createRecord(
          1,
          "2026-12-18",
          6500,
          1,
          "monthly",
        ),
      ],
      createExpectation(1, 1),
    );

    expect(result.counts.expectedObservationCount).toBe(1);
    expect(result.counts.validObservationCount).toBe(1);
  });

  it("excludes future assessment dates", () => {
    const result = aggregateSuccessfully(
      createPeriod(
        "2026-12-01",
        "2026-12-31",
        "2026-12-08",
      ),
      [createRevision()],
      [
        createRecord(1, "2026-12-08"),
        createRecord(2, "2026-12-09"),
      ],
      createExpectation(1, 2),
    );

    expect(result.counts.expectedObservationCount).toBe(8);
    expect(result.counts.validObservationCount).toBe(1);
    expect(result.excludedRecordCount).toBe(1);
  });

  it("returns zero expected slots for a wholly future period", () => {
    const result = aggregateSuccessfully(
      createPeriod(
        "2026-12-15",
        "2026-12-31",
        "2026-12-08",
      ),
      [createRevision()],
      [],
      createExpectation(),
    );

    expect(result.counts.expectedObservationCount).toBe(0);
    expect(result.counts.validObservationCount).toBe(0);
    expect(result.counts.missingObservationCount).toBe(0);
  });

  it("does not expect observations before measurement creation", () => {
    const result = aggregateSuccessfully(
      createPeriod(),
      [
        createRevision(
          1,
          "2026-12-15",
        ),
      ],
      [],
      createExpectation(),
    );

    expect(result.counts.expectedObservationCount).toBe(17);
  });
});

/* =========================================================
   Historical configuration interpretation
   ========================================================= */

describe("historical observation aggregation", () => {
  it("classifies observations using their original thresholds", () => {
    const result = aggregateSuccessfully(
      createPeriod(),
      [
        createRevision(),
        createRevision(
          2,
          "2026-12-15",
          createConfiguration({
            minimum: 7000,
            maximum: 8000,
          }),
        ),
      ],
      [
        createRecord(1, "2026-12-10", 6500, 1),
        createRecord(2, "2026-12-20", 6500, 2),
      ],
      createExpectation(2, 2),
    );

    expect(result.counts.expectedObservationCount).toBe(31);
    expect(result.counts.withinRangeCount).toBe(1);
    expect(result.counts.belowRangeCount).toBe(1);
  });

  it("preserves historical units and precision", () => {
    const result = aggregateSuccessfully(
      createPeriod(),
      [
        createRevision(),
        createRevision(
          2,
          "2026-12-15",
          createConfiguration({
            unit: "g",
            decimalPlaces: 0,
            minimum: 60000,
            maximum: 70000,
          }),
        ),
      ],
      [
        createRecord(1, "2026-12-10", 6500, 1),
        createRecord(2, "2026-12-20", 65000, 2),
      ],
      createExpectation(2, 2),
    );

    expect(result.counts.withinRangeCount).toBe(2);

    expect(
      result.observations.map(
        (observation) => [
          observation.configuration.unit,
          observation.configuration.decimalPlaces,
        ],
      ),
    ).toEqual([
      ["kg", 2],
      ["g", 0],
    ]);
  });

  it("deduplicates expected slots across same-frequency revisions", () => {
    const configuration = createConfiguration({
      assessmentFrequency: "weekly",
    });

    const result = aggregateSuccessfully(
      createPeriod(),
      [
        createRevision(
          1,
          "2026-12-01",
          configuration,
        ),
        createRevision(
          2,
          "2026-12-03",
          configuration,
        ),
      ],
      [],
      createExpectation(2),
    );

    expect(result.counts.expectedObservationCount).toBe(5);
  });

  it("supports multiple frequencies on a transition date", () => {
    const result = aggregateSuccessfully(
      createPeriod(
        "2026-12-08",
        "2026-12-08",
      ),
      [
        createRevision(),
        createRevision(
          2,
          "2026-12-08",
          createConfiguration({
            assessmentFrequency: "weekly",
          }),
        ),
        createRevision(
          3,
          "2026-12-08",
          createConfiguration({
            assessmentFrequency: "monthly",
          }),
        ),
      ],
      [
        createRecord(1, "2026-12-08", 6500, 1),
        createRecord(
          2,
          "2026-12-08",
          6500,
          2,
          "weekly",
        ),
        createRecord(
          3,
          "2026-12-08",
          6500,
          3,
          "monthly",
        ),
      ],
      createExpectation(3, 3),
    );

    expect(result.counts.expectedObservationCount).toBe(3);
    expect(result.counts.validObservationCount).toBe(3);
    expect(result.counts.missingObservationCount).toBe(0);
  });

  it("preserves expected slots when transition observations are absent", () => {
    const result = aggregateSuccessfully(
      createPeriod(
        "2026-12-08",
        "2026-12-08",
      ),
      [
        createRevision(),
        createRevision(
          2,
          "2026-12-08",
          createConfiguration({
            assessmentFrequency: "weekly",
          }),
        ),
        createRevision(
          3,
          "2026-12-08",
          createConfiguration({
            assessmentFrequency: "monthly",
          }),
        ),
      ],
      [],
      createExpectation(3),
    );

    expect(result.counts.expectedObservationCount).toBe(3);
    expect(result.counts.missingObservationCount).toBe(3);
  });

  it("excludes inactive measurement intervals", () => {
    const result = aggregateSuccessfully(
      createPeriod(),
      [
        createRevision(),
        createRevision(
          2,
          "2026-12-10",
          { type: "completion" },
        ),
        createRevision(
          3,
          "2026-12-20",
        ),
      ],
      [],
      createExpectation(3),
    );

    // December 1–10 and December 20–31.
    expect(result.counts.expectedObservationCount).toBe(22);
  });

  it("rejects observations after their revision was superseded", () => {
    expect(
      aggregateGoalObservations(
        createPeriod(),
        [
          createRevision(),
          createRevision(
            2,
            "2026-12-15",
          ),
        ],
        [
          createRecord(1, "2026-12-16", 6500, 1),
        ],
        createExpectation(2, 1),
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_observation_date",
      recordId: "record-1",
    });
  });
});

/* =========================================================
   Record lifecycle and duplicate protection
   ========================================================= */

describe("observation record lifecycle", () => {
  it("excludes voided observations without reducing expectations", () => {
    const result = aggregateSuccessfully(
      createPeriod(),
      [createRevision()],
      [
        createRecord(
          1,
          "2026-12-08",
          6500,
          1,
          "daily",
          { status: "voided" },
        ),
      ],
      createExpectation(1, 1),
    );

    expect(result.counts.expectedObservationCount).toBe(31);
    expect(result.counts.validObservationCount).toBe(0);
    expect(result.counts.missingObservationCount).toBe(31);
    expect(result.excludedRecordCount).toBe(1);
  });

  it("accepts an effective observation alongside a voided slot record", () => {
    const result = aggregateSuccessfully(
      createPeriod(),
      [createRevision()],
      [
        createRecord(
          1,
          "2026-12-08",
          6500,
          1,
          "daily",
          { status: "voided" },
        ),
        createRecord(2, "2026-12-08", 6600),
      ],
      createExpectation(1, 2),
    );

    expect(result.counts.validObservationCount).toBe(1);
    expect(result.excludedRecordCount).toBe(1);
  });

  it("excludes non-observation progress operations", () => {
    const result = aggregateSuccessfully(
      createPeriod(),
      [createRevision()],
      [
        createRecord(
          1,
          "2026-12-08",
          6500,
          1,
          "daily",
          {
            operation: {
              type: "set_value",
              value: 6500,
            },
          },
        ),
      ],
      createExpectation(1, 1),
    );

    expect(result.counts.validObservationCount).toBe(0);
    expect(result.excludedRecordCount).toBe(1);
  });

  it("rejects duplicate effective daily slots", () => {
    expect(
      aggregateGoalObservations(
        createPeriod(),
        [createRevision()],
        [
          createRecord(1, "2026-12-08"),
          createRecord(2, "2026-12-08"),
        ],
        createExpectation(1, 2),
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_assessment_slot",
      recordId: "record-2",
    });
  });

  it("rejects duplicate weekly slots across different dates", () => {
    expect(
      aggregateGoalObservations(
        createPeriod(),
        [
          createRevision(
            1,
            "2026-12-01",
            createConfiguration({
              assessmentFrequency: "weekly",
            }),
          ),
        ],
        [
          createRecord(
            1,
            "2026-12-07",
            6500,
            1,
            "weekly",
          ),
          createRecord(
            2,
            "2026-12-09",
            6500,
            1,
            "weekly",
          ),
        ],
        createExpectation(1, 2),
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_assessment_slot",
      recordId: "record-2",
    });
  });

  it("rejects duplicate monthly slots across revisions", () => {
    const configuration = createConfiguration({
      assessmentFrequency: "monthly",
    });

    expect(
      aggregateGoalObservations(
        createPeriod(),
        [
          createRevision(
            1,
            "2026-12-01",
            configuration,
          ),
          createRevision(
            2,
            "2026-12-15",
            configuration,
          ),
        ],
        [
          createRecord(
            1,
            "2026-12-08",
            6500,
            1,
            "monthly",
          ),
          createRecord(
            2,
            "2026-12-20",
            6500,
            2,
            "monthly",
          ),
        ],
        createExpectation(2, 2),
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_assessment_slot",
      recordId: "record-2",
    });
  });
});

/* =========================================================
   Authoritative history integration
   ========================================================= */

describe("aggregation history completeness", () => {
  it("rejects missing trailing measurement revisions", () => {
    expect(
      aggregateGoalObservations(
        createPeriod(),
        [createRevision()],
        [],
        createExpectation(2),
      ),
    ).toEqual({
      status: "error",
      errorCode: "incomplete_revision_history",
    });
  });

  it("rejects incomplete progress collections", () => {
    expect(
      aggregateGoalObservations(
        createPeriod(),
        [createRevision()],
        [createRecord()],
        createExpectation(1, 2),
      ),
    ).toEqual({
      status: "error",
      errorCode: "incomplete_progress_history",
    });
  });

  it("rejects unexpected additional records", () => {
    expect(
      aggregateGoalObservations(
        createPeriod(),
        [createRevision()],
        [createRecord()],
        createExpectation(),
      ),
    ).toEqual({
      status: "error",
      errorCode: "unexpected_progress_history",
    });
  });

  it("rejects incomplete history for future assessment periods", () => {
    expect(
      aggregateGoalObservations(
        createPeriod(
          "2026-12-15",
          "2026-12-31",
          "2026-12-08",
        ),
        [createRevision()],
        [],
        createExpectation(2),
      ),
    ).toEqual({
      status: "error",
      errorCode: "incomplete_revision_history",
    });
  });

  it("rejects revisions belonging to another goal", () => {
    expect(
      aggregateGoalObservations(
        createPeriod(),
        [
          createRevision(
            1,
            "2026-12-01",
            createConfiguration(),
            { goalId: "another-goal" },
          ),
        ],
        [],
        createExpectation(),
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });
});

/* =========================================================
   Determinism, immutability and performance
   ========================================================= */

describe("aggregation reliability", () => {
  it("produces deterministic results for unsorted inputs", () => {
    const revisions = [
      createRevision(),
      createRevision(2, "2026-12-15"),
    ];

    const records = [
      createRecord(1, "2026-12-08", 6500, 1),
      createRecord(2, "2026-12-20", 7500, 2),
    ];

    const expectation = createExpectation(2, 2);

    expect(
      aggregateSuccessfully(
        createPeriod(),
        revisions,
        records,
        expectation,
      ),
    ).toEqual(
      aggregateSuccessfully(
        createPeriod(),
        [...revisions].reverse(),
        [...records].reverse(),
        expectation,
      ),
    );
  });

  it("does not mutate frozen calculation inputs", () => {
    const configuration = Object.freeze(
      createConfiguration(),
    );

    const revisions = Object.freeze([
      Object.freeze(
        createRevision(
          1,
          "2026-12-01",
          configuration,
        ),
      ),
    ]);

    const record = createRecord();

    Object.freeze(record.operation);

    const records = Object.freeze([
      Object.freeze(record),
    ]);

    const period = Object.freeze(createPeriod());

    const expectation = Object.freeze(
      createExpectation(1, 1),
    );

    const original = JSON.stringify({
      revisions,
      records,
      period,
      expectation,
    });

    aggregateSuccessfully(
      period,
      revisions,
      records,
      expectation,
    );

    expect(
      JSON.stringify({
        revisions,
        records,
        period,
        expectation,
      }),
    ).toBe(original);
  });

  it("returns independent observation configurations", () => {
    const revisions = [createRevision()];
    const records = [createRecord()];

    const first = aggregateSuccessfully(
      createPeriod(),
      revisions,
      records,
      createExpectation(1, 1),
    );

    const second = aggregateSuccessfully(
      createPeriod(),
      revisions,
      records,
      createExpectation(1, 1),
    );

    expect(first.observations).not.toBe(second.observations);

    expect(
      first.observations[0].configuration,
    ).not.toBe(
      second.observations[0].configuration,
    );

    expect(
      first.observations[0].configuration,
    ).not.toBe(
      revisions[0].configuration,
    );

    expect(first.expectedIntervals).not.toBe(
      second.expectedIntervals,
    );

    expect(first.expectedIntervals[0]).not.toBe(
      second.expectedIntervals[0],
    );
  });

  it("aggregates the entire supported calendar without enumeration", () => {
    const result = aggregateSuccessfully(
      createPeriod(
        "0001-01-01",
        "9999-12-31",
      ),
      [
        createRevision(
          1,
          "0001-01-01",
        ),
      ],
      [],
      createExpectation(),
    );

    expect(
      result.counts.expectedObservationCount,
    ).toBe(3_652_059);

    expect(
      result.counts.missingObservationCount,
    ).toBe(3_652_059);

    expect(result.expectedIntervals).toHaveLength(1);
  });

  it("aggregates 10000 observations across 1000 revisions", () => {
    const startDateKey = "2000-01-01";

    const revisions = Array.from(
      { length: 1000 },
      (_, index) =>
        createRevision(
          index + 1,
          shiftGoalAssessmentSlot(
            startDateKey,
            "daily",
            index * 10,
          ),
        ),
    );

    const records = Array.from(
      { length: 10000 },
      (_, index) =>
        createRecord(
          index + 1,
          shiftGoalAssessmentSlot(
            startDateKey,
            "daily",
            index,
          ),
          index % 2 === 0 ? 6500 : 7500,
          Math.floor(index / 10) + 1,
        ),
    );

    const endDateKey = shiftGoalAssessmentSlot(
      startDateKey,
      "daily",
      9999,
    );

    const result = aggregateSuccessfully(
      createPeriod(startDateKey, endDateKey),
      revisions,
      records,
      createExpectation(1000, 10000),
    );

    expect(result.counts).toEqual({
      expectedObservationCount: 10000,
      validObservationCount: 10000,
      missingObservationCount: 0,
      withinRangeCount: 5000,
      belowRangeCount: 0,
      aboveRangeCount: 5000,
    });
  });
});