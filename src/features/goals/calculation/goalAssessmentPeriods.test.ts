import { describe, expect, it } from "vitest";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalMeasurementConfig,
} from "@/types/goals";

import {
  createMeasurementRevision,
} from "../testing/revisionIntegrityFixtures";

import {
  resolveGoalAssessmentPeriods,
  type GoalMaintainRangeConfiguration,
} from "./goalAssessmentPeriods";

import type {
  GoalAssessmentPeriod,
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
  revision: number,
  effectiveDateKey: string,
  configuration: GoalMeasurementConfig =
    createConfiguration(),
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createMeasurementRevision({
    id: "measurement-" + revision,
    operationId: "operation-" + revision,
    revision,
    previousRevision:
      revision === 1 ? null : revision - 1,
    effectiveDateKey,
    configuration,
    ...overrides,
  });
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
) {
  const result = resolveGoalAssessmentPeriods(
    period,
    revisions,
  );

  expect(result.status).toBe("success");

  if (result.status !== "success") {
    throw new Error(result.errorCode);
  }

  return result.periods;
}

/* =========================================================
   Basic historical period resolution
   ========================================================= */

describe("resolveGoalAssessmentPeriods", () => {
  it("resolves a single measurement revision", () => {
    const configuration = createConfiguration();

    expect(
      resolveSuccessfully(
        createPeriod(),
        [
          createRevision(
            1,
            "2026-12-01",
            configuration,
          ),
        ],
      ),
    ).toEqual([
      {
        measurementRevision: 1,
        startDateKey: "2026-12-01",
        endDateKey: "2026-12-31",
        configuration,
      },
    ]);
  });

  it("clips the beginning of a historical revision", () => {
    const periods = resolveSuccessfully(
      createPeriod(),
      [createRevision(1, "2026-01-01")],
    );

    expect(periods[0].startDateKey).toBe(
      "2026-12-01",
    );
  });

  it("does not expect observations before creation", () => {
    const periods = resolveSuccessfully(
      createPeriod(),
      [createRevision(1, "2026-12-15")],
    );

    expect(periods[0].startDateKey).toBe(
      "2026-12-15",
    );
  });

  it("clips the period to the as-of date", () => {
    const periods = resolveSuccessfully(
      createPeriod(
        "2026-12-01",
        "2026-12-31",
        "2026-12-08",
      ),
      [createRevision(1, "2026-12-01")],
    );

    expect(periods[0].endDateKey).toBe(
      "2026-12-08",
    );
  });

  it("returns no periods before the first revision", () => {
    expect(
      resolveSuccessfully(
        createPeriod(),
        [createRevision(1, "2027-01-01")],
      ),
    ).toEqual([]);
  });

  it("returns no periods for an entirely future request", () => {
    expect(
      resolveSuccessfully(
        createPeriod(
          "2027-01-01",
          "2027-01-31",
          "2026-12-31",
        ),
        [createRevision(1, "2026-12-01")],
      ),
    ).toEqual([]);
  });

  it("returns no periods for an inactive measurement mode", () => {
    expect(
      resolveSuccessfully(
        createPeriod(),
        [
          createRevision(
            1,
            "2026-12-01",
            { type: "completion" },
          ),
        ],
      ),
    ).toEqual([]);
  });
});

/* =========================================================
   Historical configuration transitions
   ========================================================= */

describe("historical configuration transitions", () => {
  it("preserves historical range boundaries", () => {
    const first = createConfiguration();

    const second = createConfiguration({
      minimum: 6500,
      maximum: 7500,
    });

    expect(
      resolveSuccessfully(
        createPeriod(),
        [
          createRevision(1, "2026-12-01", first),
          createRevision(2, "2026-12-15", second),
        ],
      ),
    ).toEqual([
      {
        measurementRevision: 1,
        startDateKey: "2026-12-01",
        endDateKey: "2026-12-14",
        configuration: first,
      },
      {
        measurementRevision: 2,
        startDateKey: "2026-12-15",
        endDateKey: "2026-12-31",
        configuration: second,
      },
    ]);
  });

  it.each([
    ["daily", "weekly"],
    ["daily", "monthly"],
    ["weekly", "daily"],
    ["weekly", "monthly"],
    ["monthly", "daily"],
    ["monthly", "weekly"],
  ] as const)(
    "preserves a frequency transition from %s to %s",
    (firstFrequency, secondFrequency) => {
      const periods = resolveSuccessfully(
        createPeriod(),
        [
          createRevision(
            1,
            "2026-12-01",
            createConfiguration({
              assessmentFrequency: firstFrequency,
            }),
          ),
          createRevision(
            2,
            "2026-12-15",
            createConfiguration({
              assessmentFrequency: secondFrequency,
            }),
          ),
        ],
      );

      expect(periods).toHaveLength(2);

      expect(
        periods[0].configuration.assessmentFrequency,
      ).toBe(firstFrequency);

      expect(
        periods[1].configuration.assessmentFrequency,
      ).toBe(secondFrequency);

      expect(periods[0].endDateKey).toBe(
        "2026-12-14",
      );

      expect(periods[1].startDateKey).toBe(
        "2026-12-15",
      );
    },
  );

  it("preserves historical measurement precision", () => {
    const periods = resolveSuccessfully(
      createPeriod(),
      [
        createRevision(
          1,
          "2026-12-01",
          createConfiguration({
            decimalPlaces: 2,
            minimum: 6000,
            maximum: 7000,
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
    );

    expect(periods[0].configuration.decimalPlaces)
      .toBe(2);

    expect(periods[1].configuration.decimalPlaces)
      .toBe(1);

    expect(periods[0].configuration.minimum)
      .toBe(6000);

    expect(periods[1].configuration.minimum)
      .toBe(600);
  });

  it("preserves historical measurement units", () => {
    const periods = resolveSuccessfully(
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
    );

    expect(periods[0].configuration.unit).toBe("kg");
    expect(periods[1].configuration.unit).toBe("lb");
  });

  it("excludes periods after leaving maintain-range mode", () => {
    const periods = resolveSuccessfully(
      createPeriod(),
      [
        createRevision(1, "2026-12-01"),
        createRevision(
          2,
          "2026-12-15",
          { type: "completion" },
        ),
      ],
    );

    expect(periods).toHaveLength(1);
    expect(periods[0].endDateKey).toBe(
      "2026-12-14",
    );
  });

  it("resumes assessment after reentering maintain-range mode", () => {
    const periods = resolveSuccessfully(
      createPeriod(),
      [
        createRevision(1, "2026-12-01"),
        createRevision(
          2,
          "2026-12-10",
          { type: "completion" },
        ),
        createRevision(3, "2026-12-20"),
      ],
    );

    expect(periods).toHaveLength(2);

    expect(periods[0].endDateKey).toBe(
      "2026-12-09",
    );

    expect(periods[1].startDateKey).toBe(
      "2026-12-20",
    );

    expect(periods[1].measurementRevision).toBe(3);
  });

  it("ignores future configuration revisions", () => {
    const periods = resolveSuccessfully(
      createPeriod(
        "2026-12-01",
        "2026-12-31",
        "2026-12-08",
      ),
      [
        createRevision(1, "2026-12-01"),
        createRevision(2, "2026-12-15"),
      ],
    );

    expect(periods).toHaveLength(1);
    expect(periods[0].measurementRevision).toBe(1);
    expect(periods[0].endDateKey).toBe(
      "2026-12-08",
    );
  });

  it("applies a revision on its effective date", () => {
    const periods = resolveSuccessfully(
      createPeriod(
        "2026-12-15",
        "2026-12-15",
      ),
      [
        createRevision(1, "2026-12-01"),
        createRevision(2, "2026-12-15"),
      ],
    );

    expect(periods).toHaveLength(1);
    expect(periods[0].measurementRevision).toBe(2);
  });
});

/* =========================================================
   Same-day revision precedence
   ========================================================= */

describe("same-day revision precedence", () => {
  it("uses the highest revision for a shared effective date", () => {
    const periods = resolveSuccessfully(
      createPeriod(),
      [
        createRevision(1, "2026-12-01"),
        createRevision(2, "2026-12-15"),
        createRevision(
          3,
          "2026-12-15",
          createConfiguration({
            minimum: 6500,
          }),
        ),
      ],
    );

    expect(
      periods.map(
        (period) => period.measurementRevision,
      ),
    ).toEqual([1, 3]);

    expect(periods[1].configuration.minimum)
      .toBe(6500);
  });

  it("handles multiple revisions on the creation date", () => {
    const periods = resolveSuccessfully(
      createPeriod(),
      [
        createRevision(1, "2026-12-01"),
        createRevision(2, "2026-12-01"),
        createRevision(3, "2026-12-01"),
      ],
    );

    expect(periods).toHaveLength(1);
    expect(periods[0].measurementRevision).toBe(3);
  });

  it("respects same-day transitions out of maintain-range", () => {
    expect(
      resolveSuccessfully(
        createPeriod(),
        [
          createRevision(1, "2026-12-01"),
          createRevision(
            2,
            "2026-12-01",
            { type: "completion" },
          ),
        ],
      ),
    ).toEqual([]);
  });

  it("respects same-day transitions into maintain-range", () => {
    const periods = resolveSuccessfully(
      createPeriod(),
      [
        createRevision(
          1,
          "2026-12-01",
          { type: "completion" },
        ),
        createRevision(2, "2026-12-01"),
      ],
    );

    expect(periods).toHaveLength(1);
    expect(periods[0].measurementRevision).toBe(2);
  });
});

/* =========================================================
   Revision history integrity
   ========================================================= */

describe("historical revision integrity", () => {
  it("rejects empty revision history", () => {
    expect(
      resolveGoalAssessmentPeriods(
        createPeriod(),
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "incomplete_revision_history",
    });
  });

  it("rejects a missing initial revision", () => {
    expect(
      resolveGoalAssessmentPeriods(
        createPeriod(),
        [createRevision(2, "2026-12-01")],
      ),
    ).toEqual({
      status: "error",
      errorCode: "incomplete_revision_history",
    });
  });

  it("rejects missing intermediate revisions", () => {
    expect(
      resolveGoalAssessmentPeriods(
        createPeriod(),
        [
          createRevision(1, "2026-12-01"),
          createRevision(3, "2026-12-15"),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "incomplete_revision_history",
    });
  });

  it("rejects duplicate revision numbers", () => {
    expect(
      resolveGoalAssessmentPeriods(
        createPeriod(),
        [
          createRevision(1, "2026-12-01"),
          createRevision(1, "2026-12-15"),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });

  it("rejects decreasing effective dates", () => {
    expect(
      resolveGoalAssessmentPeriods(
        createPeriod(),
        [
          createRevision(1, "2026-12-15"),
          createRevision(2, "2026-12-01"),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });

  it("rejects a broken predecessor reference", () => {
    expect(
      resolveGoalAssessmentPeriods(
        createPeriod(),
        [
          createRevision(1, "2026-12-01"),
          createRevision(
            2,
            "2026-12-15",
            createConfiguration(),
            { previousRevision: null },
          ),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });

  it("rejects a predecessor on the initial revision", () => {
    expect(
      resolveGoalAssessmentPeriods(
        createPeriod(),
        [
          createRevision(
            1,
            "2026-12-01",
            createConfiguration(),
            { previousRevision: 1 },
          ),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });

  it.each([
    "userId",
    "goalId",
  ] as const)(
    "rejects mismatched %s values",
    (field) => {
      expect(
        resolveGoalAssessmentPeriods(
          createPeriod(),
          [
            createRevision(1, "2026-12-01"),
            createRevision(
              2,
              "2026-12-15",
              createConfiguration(),
              { [field]: "different-identifier" },
            ),
          ],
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
      resolveGoalAssessmentPeriods(
        createPeriod(),
        [
          createRevision(
            revision,
            "2026-12-01",
          ),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });

  it.each([
    "",
    "invalid",
    "2026-02-29",
    "0000-01-01",
  ])("rejects invalid revision date %s", (date) => {
    expect(
      resolveGoalAssessmentPeriods(
        createPeriod(),
        [createRevision(1, date)],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision_history",
    });
  });
});

/* =========================================================
   Period and configuration validation
   ========================================================= */

describe("historical assessment input validation", () => {
  it("rejects reversed assessment periods", () => {
    expect(
      resolveGoalAssessmentPeriods(
        createPeriod(
          "2026-12-31",
          "2026-12-01",
        ),
        [createRevision(1, "2026-12-01")],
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
      resolveGoalAssessmentPeriods(
        {
          ...createPeriod(),
          [field]: "invalid",
        },
        [createRevision(1, "2026-12-01")],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_period",
    });
  });

  it.each([
    { minimum: 8000, maximum: 7000 },
    { minimum: NaN },
    { maximum: Infinity },
    { minimum: 6000.5 },
    { decimalPlaces: -1 },
    { unit: "" },
    { assessmentFrequency: "yearly" },
  ])("rejects invalid range configuration %j", (overrides) => {
    const configuration = {
      ...createConfiguration(),
      ...overrides,
    } as GoalMaintainRangeConfiguration;

    expect(
      resolveGoalAssessmentPeriods(
        createPeriod(),
        [
          createRevision(
            1,
            "2026-12-01",
            configuration,
          ),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_configuration",
    });
  });

  it("accepts a zero-width range", () => {
    const periods = resolveSuccessfully(
      createPeriod(),
      [
        createRevision(
          1,
          "2026-12-01",
          createConfiguration({
            minimum: 6500,
            maximum: 6500,
          }),
        ),
      ],
    );

    expect(periods).toHaveLength(1);
  });

  it("accepts a negative range", () => {
    const periods = resolveSuccessfully(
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
    );

    expect(periods).toHaveLength(1);
  });
});

/* =========================================================
   Calendar boundary handling
   ========================================================= */

describe("historical assessment calendar boundaries", () => {
  it.each([
    ["2026-02-01", "2026-03-01", "2026-02-28"],
    ["2028-02-01", "2028-03-01", "2028-02-29"],
    ["2026-04-01", "2026-05-01", "2026-04-30"],
    ["2026-12-01", "2027-01-01", "2026-12-31"],
    ["0001-01-01", "0001-01-02", "0001-01-01"],
    ["9999-12-01", "9999-12-31", "9999-12-30"],
  ])(
    "resolves a transition from %s to %s",
    (first, second, expectedEnd) => {
      const periods = resolveSuccessfully(
        createPeriod(first, second),
        [
          createRevision(1, first),
          createRevision(2, second),
        ],
      );

      expect(periods).toHaveLength(2);

      expect(periods[0].endDateKey).toBe(
        expectedEnd,
      );

      expect(periods[1].startDateKey).toBe(second);
      expect(periods[1].endDateKey).toBe(second);
    },
  );

  it("supports the full calendar range without enumeration", () => {
    const periods = resolveSuccessfully(
      createPeriod(
        "0001-01-01",
        "9999-12-31",
      ),
      [createRevision(1, "0001-01-01")],
    );

    expect(periods).toHaveLength(1);

    expect(periods[0].startDateKey).toBe(
      "0001-01-01",
    );

    expect(periods[0].endDateKey).toBe(
      "9999-12-31",
    );
  });
});

/* =========================================================
   Determinism and immutability
   ========================================================= */

describe("historical assessment period purity", () => {
  it("resolves unsorted revision input deterministically", () => {
    const first = createRevision(
      1,
      "2026-12-01",
    );

    const second = createRevision(
      2,
      "2026-12-15",
    );

    expect(
      resolveSuccessfully(
        createPeriod(),
        [second, first],
      ),
    ).toEqual(
      resolveSuccessfully(
        createPeriod(),
        [first, second],
      ),
    );
  });

  it("does not mutate frozen input objects", () => {
    const configuration = Object.freeze(
      createConfiguration(),
    );

    const first = Object.freeze(
      createRevision(
        1,
        "2026-12-01",
        configuration,
      ),
    );

    const second = Object.freeze(
      createRevision(2, "2026-12-15"),
    );

    const revisions = Object.freeze([
      second,
      first,
    ]);

    const period = Object.freeze(createPeriod());

    const original = JSON.stringify({
      period,
      revisions,
    });

    resolveSuccessfully(period, revisions);

    expect(
      JSON.stringify({ period, revisions }),
    ).toBe(original);
  });

  it("returns independent period arrays and configurations", () => {
    const configuration = createConfiguration();

    const revisions = [
      createRevision(
        1,
        "2026-12-01",
        configuration,
      ),
    ];

    const first = resolveSuccessfully(
      createPeriod(),
      revisions,
    );

    const second = resolveSuccessfully(
      createPeriod(),
      revisions,
    );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    expect(first[0]).not.toBe(second[0]);

    expect(first[0].configuration).not.toBe(
      second[0].configuration,
    );

    expect(first[0].configuration).not.toBe(
      configuration,
    );

    first.pop();

    expect(second).toHaveLength(1);
  });
});


/* =========================================================
   Inclusive transition boundaries
   ========================================================= */

describe("inclusive transition boundaries", () => {
  function resolveInclusive(
    period: GoalAssessmentPeriod,
    revisions: readonly GoalMeasurementRevision[],
  ) {
    const result = resolveGoalAssessmentPeriods(
      period,
      revisions,
      "inclusive_transition",
    );

    expect(result.status).toBe("success");

    if (result.status !== "success") {
      throw new Error(result.errorCode);
    }

    return result.periods;
  }

  it("includes the transition date in both revisions", () => {
    const periods = resolveInclusive(
      createPeriod(),
      [
        createRevision(1, "2026-12-01"),
        createRevision(2, "2026-12-15"),
      ],
    );

    expect(periods).toHaveLength(2);
    expect(periods[0].endDateKey).toBe("2026-12-15");
    expect(periods[1].startDateKey).toBe("2026-12-15");
  });

  it("preserves intermediate same-day revisions", () => {
    const periods = resolveInclusive(
      createPeriod(),
      [
        createRevision(1, "2026-12-01"),
        createRevision(2, "2026-12-08"),
        createRevision(3, "2026-12-08"),
        createRevision(4, "2026-12-08"),
      ],
    );

    expect(periods).toHaveLength(4);

    expect(
      periods.map((period) => period.measurementRevision),
    ).toEqual([1, 2, 3, 4]);

    expect(periods[1].startDateKey).toBe("2026-12-08");
    expect(periods[1].endDateKey).toBe("2026-12-08");

    expect(periods[2].startDateKey).toBe("2026-12-08");
    expect(periods[2].endDateKey).toBe("2026-12-08");
  });

  it("preserves same-day frequency transitions", () => {
    const periods = resolveInclusive(
      createPeriod(),
      [
        createRevision(
          1,
          "2026-12-01",
          createConfiguration({
            assessmentFrequency: "daily",
          }),
        ),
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
    );

    expect(
      periods.map(
        (period) => period.configuration.assessmentFrequency,
      ),
    ).toEqual(["daily", "weekly", "monthly"]);

    expect(periods[0].endDateKey).toBe("2026-12-08");
    expect(periods[1].startDateKey).toBe("2026-12-08");
    expect(periods[1].endDateKey).toBe("2026-12-08");
    expect(periods[2].startDateKey).toBe("2026-12-08");
  });

  it("includes the final maintain-range transition date", () => {
    const periods = resolveInclusive(
      createPeriod(),
      [
        createRevision(1, "2026-12-01"),
        createRevision(
          2,
          "2026-12-15",
          { type: "completion" },
        ),
      ],
    );

    expect(periods).toHaveLength(1);
    expect(periods[0].endDateKey).toBe("2026-12-15");
  });

  it("preserves maintain-range revisions superseded on creation day", () => {
    const periods = resolveInclusive(
      createPeriod(),
      [
        createRevision(1, "2026-12-01"),
        createRevision(
          2,
          "2026-12-01",
          { type: "completion" },
        ),
      ],
    );

    expect(periods).toHaveLength(1);
    expect(periods[0].startDateKey).toBe("2026-12-01");
    expect(periods[0].endDateKey).toBe("2026-12-01");
  });

  it("does not include dates after supersession", () => {
    expect(
      resolveInclusive(
        createPeriod("2026-12-16", "2026-12-31"),
        [
          createRevision(1, "2026-12-01"),
          createRevision(
            2,
            "2026-12-15",
            { type: "completion" },
          ),
        ],
      ),
    ).toEqual([]);
  });

  it("clips inclusive periods to the as-of date", () => {
    const periods = resolveInclusive(
      createPeriod(
        "2026-12-01",
        "2026-12-31",
        "2026-12-08",
      ),
      [
        createRevision(1, "2026-12-01"),
        createRevision(2, "2026-12-15"),
      ],
    );

    expect(periods).toHaveLength(1);
    expect(periods[0].endDateKey).toBe("2026-12-08");
  });

  it("includes both revisions when as-of equals the transition date", () => {
    const periods = resolveInclusive(
      createPeriod(
        "2026-12-01",
        "2026-12-31",
        "2026-12-15",
      ),
      [
        createRevision(1, "2026-12-01"),
        createRevision(2, "2026-12-15"),
      ],
    );

    expect(periods).toHaveLength(2);
    expect(periods[0].endDateKey).toBe("2026-12-15");
    expect(periods[1].startDateKey).toBe("2026-12-15");
    expect(periods[1].endDateKey).toBe("2026-12-15");
  });

  it("supports transitions on the earliest supported date", () => {
    const periods = resolveInclusive(
      createPeriod("0001-01-01", "0001-01-02"),
      [
        createRevision(1, "0001-01-01"),
        createRevision(2, "0001-01-01"),
      ],
    );

    expect(periods).toHaveLength(2);
    expect(periods[0].endDateKey).toBe("0001-01-01");
  });

  it("preserves default latest-revision precedence", () => {
    const revisions = [
      createRevision(1, "2026-12-01"),
      createRevision(2, "2026-12-08"),
      createRevision(3, "2026-12-08"),
    ];

    expect(
      resolveGoalAssessmentPeriods(
        createPeriod(),
        revisions,
      ),
    ).toEqual(
      resolveGoalAssessmentPeriods(
        createPeriod(),
        revisions,
        "latest_revision",
      ),
    );
  });

  it("produces deterministic results for unsorted input", () => {
    const revisions = [
      createRevision(1, "2026-12-01"),
      createRevision(2, "2026-12-08"),
      createRevision(3, "2026-12-08"),
    ];

    expect(
      resolveInclusive(createPeriod(), revisions),
    ).toEqual(
      resolveInclusive(
        createPeriod(),
        [...revisions].reverse(),
      ),
    );
  });

  it("does not mutate frozen historical inputs", () => {
    const revisions = Object.freeze([
      Object.freeze(createRevision(1, "2026-12-01")),
      Object.freeze(createRevision(2, "2026-12-08")),
    ]);

    const period = Object.freeze(createPeriod());

    const original = JSON.stringify({ revisions, period });

    resolveInclusive(period, revisions);

    expect(
      JSON.stringify({ revisions, period }),
    ).toBe(original);
  });
});
