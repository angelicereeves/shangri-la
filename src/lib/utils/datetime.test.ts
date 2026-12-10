import { describe, expect, it } from "vitest";
import { getDateKey, getDayOfWeek, formatRegionalTime, resolveLocale } from "./datetime";

describe("regional dates", () => {
  it("keeps the correct local calendar date at a leap-day boundary", () => {
    const instant = new Date("2024-03-01T00:30:00Z");
    expect(getDateKey(instant, "America/New_York")).toBe("2024-02-29");
    expect(getDayOfWeek(instant, "America/New_York")).toBe("thursday");
    expect(getDateKey(instant, "Europe/Berlin")).toBe("2024-03-01");
    expect(getDayOfWeek(instant, "Europe/Berlin")).toBe("friday");
  });

  it("uses local clock time across the spring DST jump", () => {
    const before = new Date("2026-03-29T00:59:00Z");
    const after = new Date("2026-03-29T01:00:00Z");
    expect(formatRegionalTime(before, "Europe/Berlin", "en-GB")).toBe("01:59");
    expect(formatRegionalTime(after, "Europe/Berlin", "en-GB")).toBe("03:00");
    expect(getDateKey(before, "Europe/Berlin")).toBe(getDateKey(after, "Europe/Berlin"));
  });

  it("normalizes locale case and falls back for invalid locale tags", () => {
    expect(resolveLocale("de-de")).toBe("de-DE");
    expect(resolveLocale("not_a_locale")).toBe("en-US");
  });
});
