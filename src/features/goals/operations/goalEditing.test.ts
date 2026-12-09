import { describe, expect, it } from "vitest";

import { createGoal } from "./goalCreation";
import { editGoal } from "./goalEditing";

function createFixture() {
  const result = createGoal({
    input: {
      title: "Learn guitar",
      description: "Practice every day",
      motivation: "Enjoy playing music",
      associations: {
        tags: ["music"],
      },
    },

    metadata: {
      userId: "user-1",
      goalId: "goal-1",
      operationId: "creation-operation",

      configurationRevisionId: "configuration-1",
      measurementRevisionId: "measurement-1",
      planningRevisionId: "planning-1",
      structuralRevisionId: "structure-1",
      historyEventId: "event-1",

      timestamp: "2026-12-09T12:00:00Z",
      effectiveDateKey: "2026-12-09",
      order: 0,
    },
  });

  if (result.status !== "success") {
    throw new Error(result.errorCode);
  }

  return result.goal;
}

const metadata = {
  userId: "user-1",
  goalId: "goal-1",
  operationId: "editing-operation",
  configurationRevisionId: "configuration-2",

  expectedVersion: 1,

  timestamp: "2026-12-09T13:00:00Z",
  effectiveDateKey: "2026-12-09",
};

describe("Goal editing", () => {
  it("updates the title and creates a configuration revision", () => {
    const result = editGoal({
      goal: createFixture(),
      input: { title: "Master guitar" },
      metadata,
    });

    if (result.status !== "success") {
      throw new Error(result.errorCode);
    }

    expect(result.changed).toBe(true);
    expect(result.goal.title).toBe("Master guitar");
    expect(result.goal.version).toBe(2);
    expect(result.goal.configurationRevision).toBe(2);

    expect(result.configurationRevision).toMatchObject({
      type: "configuration",
      revision: 2,
      previousRevision: 1,
      title: "Master guitar",
    });
  });

  it("updates descriptive fields without changing measurement history", () => {
    const goal = createFixture();

    const result = editGoal({
      goal,
      input: {
        description: "Practice for 30 minutes",
        motivation: "Build confidence",
        successCriteria: "Learn five songs",
      },
      metadata,
    });

    if (result.status !== "success") {
      throw new Error(result.errorCode);
    }

    expect(result.goal.description)
      .toBe("Practice for 30 minutes");

    expect(result.goal.motivation)
      .toBe("Build confidence");

    expect(result.goal.successCriteria)
      .toBe("Learn five songs");

    expect(result.goal.measurementProjection)
      .toEqual(goal.measurementProjection);

    expect(result.goal.historyVersion)
      .toBe(goal.historyVersion);

    expect(result.configurationRevision).toBeNull();
  });

  it("clears optional descriptive fields", () => {
    const result = editGoal({
      goal: createFixture(),
      input: {
        description: null,
        motivation: null,
      },
      metadata,
    });

    if (result.status !== "success") {
      throw new Error(result.errorCode);
    }

    expect(result.goal.description).toBeUndefined();
    expect(result.goal.motivation).toBeUndefined();
  });

  it("updates favorites, pinning and display order", () => {
    const result = editGoal({
      goal: createFixture(),
      input: {
        isFavorite: true,
        isPinned: true,
        order: 5,
      },
      metadata,
    });

    if (result.status !== "success") {
      throw new Error(result.errorCode);
    }

    expect(result.goal).toMatchObject({
      isFavorite: true,
      isPinned: true,
      order: 5,
      version: 2,
      configurationRevision: 1,
    });

    expect(result.configurationRevision).toBeNull();
  });

  it("updates associations and creates a configuration revision", () => {
    const result = editGoal({
      goal: createFixture(),
      input: {
        associations: {
          tags: ["music", "personal"],
          visionIds: ["vision-1"],
        },
      },
      metadata,
    });

    if (result.status !== "success") {
      throw new Error(result.errorCode);
    }

    expect(result.goal.associations.tags)
      .toEqual(["music", "personal"]);

    expect(result.goal.associations.visionIds)
      .toEqual(["vision-1"]);

    expect(result.goal.associations.valueIds)
      .toEqual([]);

    expect(result.configurationRevision?.associations)
      .toEqual(result.goal.associations);
  });

  it("does not create revisions for unchanged values", () => {
    const goal = createFixture();

    const result = editGoal({
      goal,
      input: { title: goal.title },
      metadata,
    });

    if (result.status !== "success") {
      throw new Error(result.errorCode);
    }

    expect(result.changed).toBe(false);
    expect(result.goal).toEqual(goal);
    expect(result.configurationRevision).toBeNull();
  });

  it.each([
    [{ expectedVersion: 2 }, "version_conflict"],
    [{ userId: "other-user" }, "ownership_mismatch"],
    [{ goalId: "other-goal" }, "goal_identity_mismatch"],
    [
      { timestamp: "2026-12-09T11:00:00Z" },
      "timestamp_conflict",
    ],
  ])("rejects conflicting metadata %#", (overrides, errorCode) => {
    expect(
      editGoal({
        goal: createFixture(),
        input: { title: "New title" },
        metadata: {
          ...metadata,
          ...overrides,
        },
      }),
    ).toEqual({
      status: "error",
      errorCode,
    });
  });

  it.each([
    {},
    { title: "" },
    { title: "   " },
    { order: -1 },
    { status: "completed" },
    { measurement: { type: "completion" } },
    { userId: "other-user" },
  ])("rejects invalid or protected fields %#", (input) => {
    expect(
      editGoal({
        goal: createFixture(),
        input,
        metadata,
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_edit_input",
    });
  });

  it("preserves the original goal", () => {
    const goal = createFixture();
    const snapshot = structuredClone(goal);

    Object.freeze(goal.associations.tags);
    Object.freeze(goal.associations);
    Object.freeze(goal);

    const result = editGoal({
      goal,
      input: {
        title: "New title",
        associations: {
          tags: ["new"],
        },
      },
      metadata,
    });

    if (result.status !== "success") {
      throw new Error(result.errorCode);
    }

    expect(goal).toEqual(snapshot);
    expect(result.goal).not.toBe(goal);
  });
});
