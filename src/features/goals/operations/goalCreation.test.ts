import { describe, expect, it } from "vitest";

import { createGoal } from "./goalCreation";

import {
  createAllMeasurementConfigurations,
} from "../testing/measurementCompatibilityFixtures";

import {
  reconstructGoalMeasurementState,
} from "../calculation/goalStateReconstruction";

const metadata = {
  userId: "user-1",
  goalId: "goal-1",
  operationId: "operation-1",

  configurationRevisionId: "configuration-1",
  measurementRevisionId: "measurement-1",
  planningRevisionId: "planning-1",
  structuralRevisionId: "structure-1",
  historyEventId: "event-1",

  timestamp: "2026-12-09T12:00:00Z",
  effectiveDateKey: "2026-12-09",

  order: 0,
};

describe("Goal creation", () => {
  it("creates a goal with default configuration", () => {
    const result = createGoal({
      input: {
        title: "Read more books",
      },
      metadata,
    });


    if (result.status !== "success") {
      throw new Error(result.errorCode);
    }

    expect(result.goal).toMatchObject({
      id: metadata.goalId,
      userId: metadata.userId,
      title: "Read more books",
      status: "not_started",
      version: 1,

      measurement: {
        type: "completion",
      },

      planning: {
        type: "open_ended",
        linearPacingEnabled: false,
      },

      isFavorite: false,
      isPinned: false,

      configurationRevision: 1,
      measurementRevision: 1,
      planningRevision: 1,
      structuralVersion: 1,
      historyVersion: 1,

      measurementProjection: {
        status: "ready",
        latestEffectiveRecordId: null,
        state: {
          type: "completion",
          isComplete: false,
        },
      },
    });

    expect(result.historyEvent).toMatchObject({
      type: "goal_created",
      initialStatus: "not_started",
      sequence: 1,
    });
  });

  it("creates an immediately active goal", () => {
    const result = createGoal({
      input: {
        title: "Learn guitar",
        startImmediately: true,
        isFavorite: true,
        isPinned: true,
      },
      metadata,
    });


    if (result.status !== "success") {
      throw new Error(result.errorCode);
    }

    expect(result.goal).toMatchObject({
      status: "active",
      isFavorite: true,
      isPinned: true,

      lifecycleDates: {
        firstActivatedAt: metadata.timestamp,
        statusChangedAt: metadata.timestamp,
      },
    });

    expect(result.historyEvent.initialStatus)
      .toBe("active");
  });

  it("creates consistent initial revision documents", () => {
    const result = createGoal({
      input: {
        title: "Improve my health",
      },
      metadata,
    });


    if (result.status !== "success") {
      throw new Error(result.errorCode);
    }

    const revisions = [
      result.configurationRevision,
      result.measurementRevision,
      result.planningRevision,
      result.structuralRevision,
    ];

    for (const revision of revisions) {
      expect(revision).toMatchObject({
        userId: metadata.userId,
        goalId: metadata.goalId,
        revision: 1,
        previousRevision: null,
        createdAt: metadata.timestamp,
      });
    }

    expect(result.configurationRevision.title)
      .toBe(result.goal.title);

    expect(result.measurementRevision.configuration)
      .toEqual(result.goal.measurement);

    expect(result.planningRevision.configuration)
      .toEqual(result.goal.planning);

    expect(result.structuralRevision.milestones)
      .toEqual([]);

    expect(result.structuralRevision.actions)
      .toEqual([]);
  });

  const configurations =
    createAllMeasurementConfigurations();

  for (const [index, configuration] of
    configurations.entries()) {
    it(
      `creates and reconstructs measurement configuration ${index + 1}`,
      () => {
        const result = createGoal({
          input: {
            title: "Measurement goal",
            measurement: configuration,
          },
          metadata,
        });


        if (result.status !== "success") {
          throw new Error(result.errorCode);
        }

        const reconstruction =
          reconstructGoalMeasurementState({
            context: {
              userId: metadata.userId,
              goalId: metadata.goalId,
              measurementRevision: 1,
              historyVersion: 1,
            },

            records: [],
            revisions: [],

            measurementRevisions: [
              result.measurementRevision,
            ],
          });

        expect(reconstruction.status)
          .toBe("success");

        if (reconstruction.status !== "success") {
          throw new Error(
            reconstruction.errorCode,
          );
        }

        const projection =
          result.goal.measurementProjection;

        expect(projection.status).toBe("ready");

        if (projection.status !== "ready") {
          throw new Error("Expected ready projection");
        }

        expect(reconstruction.state)
          .toEqual(projection.state);
      },
    );
  }

  it.each([
    {},
    { title: "" },
    { title: "   " },
    { title: "Goal", unexpected: true },
    { title: "Goal", startImmediately: "yes" },
  ])("rejects invalid goal input %#", (input) => {
    expect(
      createGoal({ input, metadata }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_goal_input",
    });
  });

  it.each([
    { userId: "" },
    { goalId: "invalid/id" },
    { timestamp: "invalid" },
    { effectiveDateKey: "2026-02-30" },
    { order: -1 },
  ])("rejects invalid metadata %#", (overrides) => {
    expect(
      createGoal({
        input: { title: "Goal" },
        metadata: {
          ...metadata,
          ...overrides,
        },
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_creation_metadata",
    });
  });

  it("does not mutate creation inputs", () => {
    const request = {
      input: {
        title: "Learn guitar",
        associations: {
          tags: ["music"],
        },
      },
      metadata: { ...metadata },
    };

    const snapshot = structuredClone(request);

    Object.freeze(request.input.associations.tags);
    Object.freeze(request.input.associations);
    Object.freeze(request.input);
    Object.freeze(request.metadata);
    Object.freeze(request);

    expect(createGoal(request).status)
      .toBe("success");

    expect(request).toEqual(snapshot);
  });

  it("produces deterministic creation results", () => {
    const request = {
      input: { title: "Learn guitar" },
      metadata,
    };

    expect(createGoal(request))
      .toEqual(createGoal(request));
  });
});
