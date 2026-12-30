import { describe, expect, it } from "vitest";

import {
  formatGrowthLearningPercentage,
  parseGrowthLearningPercentage,
  buildGrowthLearningProgressDraft,
} from "./growthLearningProgressForm";

describe("Learning percentage formatting", () => {
  it.each([
    [0, "0"],
    [1, "0.01"],
    [100, "1"],
    [5025, "50.25"],
    [9999, "99.99"],
    [10000, "100"],
  ])("formats %s basis points", (basisPoints, expected) => {
    expect(
      formatGrowthLearningPercentage(basisPoints),
    ).toBe(expected);
  });
});

describe("Learning percentage parsing", () => {
  it.each([
    ["0", 0],
    ["0.01", 1],
    ["1", 100],
    ["50.25", 5025],
    ["99.99", 9999],
    ["100", 10000],
    [" 25.50 ", 2550],
  ])("parses %s", (value, expected) => {
    expect(
      parseGrowthLearningPercentage(value),
    ).toBe(expected);
  });

  it.each([
    "",
    " ",
    "-1",
    "100.01",
    "101",
    "1.001",
    "NaN",
    "Infinity",
    "1e2",
    "50%",
    "abc",
  ])("rejects invalid percentage %s", value => {
    expect(() =>
      parseGrowthLearningPercentage(value),
    ).toThrow();
  });
});

describe("Learning progress mutation drafts", () => {
  it("includes the original version and exact basis points", () => {
    expect(
      buildGrowthLearningProgressDraft(7, 1000, "50.25"),
    ).toEqual({
      operation: "progress.update",
      payload: {
        expectedVersion: 7,
        progressBasisPoints: 5025,
      },
    });
  });

  it("supports completion", () => {
    expect(
      buildGrowthLearningProgressDraft(7, 5000, "100")
        .payload.progressBasisPoints,
    ).toBe(10000);
  });

  it("supports reducing completed progress", () => {
    expect(
      buildGrowthLearningProgressDraft(7, 10000, "75")
        .payload.progressBasisPoints,
    ).toBe(7500);
  });

  it("supports resetting progress", () => {
    expect(
      buildGrowthLearningProgressDraft(7, 5000, "0")
        .payload.progressBasisPoints,
    ).toBe(0);
  });

  it("rejects unchanged progress", () => {
    expect(() =>
      buildGrowthLearningProgressDraft(7, 5000, "50"),
    ).toThrow();
  });

  it("rejects equivalent unchanged percentages", () => {
    expect(() =>
      buildGrowthLearningProgressDraft(7, 5000, "50.00"),
    ).toThrow();
  });

  it("rejects invalid versions", () => {
    expect(() =>
      buildGrowthLearningProgressDraft(0, 5000, "75"),
    ).toThrow();
  });
});
