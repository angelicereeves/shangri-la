import { describe, expect, it } from "vitest";

import {
  basisPointsToPercentage,
  getOverviewProgress,
  getOverviewDeadlines,
} from "./overviewMetrics";

describe("Overview progress calculations", () => {
  it.each([
    [0, 0],
    [1, 0.01],
    [2500, 25],
    [5555, 55.55],
    [10000, 100],
  ])("converts %s basis points to %s percent", (value, expected) => {
    expect(
      basisPointsToPercentage(value),
    ).toBe(expected);
  });

  it.each([
    null,
    undefined,
    "",
    "5000",
    -1,
    10001,
    1.5,
    Infinity,
    NaN,
    {},
    [],
  ])("rejects unavailable or invalid progress: %s", (value) => {
    expect(
      basisPointsToPercentage(value),
    ).toBeNull();
  });

  it("does not fabricate progress for empty resources", () => {
    expect(getOverviewProgress([])).toEqual([]);
  });

  it("does not fabricate deadlines for empty resources", () => {
    expect(
      getOverviewDeadlines([], "2026-12-30"),
    ).toEqual([]);
  });
});
