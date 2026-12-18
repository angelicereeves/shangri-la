import { describe, expect, it } from "vitest";

import {
  describeLearningProgressChange,
  formatLearningEventChartDate,
  formatLearningEventTimestamp,
  formatLearningProgressChange,
} from "./learningHistoryPresentation";

describe("Learning history timestamps", () => {
  const timestamp = "2026-12-17T14:30:00.000Z";

  it("includes the occurrence date and time", () => {
    const result = formatLearningEventTimestamp(
      timestamp,
      "en-US",
      "UTC",
    );

    expect(result).toContain("Dec");
    expect(result).toContain("17");
    expect(result).toContain("2026");
    expect(result).toContain("2:30");
    expect(result).toContain("PM");
  });

  it("respects the selected timezone", () => {
    const result = formatLearningEventTimestamp(
      timestamp,
      "en-US",
      "Europe/Tirane",
    );

    expect(result).toContain("3:30");
  });

  it("formats compact chart dates", () => {
    expect(
      formatLearningEventChartDate(
        timestamp,
        "en-US",
        "UTC",
      ),
    ).toBe("Dec 17");
  });

  it("handles invalid event timestamps", () => {
    expect(
      formatLearningEventTimestamp("invalid"),
    ).toBe("Date unavailable");
  });

  it("handles invalid chart timestamps", () => {
    expect(
      formatLearningEventChartDate("invalid"),
    ).toBe("—");
  });
});

describe("Learning progress change descriptions", () => {
  it.each([
    [null, "Initial recorded progress"],
    [0, "No percentage change"],
    [100, "Increased by 1 percentage point"],
    [-100, "Decreased by 1 percentage point"],
    [2500, "Increased by 25 percentage points"],
    [-1250, "Decreased by 12.5 percentage points"],
    [1, "Increased by 0.01 percentage points"],
    [-1, "Decreased by 0.01 percentage points"],
  ])("describes %s basis points", (change, expected) => {
    expect(
      describeLearningProgressChange(change),
    ).toBe(expected);
  });

  it.each([
    [2500, "+25 pp"],
    [-1250, "-12.5 pp"],
    [0, "0 pp"],
  ])("formats compact changes", (change, expected) => {
    expect(
      formatLearningProgressChange(change),
    ).toBe(expected);
  });
});
