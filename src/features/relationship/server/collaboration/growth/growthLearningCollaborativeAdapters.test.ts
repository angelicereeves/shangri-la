import { describe, expect, it, vi } from "vitest";

import { GrowthDomainError } from "@/features/growth/shared/mutationError";

import {
  assertLearningChildBelongsToResource,
} from "./growthLearningCollaborativeAdapters";

vi.mock("server-only", () => ({}));

describe("Learning collaborative child ownership", () => {
  it("accepts a child of the shared Learning item", () => {
    expect(() =>
      assertLearningChildBelongsToResource("learning-a", "learning-a"),
    ).not.toThrow();
  });

  it("rejects a child belonging to another Learning item", () => {
    expect(() =>
      assertLearningChildBelongsToResource("learning-a", "learning-b"),
    ).toThrowError(new GrowthDomainError("FORBIDDEN", "Learning child parent mismatch."));
  });
});
