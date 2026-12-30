import { describe, expect, it } from "vitest";

import { GROWTH_VALIDATION_LIMITS } from "@/config/growth";

import {
  itemConfigurationPayload,
  createUnitPayload,
  updateUnitPayload,
} from "./growthLearningCollaboration";
import {
  pathConfigurationPayload,
  createStepPayload,
  updateStepPayload,
} from "./growthPathCollaboration";

const validVersion = 1;

describe("Growth collaboration validation", () => {
  it("uses the canonical title boundary for Learning operations", () => {
    const title = "x".repeat(GROWTH_VALIDATION_LIMITS.titleLength);

    expect(itemConfigurationPayload.safeParse({
      expectedVersion: validVersion,
      updates: { title },
    }).success).toBe(true);
    expect(createUnitPayload.safeParse({
      learningItemId: "learning-item",
      title,
      order: 0,
    }).success).toBe(true);
    expect(updateUnitPayload.safeParse({
      entityId: "learning-unit",
      expectedVersion: validVersion,
      changes: { title },
    }).success).toBe(true);

    const tooLong = "x".repeat(GROWTH_VALIDATION_LIMITS.titleLength + 1);
    expect(itemConfigurationPayload.safeParse({
      expectedVersion: validVersion,
      updates: { title: tooLong },
    }).success).toBe(false);
    expect(createUnitPayload.safeParse({
      learningItemId: "learning-item",
      title: tooLong,
      order: 0,
    }).success).toBe(false);
  });

  it("uses the canonical title boundary for Path operations", () => {
    const title = "x".repeat(GROWTH_VALIDATION_LIMITS.titleLength);

    expect(pathConfigurationPayload.safeParse({
      expectedVersion: validVersion,
      updates: { title },
    }).success).toBe(true);
    expect(createStepPayload.safeParse({
      pathId: "path",
      expectedPathVersion: validVersion,
      title,
    }).success).toBe(true);
    expect(updateStepPayload.safeParse({
      entityId: "step",
      expectedVersion: validVersion,
      pathId: "path",
      expectedPathVersion: validVersion,
      changes: { title },
    }).success).toBe(true);

    expect(createStepPayload.safeParse({
      pathId: "path",
      expectedPathVersion: validVersion,
      title: "x".repeat(GROWTH_VALIDATION_LIMITS.titleLength + 1),
    }).success).toBe(false);
  });
});
