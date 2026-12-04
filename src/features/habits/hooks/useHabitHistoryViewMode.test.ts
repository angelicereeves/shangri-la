import {
  describe,
  expect,
  it,
} from "vitest";

import {
  isHabitHistoryViewMode,
  type HabitHistoryViewMode,
} from "./useHabitHistoryViewMode";

/* =========================================================
   Supported history views
========================================================= */

describe("isHabitHistoryViewMode", () => {
  const supportedViews:
    HabitHistoryViewMode[] = [
      "timeline",
      "calendar",
      "by-habit",
    ];

  it.each(supportedViews)(
    "accepts the supported view %s",
    (value) => {
      expect(
        isHabitHistoryViewMode(value)
      ).toBe(true);
    }
  );

  it.each([
    "",
    "compact",
    "detailed",
    "grid",
    "list",
    "habit",
    "habits",
    "byHabit",
    "by_habit",
    "Timeline",
    "Calendar",
    "By Habit",
    "BY-HABIT",
    " calendar ",
    " by-habit ",
    "undefined",
    "null",
    null,
    undefined,
    true,
    false,
    0,
    1,
    {},
    [],
    ["timeline"],
    ["calendar"],
    ["by-habit"],
    { viewMode: "calendar" },
    { viewMode: "by-habit" },
  ])(
    "rejects unsupported preference %j",
    (value) => {
      expect(
        isHabitHistoryViewMode(value)
      ).toBe(false);
    }
  );
});

/* =========================================================
   Existing preference compatibility
========================================================= */

describe("History view preference compatibility", () => {
  it("continues accepting existing Timeline preferences", () => {
    const storedValue = "timeline";

    expect(
      isHabitHistoryViewMode(storedValue)
    ).toBe(true);
  });

  it("continues accepting existing Calendar preferences", () => {
    const storedValue = "calendar";

    expect(
      isHabitHistoryViewMode(storedValue)
    ).toBe(true);
  });

  it("accepts the new By Habit preference", () => {
    const storedValue = "by-habit";

    expect(
      isHabitHistoryViewMode(storedValue)
    ).toBe(true);
  });

  it("keeps view preferences separate from display preferences", () => {
    expect(
      isHabitHistoryViewMode("compact")
    ).toBe(false);

    expect(
      isHabitHistoryViewMode("detailed")
    ).toBe(false);
  });
});