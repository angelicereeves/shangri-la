import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import {
  checkGoalInheritanceCompatibility,
} from "./goalInheritanceCompatibility";

import {
  executeGoalMeasurementTransition,
} from "./goalMeasurementTransition";

import {
  createAllMeasurementConfigurations,
  createIncreaseConfiguration,
  createDecreaseConfiguration,
  createCompletionConfiguration,
  createMaintainRangeConfiguration,
  createEqualMilestoneConfiguration,
  createCustomMilestoneConfiguration,
  createHybridIncreaseConfiguration,
  createInitialMeasurementState,
  createMeasurementRevision,
} from "../testing/measurementCompatibilityFixtures";

function createDestination(
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createMeasurementRevision({
    revision: 2,
    transition: {
      type: "inherited",
      sourceRevision: 1,
    },
    ...overrides,
  });
}

function deepFreeze<T>(value: T): T {
  if (
    typeof value === "object" &&
    value !== null &&
    !Object.isFrozen(value)
  ) {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }

    Object.freeze(value);
  }

  return value;
}

const configurationCases =
  createAllMeasurementConfigurations().map(
    (configuration, index) => ({
      name: `${index + 1}: ${configuration.type}`,
      configuration,
    }),
  );

/* =========================================================
   Configuration compatibility
   ========================================================= */

describe("goal inheritance compatibility", () => {
  it.each(configurationCases)(
    "accepts unchanged configuration $name",
    ({ configuration }) => {
      const source = createMeasurementRevision({
        configuration,
      });

      const destination = createDestination({
        configuration,
      });

      expect(
        checkGoalInheritanceCompatibility(
          source,
          destination,
        ),
      ).toEqual({
        compatible: true,
      });
    },
  );

  it("allows numerical target changes", () => {
    const source = createMeasurementRevision();

    const destination = createDestination({
      configuration: createIncreaseConfiguration({
        target: 200,
      }),
    });

    expect(
      checkGoalInheritanceCompatibility(
        source,
        destination,
      ),
    ).toEqual({
      compatible: true,
    });
  });

  it("rejects measurement type changes", () => {
    expect(
      checkGoalInheritanceCompatibility(
        createMeasurementRevision(),
        createDestination({
          configuration:
            createCompletionConfiguration(),
        }),
      ),
    ).toEqual({
      compatible: false,
      reason: "measurement_type_changed",
    });
  });

  it("rejects numerical mode changes", () => {
    expect(
      checkGoalInheritanceCompatibility(
        createMeasurementRevision(),
        createDestination({
          configuration: createDecreaseConfiguration(),
        }),
      ),
    ).toEqual({
      compatible: false,
      reason: "numerical_mode_changed",
    });
  });

  it("rejects numerical unit changes", () => {
    expect(
      checkGoalInheritanceCompatibility(
        createMeasurementRevision(),
        createDestination({
          configuration: createIncreaseConfiguration({
            unit: "kilograms",
          }),
        }),
      ),
    ).toEqual({
      compatible: false,
      reason: "numerical_unit_changed",
    });
  });

  it("rejects decimal precision changes", () => {
    expect(
      checkGoalInheritanceCompatibility(
        createMeasurementRevision(),
        createDestination({
          configuration: createIncreaseConfiguration({
            decimalPlaces: 2,
          }),
        }),
      ),
    ).toEqual({
      compatible: false,
      reason: "numerical_precision_changed",
    });
  });

  it("allows maintain-range boundary changes", () => {
    const source = createMeasurementRevision({
      configuration:
        createMaintainRangeConfiguration(),
    });

    const destination = createDestination({
      configuration:
        createMaintainRangeConfiguration({
          minimum: 12,
          maximum: 25,
        }),
    });

    expect(
      checkGoalInheritanceCompatibility(
        source,
        destination,
      ),
    ).toEqual({
      compatible: true,
    });
  });

  it("rejects milestone weighting changes", () => {
    expect(
      checkGoalInheritanceCompatibility(
        createMeasurementRevision({
          configuration:
            createEqualMilestoneConfiguration(),
        }),
        createDestination({
          configuration:
            createCustomMilestoneConfiguration(),
        }),
      ),
    ).toEqual({
      compatible: false,
      reason: "milestone_weighting_changed",
    });
  });

  it("rejects changed milestone identities", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    const source = createMeasurementRevision({
      configuration,
    });

    const destination = createDestination({
      configuration,
      milestoneAllocation: {
        type: "equal",
        applicableMilestoneIds: [
          "milestone-1",
          "milestone-3",
        ],
      },
    });

    expect(
      checkGoalInheritanceCompatibility(
        source,
        destination,
      ),
    ).toEqual({
      compatible: false,
      reason: "milestone_allocation_changed",
    });
  });

  it("accepts reordered equal allocations", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    expect(
      checkGoalInheritanceCompatibility(
        createMeasurementRevision({
          configuration,
        }),
        createDestination({
          configuration,
          milestoneAllocation: {
            type: "equal",
            applicableMilestoneIds: [
              "milestone-2",
              "milestone-1",
            ],
          },
        }),
      ),
    ).toEqual({
      compatible: true,
    });
  });

  it("rejects changed custom weights", () => {
    const configuration =
      createCustomMilestoneConfiguration();

    expect(
      checkGoalInheritanceCompatibility(
        createMeasurementRevision({
          configuration,
        }),
        createDestination({
          configuration,
          milestoneAllocation: {
            type: "custom",
            weights: [
              {
                milestoneId: "milestone-1",
                weight: 5000,
              },
              {
                milestoneId: "milestone-2",
                weight: 5000,
              },
            ],
          },
        }),
      ),
    ).toEqual({
      compatible: false,
      reason: "milestone_allocation_changed",
    });
  });

  it("accepts reordered custom allocations", () => {
    const configuration =
      createCustomMilestoneConfiguration();

    expect(
      checkGoalInheritanceCompatibility(
        createMeasurementRevision({
          configuration,
        }),
        createDestination({
          configuration,
          milestoneAllocation: {
            type: "custom",
            weights: [
              {
                milestoneId: "milestone-2",
                weight: 4000,
              },
              {
                milestoneId: "milestone-1",
                weight: 6000,
              },
            ],
          },
        }),
      ),
    ).toEqual({
      compatible: true,
    });
  });

  it("requires structural reconstruction after milestone structural changes", () => {
    const configuration =
      createEqualMilestoneConfiguration();

    expect(
      checkGoalInheritanceCompatibility(
        createMeasurementRevision({
          configuration,
        }),
        createDestination({
          configuration,
          structuralVersion: 2,
        }),
      ),
    ).toEqual({
      compatible: false,
      reason: "structural_version_changed",
    });
  });

  it("allows unrelated structural changes for numerical goals", () => {
    expect(
      checkGoalInheritanceCompatibility(
        createMeasurementRevision(),
        createDestination({
          structuralVersion: 2,
        }),
      ),
    ).toEqual({
      compatible: true,
    });
  });

  it("checks hybrid secondary units recursively", () => {
    expect(
      checkGoalInheritanceCompatibility(
        createMeasurementRevision({
          configuration:
            createHybridIncreaseConfiguration(),
        }),
        createDestination({
          configuration:
            createHybridIncreaseConfiguration({
              secondaryComponent: {
                unit: "kilograms",
              },
            }),
        }),
      ),
    ).toEqual({
      compatible: false,
      reason: "numerical_unit_changed",
    });
  });
});

/* =========================================================
   Inherited transition execution
   ========================================================= */

describe("inherited measurement transition execution", () => {
  it.each(configurationCases)(
    "inherits historical state for $name",
    ({ configuration }) => {
      const source = createMeasurementRevision({
        configuration,
      });

      const destination = createDestination({
        configuration,
      });

      const state = createInitialMeasurementState(
        configuration,
        source.milestoneAllocation,
      );

      const input = {
        revision: destination,
        sourceRevision: source,
        sourceState: state,
      };

      const original = structuredClone(input);

      deepFreeze(input);

      const first =
        executeGoalMeasurementTransition(input);

      const second =
        executeGoalMeasurementTransition(input);

      expect(first).toEqual({
        status: "success",
        measurementRevision: 2,
        state,
      });

      expect(first).toEqual(second);
      expect(input).toEqual(original);

      if (
        first.status !== "success" ||
        second.status !== "success"
      ) {
        throw new Error(
          "Expected successful inheritance.",
        );
      }

      expect(first.state).not.toBe(state);
      expect(first.state).not.toBe(second.state);
    },
  );

  it("preserves progress when the numerical target changes", () => {
    const source = createMeasurementRevision();

    const destination = createDestination({
      configuration: createIncreaseConfiguration({
        target: 200,
      }),
    });

    const state = {
      type: "numerical",
      mode: "increase",
      currentValue: 75,
    } as const;

    expect(
      executeGoalMeasurementTransition({
        revision: destination,
        sourceRevision: source,
        sourceState: state,
      }),
    ).toEqual({
      status: "success",
      measurementRevision: 2,
      state,
    });
  });

  it("rejects missing source revisions", () => {
    expect(
      executeGoalMeasurementTransition({
        revision: createDestination(),
      }),
    ).toEqual({
      status: "error",
      errorCode: "missing_source_revision",
    });
  });

  it("rejects missing source state", () => {
    expect(
      executeGoalMeasurementTransition({
        revision: createDestination(),
        sourceRevision: createMeasurementRevision(),
      }),
    ).toEqual({
      status: "error",
      errorCode: "missing_source_state",
    });
  });

  it("propagates ownership failures", () => {
    expect(
      executeGoalMeasurementTransition({
        revision: createDestination(),

        sourceRevision: createMeasurementRevision({
          userId: "another-user",
        }),

        sourceState: {
          type: "numerical",
          mode: "increase",
          currentValue: 75,
        },
      }),
    ).toEqual({
      status: "error",
      errorCode: "source_ownership_mismatch",
    });
  });

  it("rejects inheritance requiring numerical conversion", () => {
    expect(
      executeGoalMeasurementTransition({
        revision: createDestination({
          configuration: createIncreaseConfiguration({
            decimalPlaces: 2,
          }),
        }),

        sourceRevision: createMeasurementRevision(),

        sourceState: {
          type: "numerical",
          mode: "increase",
          currentValue: 75,
        },
      }),
    ).toEqual({
      status: "error",
      errorCode: "numerical_precision_changed",
    });
  });

  it("preserves independent nested hybrid state", () => {
    const configuration =
      createHybridIncreaseConfiguration();

    const source = createMeasurementRevision({
      configuration,
    });

    const state = {
      type: "hybrid",

      milestoneComponent: {
        type: "milestone",
        applicableMilestoneCount: 2,
        completedMilestoneCount: 1,
        completedWeight: null,
      },

      secondaryComponent: {
        type: "numerical",
        mode: "increase",
        currentValue: 75,
      },
    } as const;

    const result =
      executeGoalMeasurementTransition({
        revision: createDestination({
          configuration,
        }),

        sourceRevision: source,
        sourceState: deepFreeze(state),
      });

    expect(result).toEqual({
      status: "success",
      measurementRevision: 2,
      state,
    });

    if (
      result.status !== "success" ||
      result.state.type !== "hybrid"
    ) {
      throw new Error(
        "Expected successful hybrid inheritance.",
      );
    }

    expect(result.state.milestoneComponent)
      .not.toBe(state.milestoneComponent);

    expect(result.state.secondaryComponent)
      .not.toBe(state.secondaryComponent);
  });
});
