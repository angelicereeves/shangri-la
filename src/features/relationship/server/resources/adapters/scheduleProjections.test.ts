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

import {
  sharedScheduleTemplateContentSchema,
} from "@/lib/validation/relationship/projections/schedule";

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


describe("Template Schedule collaboration eligibility", () => {
  function ordinaryActivity() {
    const activity = createTestScheduleActivity();

    delete activity.link;
    delete activity.reminder;
    delete activity.notes;

    return activity;
  }

  function ordinaryTemplate() {
    return createTestScheduleTemplate({
      archived: false,
      version: 1,
      activities: [ordinaryActivity()],
    });
  }

  it.each([
    ["ordinary", true, true],
    ["linked", false, false],
    ["reminder", false, false],
    ["disabled-reminder", false, false],
    ["private-notes", true, false],
    ["empty-notes", true, true],
    ["whitespace-notes", true, true],
    ["linked-with-notes", false, false],
    ["reminder-with-notes", false, false],
  ] as const)(
    "projects activity eligibility for %s",
    (condition, editable, removable) => {
      const activity = ordinaryActivity();

      switch (condition) {
        case "linked":
        case "linked-with-notes":
          activity.link = {
            feature: "habits",
            entityType: "habit",
            entityId: "private-habit-id",
            autoComplete: true,
          };

          if (condition === "linked-with-notes") {
            activity.notes = "private-template-notes";
          }

          break;

        case "reminder":
        case "disabled-reminder":
        case "reminder-with-notes":
          activity.reminder = {
            enabled: condition !== "disabled-reminder",
            minutesBefore: 15,
          };

          if (condition === "reminder-with-notes") {
            activity.notes = "private-template-notes";
          }

          break;

        case "private-notes":
          activity.notes = "private-template-notes";
          break;

        case "empty-notes":
          activity.notes = "";
          break;

        case "whitespace-notes":
          activity.notes = "   ";
          break;
      }

      const template = createTestScheduleTemplate({
        archived: false,
        version: 1,
        activities: [activity],
      });

      const result = projectScheduleTemplate(template, true);

      expect(result).toMatchObject({
        collaboration: {
          structuralEditable: true,
        },
        activities: [
          {
            collaboration: {
              editable,
              removable,
            },
          },
        ],
      });

      expect(
        sharedScheduleTemplateContentSchema.parse(result),
      ).toEqual(result);

      const serialized = JSON.stringify(result);

      for (const protectedValue of [
        '"notes":',
        '"link":',
        '"reminder":',
        '"hasPrivateNotes":',
        '"hasReminder":',
        '"linkedResourceId":',
        '"dependencyCount":',
        '"assignmentIds":',
        '"overrideIds":',
        "private-habit-id",
        "private-template-notes",
      ]) {
        expect(serialized).not.toContain(protectedValue);
      }
    },
  );

  it("defaults to blocked structural eligibility", () => {
    const result = projectScheduleTemplate(
      ordinaryTemplate(),
    );

    expect(result).toMatchObject({
      collaboration: {
        structuralEditable: false,
      },
      activities: [
        {
          collaboration: {
            editable: false,
            removable: false,
          },
        },
      ],
    });

    expect(
      sharedScheduleTemplateContentSchema.parse(result),
    ).toEqual(result);
  });

  it("blocks all activity operations when structure is blocked", () => {
    const result = projectScheduleTemplate(
      ordinaryTemplate(),
      false,
    );

    expect(result).toMatchObject({
      collaboration: {
        structuralEditable: false,
      },
      activities: [
        {
          collaboration: {
            editable: false,
            removable: false,
          },
        },
      ],
    });

    expect(
      sharedScheduleTemplateContentSchema.parse(result),
    ).toEqual(result);
  });

  it("blocks archived templates despite positive dependency eligibility", () => {
    const result = projectScheduleTemplate(
      {
        ...ordinaryTemplate(),
        archived: true,
      },
      true,
    );

    expect(result).toMatchObject({
      archived: true,
      collaboration: {
        structuralEditable: false,
      },
      activities: [
        {
          collaboration: {
            editable: false,
            removable: false,
          },
        },
      ],
    });

    expect(
      sharedScheduleTemplateContentSchema.safeParse(result)
        .success,
    ).toBe(false);
  });

  it("blocks structural editing at the maximum version", () => {
    const result = projectScheduleTemplate(
      {
        ...ordinaryTemplate(),
        version: Number.MAX_SAFE_INTEGER,
      },
      true,
    );

    expect(result).toMatchObject({
      collaboration: {
        structuralEditable: false,
      },
      activities: [
        {
          collaboration: {
            editable: false,
            removable: false,
          },
        },
      ],
    });

    expect(
      sharedScheduleTemplateContentSchema.parse(result),
    ).toEqual(result);
  });

  it("allows structural editing below the maximum version", () => {
    const result = projectScheduleTemplate(
      {
        ...ordinaryTemplate(),
        version: Number.MAX_SAFE_INTEGER - 1,
      },
      true,
    );

    expect(result).toMatchObject({
      collaboration: {
        structuralEditable: true,
      },
      activities: [
        {
          collaboration: {
            editable: true,
            removable: true,
          },
        },
      ],
    });

    expect(
      sharedScheduleTemplateContentSchema.parse(result),
    ).toEqual(result);
  });

  it("supports empty structurally editable templates", () => {
    const result = projectScheduleTemplate(
      {
        ...ordinaryTemplate(),
        activities: [],
      },
      true,
    );

    expect(result).toMatchObject({
      collaboration: {
        structuralEditable: true,
      },
      activities: [],
    });

    expect(
      sharedScheduleTemplateContentSchema.parse(result),
    ).toEqual(result);
  });

  it("evaluates eligibility independently for each activity", () => {
    const ordinary = {
      ...ordinaryActivity(),
      id: "activity-ordinary",
      sortOrder: 0,
    };

    const withNotes = {
      ...ordinaryActivity(),
      id: "activity-with-notes",
      sortOrder: 1,
      notes: "private-template-notes",
    };

    const withReminder = {
      ...ordinaryActivity(),
      id: "activity-with-reminder",
      sortOrder: 2,
      reminder: {
        enabled: true,
        minutesBefore: 15,
      },
    };

    const template = {
      ...ordinaryTemplate(),
      activities: [
        ordinary,
        withNotes,
        withReminder,
      ],
    };

    const result = projectScheduleTemplate(template, true);

    expect(result).toMatchObject({
      collaboration: {
        structuralEditable: true,
      },
      activities: [
        {
          id: ordinary.id,
          collaboration: {
            editable: true,
            removable: true,
          },
        },
        {
          id: withNotes.id,
          collaboration: {
            editable: true,
            removable: false,
          },
        },
        {
          id: withReminder.id,
          collaboration: {
            editable: false,
            removable: false,
          },
        },
      ],
    });

    expect(
      sharedScheduleTemplateContentSchema.parse(result),
    ).toEqual(result);
  });

  it("does not mutate the original template or private fields", () => {
    const template = ordinaryTemplate();

    template.activities[0].notes =
      "private-template-notes";

    template.activities[0].reminder = {
      enabled: true,
      minutesBefore: 15,
    };

    const original = structuredClone(template);

    projectScheduleTemplate(template, true);
    projectScheduleTemplate(template, false);

    expect(template).toEqual(original);
  });

  it("does not add template eligibility to ordinary activity projections", () => {
    expect(
      projectScheduleActivity(ordinaryActivity()),
    ).not.toHaveProperty("collaboration");
  });

  it("does not add template eligibility to daily activity presentation", () => {
    const record = createTestDailyScheduleRecord();

    const result = projectDailyScheduleRecord(record);

    expect(result).toMatchObject({
      activities: [
        {
          collaboration: {
            progressEditable: expect.any(Boolean),
            timingEditable: expect.any(Boolean),
          },
        },
      ],
    });

    expect(result).not.toHaveProperty("collaboration");

    expect(result).not.toHaveProperty(
      "activities.0.activity.collaboration",
    );
  });
});
