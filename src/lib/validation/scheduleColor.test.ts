import { describe, expect, it } from "vitest";

import { SCHEDULE_COLOR_IDS } from "@/types/schedule";
import { isScheduleColor } from "./scheduleColor";
import { getScheduleColor } from "@/config/scheduleColors";

describe("Schedule and Habits color compatibility", () => {
  it.each(SCHEDULE_COLOR_IDS)(
    "preserves the existing %s preset",
    (color) => {
      expect(isScheduleColor(color)).toBe(true);
      expect(getScheduleColor(color).id).toBe(color);
    },
  );

  it.each([
    "#123456",
    "#ABCDEF",
    "#abcdef",
    "#000000",
    "#FFFFFF",
  ])("accepts custom color %s", (color) => {
    expect(isScheduleColor(color)).toBe(true);

    if (isScheduleColor(color)) {
      expect(getScheduleColor(color).hex).toBe(color);
    }
  });

  it.each([
    "",
    "orange",
    "#123",
    "#12345678",
    "#GGGGGG",
    "rgb(0,0,0)",
    "transparent",
    "constructor",
    "__proto__",
    null,
    undefined,
    123,
  ])("rejects invalid color %s", (color) => {
    expect(isScheduleColor(color)).toBe(false);
  });
});
