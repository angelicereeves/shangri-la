import {
  describe,
  expect,
  it,
} from "vitest";

import { GrowthDomainError } from "./mutationError";
import { getGrowthMutationFeedback } from "./mutationFeedback";

describe("Growth mutation feedback", () => {
  it.each([
    "VERSION_CONFLICT",
    "NOT_FOUND",
    "REFERENCE_NOT_FOUND",
    "REFERENCE_ARCHIVED",
    "DEPENDENCY_CONFLICT",
    "ACTIVE_TIMER_EXISTS",
    "TIMER_ID_MISMATCH",
    "INVALID_TRANSITION",
  ] as const)(
    "requires authoritative refresh for %s",
    (code) => {
      const feedback = getGrowthMutationFeedback(
        new GrowthDomainError(code, "Operation failed."),
      );

      expect(feedback.code).toBe(code);
      expect(feedback.requiresRefresh).toBe(true);
      expect(feedback.canRetryOriginal).toBe(false);
    },
  );

  it.each([
    "TEMPORARILY_UNAVAILABLE",
    "RATE_LIMITED",
    "INTEGRITY_ERROR",
  ] as const)(
    "preserves original retry for %s",
    (code) => {
      const feedback = getGrowthMutationFeedback(
        new GrowthDomainError(code, "Operation failed."),
      );

      expect(feedback.canRetryOriginal).toBe(true);
    },
  );

  it.each([
    "UNAUTHENTICATED",
    "FORBIDDEN",
    "VALIDATION_FAILED",
    "OPERATION_ID_CONFLICT",
    "DUPLICATE_OPERATION",
    "DEPENDENCY_CYCLE",
    "LIMIT_EXCEEDED",
    "REQUEST_TOO_LARGE",
  ] as const)(
    "does not retry definitive failure %s",
    (code) => {
      const feedback = getGrowthMutationFeedback(
        new GrowthDomainError(code, "Operation failed."),
      );

      expect(feedback.canRetryOriginal).toBe(false);
    },
  );

  it("preserves field-level validation errors", () => {
    const fieldErrors = [
      {
        path: ["payload", "name"],
        message: "A name is required.",
      },
    ];

    const feedback = getGrowthMutationFeedback(
      new GrowthDomainError(
        "VALIDATION_FAILED",
        "Invalid input.",
        fieldErrors,
      ),
    );

    expect(feedback.fieldErrors).toEqual(fieldErrors);
    expect(feedback.canRetryOriginal).toBe(false);
  });

  it("does not expose unexpected internal exceptions", () => {
    const feedback = getGrowthMutationFeedback(
      new Error("Private implementation details"),
    );

    expect(feedback.code).toBeNull();
    expect(feedback.canRetryOriginal).toBe(true);
    expect(feedback.message).not.toContain(
      "Private implementation details",
    );
  });

  it("provides actionable version conflict feedback", () => {
    const feedback = getGrowthMutationFeedback(
      new GrowthDomainError(
        "VERSION_CONFLICT",
        "Version mismatch.",
      ),
    );

    expect(feedback.message).toContain(
      "Review the refreshed data",
    );
  });

  it("handles unknown failure values conservatively", () => {
    const feedback = getGrowthMutationFeedback(null);

    expect(feedback.canRetryOriginal).toBe(true);
    expect(feedback.fieldErrors).toEqual([]);
  });
});
