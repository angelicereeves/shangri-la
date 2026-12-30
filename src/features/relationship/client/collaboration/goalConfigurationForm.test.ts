import { describe, expect, it } from "vitest";

import {
  buildGoalConfigurationDraft,
  createInitialGoalConfigurationForm,
  getGoalConfigurationUpdates,
  isGoalConfigurationDirty,
  validateGoalConfigurationDraft,
  type GoalConfigurationValues,
} from "./goalConfigurationForm";

const original: GoalConfigurationValues = {
  title: "Original goal",
  description: "Original description",
  priority: "medium",
};

function initial() {
  return createInitialGoalConfigurationForm(original);
}

describe("Collaborative Goal configuration form", () => {
  it("initializes existing values", () => {
    expect(initial()).toEqual(original);
  });

  it("initializes nullable fields", () => {
    expect(createInitialGoalConfigurationForm({
      title: "Goal",
      description: null,
      priority: null,
    })).toEqual({
      title: "Goal",
      description: "",
      priority: "",
    });
  });

  it("does not mark the initial form dirty", () => {
    expect(
      isGoalConfigurationDirty(initial(), original),
    ).toBe(false);
  });

  it("detects changed values", () => {
    expect(isGoalConfigurationDirty({
      ...initial(),
      title: "Updated",
    }, original)).toBe(true);
  });

  it("detects raw whitespace edits for draft protection", () => {
    expect(isGoalConfigurationDirty({
      ...initial(),
      title: "Original goal ",
    }, original)).toBe(true);
  });

  it("builds a title-only mutation", () => {
    expect(buildGoalConfigurationDraft({
      ...initial(),
      title: "Updated goal",
    }, original, 5)).toEqual({
      operation: "configuration.update",
      payload: {
        expectedVersion: 5,
        updates: {
          title: "Updated goal",
        },
      },
    });
  });

  it("builds a description-only mutation", () => {
    expect(getGoalConfigurationUpdates({
      ...initial(),
      description: "Updated description",
    }, original)).toEqual({
      description: "Updated description",
    });
  });

  it("builds a priority-only mutation", () => {
    expect(getGoalConfigurationUpdates({
      ...initial(),
      priority: "high",
    }, original)).toEqual({
      priority: "high",
    });
  });

  it("clears nullable fields explicitly", () => {
    expect(buildGoalConfigurationDraft({
      ...initial(),
      description: "",
      priority: "",
    }, original, 5).payload).toEqual({
      expectedVersion: 5,
      updates: {
        description: null,
        priority: null,
      },
    });
  });

  it("normalizes surrounding whitespace", () => {
    expect(getGoalConfigurationUpdates({
      ...initial(),
      title: "  Updated goal  ",
      description: "  Updated description  ",
    }, original)).toEqual({
      title: "Updated goal",
      description: "Updated description",
    });
  });

  it("does not submit normalized but unchanged fields", () => {
    expect(getGoalConfigurationUpdates({
      ...initial(),
      title: " Original goal ",
      description: " Original description ",
    }, original)).toEqual({});
  });

  it("rejects unchanged submissions", () => {
    expect(
      validateGoalConfigurationDraft(
        initial(),
        original,
        5,
      ).valid,
    ).toBe(false);
  });

  it.each([
    "",
    "   ",
    "x".repeat(201),
  ])("rejects invalid titles", (title) => {
    expect(validateGoalConfigurationDraft({
      ...initial(),
      title,
    }, original, 5).valid).toBe(false);
  });

  it("rejects oversized descriptions", () => {
    expect(validateGoalConfigurationDraft({
      ...initial(),
      description: "x".repeat(5001),
    }, original, 5).valid).toBe(false);
  });

  it("rejects invalid priorities", () => {
    expect(validateGoalConfigurationDraft({
      ...initial(),
      priority: "urgent",
    }, original, 5).valid).toBe(false);
  });

  it.each([
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid versions %s", (version) => {
    expect(validateGoalConfigurationDraft({
      ...initial(),
      title: "Updated",
    }, original, version).valid).toBe(false);
  });

  it("accepts all permitted fields together", () => {
    expect(validateGoalConfigurationDraft({
      title: "Updated goal",
      description: "Updated description",
      priority: "low",
    }, original, 5).valid).toBe(true);
  });
});
