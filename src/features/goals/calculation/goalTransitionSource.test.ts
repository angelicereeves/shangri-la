import {
  describe,
  expect,
  it,
} from "vitest";

import {
  validateGoalTransitionSource,
} from "./goalTransitionSource";

import {
  createAllMeasurementConfigurations,
  createCompletionConfiguration,
  createIncreaseConfiguration,
  createInitialMeasurementState,
  createMeasurementRevision,
} from "../testing/measurementCompatibilityFixtures";

function createSourceFixture() {
  const configuration =
    createIncreaseConfiguration();

  const source = createMeasurementRevision({
    configuration,
  });

  const destination = createMeasurementRevision({
    revision: 2,
    configuration,
    transition: {
      type: "inherited",
      sourceRevision: 1,
    },
  });

  const state = {
    type: "numerical",
    mode: "increase",
    currentValue: 75,
  } as const;

  return {
    source,
    destination,
    state,
  };
}

describe("validateGoalTransitionSource", () => {
  it.each(
    createAllMeasurementConfigurations().map(
      (configuration, index) => ({
        name: `${index + 1}: ${configuration.type}`,
        configuration,
      }),
    ),
  )(
    "validates historical source for $name",
    ({ configuration }) => {
      const source = createMeasurementRevision({
        configuration,
      });

      const destination =
        createMeasurementRevision({
          revision: 2,
          configuration,
          transition: {
            type: "inherited",
            sourceRevision: 1,
          },
        });

      const state =
        createInitialMeasurementState(
          configuration,
          source.milestoneAllocation,
        );

      expect(
        validateGoalTransitionSource(
          destination,
          1,
          source,
          state,
        ),
      ).toEqual({
        status: "success",
        revision: source,
        state,
      });
    },
  );

  it("preserves accumulated historical state", () => {
    const {
      source,
      destination,
      state,
    } = createSourceFixture();

    expect(
      validateGoalTransitionSource(
        destination,
        1,
        source,
        state,
      ),
    ).toEqual({
      status: "success",
      revision: source,
      state,
    });
  });

  it("rejects a missing source revision", () => {
    const { destination, state } =
      createSourceFixture();

    expect(
      validateGoalTransitionSource(
        destination,
        1,
        undefined,
        state,
      ),
    ).toEqual({
      status: "error",
      errorCode: "missing_source_revision",
    });
  });

  it.each([null, {}, [], "invalid", 123])(
    "rejects malformed source revision %s",
    (source) => {
      const { destination, state } =
        createSourceFixture();

      expect(
        validateGoalTransitionSource(
          destination,
          1,
          source,
          state,
        ),
      ).toEqual({
        status: "error",
        errorCode: "invalid_source_revision",
      });
    },
  );

  it("rejects an incorrect source revision number", () => {
    const {
      source,
      destination,
      state,
    } = createSourceFixture();

    expect(
      validateGoalTransitionSource(
        destination,
        2,
        source,
        state,
      ),
    ).toEqual({
      status: "error",
      errorCode: "source_revision_mismatch",
    });
  });

  it("rejects a source belonging to another user", () => {
    const {
      source,
      destination,
      state,
    } = createSourceFixture();

    expect(
      validateGoalTransitionSource(
        destination,
        1,
        {
          ...source,
          userId: "another-user",
        },
        state,
      ),
    ).toEqual({
      status: "error",
      errorCode: "source_ownership_mismatch",
    });
  });

  it("rejects a source belonging to another goal", () => {
    const {
      source,
      destination,
      state,
    } = createSourceFixture();

    expect(
      validateGoalTransitionSource(
        destination,
        1,
        {
          ...source,
          goalId: "another-goal",
        },
        state,
      ),
    ).toEqual({
      status: "error",
      errorCode: "source_goal_mismatch",
    });
  });

  it("rejects missing historical state", () => {
    const { source, destination } =
      createSourceFixture();

    expect(
      validateGoalTransitionSource(
        destination,
        1,
        source,
        undefined,
      ),
    ).toEqual({
      status: "error",
      errorCode: "missing_source_state",
    });
  });

  it.each([null, {}, [], "invalid", 123])(
    "rejects malformed historical state %s",
    (state) => {
      const { source, destination } =
        createSourceFixture();

      expect(
        validateGoalTransitionSource(
          destination,
          1,
          source,
          state,
        ),
      ).toEqual({
        status: "error",
        errorCode: "invalid_source_state",
      });
    },
  );

  it("rejects incompatible historical state", () => {
    const { source, destination } =
      createSourceFixture();

    const state =
      createInitialMeasurementState(
        createCompletionConfiguration(),
      );

    expect(
      validateGoalTransitionSource(
        destination,
        1,
        source,
        state,
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_source_state",
    });
  });

  it("rejects an incompatible numerical mode", () => {
    const { source, destination } =
      createSourceFixture();

    expect(
      validateGoalTransitionSource(
        destination,
        1,
        source,
        {
          type: "numerical",
          mode: "decrease",
          currentValue: 75,
        },
      ),
    ).toEqual({
      status: "error",
      errorCode: "incompatible_source_state",
    });
  });

  it("returns independent source state objects", () => {
    const {
      source,
      destination,
      state,
    } = createSourceFixture();

    const first = validateGoalTransitionSource(
      destination,
      1,
      source,
      state,
    );

    const second = validateGoalTransitionSource(
      destination,
      1,
      source,
      state,
    );

    expect(first).toEqual(second);

    if (
      first.status !== "success" ||
      second.status !== "success"
    ) {
      throw new Error(
        "Expected successful source validation.",
      );
    }

    expect(first.state).not.toBe(state);
    expect(first.state).not.toBe(second.state);
    expect(first.revision).not.toBe(source);
  });
});
