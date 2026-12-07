import { describe, expect, it } from "vitest";
import type { ScheduleRecurrence } from "@/types/schedule";
import {
  createTestScheduleAssignment,
  createTestScheduleTemplate,
  TEST_SCHEDULE_DATE,
} from "../testing/fixtures";
import {
  doesRecurrenceApply,
  getWeeklyDateKeys,
  getWinningScheduleAssignment,
} from "./recurrence";

describe("assignment priority", () => {
  const primary = createTestScheduleTemplate();
  const fallback = createTestScheduleTemplate({ id: "fallback-template" });

  it("chooses higher priority even when the lower priority rule started later", () => {
    const high = createTestScheduleAssignment({ priority: 40 });
    const low = createTestScheduleAssignment({
      id: "lower-priority",
      templateId: fallback.id,
      recurrence: { type: "daily", startDate: TEST_SCHEDULE_DATE },
    });

    expect(getWinningScheduleAssignment(
      [low, high], [primary, fallback], TEST_SCHEDULE_DATE
    )).toEqual(high);
  });

  it("skips disabled rules and rules referring to archived or missing templates", () => {
    const archived = createTestScheduleTemplate({ id: "archived", archived: true });
    const valid = createTestScheduleAssignment({ templateId: fallback.id });
    const disabled = createTestScheduleAssignment({ id: "disabled", priority: 50, enabled: false });
    const archivedRule = createTestScheduleAssignment({
      id: "archived-rule", templateId: archived.id, priority: 40,
    });
    const missingRule = createTestScheduleAssignment({
      id: "missing-rule", templateId: "missing", priority: 30,
    });

    expect(getWinningScheduleAssignment(
      [disabled, archivedRule, missingRule, valid],
      [primary, archived, fallback],
      TEST_SCHEDULE_DATE
    )).toEqual(valid);
  });

  it("breaks ties by latest start, then latest creation, then ID regardless of input order", () => {
    const olderStart = createTestScheduleAssignment({
      id: "earlier-start", createdAt: "2026-12-07T12:00:00.000Z",
    });
    const laterStart = createTestScheduleAssignment({
      id: "earlier-created", recurrence: { type: "daily", startDate: TEST_SCHEDULE_DATE },
    });
    const moreRecent = {
      ...laterStart, id: "b-assignment", createdAt: "2026-12-07T08:00:00.000Z",
    };
    const winner = { ...moreRecent, id: "a-assignment" };
    const assignments = [olderStart, laterStart, moreRecent, winner];

    expect(getWinningScheduleAssignment(assignments, [primary], TEST_SCHEDULE_DATE)).toEqual(winner);
    expect(getWinningScheduleAssignment(
      [...assignments].reverse(), [primary], TEST_SCHEDULE_DATE
    )).toEqual(winner);
  });
});

describe("recurrence boundaries", () => {
  it.each(["daily", "date-range"] as const)("includes both boundaries for a %s rule", (type) => {
    const recurrence = { type, startDate: "2026-12-31", endDate: "2027-01-01" };

    expect(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"].map(
      (dateKey) => doesRecurrenceApply(recurrence, dateKey)
    )).toEqual([false, true, true, false]);
  });

  it("matches only selected weekdays within the inclusive range across a DST weekend", () => {
    const recurrence: ScheduleRecurrence = {
      type: "weekly",
      daysOfWeek: ["sunday", "monday"],
      startDate: "2026-03-29",
      endDate: "2026-04-05",
    };

    expect([
      "2026-03-23", "2026-03-29", "2026-03-30", "2026-03-31", "2026-04-05", "2026-04-06",
    ].map((dateKey) => doesRecurrenceApply(recurrence, dateKey))).toEqual([
      false, true, true, false, true, false,
    ]);
  });

  it("keeps an open-ended daily rule active after its start date", () => {
    const recurrence = { type: "daily", startDate: TEST_SCHEDULE_DATE } as const;

    expect(doesRecurrenceApply(recurrence, "2026-12-06")).toBe(false);
    expect(doesRecurrenceApply(recurrence, "2027-01-01")).toBe(true);
  });

  it("returns seven consecutive calendar dates for Monday and Sunday week starts", () => {
    expect(getWeeklyDateKeys("2026-03-29", "monday")).toEqual([
      "2026-03-23", "2026-03-24", "2026-03-25", "2026-03-26", "2026-03-27", "2026-03-28", "2026-03-29",
    ]);
    expect(getWeeklyDateKeys("2026-03-29", "sunday")).toEqual([
      "2026-03-29", "2026-03-30", "2026-03-31", "2026-04-01", "2026-04-02", "2026-04-03", "2026-04-04",
    ]);
  });
});
