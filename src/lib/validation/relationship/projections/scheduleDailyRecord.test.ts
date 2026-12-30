import {
  describe,
  expect,
  it,
} from "vitest";

import { SCHEDULE_LIMITS } from "@/config/schedule";

import {
  sharedScheduleOccurrenceIdSchema,
  sharedScheduleActivityProgressSchema,
  sharedDailyActivityRecordSchema,
  sharedDailyScheduleRecordContentSchema,
} from "./schedule";

import type {
  SharedScheduleActivity,
  SharedScheduleActivityProgress,
  SharedDailyActivityRecord,
  SharedDailyScheduleRecordContent,
} from "./schedule";

/* =========================================================
   Fixtures
========================================================= */

function activity(
  overrides: Partial<SharedScheduleActivity> = {},
): SharedScheduleActivity {
  return {
    id: "activity-a",
    title: "Morning routine",
    description: null,
    category: "routine",
    color: "emerald",
    icon: "calendar",
    priority: "medium",
    optional: false,
    sortOrder: 0,

    timing: {
      mode: "fixed",
      startTime: "09:00",
      endTime: "09:30",
      durationMinutes: 30,
      endsNextDay: false,
    },

    ...overrides,
  };
}

function progress(
  overrides: Partial<SharedScheduleActivityProgress> = {},
): SharedScheduleActivityProgress {
  return {
    status: "pending",
    startedAt: null,
    completedAt: null,
    actualDurationMinutes: null,
    completionPercentage: null,
    ...overrides,
  };
}

function occurrence(
  overrides: Partial<SharedDailyActivityRecord> = {},
): SharedDailyActivityRecord {
  return {
    activity: activity(),
    occurrenceId: "occurrence-a",
    progress: progress(),
    collaboration: {
      progressEditable: true,
      timingEditable: true,
    },
    ...overrides,
  };
}

function dailyRecord(
  overrides: Partial<SharedDailyScheduleRecordContent> = {},
): SharedDailyScheduleRecordContent {
  return {
    dateKey: "2026-12-29",
    dayOfWeek: "tuesday",
    timezone: "Europe/Tirane",
    source: "template",
    templateName: "Morning routine",
    finalizedAt: null,
    activities: [occurrence()],
    ...overrides,
  };
}

/* =========================================================
   Occurrence identifier validation
========================================================= */

describe("sharedScheduleOccurrenceIdSchema", () => {
  it.each([
    "occurrence-a",
    "2026-12-29:activity-a",
    "a".repeat(150),
  ])("accepts valid identifier %s", (value) => {
    expect(
      sharedScheduleOccurrenceIdSchema.parse(value),
    ).toBe(value);
  });

  it.each([
    "",
    " ",
    " occurrence-a",
    "occurrence-a ",
    "occurrence/a",
    "a".repeat(151),
    null,
    undefined,
    123,
  ])("rejects invalid identifier %#", (value) => {
    expect(
      sharedScheduleOccurrenceIdSchema.safeParse(value)
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   Progress validation
========================================================= */

describe("sharedScheduleActivityProgressSchema", () => {
  it.each([
    "pending",
    "in-progress",
    "completed",
    "partially-completed",
    "skipped",
    "cancelled",
  ] as const)(
    "accepts historical %s progress with null values",
    (status) => {
      const value = progress({ status });

      expect(
        sharedScheduleActivityProgressSchema.parse(value),
      ).toEqual(value);
    },
  );

  it("accepts completed progress", () => {
    const value = progress({
      status: "completed",
      startedAt: "2026-12-29T08:00:00.000Z",
      completedAt: "2026-12-29T08:30:00.000Z",
      actualDurationMinutes: 30,
      completionPercentage: 100,
    });

    expect(
      sharedScheduleActivityProgressSchema.parse(value),
    ).toEqual(value);
  });

  it.each([
    0.01,
    25,
    50.5,
    99.99,
  ])("accepts partial completion of %s", (percentage) => {
    expect(
      sharedScheduleActivityProgressSchema.safeParse(
        progress({
          status: "partially-completed",
          completionPercentage: percentage,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([0, 1, 60, 1440])(
    "accepts actual duration of %s minutes",
    (duration) => {
      expect(
        sharedScheduleActivityProgressSchema.safeParse(
          progress({
            actualDurationMinutes: duration,
          }),
        ).success,
      ).toBe(true);
    },
  );

  it("accepts equal start and completion timestamps", () => {
    expect(
      sharedScheduleActivityProgressSchema.safeParse(
        progress({
          status: "completed",
          startedAt: "2026-12-29T08:00:00.000Z",
          completedAt: "2026-12-29T08:00:00.000Z",
          actualDurationMinutes: 0,
          completionPercentage: 100,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts completion across midnight", () => {
    expect(
      sharedScheduleActivityProgressSchema.safeParse(
        progress({
          status: "completed",
          startedAt: "2026-12-29T23:30:00.000Z",
          completedAt: "2026-12-30T00:30:00.000Z",
          actualDurationMinutes: 60,
          completionPercentage: 100,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { status: "unknown" },
    { status: "" },
    { status: null },
    { status: undefined },
    { startedAt: "2026-12-29" },
    { startedAt: "invalid" },
    { startedAt: undefined },
    { completedAt: "2026-12-29" },
    { completedAt: "invalid" },
    { completedAt: undefined },
    { actualDurationMinutes: -1 },
    { actualDurationMinutes: 1441 },
    { actualDurationMinutes: 1.5 },
    { actualDurationMinutes: NaN },
    { actualDurationMinutes: Infinity },
    { actualDurationMinutes: "30" },
    { actualDurationMinutes: undefined },
    { completionPercentage: -0.01 },
    { completionPercentage: 100.01 },
    { completionPercentage: NaN },
    { completionPercentage: Infinity },
    { completionPercentage: "50" },
    { completionPercentage: undefined },
  ])("rejects invalid progress field %#", (changes) => {
    expect(
      sharedScheduleActivityProgressSchema.safeParse({
        ...progress(),
        ...changes,
      }).success,
    ).toBe(false);
  });

  it("rejects completion before start", () => {
    expect(
      sharedScheduleActivityProgressSchema.safeParse(
        progress({
          status: "completed",
          startedAt: "2026-12-29T09:00:00.000Z",
          completedAt: "2026-12-29T08:00:00.000Z",
          completionPercentage: 100,
        }),
      ).success,
    ).toBe(false);
  });

  it.each([0, 25, 50, 99.99])(
    "rejects completed status with %s percent",
    (percentage) => {
      expect(
        sharedScheduleActivityProgressSchema.safeParse(
          progress({
            status: "completed",
            completionPercentage: percentage,
          }),
        ).success,
      ).toBe(false);
    },
  );

  it.each([0, 100])(
    "rejects partial status with %s percent",
    (percentage) => {
      expect(
        sharedScheduleActivityProgressSchema.safeParse(
          progress({
            status: "partially-completed",
            completionPercentage: percentage,
          }),
        ).success,
      ).toBe(false);
    },
  );

  it("requires every projected progress field", () => {
    for (const field of Object.keys(progress())) {
      const value = progress();

      Reflect.deleteProperty(value, field);

      expect(
        sharedScheduleActivityProgressSchema.safeParse(value)
          .success,
      ).toBe(false);
    }
  });
});

/* =========================================================
   Daily activity record validation
========================================================= */

describe("sharedDailyActivityRecordSchema", () => {
  it("preserves the projected occurrence", () => {
    const value = occurrence();

    expect(
      sharedDailyActivityRecordSchema.parse(value),
    ).toEqual(value);
  });

  it("allows different activity and occurrence identifiers", () => {
    const value = occurrence({
      activity: activity({
        id: "underlying-activity",
      }),
      occurrenceId: "daily-occurrence",
    });

    expect(
      sharedDailyActivityRecordSchema.parse(value),
    ).toEqual(value);
  });

  it.each([
    { activity: null },
    { activity: undefined },
    { occurrenceId: "" },
    { occurrenceId: null },
    { occurrenceId: undefined },
    { progress: null },
    { progress: undefined },
    { collaboration: null },
    { collaboration: undefined },
  ])("rejects invalid occurrence field %#", (changes) => {
    expect(
      sharedDailyActivityRecordSchema.safeParse({
        ...occurrence(),
        ...changes,
      }).success,
    ).toBe(false);
  });

  it("rejects invalid nested activity timing", () => {
    const value = occurrence();

    expect(
      sharedDailyActivityRecordSchema.safeParse({
        ...value,
        activity: {
          ...value.activity,
          timing: {
            ...value.activity.timing,
            startTime: "25:00",
          },
        },
      }).success,
    ).toBe(false);
  });

  it("rejects invalid nested progress", () => {
    expect(
      sharedDailyActivityRecordSchema.safeParse(
        occurrence({
          progress: progress({
            status: "completed",
            completionPercentage: 50,
          }),
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Daily schedule record validation
========================================================= */

describe("sharedDailyScheduleRecordContentSchema", () => {
  it("preserves a valid daily schedule record", () => {
    const value = dailyRecord();

    expect(
      sharedDailyScheduleRecordContentSchema.parse(value),
    ).toEqual(value);
  });

  it.each([
    "template",
    "override",
    "custom",
    "empty",
  ] as const)("accepts source %s", (source) => {
    expect(
      sharedDailyScheduleRecordContentSchema.safeParse(
        dailyRecord({
          source,
          activities: [],
          templateName: null,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    "UTC",
    "Europe/Tirane",
    "America/Los_Angeles",
    "Pacific/Auckland",
    "Asia/Tokyo",
  ])("accepts timezone %s", (timezone) => {
    expect(
      sharedDailyScheduleRecordContentSchema.safeParse(
        dailyRecord({ timezone }),
      ).success,
    ).toBe(true);
  });

  it("accepts a valid leap-year date", () => {
    expect(
      sharedDailyScheduleRecordContentSchema.safeParse(
        dailyRecord({
          dateKey: "2028-02-29",
          dayOfWeek: "tuesday",
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts an empty daily schedule", () => {
    const value = dailyRecord({
      source: "empty",
      templateName: null,
      activities: [],
    });

    expect(
      sharedDailyScheduleRecordContentSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts a finalized daily record", () => {
    const value = dailyRecord({
      finalizedAt: "2026-12-30T00:00:00.000Z",
      activities: [
        occurrence({
          collaboration: {
            progressEditable: false,
            timingEditable: false,
          },
        }),
      ],
    });

    expect(
      sharedDailyScheduleRecordContentSchema.parse(value),
    ).toEqual(value);
  });

  it("preserves historical empty template names", () => {
    expect(
      sharedDailyScheduleRecordContentSchema.safeParse(
        dailyRecord({
          templateName: "",
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts the maximum template name length", () => {
    expect(
      sharedDailyScheduleRecordContentSchema.safeParse(
        dailyRecord({
          templateName: "a".repeat(
            SCHEDULE_LIMITS.templateName,
          ),
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { dateKey: "" },
    { dateKey: "2026-02-29" },
    { dateKey: "2026-04-31" },
    { dateKey: "2026-13-01" },
    { dateKey: "2026-12-32" },
    { dateKey: "2026-1-1" },
    { dateKey: "2026-12-29T00:00:00Z" },
    { dateKey: null },
    { dateKey: undefined },
    { dayOfWeek: "Tuesday" },
    { dayOfWeek: "holiday" },
    { dayOfWeek: null },
    { dayOfWeek: undefined },
    { timezone: "" },
    { timezone: "Invalid/Timezone" },
    { timezone: "a".repeat(101) },
    { timezone: null },
    { timezone: undefined },
    { source: "unknown" },
    { source: null },
    { source: undefined },
    { templateName: 123 },
    { templateName: undefined },
    {
      templateName: "a".repeat(
        SCHEDULE_LIMITS.templateName + 1,
      ),
    },
    { finalizedAt: "2026-12-29" },
    { finalizedAt: "invalid" },
    { finalizedAt: undefined },
    { activities: null },
    { activities: undefined },
    { activities: {} },
  ])("rejects invalid daily record field %#", (changes) => {
    expect(
      sharedDailyScheduleRecordContentSchema.safeParse({
        ...dailyRecord(),
        ...changes,
      }).success,
    ).toBe(false);
  });

  it("requires every projected daily record field", () => {
    for (const field of Object.keys(dailyRecord())) {
      const value = dailyRecord();

      Reflect.deleteProperty(value, field);

      expect(
        sharedDailyScheduleRecordContentSchema.safeParse(value)
          .success,
      ).toBe(false);
    }
  });
});

/* =========================================================
   Occurrence collection integrity
========================================================= */

describe("shared daily schedule occurrence integrity", () => {
  it("accepts repeated activity identifiers with unique occurrences", () => {
    const value = dailyRecord({
      activities: [
        occurrence({
          occurrenceId: "occurrence-a",
        }),
        occurrence({
          occurrenceId: "occurrence-b",
        }),
      ],
    });

    expect(
      sharedDailyScheduleRecordContentSchema.parse(value),
    ).toEqual(value);
  });

  it("rejects duplicate occurrence identifiers", () => {
    expect(
      sharedDailyScheduleRecordContentSchema.safeParse(
        dailyRecord({
          activities: [
            occurrence(),
            occurrence(),
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects duplicate occurrences across different activities", () => {
    expect(
      sharedDailyScheduleRecordContentSchema.safeParse(
        dailyRecord({
          activities: [
            occurrence({
              activity: activity({
                id: "activity-a",
              }),
            }),
            occurrence({
              activity: activity({
                id: "activity-b",
              }),
            }),
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it("preserves backend activity ordering", () => {
    const value = dailyRecord({
      activities: [
        occurrence({
          occurrenceId: "occurrence-z",
        }),
        occurrence({
          occurrenceId: "occurrence-a",
        }),
      ],
    });

    expect(
      sharedDailyScheduleRecordContentSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts the maximum number of daily activities", () => {
    const value = dailyRecord({
      activities: Array.from(
        {
          length: SCHEDULE_LIMITS.activitiesPerDay,
        },
        (_, index) =>
          occurrence({
            occurrenceId: `occurrence-${index}`,
          }),
      ),
    });

    expect(
      sharedDailyScheduleRecordContentSchema.parse(value),
    ).toEqual(value);
  });

  it("rejects excessive daily activities", () => {
    expect(
      sharedDailyScheduleRecordContentSchema.safeParse(
        dailyRecord({
          activities: Array.from(
            {
              length:
                SCHEDULE_LIMITS.activitiesPerDay + 1,
            },
            (_, index) =>
              occurrence({
                occurrenceId: `occurrence-${index}`,
              }),
          ),
        }),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Daily record privacy boundaries
========================================================= */

describe("shared daily schedule privacy", () => {
  it.each([
    "id",
    "userId",
    "ownerUserId",
    "templateId",
    "templateVersion",
    "assignmentId",
    "overrideId",
    "notes",
    "privateNotes",
    "removedActivities",
    "reconciliation",
    "createdAt",
    "updatedAt",
    "journal",
    "permissions",
    "grantId",
  ])("rejects protected daily record field %s", (field) => {
    expect(
      sharedDailyScheduleRecordContentSchema.safeParse({
        ...dailyRecord(),
        [field]: "private",
      }).success,
    ).toBe(false);
  });

  it.each([
    "notes",
    "privateNotes",
    "linkedRecordId",
    "statusUpdatedAt",
    "occurrenceId",
    "userId",
    "createdAt",
    "updatedAt",
    "journalEntryId",
  ])("rejects protected progress field %s", (field) => {
    const value = dailyRecord();

    expect(
      sharedDailyScheduleRecordContentSchema.safeParse({
        ...value,
        activities: [
          {
            ...occurrence(),
            progress: {
              ...progress(),
              [field]: "private",
            },
          },
        ],
      }).success,
    ).toBe(false);
  });

  it.each([
    "sourceActivityId",
    "sourceTemplateId",
    "isOverride",
    "notes",
    "link",
    "reminder",
    "occurrenceId",
    "createdAt",
    "updatedAt",
    "userId",
  ])("rejects protected activity field %s", (field) => {
    expect(
      sharedDailyScheduleRecordContentSchema.safeParse({
        ...dailyRecord(),
        activities: [
          {
            ...occurrence(),
            activity: {
              ...activity(),
              [field]: "private",
            },
          },
        ],
      }).success,
    ).toBe(false);
  });

  it.each([
    "notes",
    "userId",
    "sourceActivityId",
    "sourceTemplateId",
    "isOverride",
    "removedAt",
    "reconciliation",
  ])("rejects unexpected occurrence field %s", (field) => {
    expect(
      sharedDailyScheduleRecordContentSchema.safeParse({
        ...dailyRecord(),
        activities: [
          {
            ...occurrence(),
            [field]: "private",
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("rejects private fields inside nested timing", () => {
    const value = activity();

    expect(
      sharedDailyScheduleRecordContentSchema.safeParse({
        ...dailyRecord(),
        activities: [
          {
            ...occurrence(),
            activity: {
              ...value,
              timing: {
                ...value.timing,
                privateNotes: "private",
              },
            },
          },
        ],
      }).success,
    ).toBe(false);
  });
});

describe("shared daily activity collaboration eligibility", () => {
  it.each([
    [true, true],
    [true, false],
    [false, false],
  ])(
    "accepts progress=%s and timing=%s",
    (progressEditable, timingEditable) => {
      const value = occurrence({
        collaboration: {
          progressEditable,
          timingEditable,
        },
      });

      expect(
        sharedDailyActivityRecordSchema.parse(value),
      ).toEqual(value);
    },
  );

  it.each([
    undefined,
    null,
    {},
    { progressEditable: true },
    { timingEditable: true },
    {
      progressEditable: false,
      timingEditable: true,
    },
    {
      progressEditable: "true",
      timingEditable: true,
    },
    {
      progressEditable: true,
      timingEditable: 1,
    },
  ])("rejects invalid eligibility %#", (collaboration) => {
    expect(
      sharedDailyActivityRecordSchema.safeParse({
        ...occurrence(),
        collaboration,
      }).success,
    ).toBe(false);
  });

  it.each([
    "link",
    "linkedRecordId",
    "reminder",
    "notes",
    "privateNotes",
    "reason",
    "ownerUserId",
    "grantId",
  ])("rejects protected eligibility field %s", (field) => {
    expect(
      sharedDailyActivityRecordSchema.safeParse({
        ...occurrence(),
        collaboration: {
          progressEditable: false,
          timingEditable: false,
          [field]: "private",
        },
      }).success,
    ).toBe(false);
  });
});
