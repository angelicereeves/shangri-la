import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createTestScheduleActivity,
  createTestScheduleTemplate,
  createTestScheduleAssignment,
  createTestDailyScheduleRecord,
} from "@/features/schedule/testing/fixtures";

import {
  projectScheduleActivity,
  projectScheduleTemplate,
  projectScheduleAssignment,
  projectDailyScheduleRecord,
} from "./scheduleProjections";

describe("Schedule shared resource projections", () => {
  it("preserves visible activity information", () => {
    const activity =
      createTestScheduleActivity();

    expect(
      projectScheduleActivity(activity),
    ).toMatchObject({
      id: activity.id,
      title: activity.title,
      category: activity.category,
      priority: activity.priority,
      timing: {
        mode: activity.timing.mode,
      },
    });
  });

  it("does not expose private activity information", () => {
    const activity =
      createTestScheduleActivity({
        notes: "private-activity-notes",
        link: {
          feature: "habits",
          entityType: "habit",
          entityId: "private-habit-id",
          autoComplete: true,
        },
        reminder: {
          enabled: true,
          minutesBefore: 15,
        },
      });

    const result =
      projectScheduleActivity(activity);

    expect(result).not.toHaveProperty("notes");
    expect(result).not.toHaveProperty("link");
    expect(result).not.toHaveProperty("reminder");

    expect(JSON.stringify(result))
      .not.toContain("private-habit-id");

    expect(JSON.stringify(result))
      .not.toContain("private-activity-notes");
  });

  it("projects templates without owner metadata", () => {
    const template =
      createTestScheduleTemplate();

    const result =
      projectScheduleTemplate(template);

    expect(result).toMatchObject({
      name: template.name,
      version: template.version,
      archived: template.archived,
    });

    expect(result)
      .not.toHaveProperty("userId");

    expect(result)
      .not.toHaveProperty("sourceTemplateId");

    expect(result)
      .not.toHaveProperty("createdAt");
  });

  it("does not expose assignment template identifiers", () => {
    const assignment =
      createTestScheduleAssignment();

    const result =
      projectScheduleAssignment(assignment);

    expect(result).toMatchObject({
      enabled: assignment.enabled,
      priority: assignment.priority,
      recurrence: {
        type: assignment.recurrence.type,
        startDate:
          assignment.recurrence.startDate,
      },
    });

    expect(result)
      .not.toHaveProperty("templateId");

    expect(result)
      .not.toHaveProperty("userId");
  });

  it("preserves daily activity progress", () => {
    const record =
      createTestDailyScheduleRecord();

    const result =
      projectDailyScheduleRecord(record);

    expect(result).toMatchObject({
      dateKey: record.dateKey,
      activities: [
        {
          occurrenceId:
            record.activities[0]
              .activity.occurrenceId,

          progress: {
            status:
              record.activities[0]
                .progress.status,
          },
        },
      ],
    });
  });

  it("does not expose daily notes or historical metadata", () => {
    const record =
      createTestDailyScheduleRecord({
        notes: "private-daily-notes",
      });

    record.activities[0].progress.notes =
      "private-progress-notes";

    record.activities[0].progress.linkedRecordId =
      "private-linked-record";

    const result =
      projectDailyScheduleRecord(record);

    for (const field of [
      "notes",
      "removedActivities",
      "reconciliation",
      "templateId",
      "assignmentId",
      "overrideId",
      "userId",
    ]) {
      expect(result)
        .not.toHaveProperty(field);
    }

    const serialized =
      JSON.stringify(result);

    expect(serialized)
      .not.toContain("private-daily-notes");

    expect(serialized)
      .not.toContain("private-progress-notes");

    expect(serialized)
      .not.toContain("private-linked-record");
  });
});

describe("Daily Schedule collaboration eligibility", () => {
  it.each([
    ["ordinary", true, true],
    ["linked-activity", false, false],
    ["linked-progress", false, false],
    ["reminder", true, false],
    ["finalized", false, false],
    ["private-notes", true, true],
  ] as const)(
    "projects eligibility for %s",
    (condition, progressEditable, timingEditable) => {
      const record = createTestDailyScheduleRecord();

      const item = record.activities[0];

      delete item.activity.link;
      delete item.activity.reminder;
      delete item.progress.linkedRecordId;
      delete record.finalizedAt;

      switch (condition) {
        case "linked-activity":
          item.activity.link = {
            feature: "habits",
            entityType: "habit",
            entityId: "private-habit-id",
            autoComplete: true,
          };
          break;

        case "linked-progress":
          item.progress.linkedRecordId =
            "private-linked-record";
          break;

        case "reminder":
          item.activity.reminder = {
            enabled: true,
            minutesBefore: 15,
          };
          break;

        case "finalized":
          record.finalizedAt =
            "2026-12-30T00:00:00.000Z";
          break;

        case "private-notes":
          item.activity.notes = "private-activity-notes";
          item.progress.notes = "private-progress-notes";
          break;
      }

      const result = projectDailyScheduleRecord(record);

      expect(result).toMatchObject({
        activities: [
          {
            collaboration: {
              progressEditable,
              timingEditable,
            },
          },
        ],
      });

      const serialized = JSON.stringify(result);

      for (const protectedValue of [
        '"link":',
        '"linkedRecordId":',
        '"reminder":',
        '"notes":',
        "private-habit-id",
        "private-linked-record",
        "private-activity-notes",
        "private-progress-notes",
      ]) {
        expect(serialized).not.toContain(protectedValue);
      }
    },
  );
});
