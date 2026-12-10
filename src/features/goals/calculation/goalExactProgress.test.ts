import { describe, expect, it } from "vitest";

import {
  createAvailableExactGoalProgress,
  createUnavailableExactGoalProgress,
  createInvalidExactGoalProgress,
  toPublicGoalProgress,
} from "./goalExactProgress";

import {
  createGoalExactRatioFromIntegers,
  GOAL_ZERO_RATIO,
  GOAL_ONE_RATIO,
} from "./goalRatio";

import type {
  GoalProgressUnavailableReason,
} from "@/types/goalMeasurement";

import type {
  GoalProgressErrorCode,
} from "./goalProgressResult";

/* =========================================================
   Exact available results
   ========================================================= */

describe("available exact goal progress", () => {
  it("preserves the exact ratio and achievement flags", () => {
    const ratio =
      createGoalExactRatioFromIntegers(1, 3);

    if (ratio.status !== "success") {
      throw new Error(
        "Expected successful ratio construction.",
      );
    }

    expect(
      createAvailableExactGoalProgress(
        ratio.value,
        false,
        false,
      ),
    ).toEqual({
      status: "available",
      ratio: ratio.value,
      targetReached: false,
      targetExceeded: false,
    });
  });

  it.each([
    [0, 1, 0, 0, false, false],
    [1, 4, 25, 25, false, false],
    [1, 2, 50, 50, false, false],
    [3, 4, 75, 75, false, false],
    [1, 1, 100, 100, true, false],
    [3, 2, 150, 100, true, true],
    [2, 1, 200, 100, true, true],
    [-1, 2, -50, 0, false, false],
  ] as const)(
    "converts exact ratio %i/%i into public progress",
    (
      numerator,
      denominator,
      rawPercentage,
      displayPercentage,
      targetReached,
      targetExceeded,
    ) => {
      const ratio =
        createGoalExactRatioFromIntegers(
          numerator,
          denominator,
        );

      if (ratio.status !== "success") {
        throw new Error(
          "Expected successful ratio construction.",
        );
      }

      const exact =
        createAvailableExactGoalProgress(
          ratio.value,
          targetReached,
          targetExceeded,
        );

      expect(
        toPublicGoalProgress(exact),
      ).toEqual({
        status: "available",
        rawPercentage,
        displayPercentage,
        targetReached,
        targetExceeded,
      });
    },
  );

  it("preserves fractional precision until public conversion", () => {
    const ratio =
      createGoalExactRatioFromIntegers(1, 3);

    if (ratio.status !== "success") {
      throw new Error(
        "Expected successful ratio construction.",
      );
    }

    const exact =
      createAvailableExactGoalProgress(
        ratio.value,
        false,
        false,
      );

    const result =
      toPublicGoalProgress(exact);

    expect(result.status).toBe("available");

    expect(result.rawPercentage)
      .toBeCloseTo(100 / 3, 12);

    expect(result.targetReached).toBe(false);
  });

  it("preserves authoritative achievement flags", () => {
    expect(
      toPublicGoalProgress(
        createAvailableExactGoalProgress(
          GOAL_ONE_RATIO,
          false,
          false,
        ),
      ),
    ).toEqual({
      status: "available",
      rawPercentage: 100,
      displayPercentage: 100,
      targetReached: false,
      targetExceeded: false,
    });
  });
});

/* =========================================================
   Unavailable exact results
   ========================================================= */

const UNAVAILABLE_REASONS = [
  "no_applicable_milestones",
  "no_assessment",
  "no_observations",
  "insufficient_observations",
  "insufficient_coverage",
  "missing_component",
  "recalculation_pending",
  "data_unavailable",
] as const satisfies readonly GoalProgressUnavailableReason[];

describe("unavailable exact goal progress", () => {
  it.each(UNAVAILABLE_REASONS)(
    "preserves unavailable reason %s",
    (reason) => {
      const exact =
        createUnavailableExactGoalProgress(
          reason,
        );

      expect(exact).toEqual({
        status: "unavailable",
        reason,
      });

      expect(
        toPublicGoalProgress(exact),
      ).toEqual({
        status: "unavailable",
        reason,
        rawPercentage: null,
        displayPercentage: null,
        targetReached: null,
        targetExceeded: null,
      });
    },
  );
});

/* =========================================================
   Invalid exact results
   ========================================================= */

const ERROR_CODES = [
  "invalid_configuration",
  "invalid_measurement_state",
  "incompatible_measurement",
  "arithmetic_overflow",
  "integrity_error",
] as const satisfies readonly GoalProgressErrorCode[];

describe("invalid exact goal progress", () => {
  it.each(ERROR_CODES)(
    "preserves error code %s",
    (errorCode) => {
      const exact =
        createInvalidExactGoalProgress(
          errorCode,
        );

      expect(exact).toEqual({
        status: "invalid",
        errorCode,
      });

      expect(
        toPublicGoalProgress(exact),
      ).toEqual({
        status: "invalid",
        errorCode,
        rawPercentage: null,
        displayPercentage: null,
        targetReached: null,
        targetExceeded: null,
      });
    },
  );
});

/* =========================================================
   Purity and result independence
   ========================================================= */

describe("exact progress result purity", () => {
  it("preserves frozen exact ratios and results", () => {
    const ratio = Object.freeze({
      ...GOAL_ONE_RATIO,
    });

    const exact = Object.freeze(
      createAvailableExactGoalProgress(
        ratio,
        true,
        false,
      ),
    );

    expect(
      toPublicGoalProgress(exact),
    ).toEqual({
      status: "available",
      rawPercentage: 100,
      displayPercentage: 100,
      targetReached: true,
      targetExceeded: false,
    });

    expect(ratio).toEqual(GOAL_ONE_RATIO);
  });

  it("produces independent public results", () => {
    const exact =
      createAvailableExactGoalProgress(
        GOAL_ZERO_RATIO,
        false,
        false,
      );

    const first =
      toPublicGoalProgress(exact);

    const second =
      toPublicGoalProgress(exact);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it("produces independent internal result objects", () => {
    const first =
      createAvailableExactGoalProgress(
        GOAL_ZERO_RATIO,
        false,
        false,
      );

    const second =
      createAvailableExactGoalProgress(
        GOAL_ZERO_RATIO,
        false,
        false,
      );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });
});