import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalMeasurementTransitionInput,
} from "./goalMeasurementTransition";

import {
  executeGoalMeasurementTransition,
} from "./goalMeasurementTransition";

import {
  createAllMeasurementConfigurations,
  createCompletionConfiguration,
  createIncreaseConfiguration,
  createHybridIncreaseConfiguration,
  createInitialMeasurementState,
  createMeasurementRevision,
} from "../testing/measurementCompatibilityFixtures";

/* =========================================================
   Test helpers
   ========================================================= */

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
   Initial transitions
   ========================================================= */

describe("initial measurement transitions", () => {
  it.each(configurationCases)(
    "establishes initial state for $name",
    ({ configuration }) => {
      const revision = createMeasurementRevision({
        configuration,
      });

      const expectedState =
        createInitialMeasurementState(
          configuration,
          revision.milestoneAllocation,
        );

      expect(
        executeGoalMeasurementTransition({
          revision,
        }),
      ).toEqual({
        status: "success",
        measurementRevision: 1,
        state: expectedState,
      });
    },
  );

  it("preserves an explicitly supplied initial state", () => {
    const revision = createMeasurementRevision({
      configuration: createCompletionConfiguration(),

      transition: {
        type: "initial",
        initialState: {
          type: "completion",
          isComplete: true,
        },
      },
    });

    expect(
      executeGoalMeasurementTransition({
        revision,
      }),
    ).toEqual({
      status: "success",
      measurementRevision: 1,
      state: {
        type: "completion",
        isComplete: true,
      },
    });
  });
});

/* =========================================================
   Explicit reset transitions
   ========================================================= */

describe("explicit reset measurement transitions", () => {
  it.each(configurationCases)(
    "establishes replacement state for $name",
    ({ configuration }) => {
      const revision = createMeasurementRevision({
        revision: 2,
        configuration,
      });

      const expectedState =
        createInitialMeasurementState(
          configuration,
          revision.milestoneAllocation,
        );

      expect(
        executeGoalMeasurementTransition({
          revision,
        }),
      ).toEqual({
        status: "success",
        measurementRevision: 2,
        state: expectedState,
      });
    },
  );

  it("preserves the explicitly selected replacement value", () => {
    const revision = createMeasurementRevision({
      revision: 2,

      configuration: createIncreaseConfiguration(),

      transition: {
        type: "explicit_reset",
        initialState: {
          type: "numerical",
          mode: "increase",
          currentValue: 75,
        },
      },
    });

    expect(
      executeGoalMeasurementTransition({
        revision,
      }),
    ).toEqual({
      status: "success",
      measurementRevision: 2,
      state: {
        type: "numerical",
        mode: "increase",
        currentValue: 75,
      },
    });
  });

  it("supports later measurement revisions", () => {
    const revision = createMeasurementRevision({
      revision: 25,
    });

    expect(
      executeGoalMeasurementTransition({
        revision,
      }),
    ).toMatchObject({
      status: "success",
      measurementRevision: 25,
    });
  });
});

/* =========================================================
   Invalid execution inputs
   ========================================================= */

describe("measurement transition input validation", () => {
  it.each([
    null,
    undefined,
    [],
    123,
    "invalid",
    true,
  ])("rejects malformed input %s", (input) => {
    expect(
      executeGoalMeasurementTransition(
        input as unknown as GoalMeasurementTransitionInput,
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_input",
    });
  });

  it.each([
    null,
    undefined,
    {},
    [],
    "invalid",
    123,
  ])("rejects malformed revision %s", (revision) => {
    expect(
      executeGoalMeasurementTransition({
        revision,
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision",
    });
  });

  it("rejects a reset on the first revision", () => {
    const revision = createMeasurementRevision({
      transition: {
        type: "explicit_reset",
        initialState: {
          type: "numerical",
          mode: "increase",
          currentValue: 0,
        },
      },
    });

    expect(
      executeGoalMeasurementTransition({
        revision,
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision",
    });
  });

  it("rejects an initial transition on a later revision", () => {
    const revision = createMeasurementRevision({
      revision: 2,

      transition: {
        type: "initial",
        initialState: {
          type: "numerical",
          mode: "increase",
          currentValue: 0,
        },
      },
    });

    expect(
      executeGoalMeasurementTransition({
        revision,
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision",
    });
  });

  it("rejects an incompatible measurement state", () => {
    const revision = createMeasurementRevision({
      configuration: createCompletionConfiguration(),

      transition: {
        type: "initial",
        initialState: {
          type: "percentage",
          currentPercentage: 5000,
        },
      },
    });

    expect(
      executeGoalMeasurementTransition({
        revision,
      }).status,
    ).toBe("error");
  });

  it("rejects an incompatible numerical mode", () => {
    const revision = createMeasurementRevision({
      configuration: createIncreaseConfiguration(),

      transition: {
        type: "initial",
        initialState: {
          type: "numerical",
          mode: "decrease",
          currentValue: 50,
        },
      },
    });

    expect(
      executeGoalMeasurementTransition({
        revision,
      }).status,
    ).toBe("error");
  });

  it("rejects malformed measurement state values", () => {
    const revision = createMeasurementRevision({
      transition: {
        type: "initial",
        initialState: {
          type: "numerical",
          mode: "increase",
          currentValue: NaN,
        },
      },
    });

    expect(
      executeGoalMeasurementTransition({
        revision,
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_revision",
    });
  });
});

/* =========================================================
   Input immutability and deterministic execution
   ========================================================= */

describe("measurement transition immutability", () => {
  it.each(configurationCases)(
    "preserves frozen initial inputs for $name",
    ({ configuration }) => {
      const revision = createMeasurementRevision({
        configuration,
      });

      const original = structuredClone(revision);

      const input = deepFreeze({
        revision,
      });

      expect(
        executeGoalMeasurementTransition(input).status,
      ).toBe("success");

      expect(revision).toEqual(original);
    },
  );

  it.each(configurationCases)(
    "preserves frozen reset inputs for $name",
    ({ configuration }) => {
      const revision = createMeasurementRevision({
        revision: 2,
        configuration,
      });

      const original = structuredClone(revision);

      const input = deepFreeze({
        revision,
      });

      expect(
        executeGoalMeasurementTransition(input).status,
      ).toBe("success");

      expect(revision).toEqual(original);
    },
  );

  it("returns independent hybrid state objects", () => {
    const revision = createMeasurementRevision({
      configuration: createHybridIncreaseConfiguration(),
    });

    const first = executeGoalMeasurementTransition({
      revision,
    });

    const second = executeGoalMeasurementTransition({
      revision,
    });

    expect(first).toEqual(second);

    if (
      first.status !== "success" ||
      second.status !== "success" ||
      first.state.type !== "hybrid" ||
      second.state.type !== "hybrid" ||
      revision.transition.type !== "initial" ||
      revision.transition.initialState.type !== "hybrid"
    ) {
      throw new Error("Expected successful hybrid transitions.");
    }

    const original = revision.transition.initialState;

    expect(first.state).not.toBe(original);

    expect(first.state.milestoneComponent)
      .not.toBe(original.milestoneComponent);

    expect(first.state.secondaryComponent)
      .not.toBe(original.secondaryComponent);

    expect(first.state).not.toBe(second.state);

    expect(first.state.milestoneComponent)
      .not.toBe(second.state.milestoneComponent);

    expect(first.state.secondaryComponent)
      .not.toBe(second.state.secondaryComponent);
  });

  it.each(configurationCases)(
    "produces deterministic results for $name",
    ({ configuration }) => {
      const revision = createMeasurementRevision({
        configuration,
      });

      const first = executeGoalMeasurementTransition({
        revision,
      });

      expect(first.status).toBe("success");

      for (let index = 0; index < 5; index++) {
        expect(
          executeGoalMeasurementTransition({
            revision,
          }),
        ).toEqual(first);
      }
    },
  );
});

/* =========================================================
   Pending transition execution branches
   ========================================================= */

describe("derived measurement transition prerequisites", () => {
  it("requires historical structural evidence", () => {
    const revision = createMeasurementRevision({
      revision: 2,
      configuration: createHybridIncreaseConfiguration(),
      transition: {
        type: "derived",
        structuralVersion: 1,
      },
    });

    expect(
      executeGoalMeasurementTransition({ revision }),
    ).toEqual({
      status: "error",
      errorCode: "missing_structural_revision",
    });
  });
});
