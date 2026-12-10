import { describe, expect, it } from "vitest";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalProgressReplayRecord,
} from "@/types/goalProgress";

import type {
  GoalMaintainRangeConfiguration,
} from "./goalAssessmentPeriods";

import {
  getGoalAssessmentSlotKey,
  shiftGoalAssessmentSlot,
  type GoalAssessmentPeriod,
} from "./goalAssessmentSlots";

import {
  resolveGoalObservations,
} from "./goalObservationResolution";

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
  effectiveDateKey = "2026-12-01",
  configuration = createConfiguration(),
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return {
    id: "measurement-" + revision,
    userId: "user-1",
    goalId: "goal-1",
    type: "measurement",
    revision,
    previousRevision:
      revision === 1 ? null : revision - 1,
    operationId: "operation-" + revision,
    effectiveDateKey,
    createdAt: "2026-12-01T12:00:00.000Z",
    configuration,
    structuralVersion: 1,
    historyVersion: 1,
    transition: {
      type: "initial",
      initialState: {
        type: "numerical",
        mode: "maintain_range",
        latestObservation: null,
        latestObservationDateKey: null,
      },
    },
    ...overrides,
  };
}

function createRecord(
  sequence = 1,
  effectiveDateKey = "2026-12-08",
  value = 6500,
  measurementRevision = 1,
  overrides: Partial<GoalProgressReplayRecord> = {},
): GoalProgressReplayRecord {
  return {
    id: "record-" + sequence,
    sequence,
    measurementRevision,
    effectiveDateKey,
    status: "effective",
    operation: {
      type: "record_observation",
      value,
      assessmentSlotKey: effectiveDateKey,
    },
    ...overrides,
  };
}

function createPeriod(
  startDateKey = "2026-12-01",
  endDateKey = "2026-12-31",
  asOfDateKey = endDateKey,
): GoalAssessmentPeriod {
  return {
    startDateKey,
    endDateKey,
    asOfDateKey,
  };
}

function resolveSuccessfully(
  period: GoalAssessmentPeriod,
  revisions: readonly GoalMeasurementRevision[],
  records: readonly GoalProgressReplayRecord[],
) {
  const result = resolveGoalObservations(
    period,
    revisions,
    records,
  );

  expect(result.status).toBe("success");

  if (result.status !== "success") {
    throw new Error(result.errorCode);
  }

  return result;
}

/* =========================================================
   Basic observation resolution
   ========================================================= */

describe("resolveGoalObservations", () => {
  it("resolves an effective observation", () => {
    const configuration = createConfiguration();

    const result = resolveSuccessfully(
      createPeriod(),
      [createRevision(1, "2026-12-01", configuration)],
      [createRecord()],
    );

    expect(result).toEqual({
      status: "success",
      excludedRecordCount: 0,
      observations: [
        {
          recordId: "record-1",
          sequence: 1,
          measurementRevision: 1,
          effectiveDateKey: "2026-12-08",
          assessmentSlotKey: "2026-12-08",
          frequency: "daily",
          value: 6500,
          configuration,
        },
      ],
    });
  });

  it("returns an empty result without records", () => {
    expect(
      resolveSuccessfully(
        createPeriod(),
        [createRevision()],
        [],
      ),
    ).toEqual({
      status: "success",
      observations: [],
      excludedRecordCount: 0,
    });
  });

  it.each([
    -1000000000000,
    -100,
    0,
    6000,
    6500,
    7000,
    1000000000000,
  ])("preserves valid scaled observation value %s", (value) => {
    const result = resolveSuccessfully(
      createPeriod(),
      [createRevision()],
      [createRecord(1, "2026-12-08", value)],
    );

    expect(result.observations[0].value).toBe(value);
  });

  it("normalizes negative zero", () => {
    const result = resolveSuccessfully(
      createPeriod(),
      [createRevision()],
      [createRecord(1, "2026-12-08", -0)],
    );

    expect(
      Object.is(result.observations[0].value, -0),
    ).toBe(false);

    expect(result.observations[0].value).toBe(0);
  });

  it("preserves multiple observations for later classification", () => {
    const result = resolveSuccessfully(
      createPeriod(),
      [createRevision()],
      [
        createRecord(1, "2026-12-08", 5500),
        createRecord(2, "2026-12-09", 6500),
        createRecord(3, "2026-12-10", 7500),
      ],
    );

    expect(
      result.observations.map(
        (observation) => observation.value,
      ),
    ).toEqual([5500, 6500, 7500]);
  });
});

/* =========================================================
   Observation eligibility
   ========================================================= */

describe("historical observation eligibility", () => {
  it("excludes voided observations", () => {
    const result = resolveSuccessfully(
      createPeriod(),
      [createRevision()],
      [
        createRecord(
          1,
          "2026-12-08",
          6500,
          1,
          { status: "voided" },
        ),
      ],
    );

    expect(result.observations).toEqual([]);
    expect(result.excludedRecordCount).toBe(1);
  });

  it("excludes observations before the requested period", () => {
    const result = resolveSuccessfully(
      createPeriod(),
      [createRevision()],
      [createRecord(1, "2026-11-30")],
    );

    expect(result.observations).toEqual([]);
    expect(result.excludedRecordCount).toBe(1);
  });

  it("excludes observations after the requested period", () => {
    const result = resolveSuccessfully(
      createPeriod(),
      [createRevision()],
      [createRecord(1, "2027-01-01")],
    );

    expect(result.observations).toEqual([]);
    expect(result.excludedRecordCount).toBe(1);
  });

  it("excludes observations after the as-of date", () => {
    const result = resolveSuccessfully(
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
    );

    expect(result.observations).toHaveLength(1);
    expect(result.excludedRecordCount).toBe(1);
  });

  it("includes both assessment period boundaries", () => {
    const result = resolveSuccessfully(
      createPeriod(),
      [createRevision()],
      [
        createRecord(1, "2026-12-01"),
        createRecord(2, "2026-12-31"),
      ],
    );

    expect(result.observations).toHaveLength(2);
    expect(result.excludedRecordCount).toBe(0);
  });

  it("excludes non-observation progress operations", () => {
    const result = resolveSuccessfully(
      createPeriod(),
      [createRevision()],
      [
        createRecord(
          1,
          "2026-12-08",
          6500,
          1,
          {
            operation: {
              type: "set_value",
              value: 6500,
            },
          },
        ),
        createRecord(
          2,
          "2026-12-08",
          6500,
          1,
          {
            operation: {
              type: "set_percentage",
              percentage: 5000,
            },
          },
        ),
        createRecord(
          3,
          "2026-12-08",
          6500,
          1,
          {
            operation: {
              type: "record_assessment",
              assessment: 3,
            },
          },
        ),
      ],
    );

    expect(result.observations).toEqual([]);
    expect(result.excludedRecordCount).toBe(3);
  });

  it("handles mixed eligible and excluded records", () => {
    const result = resolveSuccessfully(
      createPeriod(
        "2026-12-01",
        "2026-12-31",
        "2026-12-15",
      ),
      [createRevision()],
      [
        createRecord(1, "2026-12-08"),
        createRecord(
          2,
          "2026-12-09",
          6500,
          1,
          { status: "voided" },
        ),
        createRecord(3, "2026-11-30"),
        createRecord(4, "2026-12-20"),
        createRecord(5, "2026-12-15"),
      ],
    );

    expect(
      result.observations.map(
        (observation) => observation.recordId,
      ),
    ).toEqual(["record-1", "record-5"]);

    expect(result.excludedRecordCount).toBe(3);
  });

  it("excludes all observations for an entirely future period", () => {
    const result = resolveSuccessfully(
      createPeriod(
        "2027-01-01",
        "2027-01-31",
        "2026-12-31",
      ),
      [createRevision()],
      [
        createRecord(1, "2026-12-08"),
        createRecord(2, "2027-01-15"),
      ],
    );

    expect(result.observations).toEqual([]);
    expect(result.excludedRecordCount).toBe(2);
  });
});

/* =========================================================
   Historical configuration resolution
   ========================================================= */

describe("historical observation configurations", () => {
  it("preserves historical range boundaries", () => {
    const first = createConfiguration();

    const second = createConfiguration({
      minimum: 6500,
      maximum: 7500,
    });

    const result = resolveSuccessfully(
      createPeriod(),
      [
        createRevision(1, "2026-12-01", first),
        createRevision(2, "2026-12-15", second),
      ],
      [
        createRecord(1, "2026-12-14", 6400, 1),
        createRecord(2, "2026-12-15", 6400, 2),
      ],
    );

    expect(
      result.observations.map(
        (observation) => observation.configuration.minimum,
      ),
    ).toEqual([6000, 6500]);

    expect(
      result.observations.map(
        (observation) => observation.value,
      ),
    ).toEqual([6400, 6400]);
  });

  it("preserves historical precision without converting values", () => {
    const result = resolveSuccessfully(
      createPeriod(),
      [
        createRevision(
          1,
          "2026-12-01",
          createConfiguration({
            decimalPlaces: 2,
          }),
        ),
        createRevision(
          2,
          "2026-12-15",
          createConfiguration({
            decimalPlaces: 1,
            minimum: 600,
            maximum: 700,
          }),
        ),
      ],
      [
        createRecord(1, "2026-12-14", 6500, 1),
        createRecord(2, "2026-12-15", 650, 2),
      ],
    );

    expect(
      result.observations.map(
        (observation) => observation.value,
      ),
    ).toEqual([6500, 650]);

    expect(
      result.observations.map(
        (observation) =>
          observation.configuration.decimalPlaces,
      ),
    ).toEqual([2, 1]);
  });

  it("preserves historical measurement units", () => {
    const result = resolveSuccessfully(
      createPeriod(),
      [
        createRevision(
          1,
          "2026-12-01",
          createConfiguration({ unit: "kg" }),
        ),
        createRevision(
          2,
          "2026-12-15",
          createConfiguration({ unit: "lb" }),
        ),
      ],
      [
        createRecord(1, "2026-12-14", 6500, 1),
        createRecord(2, "2026-12-15", 6500, 2),
      ],
    );

    expect(
      result.observations.map(
        (observation) => observation.configuration.unit,
      ),
    ).toEqual(["kg", "lb"]);
  });

  it("uses explicit revision references for same-day observations", () => {
    const result = resolveSuccessfully(
      createPeriod(),
      [
        createRevision(
          1,
          "2026-12-01",
          createConfiguration({
            minimum: 6000,
          }),
        ),
        createRevision(
          2,
          "2026-12-08",
          createConfiguration({
            minimum: 6500,
          }),
        ),
      ],
      [
        createRecord(1, "2026-12-08", 6400, 1),
        createRecord(2, "2026-12-08", 6400, 2),
      ],
    );

    expect(
      result.observations.map(
        (observation) => observation.configuration.minimum,
      ),
    ).toEqual([6000, 6500]);
  });

  it("resolves unsorted measurement revisions", () => {
    const first = createRevision();

    const second = createRevision(
      2,
      "2026-12-15",
    );

    const records = [
      createRecord(1, "2026-12-08", 6500, 1),
      createRecord(2, "2026-12-15", 6500, 2),
    ];

    expect(
      resolveSuccessfully(
        createPeriod(),
        [second, first],
        records,
      ),
    ).toEqual(
      resolveSuccessfully(
        createPeriod(),
        [first, second],
        records,
      ),
    );
  });
});

/* =========================================================
   Assessment slot validation
   ========================================================= */

describe("historical assessment slot validation", () => {
  it.each([
    ["daily", "2026-12-09"],
    ["weekly", "2026-12-07"],
    ["monthly", "2026-12-01"],
  ] as const)(
    "resolves canonical %s assessment slots",
    (frequency, slotKey) => {
      const result = resolveSuccessfully(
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
        [
          createRecord(
            1,
            "2026-12-09",
            6500,
            1,
            {
              operation: {
                type: "record_observation",
                value: 6500,
                assessmentSlotKey: slotKey,
              },
            },
          ),
        ],
      );

      expect(
        result.observations[0].assessmentSlotKey,
      ).toBe(slotKey);

      expect(
        result.observations[0].frequency,
      ).toBe(frequency);
    },
  );

  it("accepts a canonical slot beginning before the revision", () => {
    const result = resolveSuccessfully(
      createPeriod(),
      [
        createRevision(
          1,
          "2026-12-09",
          createConfiguration({
            assessmentFrequency: "weekly",
          }),
        ),
      ],
      [
        createRecord(
          1,
          "2026-12-09",
          6500,
          1,
          {
            operation: {
              type: "record_observation",
              value: 6500,
              assessmentSlotKey: "2026-12-07",
            },
          },
        ),
      ],
    );

    expect(
      result.observations[0].assessmentSlotKey,
    ).toBe("2026-12-07");
  });

  it.each([
    ["daily", "2026-12-08"],
    ["weekly", "2026-12-09"],
    ["weekly", "2026-11-30"],
    ["monthly", "2026-12-09"],
    ["monthly", "2026-11-01"],
    ["daily", "invalid"],
    ["daily", "2026-02-29"],
  ] as const)(
    "rejects incorrect %s slot %s",
    (frequency, slotKey) => {
      expect(
        resolveGoalObservations(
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
          [
            createRecord(
              1,
              "2026-12-09",
              6500,
              1,
              {
                operation: {
                  type: "record_observation",
                  value: 6500,
                  assessmentSlotKey: slotKey,
                },
              },
            ),
          ],
        ),
      ).toEqual({
        status: "error",
        errorCode: "invalid_assessment_slot",
        recordId: "record-1",
      });
    },
  );
});

/* =========================================================
   Revision integrity validation
   ========================================================= */

describe("observation revision integrity", () => {
  it("rejects a missing referenced revision", () => {
    expect(
      resolveGoalObservations(
        createPeriod(),
        [createRevision()],
        [createRecord(1, "2026-12-08", 6500, 2)],
      ),
    ).toEqual({
      status: "error",
      errorCode: "missing_measurement_revision",
      recordId: "record-1",
    });
  });

  it("rejects observations without revision history", () => {
    expect(
      resolveGoalObservations(
        createPeriod(),
        [],
        [createRecord()],
      ),
    ).toEqual({
      status: "error",
      errorCode: "missing_measurement_revision",
      recordId: "record-1",
    });
  });

  it("rejects duplicate measurement revisions", () => {
    expect(
      resolveGoalObservations(
        createPeriod(),
        [createRevision(), createRevision()],
        [createRecord()],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });

  it.each(["userId", "goalId"] as const)(
    "rejects inconsistent revision %s",
    (field) => {
      expect(
        resolveGoalObservations(
          createPeriod(),
          [
            createRevision(),
            createRevision(
              2,
              "2026-12-15",
              createConfiguration(),
              { [field]: "different-identifier" },
            ),
          ],
          [createRecord()],
        ),
      ).toEqual({
        status: "error",
        errorCode: "invalid_revision_history",
      });
    },
  );

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid revision number %s", (revision) => {
    expect(
      resolveGoalObservations(
        createPeriod(),
        [createRevision(revision)],
        [createRecord()],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });

  it("rejects an invalid revision effective date", () => {
    expect(
      resolveGoalObservations(
        createPeriod(),
        [createRevision(1, "invalid")],
        [createRecord()],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });

  it("rejects an incompatible measurement revision", () => {
    expect(
      resolveGoalObservations(
        createPeriod(),
        [
          createRevision(
            1,
            "2026-12-01",
            createConfiguration(),
            {
              configuration: {
                type: "completion",
              },
            },
          ),
        ],
        [createRecord()],
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_measurement_revision",
      recordId: "record-1",
    });
  });

  it("rejects observations predating their referenced revision", () => {
    expect(
      resolveGoalObservations(
        createPeriod(),
        [createRevision(1, "2026-12-15")],
        [createRecord(1, "2026-12-14")],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_observation_date",
      recordId: "record-1",
    });
  });

  it.each([
    { minimum: 8000, maximum: 7000 },
    { minimum: NaN },
    { maximum: Infinity },
    { decimalPlaces: -1 },
    { unit: "" },
    { assessmentFrequency: "yearly" },
  ])("rejects invalid historical configuration %j", (overrides) => {
    expect(
      resolveGoalObservations(
        createPeriod(),
        [
          createRevision(
            1,
            "2026-12-01",
            createConfiguration(
              overrides as Partial<GoalMaintainRangeConfiguration>,
            ),
          ),
        ],
        [createRecord()],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_configuration",
      recordId: "record-1",
    });
  });
});

/* =========================================================
   Record identity and value validation
   ========================================================= */

describe("historical observation record validation", () => {
  it("rejects duplicate record identifiers", () => {
    expect(
      resolveGoalObservations(
        createPeriod(),
        [createRevision()],
        [
          createRecord(1),
          createRecord(
            2,
            "2026-12-09",
            6500,
            1,
            { id: "record-1" },
          ),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_record",
      recordId: "record-1",
    });
  });

  it("rejects duplicate record sequences", () => {
    expect(
      resolveGoalObservations(
        createPeriod(),
        [createRevision()],
        [
          createRecord(1),
          createRecord(
            1,
            "2026-12-09",
            6500,
            1,
            { id: "record-2" },
          ),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_sequence",
      recordId: "record-2",
    });
  });

  it("rejects duplicate identities even when a record is voided", () => {
    expect(
      resolveGoalObservations(
        createPeriod(),
        [createRevision()],
        [
          createRecord(),
          createRecord(
            2,
            "2026-12-09",
            6500,
            1,
            {
              id: "record-1",
              status: "voided",
            },
          ),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_record",
      recordId: "record-1",
    });
  });

  it.each([
    { id: "" },
    { id: "   " },
    { sequence: 0 },
    { sequence: -1 },
    { sequence: 1.5 },
    { sequence: NaN },
    { sequence: Infinity },
    { measurementRevision: 0 },
    { measurementRevision: -1 },
    { measurementRevision: 1.5 },
    { effectiveDateKey: "invalid" },
    { effectiveDateKey: "2026-02-29" },
    { status: "unknown" },
    { operation: null },
  ])("rejects malformed record %j", (overrides) => {
    const record = {
      ...createRecord(),
      ...overrides,
    } as GoalProgressReplayRecord;

    expect(
      resolveGoalObservations(
        createPeriod(),
        [createRevision()],
        [record],
      ),
    ).toMatchObject({
      status: "error",
      errorCode: "invalid_record",
    });
  });

  it.each([
    NaN,
    Infinity,
    -Infinity,
    6500.5,
    1000000000001,
    -1000000000001,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid scaled value %s", (value) => {
    expect(
      resolveGoalObservations(
        createPeriod(),
        [createRevision()],
        [createRecord(1, "2026-12-08", value)],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_observation_value",
      recordId: "record-1",
    });
  });

  it("preserves distinct records sharing an assessment slot", () => {
    const result = resolveSuccessfully(
      createPeriod(),
      [createRevision()],
      [
        createRecord(1, "2026-12-08", 6400),
        createRecord(2, "2026-12-08", 6500),
      ],
    );

    expect(result.observations).toHaveLength(2);

    expect(
      result.observations.map(
        (observation) => observation.assessmentSlotKey,
      ),
    ).toEqual([
      "2026-12-08",
      "2026-12-08",
    ]);
  });
});

/* =========================================================
   Assessment period validation
   ========================================================= */

describe("observation resolution period validation", () => {
  it("rejects a reversed assessment period", () => {
    expect(
      resolveGoalObservations(
        createPeriod(
          "2026-12-31",
          "2026-12-01",
        ),
        [createRevision()],
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_period",
    });
  });

  it.each([
    "startDateKey",
    "endDateKey",
    "asOfDateKey",
  ] as const)("rejects invalid %s", (field) => {
    expect(
      resolveGoalObservations(
        {
          ...createPeriod(),
          [field]: "invalid",
        },
        [createRevision()],
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_period",
    });
  });
});

/* =========================================================
   Ordering and immutability
   ========================================================= */

describe("historical observation resolution purity", () => {
  it("sorts observations by effective date and sequence", () => {
    const result = resolveSuccessfully(
      createPeriod(),
      [createRevision()],
      [
        createRecord(4, "2026-12-10"),
        createRecord(3, "2026-12-08"),
        createRecord(1, "2026-12-09"),
        createRecord(2, "2026-12-08"),
      ],
    );

    expect(
      result.observations.map(
        (observation) => observation.sequence,
      ),
    ).toEqual([2, 3, 1, 4]);
  });

  it("produces deterministic successful results", () => {
    const revisions = [
      createRevision(),
      createRevision(2, "2026-12-15"),
    ];

    const records = [
      createRecord(1, "2026-12-08", 6500, 1),
      createRecord(2, "2026-12-15", 6500, 2),
    ];

    expect(
      resolveSuccessfully(
        createPeriod(),
        revisions,
        records,
      ),
    ).toEqual(
      resolveSuccessfully(
        createPeriod(),
        [...revisions].reverse(),
        [...records].reverse(),
      ),
    );
  });

  it("does not mutate frozen input collections", () => {
    const revision = createRevision();

    Object.freeze(revision.configuration);
    Object.freeze(revision);

    const record = createRecord();

    Object.freeze(record.operation);
    Object.freeze(record);

    const revisions = Object.freeze([revision]);
    const records = Object.freeze([record]);
    const period = Object.freeze(createPeriod());

    const original = JSON.stringify({
      period,
      revisions,
      records,
    });

    resolveSuccessfully(
      period,
      revisions,
      records,
    );

    expect(
      JSON.stringify({
        period,
        revisions,
        records,
      }),
    ).toBe(original);
  });

  it("returns independent configuration objects", () => {
    const revision = createRevision();

    const records = [
      createRecord(1, "2026-12-08"),
      createRecord(2, "2026-12-09"),
    ];

    const first = resolveSuccessfully(
      createPeriod(),
      [revision],
      records,
    );

    const second = resolveSuccessfully(
      createPeriod(),
      [revision],
      records,
    );

    expect(first).toEqual(second);

    expect(first.observations).not.toBe(
      second.observations,
    );

    expect(
      first.observations[0].configuration,
    ).not.toBe(revision.configuration);

    expect(
      first.observations[0].configuration,
    ).not.toBe(
      first.observations[1].configuration,
    );

    expect(
      first.observations[0].configuration,
    ).not.toBe(
      second.observations[0].configuration,
    );
  });
});

/* =========================================================
   Large historical datasets
   ========================================================= */

describe("historical observation resolution scalability", () => {
  it("resolves 10000 observations against 1000 revisions", () => {
    const revisions = Array.from(
      { length: 1000 },
      (_, index) =>
        createRevision(
          index + 1,
          shiftGoalAssessmentSlot(
            "2000-01-01",
            "daily",
            index * 10,
          ),
        ),
    );

    const records = Array.from(
      { length: 10000 },
      (_, index) => {
        const date = shiftGoalAssessmentSlot(
          "2000-01-01",
          "daily",
          index,
        );

        return createRecord(
          index + 1,
          date,
          6500,
          Math.floor(index / 10) + 1,
        );
      },
    );

    const result = resolveSuccessfully(
      createPeriod(
        "2000-01-01",
        records[records.length - 1].effectiveDateKey,
      ),
      [...revisions].reverse(),
      [...records].reverse(),
    );

    expect(result.observations).toHaveLength(10000);
    expect(result.excludedRecordCount).toBe(0);

    for (let index = 0; index < 10000; index++) {
      expect(
        result.observations[index].sequence,
      ).toBe(index + 1);

      expect(
        result.observations[index].measurementRevision,
      ).toBe(Math.floor(index / 10) + 1);
    }
  });

  it.each([
    "daily",
    "weekly",
    "monthly",
  ] as const)(
    "resolves 366 consecutive dates using %s slots",
    (frequency) => {
      const revision = createRevision(
        1,
        "2028-01-01",
        createConfiguration({
          assessmentFrequency: frequency,
        }),
      );

      const records = Array.from(
        { length: 366 },
        (_, index) => {
          const date = shiftGoalAssessmentSlot(
            "2028-01-01",
            "daily",
            index,
          );

          return createRecord(
            index + 1,
            date,
            6500,
            1,
            {
              operation: {
                type: "record_observation",
                value: 6500,
                assessmentSlotKey:
                  getGoalAssessmentSlotKey(
                    date,
                    frequency,
                  ),
              },
            },
          );
        },
      );

      const result = resolveSuccessfully(
        createPeriod(
          "2028-01-01",
          "2028-12-31",
        ),
        [revision],
        records,
      );

      expect(result.observations).toHaveLength(366);
      expect(result.excludedRecordCount).toBe(0);

      expect(
        result.observations.every(
          (observation) =>
            observation.frequency === frequency,
        ),
      ).toBe(true);
    },
  );
});
