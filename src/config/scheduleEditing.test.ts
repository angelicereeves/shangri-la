import { describe, expect, it } from "vitest";

import {
  isScheduleStructuralWritesEnabled,
} from "./scheduleEditing";

describe("schedule structural write availability", () => {
  it("keeps local development opt-in", () => {
    expect(
      isScheduleStructuralWritesEnabled("development"),
    ).toBe(false);

    expect(
      isScheduleStructuralWritesEnabled("development", "true"),
    ).toBe(true);
  });

  it("enables authenticated structural writes in production by default", () => {
    expect(
      isScheduleStructuralWritesEnabled("production"),
    ).toBe(true);
  });

  it("allows an explicit read-only deployment override", () => {
    expect(
      isScheduleStructuralWritesEnabled("production", "false"),
    ).toBe(false);
  });

  it("keeps test environments writable unless explicitly disabled", () => {
    expect(
      isScheduleStructuralWritesEnabled("test"),
    ).toBe(true);
  });
});
