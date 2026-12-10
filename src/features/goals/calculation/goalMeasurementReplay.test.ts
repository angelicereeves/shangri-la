import { describe, expect, it } from "vitest";

import type {
  GoalProgressReplayRecord,
} from "@/types/goalProgress";

import {
  createCompletionConfiguration,
  createIncreaseConfiguration,
  createDecreaseConfiguration,
  createAccumulationConfiguration,
  createMaintainRangeConfiguration,
  createPercentageConfiguration,
  createQualitativeConfiguration,
  createEqualMilestoneConfiguration,
  createHybridPercentageConfiguration,
  createHybridAccumulationConfiguration,
} from "../testing/measurementCompatibilityFixtures";

import {
  replayGoalMeasurementProgress,
} from "./goalMeasurementReplay";

function createRecord(
  overrides: Partial<GoalProgressReplayRecord> = {},
): GoalProgressReplayRecord {
  return {
    id: "record-1",
    sequence: 1,
    measurementRevision: 1,
    effectiveDateKey: "2026-12-01",
    operation: {
      type: "set_value",
      value: 100,
    },
    status: "effective",
    ...overrides,
  };
}

function replay(
  configuration: unknown,
  initialState: unknown,
  records: unknown,
  measurementRevision: unknown = 1,
) {
  return replayGoalMeasurementProgress({
    configuration,
    measurementRevision,
    initialState,
    records,
  });
}

function numericalState(
  mode: string,
  currentValue: number,
) {
  return {
    type: "numerical",
    mode,
    currentValue,
  };
}

function percentageState(currentPercentage: number) {
  return {
    type: "percentage",
    currentPercentage,
  };
}

const milestoneState = {
  type: "milestone",
  applicableMilestoneCount: 3,
  completedMilestoneCount: 1,
  completedWeight: null,
};

/* =========================================================
   Empty historical collections
   ========================================================= */

describe("empty measurement histories", () => {
  it.each([
    {
      configuration: createCompletionConfiguration(),
      state: {
        type: "completion",
        isComplete: true,
      },
    },
    {
      configuration: createIncreaseConfiguration(),
      state: numericalState("increase", 25),
    },
    {
      configuration: createDecreaseConfiguration(),
      state: numericalState("decrease", 25),
    },
    {
      configuration: createAccumulationConfiguration(),
      state: numericalState("accumulate", 25),
    },
    {
      configuration: createMaintainRangeConfiguration(),
      state: {
        type: "numerical",
        mode: "maintain_range",
        latestObservation: null,
        latestObservationDateKey: null,
      },
    },
    {
      configuration: createPercentageConfiguration(),
      state: percentageState(2500),
    },
    {
      configuration: createQualitativeConfiguration(),
      state: {
        type: "qualitative",
        currentAssessment: null,
        latestAssessmentDateKey: null,
      },
    },
    {
      configuration: createEqualMilestoneConfiguration(),
      state: milestoneState,
    },
    {
      configuration: createHybridPercentageConfiguration(),
      state: {
        type: "hybrid",
        milestoneComponent: milestoneState,
        secondaryComponent: percentageState(2500),
      },
    },
    {
      configuration: createHybridAccumulationConfiguration(),
      state: {
        type: "hybrid",
        milestoneComponent: milestoneState,
        secondaryComponent:
          numericalState("accumulate", 25),
      },
    },
  ])("preserves initial state for configuration %#", ({
    configuration,
    state,
  }) => {
    const result = replay(configuration, state, []);

    expect(result).toEqual({
      status: "success",
      initialState: state,
      finalState: state,
      appliedRecordCount: 0,
      excludedRecordCount: 0,
      points: [],
    });

    if (result.status === "success") {
      expect(result.initialState).not.toBe(state);
      expect(result.finalState).not.toBe(state);

      expect(result.initialState).not.toBe(
        result.finalState,
      );
    }
  });
});

/* =========================================================
   Generalized replay runtime validation
   ========================================================= */

describe("measurement replay validation", () => {
  it("rejects invalid configurations", () => {
    expect(
      replay(null, percentageState(0), []),
    ).toEqual({
      status: "error",
      errorCode: "invalid_configuration",
    });
  });

  it("rejects invalid initial states", () => {
    expect(
      replay(
        createPercentageConfiguration(),
        percentageState(10001),
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_initial_state",
    });
  });

  it("rejects incompatible initial states", () => {
    expect(
      replay(
        createPercentageConfiguration(),
        numericalState("increase", 0),
        [],
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_initial_state",
    });
  });

  it("rejects invalid measurement revision numbers", () => {
    expect(
      replay(
        createPercentageConfiguration(),
        percentageState(0),
        [],
        0,
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_revision",
    });
  });

  it("propagates malformed record diagnostics", () => {
    expect(
      replay(
        createIncreaseConfiguration(),
        numericalState("increase", 0),
        [
          {
            ...createRecord(),
            operation: null,
          },
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_record",
      recordId: "record-1",
    });
  });

  it("propagates duplicate record diagnostics", () => {
    expect(
      replay(
        createIncreaseConfiguration(),
        numericalState("increase", 0),
        [
          createRecord(),
          createRecord({ sequence: 2 }),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_record",
      recordId: "record-1",
    });
  });

  it("propagates duplicate sequence diagnostics", () => {
    expect(
      replay(
        createIncreaseConfiguration(),
        numericalState("increase", 0),
        [
          createRecord(),
          createRecord({ id: "record-2" }),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_sequence",
      recordId: "record-2",
    });
  });

  it.each(["effective", "voided"] as const)(
    "rejects mismatched revisions for %s records",
    (status) => {
      expect(
        replay(
          createIncreaseConfiguration(),
          numericalState("increase", 0),
          [
            createRecord({
              measurementRevision: 2,
              status,
            }),
          ],
        ),
      ).toEqual({
        status: "error",
        errorCode: "incompatible_revision",
        recordId: "record-1",
      });
    },
  );
});

/* =========================================================
   Numerical measurement replay integration
   ========================================================= */

describe("generalized numerical replay", () => {
  it.each([
    {
      configuration: createIncreaseConfiguration(),
      mode: "increase",
    },
    {
      configuration: createDecreaseConfiguration(),
      mode: "decrease",
    },
    {
      configuration: createAccumulationConfiguration(),
      mode: "accumulate",
    },
  ])("replays absolute values for $mode", ({
    configuration,
    mode,
  }) => {
    expect(
      replay(
        configuration,
        numericalState(mode, 25),
        [createRecord()],
      ),
    ).toEqual({
      status: "success",
      initialState: numericalState(mode, 25),
      finalState: numericalState(mode, 100),
      appliedRecordCount: 1,
      excludedRecordCount: 0,
      points: [
        {
          recordId: "record-1",
          sequence: 1,
          effectiveDateKey: "2026-12-01",
          previousState: numericalState(mode, 25),
          resultingState: numericalState(mode, 100),
        },
      ],
    });
  });

  it("replays sequential accumulation contributions", () => {
    const records = [
      createRecord({
        operation: {
          type: "add_contribution",
          amount: 100,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        operation: {
          type: "subtract_contribution",
          amount: 25,
        },
      }),
    ];

    expect(
      replay(
        createAccumulationConfiguration(),
        numericalState("accumulate", 0),
        records,
      ),
    ).toMatchObject({
      status: "success",
      finalState: numericalState("accumulate", 75),
      appliedRecordCount: 2,
      points: [
        {
          previousState:
            numericalState("accumulate", 0),
          resultingState:
            numericalState("accumulate", 100),
        },
        {
          previousState:
            numericalState("accumulate", 100),
          resultingState:
            numericalState("accumulate", 75),
        },
      ],
    });
  });

  it("preserves arithmetic failure diagnostics", () => {
    expect(
      replay(
        createAccumulationConfiguration(),
        numericalState("accumulate", 0),
        [
          createRecord({
            operation: {
              type: "subtract_contribution",
              amount: 1,
            },
          }),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "operation_application_failure",
      recordId: "record-1",
      applicationErrorCode: "arithmetic_failure",
      arithmeticErrorCode: "negative_total",
    });
  });

  it("preserves overflow diagnostics", () => {
    expect(
      replay(
        createAccumulationConfiguration(),
        numericalState(
          "accumulate",
          1_000_000_000_000,
        ),
        [
          createRecord({
            operation: {
              type: "add_contribution",
              amount: 1,
            },
          }),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "operation_application_failure",
      recordId: "record-1",
      applicationErrorCode: "arithmetic_failure",
      arithmeticErrorCode: "arithmetic_overflow",
    });
  });
});

/* =========================================================
   Percentage measurement replay
   ========================================================= */

describe("percentage measurement replay", () => {
  it("replays percentage changes chronologically", () => {
    const records = [
      createRecord({
        id: "record-1",
        sequence: 1,
        effectiveDateKey: "2026-12-08",
        operation: {
          type: "set_percentage",
          percentage: 7500,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        effectiveDateKey: "2026-12-01",
        operation: {
          type: "set_percentage",
          percentage: 2500,
        },
      }),
    ];

    expect(
      replay(
        createPercentageConfiguration(),
        percentageState(0),
        records,
      ),
    ).toMatchObject({
      status: "success",
      finalState: percentageState(7500),
      appliedRecordCount: 2,
      points: [
        {
          recordId: "record-2",
          previousState: percentageState(0),
          resultingState: percentageState(2500),
        },
        {
          recordId: "record-1",
          previousState: percentageState(2500),
          resultingState: percentageState(7500),
        },
      ],
    });
  });

  it.each([0, 1, 5000, 9999, 10000])(
    "preserves exact percentage value %i",
    (percentage) => {
      expect(
        replay(
          createPercentageConfiguration(),
          percentageState(2500),
          [
            createRecord({
              operation: {
                type: "set_percentage",
                percentage,
              },
            }),
          ],
        ),
      ).toMatchObject({
        status: "success",
        finalState: percentageState(percentage),
      });
    },
  );

  it("excludes voided percentage changes", () => {
    expect(
      replay(
        createPercentageConfiguration(),
        percentageState(2500),
        [
          createRecord({
            status: "voided",
            operation: {
              type: "set_percentage",
              percentage: 10000,
            },
          }),
        ],
      ),
    ).toMatchObject({
      status: "success",
      finalState: percentageState(2500),
      appliedRecordCount: 0,
      excludedRecordCount: 1,
      points: [],
    });
  });

  it("reconstructs percentage state after restoration", () => {
    const record = createRecord({
      operation: {
        type: "set_percentage",
        percentage: 7500,
      },
    });

    const configuration = createPercentageConfiguration();

    const original = replay(
      configuration,
      percentageState(0),
      [record],
    );

    const voided = replay(
      configuration,
      percentageState(0),
      [{ ...record, status: "voided" }],
    );

    const restored = replay(
      configuration,
      percentageState(0),
      [{ ...record, status: "effective" }],
    );

    expect(voided).toMatchObject({
      status: "success",
      finalState: percentageState(0),
    });

    expect(restored).toEqual(original);
  });
});

/* =========================================================
   Qualitative measurement replay
   ========================================================= */

describe("qualitative measurement replay", () => {
  const initialState = {
    type: "qualitative",
    currentAssessment: null,
    latestAssessmentDateKey: null,
  };

  it.each([1, 2, 3, 4, 5] as const)(
    "replays assessment rating %i",
    (assessment) => {
      expect(
        replay(
          createQualitativeConfiguration(),
          initialState,
          [
            createRecord({
              operation: {
                type: "record_assessment",
                assessment,
              },
            }),
          ],
        ),
      ).toMatchObject({
        status: "success",
        finalState: {
          type: "qualitative",
          currentAssessment: assessment,
          latestAssessmentDateKey: "2026-12-01",
        },
      });
    },
  );

  it("uses the latest effective assessment date", () => {
    const records = [
      createRecord({
        effectiveDateKey: "2026-12-08",
        operation: {
          type: "record_assessment",
          assessment: 5,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        effectiveDateKey: "2026-12-01",
        operation: {
          type: "record_assessment",
          assessment: 2,
        },
      }),
    ];

    expect(
      replay(
        createQualitativeConfiguration(),
        initialState,
        records,
      ),
    ).toMatchObject({
      status: "success",
      finalState: {
        type: "qualitative",
        currentAssessment: 5,
        latestAssessmentDateKey: "2026-12-08",
      },
    });
  });

  it("uses sequence order for same-day assessments", () => {
    const records = [
      createRecord({
        id: "record-2",
        sequence: 2,
        operation: {
          type: "record_assessment",
          assessment: 4,
        },
      }),
      createRecord({
        operation: {
          type: "record_assessment",
          assessment: 2,
        },
      }),
    ];

    expect(
      replay(
        createQualitativeConfiguration(),
        initialState,
        records,
      ),
    ).toMatchObject({
      status: "success",
      finalState: {
        currentAssessment: 4,
        latestAssessmentDateKey: "2026-12-01",
      },
    });
  });

  it("preserves the previous assessment after voiding the latest", () => {
    const records = [
      createRecord({
        operation: {
          type: "record_assessment",
          assessment: 3,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        effectiveDateKey: "2026-12-08",
        status: "voided",
        operation: {
          type: "record_assessment",
          assessment: 5,
        },
      }),
    ];

    expect(
      replay(
        createQualitativeConfiguration(),
        initialState,
        records,
      ),
    ).toMatchObject({
      status: "success",
      finalState: {
        currentAssessment: 3,
        latestAssessmentDateKey: "2026-12-01",
      },
      appliedRecordCount: 1,
      excludedRecordCount: 1,
    });
  });
});

/* =========================================================
   Maintain-range observation replay
   ========================================================= */

describe("maintain-range measurement replay", () => {
  const initialState = {
    type: "numerical",
    mode: "maintain_range",
    latestObservation: null,
    latestObservationDateKey: null,
  };

  it.each([
    -1_000_000_000_000,
    -100,
    0,
    100,
    1_000_000_000_000,
  ])("preserves exact observation value %i", (value) => {
    expect(
      replay(
        createMaintainRangeConfiguration(),
        initialState,
        [
          createRecord({
            operation: {
              type: "record_observation",
              value,
              assessmentSlotKey: "2026-12-01",
            },
          }),
        ],
      ),
    ).toMatchObject({
      status: "success",
      finalState: {
        type: "numerical",
        mode: "maintain_range",
        latestObservation: value,
        latestObservationDateKey: "2026-12-01",
      },
    });
  });

  it("reconstructs observations in effective date order", () => {
    const records = [
      createRecord({
        effectiveDateKey: "2026-12-08",
        operation: {
          type: "record_observation",
          value: 75,
          assessmentSlotKey: "2026-12-08",
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        operation: {
          type: "record_observation",
          value: 50,
          assessmentSlotKey: "2026-12-01",
        },
      }),
    ];

    expect(
      replay(
        createMaintainRangeConfiguration(),
        initialState,
        records,
      ),
    ).toMatchObject({
      status: "success",
      finalState: {
        latestObservation: 75,
        latestObservationDateKey: "2026-12-08",
      },
      points: [
        {
          recordId: "record-2",
          resultingState: {
            latestObservation: 50,
          },
        },
        {
          recordId: "record-1",
          previousState: {
            latestObservation: 50,
          },
          resultingState: {
            latestObservation: 75,
          },
        },
      ],
    });
  });

  it("returns to the initial state when all observations are voided", () => {
    expect(
      replay(
        createMaintainRangeConfiguration(),
        initialState,
        [
          createRecord({
            status: "voided",
            operation: {
              type: "record_observation",
              value: 50,
              assessmentSlotKey: "2026-12-01",
            },
          }),
        ],
      ),
    ).toMatchObject({
      status: "success",
      finalState: initialState,
      appliedRecordCount: 0,
      excludedRecordCount: 1,
    });
  });

  it("preserves zero as an actual observation rather than missing data", () => {
    expect(
      replay(
        createMaintainRangeConfiguration(),
        initialState,
        [
          createRecord({
            operation: {
              type: "record_observation",
              value: 0,
              assessmentSlotKey: "2026-12-01",
            },
          }),
        ],
      ),
    ).toMatchObject({
      status: "success",
      finalState: {
        latestObservation: 0,
        latestObservationDateKey: "2026-12-01",
      },
    });
  });
});

/* =========================================================
   Hybrid measurement replay
   ========================================================= */

describe("hybrid measurement replay", () => {
  it("replays percentage changes without altering milestones", () => {
    const initialState = {
      type: "hybrid",
      milestoneComponent: milestoneState,
      secondaryComponent: percentageState(2500),
    };

    const records = [5000, 7500, 10000].map(
      (percentage, index) =>
        createRecord({
          id: `record-${index + 1}`,
          sequence: index + 1,
          operation: {
            type: "set_percentage",
            percentage,
          },
        }),
    );

    const result = replay(
      createHybridPercentageConfiguration(),
      initialState,
      records,
    );

    expect(result).toMatchObject({
      status: "success",
      finalState: {
        type: "hybrid",
        milestoneComponent: milestoneState,
        secondaryComponent: percentageState(10000),
      },
      appliedRecordCount: 3,
    });

    if (result.status !== "success") {
      throw new Error("Unexpected replay failure.");
    }

    for (const point of result.points) {
      expect(point.previousState).toMatchObject({
        milestoneComponent: milestoneState,
      });

      expect(point.resultingState).toMatchObject({
        milestoneComponent: milestoneState,
      });
    }
  });

  it("replays mixed accumulation operations", () => {
    const initialState = {
      type: "hybrid",
      milestoneComponent: milestoneState,
      secondaryComponent:
        numericalState("accumulate", 100),
    };

    const operations: GoalProgressReplayRecord["operation"][] = [
      { type: "add_contribution", amount: 50 },
      { type: "subtract_contribution", amount: 25 },
      { type: "set_value", value: 500 },
      { type: "add_contribution", amount: 75 },
    ];

    const records = operations.map(
      (operation, index) =>
        createRecord({
          id: `record-${index + 1}`,
          sequence: index + 1,
          operation,
        }),
    );

    expect(
      replay(
        createHybridAccumulationConfiguration(),
        initialState,
        records,
      ),
    ).toMatchObject({
      status: "success",
      finalState: {
        type: "hybrid",
        milestoneComponent: milestoneState,
        secondaryComponent:
          numericalState("accumulate", 575),
      },
      appliedRecordCount: 4,
    });
  });

  it("preserves custom milestone weights during replay", () => {
    const configuration =
      createHybridAccumulationConfiguration({
        milestoneComponent: {
          weightingMode: "custom",
        },
      });

    const customMilestoneState = {
      type: "milestone",
      applicableMilestoneCount: 2,
      completedMilestoneCount: 1,
      completedWeight: 6000,
    };

    const initialState = {
      type: "hybrid",
      milestoneComponent: customMilestoneState,
      secondaryComponent:
        numericalState("accumulate", 100),
    };

    expect(
      replay(configuration, initialState, [
        createRecord({
          operation: {
            type: "add_contribution",
            amount: 50,
          },
        }),
      ]),
    ).toMatchObject({
      status: "success",
      finalState: {
        milestoneComponent: customMilestoneState,
        secondaryComponent:
          numericalState("accumulate", 150),
      },
    });
  });

  it("preserves hybrid arithmetic failure diagnostics", () => {
    expect(
      replay(
        createHybridAccumulationConfiguration(),
        {
          type: "hybrid",
          milestoneComponent: milestoneState,
          secondaryComponent:
            numericalState("accumulate", 25),
        },
        [
          createRecord({
            operation: {
              type: "subtract_contribution",
              amount: 26,
            },
          }),
        ],
      ),
    ).toEqual({
      status: "error",
      errorCode: "operation_application_failure",
      recordId: "record-1",
      applicationErrorCode: "arithmetic_failure",
      arithmeticErrorCode: "negative_total",
    });
  });
});

/* =========================================================
   Lifecycle and structural operation boundaries
   ========================================================= */

describe("measurement replay operation boundaries", () => {
  it.each(["effective", "voided"] as const)(
    "rejects ordinary %s completion records",
    (status) => {
      expect(
        replay(
          createCompletionConfiguration(),
          {
            type: "completion",
            isComplete: false,
          },
          [createRecord({ status })],
        ),
      ).toEqual({
        status: "error",
        errorCode: "incompatible_operation",
        recordId: "record-1",
        compatibilityReason:
          "measurement_requires_lifecycle_operation",
      });
    },
  );

  it.each(["effective", "voided"] as const)(
    "rejects ordinary %s milestone records",
    (status) => {
      expect(
        replay(
          createEqualMilestoneConfiguration(),
          milestoneState,
          [createRecord({ status })],
        ),
      ).toEqual({
        status: "error",
        errorCode: "incompatible_operation",
        recordId: "record-1",
        compatibilityReason:
          "measurement_requires_milestone_operation",
      });
    },
  );

  it.each(["effective", "voided"] as const)(
    "rejects incompatible %s hybrid operations",
    (status) => {
      expect(
        replay(
          createHybridPercentageConfiguration(),
          {
            type: "hybrid",
            milestoneComponent: milestoneState,
            secondaryComponent: percentageState(2500),
          },
          [
            createRecord({
              status,
              operation: {
                type: "add_contribution",
                amount: 50,
              },
            }),
          ],
        ),
      ).toEqual({
        status: "error",
        errorCode: "incompatible_operation",
        recordId: "record-1",
        compatibilityReason:
          "incompatible_progress_operation",
      });
    },
  );
});

/* =========================================================
   Hybrid directional measurement replay
   ========================================================= */

describe("hybrid directional measurement replay", () => {
  it.each(["increase", "decrease"] as const)(
    "replays hybrid %s measurements",
    async (mode) => {
      const {
        createHybridIncreaseConfiguration,
        createHybridDecreaseConfiguration,
      } = await import(
        "../testing/measurementCompatibilityFixtures"
      );

      const configuration =
        mode === "increase"
          ? createHybridIncreaseConfiguration()
          : createHybridDecreaseConfiguration();

      const initialState = {
        type: "hybrid",
        milestoneComponent: milestoneState,
        secondaryComponent:
          numericalState(mode, 100),
      };

      const values =
        mode === "increase"
          ? [150, 200, 250]
          : [75, 50, 25];

      const records = values.map(
        (value, index) =>
          createRecord({
            id: `record-${index + 1}`,
            sequence: index + 1,
            operation: {
              type: "set_value",
              value,
            },
          }),
      );

      const result = replay(
        configuration,
        initialState,
        records,
      );

      expect(result).toMatchObject({
        status: "success",
        appliedRecordCount: 3,
        finalState: {
          type: "hybrid",
          milestoneComponent: milestoneState,
          secondaryComponent:
            numericalState(mode, values[2]),
        },
      });

      if (result.status !== "success") {
        throw new Error("Unexpected replay failure.");
      }

      for (const point of result.points) {
        expect(point.resultingState).toMatchObject({
          milestoneComponent: milestoneState,
        });
      }
    },
  );
});

/* =========================================================
   Historical snapshot isolation
   ========================================================= */

describe("measurement replay snapshot isolation", () => {
  it("isolates nested hybrid state snapshots", () => {
    const initialState = {
      type: "hybrid",
      milestoneComponent: {
        ...milestoneState,
      },
      secondaryComponent: percentageState(0),
    };

    const records = [2500, 5000, 7500].map(
      (percentage, index) =>
        createRecord({
          id: `record-${index + 1}`,
          sequence: index + 1,
          operation: {
            type: "set_percentage",
            percentage,
          },
        }),
    );

    const result = replay(
      createHybridPercentageConfiguration(),
      initialState,
      records,
    );

    if (result.status !== "success") {
      throw new Error("Unexpected replay failure.");
    }

    const snapshots = [
      result.initialState,
      result.finalState,
      ...result.points.flatMap((point) => [
        point.previousState,
        point.resultingState,
      ]),
    ];

    expect(new Set(snapshots).size).toBe(
      snapshots.length,
    );

    const hybridSnapshots = snapshots.map((state) => {
      if (state.type !== "hybrid") {
        throw new Error("Expected hybrid state.");
      }

      return state;
    });

    expect(
      new Set(
        hybridSnapshots.map(
          (state) => state.milestoneComponent,
        ),
      ).size,
    ).toBe(snapshots.length);

    expect(
      new Set(
        hybridSnapshots.map(
          (state) => state.secondaryComponent,
        ),
      ).size,
    ).toBe(snapshots.length);

    hybridSnapshots[0]
      .milestoneComponent
      .completedMilestoneCount = 2;

    for (const state of hybridSnapshots.slice(1)) {
      expect(
        state.milestoneComponent.completedMilestoneCount,
      ).toBe(1);
    }

    expect(
      initialState.milestoneComponent.completedMilestoneCount,
    ).toBe(1);
  });

  it("isolates adjacent historical snapshots", () => {
    const result = replay(
      createPercentageConfiguration(),
      percentageState(0),
      [2500, 5000].map(
        (percentage, index) =>
          createRecord({
            id: `record-${index + 1}`,
            sequence: index + 1,
            operation: {
              type: "set_percentage",
              percentage,
            },
          }),
      ),
    );

    if (result.status !== "success") {
      throw new Error("Unexpected replay failure.");
    }

    const first = result.points[0].resultingState;
    const second = result.points[1].previousState;

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    if (first.type !== "percentage") {
      throw new Error("Expected percentage state.");
    }

    first.currentPercentage = 9999;

    expect(second).toEqual(
      percentageState(2500),
    );

    expect(result.finalState).toEqual(
      percentageState(5000),
    );
  });

  it("returns independent results across replay calls", () => {
    const configuration =
      createHybridPercentageConfiguration();

    const initialState = {
      type: "hybrid",
      milestoneComponent: milestoneState,
      secondaryComponent: percentageState(0),
    };

    const records = [
      createRecord({
        operation: {
          type: "set_percentage",
          percentage: 5000,
        },
      }),
    ];

    const first = replay(
      configuration,
      initialState,
      records,
    );

    const second = replay(
      configuration,
      initialState,
      records,
    );

    expect(first).toEqual(second);

    if (
      first.status !== "success" ||
      second.status !== "success"
    ) {
      throw new Error("Unexpected replay failure.");
    }

    expect(first.finalState).not.toBe(
      second.finalState,
    );

    if (first.finalState.type !== "hybrid") {
      throw new Error("Expected hybrid state.");
    }

    first.finalState
      .milestoneComponent
      .completedMilestoneCount = 2;

    expect(second.finalState).toMatchObject({
      milestoneComponent: {
        completedMilestoneCount: 1,
      },
    });
  });
});

describe("measurement replay input immutability", () => {
  it("preserves deeply frozen hybrid input state", () => {
    const configuration = Object.freeze(
      createHybridPercentageConfiguration(),
    );

    const initialState = Object.freeze({
      type: "hybrid",
      milestoneComponent: Object.freeze({
        ...milestoneState,
      }),
      secondaryComponent: Object.freeze(
        percentageState(0),
      ),
    });

    const record = createRecord({
      operation: {
        type: "set_percentage",
        percentage: 5000,
      },
    });

    Object.freeze(record.operation);
    Object.freeze(record);

    const records = Object.freeze([record]);

    const originalState =
      structuredClone(initialState);

    const originalRecords =
      structuredClone(records);

    expect(
      replay(configuration, initialState, records),
    ).toMatchObject({
      status: "success",
      finalState: {
        secondaryComponent: percentageState(5000),
      },
    });

    expect(initialState).toEqual(originalState);
    expect(records).toEqual(originalRecords);
  });

  it("preserves inputs after failed hybrid arithmetic", () => {
    const initialState = {
      type: "hybrid",
      milestoneComponent: {
        ...milestoneState,
      },
      secondaryComponent:
        numericalState("accumulate", 0),
    };

    const records = [
      createRecord({
        operation: {
          type: "add_contribution",
          amount: 100,
        },
      }),
      createRecord({
        id: "record-2",
        sequence: 2,
        operation: {
          type: "subtract_contribution",
          amount: 101,
        },
      }),
    ];

    const originalState =
      structuredClone(initialState);

    const originalRecords =
      structuredClone(records);

    expect(
      replay(
        createHybridAccumulationConfiguration(),
        initialState,
        records,
      ),
    ).toMatchObject({
      status: "error",
      errorCode: "operation_application_failure",
      recordId: "record-2",
      arithmeticErrorCode: "negative_total",
    });

    expect(initialState).toEqual(originalState);
    expect(records).toEqual(originalRecords);
  });
});

/* =========================================================
   Large generalized measurement histories
   ========================================================= */

describe("large measurement histories", () => {
  it("replays 10000 hybrid accumulation records", () => {
    const initialState = {
      type: "hybrid",
      milestoneComponent: milestoneState,
      secondaryComponent:
        numericalState("accumulate", 0),
    };

    const records = Array.from(
      { length: 10000 },
      (_, index) =>
        createRecord({
          id: `record-${index + 1}`,
          sequence: index + 1,
          status:
            (index + 1) % 5 === 0
              ? "voided"
              : "effective",
          operation: {
            type: "add_contribution",
            amount: 2,
          },
        }),
    ).reverse();

    const result = replay(
      createHybridAccumulationConfiguration(),
      initialState,
      records,
    );

    expect(result).toMatchObject({
      status: "success",
      appliedRecordCount: 8000,
      excludedRecordCount: 2000,
      finalState: {
        type: "hybrid",
        milestoneComponent: milestoneState,
        secondaryComponent:
          numericalState("accumulate", 16000),
      },
    });

    if (result.status !== "success") {
      throw new Error("Unexpected replay failure.");
    }

    expect(result.points).toHaveLength(8000);
    expect(result.points[0].sequence).toBe(1);
    expect(result.points[7999].sequence).toBe(9999);

    expect(records[0].sequence).toBe(10000);
  });

  it("reconstructs identical states regardless of input order", () => {
    const configuration =
      createHybridAccumulationConfiguration();

    const initialState = {
      type: "hybrid",
      milestoneComponent: milestoneState,
      secondaryComponent:
        numericalState("accumulate", 0),
    };

    const records = Array.from(
      { length: 100 },
      (_, index) =>
        createRecord({
          id: `record-${index + 1}`,
          sequence: index + 1,
          operation: {
            type: "add_contribution",
            amount: index + 1,
          },
        }),
    );

    const forward = replay(
      configuration,
      initialState,
      records,
    );

    const reversed = replay(
      configuration,
      initialState,
      [...records].reverse(),
    );

    const reordered = replay(
      configuration,
      initialState,
      [
        ...records.slice(50),
        ...records.slice(0, 50),
      ],
    );

    expect(forward).toMatchObject({
      status: "success",
      finalState: {
        secondaryComponent:
          numericalState("accumulate", 5050),
      },
    });

    expect(forward).toEqual(reversed);
    expect(forward).toEqual(reordered);
  });
});

/* =========================================================
   Numerical and generalized replay equivalence
   ========================================================= */

describe("numerical replay equivalence", () => {
  it.each([
    {
      configuration: createIncreaseConfiguration(),
      mode: "increase",
    },
    {
      configuration: createDecreaseConfiguration(),
      mode: "decrease",
    },
    {
      configuration: createAccumulationConfiguration(),
      mode: "accumulate",
    },
  ])("matches specialized $mode replay", async ({
    configuration,
    mode,
  }) => {
    const {
      replayGoalNumericalProgress,
    } = await import("./goalNumericalReplay");

    const records = [100, 200, 300, 400].map(
      (value, index) =>
        createRecord({
          id: `record-${index + 1}`,
          sequence: index + 1,
          status:
            index === 1
              ? "voided"
              : "effective",
          operation: {
            type: "set_value",
            value,
          },
        }),
    ).reverse();

    const numerical =
      replayGoalNumericalProgress({
        configuration,
        measurementRevision: 1,
        initialValue: 25,
        records,
      });

    const generalized = replay(
      configuration,
      numericalState(mode, 25),
      records,
    );

    if (
      numerical.status !== "success" ||
      generalized.status !== "success"
    ) {
      throw new Error("Unexpected replay failure.");
    }

    expect(generalized.initialState).toEqual(
      numericalState(mode, numerical.initialValue),
    );

    expect(generalized.finalState).toEqual(
      numericalState(mode, numerical.finalValue),
    );

    expect(generalized.appliedRecordCount).toBe(
      numerical.appliedRecordCount,
    );

    expect(generalized.excludedRecordCount).toBe(
      numerical.excludedRecordCount,
    );

    expect(generalized.points).toEqual(
      numerical.points.map((point) => ({
        recordId: point.recordId,
        sequence: point.sequence,
        effectiveDateKey: point.effectiveDateKey,
        previousState:
          numericalState(mode, point.previousValue),
        resultingState:
          numericalState(mode, point.resultingValue),
      })),
    );
  });

  it("matches specialized mixed accumulation replay", async () => {
    const {
      replayGoalNumericalProgress,
    } = await import("./goalNumericalReplay");

    const configuration =
      createAccumulationConfiguration();

    const operations: GoalProgressReplayRecord["operation"][] = [
      { type: "add_contribution", amount: 100 },
      { type: "subtract_contribution", amount: 25 },
      { type: "set_value", value: 250 },
      { type: "add_contribution", amount: 50 },
    ];

    const records = operations.map(
      (operation, index) =>
        createRecord({
          id: `record-${index + 1}`,
          sequence: index + 1,
          operation,
        }),
    );

    const numerical =
      replayGoalNumericalProgress({
        configuration,
        measurementRevision: 1,
        initialValue: 0,
        records,
      });

    const generalized = replay(
      configuration,
      numericalState("accumulate", 0),
      records,
    );

    expect(numerical).toMatchObject({
      status: "success",
      finalValue: 300,
    });

    expect(generalized).toMatchObject({
      status: "success",
      finalState:
        numericalState("accumulate", 300),
    });

    if (
      numerical.status !== "success" ||
      generalized.status !== "success"
    ) {
      throw new Error("Unexpected replay failure.");
    }

    expect(generalized.points).toEqual(
      numerical.points.map((point) => ({
        recordId: point.recordId,
        sequence: point.sequence,
        effectiveDateKey: point.effectiveDateKey,
        previousState:
          numericalState(
            "accumulate",
            point.previousValue,
          ),
        resultingState:
          numericalState(
            "accumulate",
            point.resultingValue,
          ),
      })),
    );
  });
});
