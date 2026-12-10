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
  createIncreaseConfiguration,
  createAccumulationConfiguration,
  createEqualMilestoneConfiguration,
  createCustomMilestoneConfiguration,
  createHybridIncreaseConfiguration,
  createInitialMeasurementState,
  createMeasurementAllocation,
} from "../testing/measurementCompatibilityFixtures";

import {
  createStructuralRevision,
} from "../testing/revisionIntegrityFixtures";

import {
  replayGoalMeasurementHistory,
} from "./goalMeasurementHistoryReplay";

import type {
  GoalMeasurementHistoryReplayInput,
} from "./goalMeasurementHistoryReplay";

/* =========================================================
   Test fixtures
   ========================================================= */

function createRevision(
  revision: number,
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createMeasurementRevision({
    revision,
    configuration: createIncreaseConfiguration(),
    ...overrides,
  });
}

function createInheritedRevision(
  revision: number,
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createRevision(revision, {
    transition: {
      type: "inherited",
      sourceRevision: revision - 1,
    },
    ...overrides,
  });
}

function createConvertedRevision(
  revision: number,
  numerator = 2,
  denominator = 1,
): GoalMeasurementRevision {
  return createRevision(revision, {
    transition: {
      type: "converted",
      sourceRevision: revision - 1,
      numerator,
      denominator,
      roundingMode: "reject",
    },
  });
}

function createRecord(
  sequence: number,
  measurementRevision: number,
  value: number,
  overrides: Partial<GoalProgressReplayRecord> = {},
): GoalProgressReplayRecord {
  return {
    id: `record-${sequence}`,
    sequence,
    measurementRevision,
    effectiveDateKey: "2026-12-07",
    operation: {
      type: "set_value",
      value,
    },
    status: "effective",
    ...overrides,
  };
}

function numericalState(currentValue: number) {
  return {
    type: "numerical",
    mode: "increase",
    currentValue,
  };
}

function createInput(
  overrides: Partial<
    GoalMeasurementHistoryReplayInput
  > = {},
): GoalMeasurementHistoryReplayInput {
  return {
    userId: "user-1",
    goalId: "goal-1",
    measurementRevisions: [
      createRevision(1),
    ],
    records: [],
    ...overrides,
  };
}

function createDerivedFixture(
  configuration:
    GoalMeasurementRevision["configuration"] =
      createEqualMilestoneConfiguration(),
) {
  const allocation =
    createMeasurementAllocation(configuration);

  if (allocation === undefined) {
    throw new Error(
      "Expected milestone allocation.",
    );
  }

  const revision = createRevision(2, {
    configuration,
    milestoneAllocation: allocation,
    transition: {
      type: "derived",
      structuralVersion: 1,
    },
  });

  const ids =
    allocation.type === "equal"
      ? allocation.applicableMilestoneIds
      : allocation.weights.map(
          (entry) => entry.milestoneId,
        );

  const structuralRevision =
    createStructuralRevision({
      structuralVersion: 1,
      milestones: ids.map((milestoneId) => ({
        milestoneId,
        dependencyIds: [],
        isApplicable: true,
        isArchived: false,
      })),
      milestoneAllocation: allocation,
    });

  return {
    revision,

    evidence: {
      measurementRevision: 2,
      structuralRevision,
      completionEvidence: ids.map(
        (milestoneId, index) => ({
          milestoneId,
          isComplete: index === 0,
        }),
      ),
    },
  };
}

function deepFreeze<T>(value: T): T {
  if (
    value !== null &&
    typeof value === "object" &&
    !Object.isFrozen(value)
  ) {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }

    Object.freeze(value);
  }

  return value;
}

/* =========================================================
   Initial revision reconstruction
   ========================================================= */

describe("initial measurement history replay", () => {
  it("reconstructs an empty initial revision", () => {
    const result =
      replayGoalMeasurementHistory(createInput());

    expect(result).toEqual({
      status: "success",
      initialState: numericalState(0),
      finalState: numericalState(0),
      finalMeasurementRevision: 1,
      revisionCount: 1,
      appliedRecordCount: 0,
      excludedRecordCount: 0,
      segments: [
        {
          status: "success",
          measurementRevision: 1,
          transitionType: "initial",
          initialState: numericalState(0),
          finalState: numericalState(0),
          appliedRecordCount: 0,
          excludedRecordCount: 0,
          points: [],
        },
      ],
    });
  });

  it("reconstructs initial revision progress", () => {
    const result = replayGoalMeasurementHistory(
      createInput({
        records: [
          createRecord(1, 1, 25),
          createRecord(2, 1, 75),
        ],
      }),
    );

    expect(result).toMatchObject({
      status: "success",
      initialState: numericalState(0),
      finalState: numericalState(75),
      revisionCount: 1,
      appliedRecordCount: 2,
      excludedRecordCount: 0,
    });
  });

  it("retains individual progress replay points", () => {
    const result = replayGoalMeasurementHistory(
      createInput({
        records: [
          createRecord(1, 1, 25),
          createRecord(2, 1, 75),
        ],
      }),
    );

    if (result.status !== "success") {
      throw new Error("Expected successful replay.");
    }

    expect(result.segments[0]?.points).toEqual([
      {
        recordId: "record-1",
        sequence: 1,
        effectiveDateKey: "2026-12-07",
        previousState: numericalState(0),
        resultingState: numericalState(25),
      },
      {
        recordId: "record-2",
        sequence: 2,
        effectiveDateKey: "2026-12-07",
        previousState: numericalState(25),
        resultingState: numericalState(75),
      },
    ]);
  });
});

/* =========================================================
   Inherited measurement transitions
   ========================================================= */

describe("inherited historical replay", () => {
  it("inherits reconstructed preceding progress", () => {
    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1),
          createInheritedRevision(2),
        ],
        records: [
          createRecord(1, 1, 65),
        ],
      }),
    );

    expect(result).toMatchObject({
      status: "success",
      finalState: numericalState(65),
      finalMeasurementRevision: 2,
      revisionCount: 2,
      appliedRecordCount: 1,
    });
  });

  it("applies destination records after inheritance", () => {
    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1),
          createInheritedRevision(2),
        ],
        records: [
          createRecord(1, 1, 65),
          createRecord(2, 2, 90),
        ],
      }),
    );

    if (result.status !== "success") {
      throw new Error("Expected successful replay.");
    }

    expect(result.segments[1]).toMatchObject({
      transitionType: "inherited",
      initialState: numericalState(65),
      finalState: numericalState(90),
    });

    expect(result.finalState)
      .toEqual(numericalState(90));
  });

  it("propagates state through empty inherited revisions", () => {
    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1),
          createInheritedRevision(2),
          createInheritedRevision(3),
          createInheritedRevision(4),
        ],
        records: [
          createRecord(1, 1, 80),
        ],
      }),
    );

    expect(result).toMatchObject({
      status: "success",
      finalState: numericalState(80),
      finalMeasurementRevision: 4,
      revisionCount: 4,
      appliedRecordCount: 1,
    });
  });

  it("preserves progress when the numerical target changes", () => {
    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1),
          createInheritedRevision(2, {
            configuration:
              createIncreaseConfiguration({
                target: 200,
              }),
          }),
        ],
        records: [
          createRecord(1, 1, 75),
        ],
      }),
    );

    expect(result).toMatchObject({
      status: "success",
      finalState: numericalState(75),
    });
  });

  it("rejects incompatible inherited measurement semantics", () => {
    expect(
      replayGoalMeasurementHistory(
        createInput({
          measurementRevisions: [
            createRevision(1),
            createInheritedRevision(2, {
              configuration:
                createIncreaseConfiguration({
                  unit: "kilograms",
                }),
            }),
          ],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode: "transition_failure",
      measurementRevision: 2,
      transitionErrorCode: "numerical_unit_changed",
    });
  });
});

/* =========================================================
   Converted measurement transitions
   ========================================================= */

describe("converted historical replay", () => {
  it("converts reconstructed preceding progress", () => {
    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1),
          createConvertedRevision(2, 2, 1),
        ],
        records: [
          createRecord(1, 1, 40),
        ],
      }),
    );

    expect(result).toMatchObject({
      status: "success",
      finalState: numericalState(80),
      finalMeasurementRevision: 2,
    });
  });

  it("supports consecutive exact conversions", () => {
    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1),
          createConvertedRevision(2, 2, 1),
          createConvertedRevision(3, 3, 1),
        ],
        records: [
          createRecord(1, 1, 10),
        ],
      }),
    );

    if (result.status !== "success") {
      throw new Error("Expected successful replay.");
    }

    expect(
      result.segments.map(
        (segment) => segment.finalState,
      ),
    ).toEqual([
      numericalState(10),
      numericalState(20),
      numericalState(60),
    ]);
  });

  it("applies destination records after conversion", () => {
    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1),
          createConvertedRevision(2),
        ],
        records: [
          createRecord(1, 1, 25),
          createRecord(2, 2, 90),
        ],
      }),
    );

    if (result.status !== "success") {
      throw new Error("Expected successful replay.");
    }

    expect(result.segments[1]).toMatchObject({
      initialState: numericalState(50),
      finalState: numericalState(90),
    });
  });

  it("rejects inexact conversion when rounding is prohibited", () => {
    expect(
      replayGoalMeasurementHistory(
        createInput({
          measurementRevisions: [
            createRevision(1),
            createConvertedRevision(2, 1, 2),
          ],
          records: [
            createRecord(1, 1, 5),
          ],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode: "transition_failure",
      measurementRevision: 2,
      transitionErrorCode: "rounding_required",
    });
  });
});

/* =========================================================
   Explicit reset transitions
   ========================================================= */

describe("explicit reset historical replay", () => {
  it("replaces preceding measurement state", () => {
    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1),
          createRevision(2, {
            transition: {
              type: "explicit_reset",
              initialState: {
                type: "numerical",
                mode: "increase",
                currentValue: 15,
              },
            },
          }),
        ],
        records: [
          createRecord(1, 1, 90),
        ],
      }),
    );

    expect(result).toMatchObject({
      status: "success",
      finalState: numericalState(15),
      revisionCount: 2,
      appliedRecordCount: 1,
    });
  });

  it("inherits reset state rather than earlier progress", () => {
    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1),
          createRevision(2),
          createInheritedRevision(3),
        ],
        records: [
          createRecord(1, 1, 90),
        ],
      }),
    );

    expect(result).toMatchObject({
      status: "success",
      finalState: numericalState(0),
      finalMeasurementRevision: 3,
    });
  });

  it("supports resetting to a different measurement type", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1),
          createRevision(2, {
            configuration,
          }),
        ],
        records: [
          createRecord(1, 1, 90),
        ],
      }),
    );

    expect(result).toMatchObject({
      status: "success",
      finalState: {
        type: "milestone",
        applicableMilestoneCount: 2,
        completedMilestoneCount: 0,
        completedWeight: null,
      },
    });
  });
});

/* =========================================================
   Mixed transition histories
   ========================================================= */

describe("mixed historical transitions", () => {
  it("executes inherited, converted, and reset transitions sequentially", () => {
    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1),
          createInheritedRevision(2),
          createConvertedRevision(3),
          createRevision(4),
          createInheritedRevision(5),
        ],
        records: [
          createRecord(1, 1, 20),
          createRecord(2, 2, 30),
          createRecord(3, 4, 45),
        ],
      }),
    );

    if (result.status !== "success") {
      throw new Error("Expected successful replay.");
    }

    expect(
      result.segments.map(
        (segment) => segment.transitionType,
      ),
    ).toEqual([
      "initial",
      "inherited",
      "converted",
      "explicit_reset",
      "inherited",
    ]);

    expect(
      result.segments.map(
        (segment) => segment.finalState,
      ),
    ).toEqual([
      numericalState(20),
      numericalState(30),
      numericalState(60),
      numericalState(45),
      numericalState(45),
    ]);

    expect(result.appliedRecordCount).toBe(3);
    expect(result.revisionCount).toBe(5);
  });
});

/* =========================================================
   Derived historical transitions
   ========================================================= */

describe("derived historical replay", () => {
  it.each([
    {
      configuration:
        createEqualMilestoneConfiguration(),
      completedWeight: null,
    },
    {
      configuration:
        createCustomMilestoneConfiguration(),
      completedWeight: 6000,
    },
  ])(
    "reconstructs milestone progress from historical evidence",
    ({ configuration, completedWeight }) => {
      const fixture =
        createDerivedFixture(configuration);

      const result = replayGoalMeasurementHistory(
        createInput({
          measurementRevisions: [
            createRevision(1, { configuration }),
            fixture.revision,
          ],
          derivationEvidence: [
            fixture.evidence,
          ],
        }),
      );

      expect(result).toMatchObject({
        status: "success",
        finalMeasurementRevision: 2,
        finalState: {
          type: "milestone",
          applicableMilestoneCount: 2,
          completedMilestoneCount: 1,
          completedWeight,
        },
      });
    },
  );

  it("propagates derived milestone state into inheritance", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    const fixture =
      createDerivedFixture(configuration);

    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1, { configuration }),
          fixture.revision,
          createInheritedRevision(3, {
            configuration,
          }),
        ],
        derivationEvidence: [
          fixture.evidence,
        ],
      }),
    );

    expect(result).toMatchObject({
      status: "success",
      finalMeasurementRevision: 3,
      finalState: {
        type: "milestone",
        applicableMilestoneCount: 2,
        completedMilestoneCount: 1,
        completedWeight: null,
      },
    });
  });

  it("preserves reconstructed hybrid secondary progress", () => {
    const configuration =
      createHybridIncreaseConfiguration();

    const fixture =
      createDerivedFixture(configuration);

    const initialState =
      createInitialMeasurementState(configuration);

    if (
      initialState.type !== "hybrid" ||
      initialState.secondaryComponent.type !== "numerical"
    ) {
      throw new Error("Expected hybrid state.");
    }

    initialState.secondaryComponent.currentValue = 75;

    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1, {
            configuration,
            transition: {
              type: "initial",
              initialState,
            },
          }),
          fixture.revision,
        ],
        derivationEvidence: [
          fixture.evidence,
        ],
      }),
    );

    expect(result).toMatchObject({
      status: "success",
      finalState: {
        type: "hybrid",
        milestoneComponent: {
          type: "milestone",
          applicableMilestoneCount: 2,
          completedMilestoneCount: 1,
          completedWeight: null,
        },
        secondaryComponent: numericalState(75),
      },
    });
  });

  it("uses separate evidence for revisions sharing a structural version", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    const fixture =
      createDerivedFixture(configuration);

    const thirdRevision = createRevision(3, {
      configuration,
      transition: {
        type: "derived",
        structuralVersion: 1,
      },
    });

    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1, { configuration }),
          fixture.revision,
          thirdRevision,
        ],
        derivationEvidence: [
          fixture.evidence,
          {
            ...fixture.evidence,
            measurementRevision: 3,
            completionEvidence:
              fixture.evidence.completionEvidence.map(
                (entry) => ({
                  ...entry,
                  isComplete: true,
                }),
              ),
          },
        ],
      }),
    );

    if (result.status !== "success") {
      throw new Error("Expected successful replay.");
    }

    expect(result.segments[1]?.finalState)
      .toMatchObject({
        completedMilestoneCount: 1,
      });

    expect(result.segments[2]?.finalState)
      .toMatchObject({
        completedMilestoneCount: 2,
      });
  });
});

/* =========================================================
   Historical derivation evidence validation
   ========================================================= */

describe("historical derivation evidence validation", () => {
  function createDerivedInput(
    derivationEvidence: unknown,
  ) {
    const fixture = createDerivedFixture();

    return createInput({
      measurementRevisions: [
        createRevision(1, {
          configuration:
            createEqualMilestoneConfiguration(),
        }),
        fixture.revision,
      ],
      derivationEvidence,
    });
  }

  it.each([
    undefined,
    [],
  ])("rejects missing evidence", (evidence) => {
    expect(
      replayGoalMeasurementHistory(
        createDerivedInput(evidence),
      ),
    ).toEqual({
      status: "error",
      errorCode: "missing_derivation_evidence",
      measurementRevision: 2,
    });
  });

  it.each([
    null,
    {},
    "invalid",
    123,
  ])(
    "rejects malformed evidence collections %s",
    (evidence) => {
      expect(
        replayGoalMeasurementHistory(
          createDerivedInput(evidence),
        ),
      ).toEqual({
        status: "error",
        errorCode: "invalid_derivation_evidence",
      });
    },
  );

  it.each([
    null,
    {},
    [],
    "invalid",
    123,
    {
      measurementRevision: 0,
      structuralRevision: {},
      completionEvidence: [],
    },
    {
      measurementRevision: 2,
      completionEvidence: [],
    },
    {
      measurementRevision: 2,
      structuralRevision: {},
    },
  ])(
    "rejects malformed evidence entries",
    (entry) => {
      expect(
        replayGoalMeasurementHistory(
          createDerivedInput([entry]),
        ),
      ).toEqual({
        status: "error",
        errorCode: "invalid_derivation_evidence",
      });
    },
  );

  it("rejects duplicate evidence for one revision", () => {
    const { evidence } = createDerivedFixture();

    expect(
      replayGoalMeasurementHistory(
        createDerivedInput([
          evidence,
          evidence,
        ]),
      ),
    ).toEqual({
      status: "error",
      errorCode: "duplicate_derivation_evidence",
      measurementRevision: 2,
    });
  });

  it.each([1, 3, 99])(
    "rejects unexpected evidence for revision %s",
    (measurementRevision) => {
      const { evidence } = createDerivedFixture();

      expect(
        replayGoalMeasurementHistory(
          createDerivedInput([
            {
              ...evidence,
              measurementRevision,
            },
          ]),
        ),
      ).toEqual({
        status: "error",
        errorCode: "unexpected_derivation_evidence",
        measurementRevision,
      });
    },
  );

  it("propagates invalid structural snapshot diagnostics", () => {
    const { evidence } = createDerivedFixture();

    expect(
      replayGoalMeasurementHistory(
        createDerivedInput([
          {
            ...evidence,
            structuralRevision: {},
          },
        ]),
      ),
    ).toEqual({
      status: "error",
      errorCode: "transition_failure",
      measurementRevision: 2,
      transitionErrorCode: "invalid_structural_revision",
    });
  });

  it("propagates incomplete milestone evidence diagnostics", () => {
    const { evidence } = createDerivedFixture();

    expect(
      replayGoalMeasurementHistory(
        createDerivedInput([
          {
            ...evidence,
            completionEvidence: [],
          },
        ]),
      ),
    ).toEqual({
      status: "error",
      errorCode: "transition_failure",
      measurementRevision: 2,
      transitionErrorCode: "missing_completion_evidence",
    });
  });
});

/* =========================================================
   Authoritative corrections, voids, and restorations
   ========================================================= */

describe("authoritative historical recalculation", () => {
  function createHistory(
    records: GoalProgressReplayRecord[],
  ) {
    return createInput({
      measurementRevisions: [
        createRevision(1),
        createInheritedRevision(2),
        createConvertedRevision(3),
      ],
      records,
    });
  }

  it("propagates corrected authoritative values through later transitions", () => {
    const original = replayGoalMeasurementHistory(
      createHistory([
        createRecord(1, 1, 20),
      ]),
    );

    const corrected = replayGoalMeasurementHistory(
      createHistory([
        createRecord(1, 1, 35),
      ]),
    );

    expect(original).toMatchObject({
      status: "success",
      finalState: numericalState(40),
    });

    expect(corrected).toMatchObject({
      status: "success",
      finalState: numericalState(70),
    });
  });

  it("excludes voided records before later transitions", () => {
    const result = replayGoalMeasurementHistory(
      createHistory([
        createRecord(1, 1, 20),
        createRecord(2, 1, 80, {
          status: "voided",
        }),
      ]),
    );

    expect(result).toMatchObject({
      status: "success",
      finalState: numericalState(40),
      appliedRecordCount: 1,
      excludedRecordCount: 1,
    });
  });

  it("includes restored authoritative records", () => {
    const result = replayGoalMeasurementHistory(
      createHistory([
        createRecord(1, 1, 20),
        createRecord(2, 1, 80, {
          status: "effective",
        }),
      ]),
    );

    expect(result).toMatchObject({
      status: "success",
      finalState: numericalState(160),
      appliedRecordCount: 2,
      excludedRecordCount: 0,
    });
  });

  it("reports excluded record counts across all revisions", () => {
    const result = replayGoalMeasurementHistory(
      createHistory([
        createRecord(1, 1, 20),
        createRecord(2, 1, 80, {
          status: "voided",
        }),
        createRecord(3, 2, 50),
        createRecord(4, 2, 90, {
          status: "voided",
        }),
        createRecord(5, 3, 100, {
          status: "voided",
        }),
      ]),
    );

    expect(result).toMatchObject({
      status: "success",
      finalState: numericalState(100),
      appliedRecordCount: 2,
      excludedRecordCount: 3,
    });
  });
});

/* =========================================================
   Failure propagation
   ========================================================= */

describe("historical replay failure propagation", () => {
  it("preserves history preparation diagnostics", () => {
    expect(
      replayGoalMeasurementHistory(
        createInput({
          records: [
            createRecord(1, 99, 50),
          ],
        }),
      ),
    ).toEqual({
      status: "error",
      errorCode: "history_preparation_failure",
      cause: {
        status: "error",
        errorCode:
          "missing_record_measurement_revision",
        measurementRevision: 99,
        recordId: "record-1",
      },
    });
  });

  it.each([
    "effective",
    "voided",
  ] as const)(
    "rejects incompatible %s operations",
    (status) => {
      const result = replayGoalMeasurementHistory(
        createInput({
          measurementRevisions: [
            createRevision(1),
            createInheritedRevision(2),
          ],
          records: [
            createRecord(1, 1, 20),
            createRecord(2, 2, 50, {
              status,
              operation: {
                type: "set_percentage",
                percentage: 5000,
              },
            }),
          ],
        }),
      );

      expect(result).toMatchObject({
        status: "error",
        errorCode: "revision_replay_failure",
        measurementRevision: 2,
        cause: {
          status: "error",
          errorCode: "incompatible_operation",
          recordId: "record-2",
        },
      });

      expect(result).not.toHaveProperty("segments");
      expect(result).not.toHaveProperty("finalState");
    },
  );

  it("does not return partial results after a later transition fails", () => {
    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions: [
          createRevision(1),
          createInheritedRevision(2),
          createConvertedRevision(3, 1, 2),
        ],
        records: [
          createRecord(1, 1, 5),
        ],
      }),
    );

    expect(result).toEqual({
      status: "error",
      errorCode: "transition_failure",
      measurementRevision: 3,
      transitionErrorCode: "rounding_required",
    });

    expect(result).not.toHaveProperty("segments");
    expect(result).not.toHaveProperty("finalState");
  });
});

/* =========================================================
   Determinism and immutability
   ========================================================= */

describe("historical replay reliability", () => {
  function createMixedInput() {
    return createInput({
      measurementRevisions: [
        createRevision(1),
        createInheritedRevision(2),
        createConvertedRevision(3),
      ],
      records: [
        createRecord(1, 1, 20),
        createRecord(2, 1, 30),
        createRecord(3, 2, 40),
      ],
    });
  }

  it("produces deterministic reconstruction results", () => {
    const input = createMixedInput();

    expect(
      replayGoalMeasurementHistory(input),
    ).toEqual(
      replayGoalMeasurementHistory(input),
    );
  });

  it("is independent of revision and record input ordering", () => {
    const input = createMixedInput();

    if (
      !Array.isArray(input.measurementRevisions) ||
      !Array.isArray(input.records)
    ) {
      throw new Error("Expected fixture collections.");
    }

    expect(
      replayGoalMeasurementHistory(input),
    ).toEqual(
      replayGoalMeasurementHistory({
        ...input,
        measurementRevisions: [
          ...input.measurementRevisions,
        ].reverse(),
        records: [
          ...input.records,
        ].reverse(),
      }),
    );
  });

  it("preserves deeply frozen historical inputs", () => {
    const input = deepFreeze(createMixedInput());

    const original = structuredClone(input);

    expect(
      replayGoalMeasurementHistory(input).status,
    ).toBe("success");

    expect(input).toEqual(original);
  });

  it("preserves frozen historical derivation evidence", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    const fixture =
      createDerivedFixture(configuration);

    const input = deepFreeze(
      createInput({
        measurementRevisions: [
          createRevision(1, { configuration }),
          fixture.revision,
        ],
        derivationEvidence: [
          fixture.evidence,
        ],
      }),
    );

    const original = structuredClone(input);

    expect(
      replayGoalMeasurementHistory(input).status,
    ).toBe("success");

    expect(input).toEqual(original);
  });

  it("returns independent top-level and segment state snapshots", () => {
    const result =
      replayGoalMeasurementHistory(
        createMixedInput(),
      );

    if (result.status !== "success") {
      throw new Error("Expected successful replay.");
    }

    expect(result.initialState)
      .not.toBe(result.segments[0]?.initialState);

    expect(result.finalState)
      .not.toBe(result.segments[2]?.finalState);

    expect(result.segments[0]?.finalState)
      .not.toBe(result.segments[1]?.initialState);
  });

  it("returns independent results across replay executions", () => {
    const input = createMixedInput();

    const first =
      replayGoalMeasurementHistory(input);

    const second =
      replayGoalMeasurementHistory(input);

    expect(first).toEqual(second);

    if (
      first.status !== "success" ||
      second.status !== "success"
    ) {
      throw new Error("Expected successful replay.");
    }

    expect(first.segments)
      .not.toBe(second.segments);

    expect(first.finalState)
      .not.toBe(second.finalState);

    expect(first.segments[0]?.points)
      .not.toBe(second.segments[0]?.points);
  });

  it("preserves inputs when reconstruction fails", () => {
    const input = deepFreeze(
      createInput({
        measurementRevisions: [
          createRevision(1),
          createConvertedRevision(2, 1, 2),
        ],
        records: [
          createRecord(1, 1, 5),
        ],
      }),
    );

    const original = structuredClone(input);

    expect(
      replayGoalMeasurementHistory(input).status,
    ).toBe("error");

    expect(input).toEqual(original);
  });
});

/* =========================================================
   Large historical replay collections
   ========================================================= */

describe("large measurement history replay", () => {
  it("reconstructs 10000 records across 100 revisions", () => {
    const measurementRevisions = [
      createRevision(1),
      ...Array.from(
        { length: 99 },
        (_, index) =>
          createInheritedRevision(index + 2),
      ),
    ];

    const records = Array.from(
      { length: 10000 },
      (_, index) =>
        createRecord(
          index + 1,
          Math.floor(index / 100) + 1,
          index + 1,
          {
            status:
              index % 10 === 0
                ? "voided"
                : "effective",
          },
        ),
    );

    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions:
          [...measurementRevisions].reverse(),

        records:
          [...records].reverse(),
      }),
    );

    if (result.status !== "success") {
      throw new Error(
        `Expected successful replay: ${JSON.stringify(result)}`,
      );
    }

    expect(result.revisionCount).toBe(100);
    expect(result.finalMeasurementRevision).toBe(100);
    expect(result.appliedRecordCount).toBe(9000);
    expect(result.excludedRecordCount).toBe(1000);

    expect(result.finalState)
      .toEqual(numericalState(10000));

    for (const segment of result.segments) {
      expect(segment.appliedRecordCount).toBe(90);
      expect(segment.excludedRecordCount).toBe(10);
      expect(segment.points).toHaveLength(90);
    }
  });

  it("propagates accumulation across many empty revisions", () => {
    const configuration =
      createAccumulationConfiguration();

    const initialState =
      createInitialMeasurementState(configuration);

    if (
      initialState.type !== "numerical" ||
      initialState.mode !== "accumulate"
    ) {
      throw new Error("Expected accumulation state.");
    }

    initialState.currentValue = 250;

    const measurementRevisions = [
      createRevision(1, {
        configuration,
        transition: {
          type: "initial",
          initialState,
        },
      }),
      ...Array.from(
        { length: 99 },
        (_, index) =>
          createInheritedRevision(index + 2, {
            configuration,
          }),
      ),
    ];

    const result = replayGoalMeasurementHistory(
      createInput({
        measurementRevisions,
      }),
    );

    expect(result).toMatchObject({
      status: "success",
      revisionCount: 100,
      appliedRecordCount: 0,
      finalState: {
        type: "numerical",
        mode: "accumulate",
        currentValue: 250,
      },
    });
  });
});
