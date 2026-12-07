import { describe, expect, it } from "vitest";
import {
  createTestDailyScheduleRecord,
  createTestScheduleActivity,
  createTestScheduleAssignment,
  createTestScheduleOverride,
  createTestScheduleTemplate,
  TEST_SCHEDULE_DATE,
  TEST_SCHEDULE_TIMEZONE,
} from "../testing/fixtures";
import { resolveDailySchedule } from "./scheduleResolver";

const walk = createTestScheduleActivity({ id: "walk" });
const focus = createTestScheduleActivity({ id: "focus", title: "Focus block", sortOrder: 1 });
const extra = createTestScheduleActivity({ id: "extra", title: "Afternoon review", sortOrder: 2 });
const primary = createTestScheduleTemplate({ activities: [walk, focus] });
const replacement = createTestScheduleTemplate({ id: "replacement", activities: [extra] });
const assignment = createTestScheduleAssignment();
const input = {
  dateKey: TEST_SCHEDULE_DATE,
  timezone: TEST_SCHEDULE_TIMEZONE,
  templates: [primary, replacement],
  assignments: [assignment],
};

describe("date-specific override precedence", () => {
  it("edits, removes, and adds activities while retaining the edited occurrence identity", () => {
    const original = resolveDailySchedule(input);
    const schedule = resolveDailySchedule({
      ...input,
      override: createTestScheduleOverride({
        activityOverrides: [
          { activityId: walk.id, action: "update", changes: { title: "Longer walk" } },
          { activityId: focus.id, action: "remove" },
        ],
        addedActivities: [extra],
      }),
    });

    expect(schedule).toMatchObject({
      source: "override",
      templateId: primary.id,
      assignmentId: assignment.id,
      overrideId: TEST_SCHEDULE_DATE,
      activities: [
        {
          id: walk.id,
          title: "Longer walk",
          occurrenceId: original.activities[0].occurrenceId,
          sourceActivityId: walk.id,
          sourceTemplateId: primary.id,
          isOverride: true,
        },
        { id: extra.id, title: extra.title, isOverride: true },
      ],
    });
    expect(resolveDailySchedule(input).activities.map(({ title }) => title)).toEqual([
      walk.title, focus.title,
    ]);
  });

  it("uses a replacement template instead of the recurring assignment", () => {
    const schedule = resolveDailySchedule({
      ...input,
      override: createTestScheduleOverride({
        mode: "replace-template", replacementTemplateId: replacement.id, addedActivities: [],
      }),
    });

    expect(schedule).toMatchObject({
      source: "override",
      templateId: replacement.id,
      overrideId: TEST_SCHEDULE_DATE,
      activities: [{ id: extra.id, sourceTemplateId: replacement.id, isOverride: true }],
    });
    expect(schedule.assignmentId).toBeUndefined();
  });

  it("uses only the custom activities for a custom day", () => {
    const schedule = resolveDailySchedule({
      ...input,
      override: createTestScheduleOverride({
        mode: "custom", customActivities: [extra], addedActivities: [],
      }),
    });

    expect(schedule).toMatchObject({
      source: "custom",
      overrideId: TEST_SCHEDULE_DATE,
      activities: [{ id: extra.id, isOverride: true }],
    });
    expect(schedule.templateId).toBeUndefined();
    expect(schedule.assignmentId).toBeUndefined();
  });

  it("keeps an explicitly cleared day empty despite its recurring assignment", () => {
    const schedule = resolveDailySchedule({
      ...input,
      override: createTestScheduleOverride({ mode: "clear", addedActivities: [] }),
    });

    expect(schedule).toMatchObject({
      source: "empty", overrideId: TEST_SCHEDULE_DATE, activities: [],
    });
    expect(schedule.templateId).toBeUndefined();
    expect(schedule.assignmentId).toBeUndefined();
  });

  it("rejects an override for a different date", () => {
    const override = createTestScheduleOverride({ dateKey: "2026-12-08" });

    expect(() => resolveDailySchedule({ ...input, override })).toThrow(
      "The schedule override does not match the requested date."
    );
  });
});

describe("saved-record precedence", () => {
  it.each([undefined, "2026-12-07T18:00:00.000Z"])(
    "resolves from the saved snapshot even after an assignment and override change (finalizedAt %s)",
    (finalizedAt) => {
      const record = createTestDailyScheduleRecord({ finalizedAt, timezone: "America/New_York" });
      const schedule = resolveDailySchedule({
        ...input,
        assignments: [createTestScheduleAssignment({ templateId: replacement.id })],
        override: createTestScheduleOverride({ mode: "clear", addedActivities: [] }),
        record,
      });

      expect(schedule).toMatchObject({
        dateKey: record.dateKey,
        source: record.source,
        timezone: record.timezone,
        templateId: record.templateId,
        templateName: record.templateName,
        templateVersion: record.templateVersion,
        assignmentId: record.assignmentId,
      });
      expect(schedule.overrideId).toBeUndefined();
      expect(schedule.activities).toEqual(record.activities.map(({ activity }) => activity));
    }
  );

  it("rejects a saved record for a different date instead of substituting the live schedule", () => {
    const record = createTestDailyScheduleRecord({ dateKey: "2026-12-08" });

    expect(() => resolveDailySchedule({ ...input, record })).toThrow(
      "The daily record does not match the requested date."
    );
  });
});
