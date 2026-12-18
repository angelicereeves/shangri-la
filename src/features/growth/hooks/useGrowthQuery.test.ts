import {
  describe,
  expect,
  it,
} from "vitest";

import {
  GrowthDomainError,
} from "../shared/mutationError";

import {
  getGrowthQueryFailure,
} from "./useGrowthQuery";

describe("Growth query failure classification", () => {
  it.each([
    "TEMPORARILY_UNAVAILABLE",
    "RATE_LIMITED",
  ] as const)(
    "classifies %s as retryable",
    (code) => {
      expect(
        getGrowthQueryFailure(
          new GrowthDomainError(
            code,
            "Please try again.",
          ),
        ),
      ).toEqual({
        message: "Please try again.",
        code,
        retryable: true,
      });
    },
  );

  it.each([
    "UNAUTHENTICATED",
    "FORBIDDEN",
    "NOT_FOUND",
    "VALIDATION_FAILED",
    "INTEGRITY_ERROR",
  ] as const)(
    "classifies %s as non-retryable",
    (code) => {
      expect(
        getGrowthQueryFailure(
          new GrowthDomainError(
            code,
            "Unable to load data.",
          ),
        ),
      ).toEqual({
        message: "Unable to load data.",
        code,
        retryable: false,
      });
    },
  );

  it("does not expose unexpected internal errors", () => {
    expect(
      getGrowthQueryFailure(
        new Error("Internal implementation details"),
      ),
    ).toEqual({
      message:
        "Unable to load Growth data. Please try again.",
      code: null,
      retryable: true,
    });
  });

  it("handles non-Error failures", () => {
    expect(
      getGrowthQueryFailure(null),
    ).toEqual({
      message:
        "Unable to load Growth data. Please try again.",
      code: null,
      retryable: true,
    });
  });
});
