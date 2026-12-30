import {
  describe,
  expect,
  it,
} from "vitest";

import { SCHEDULE_LIMITS } from "@/config/schedule";

import {
  sharedScheduleTimingSchema,
  sharedScheduleActivitySchema,
  sharedScheduleTemplateContentSchema,
} from "./schedule";

function timing(
  overrides: Record<string, unknown> = {},
) {
  return {
    mode: "fixed",
    startTime: "08:00",
    endTime: "08:30",
    durationMinutes: 30,
    endsNextDay: false,
    ...overrides,
  };
}

function activity(
  overrides: Record<string, unknown> = {},
) {
  return {
    id: "activity-a",
    title: "Morning walk",
    description: null,
    category: "routine",
    color: "emerald",
    icon: "calendar",
    priority: "medium",
    optional: false,
    sortOrder: 0,
    timing: timing(),
    ...overrides,
  };
}

function templateActivity(
  overrides: Record<string, unknown> = {},
) {
  return {
    ...activity(),
    collaboration: {
      editable: true,
      removable: true,
    },
    ...overrides,
  };
}

function template(
  overrides: Record<string, unknown> = {},
) {
  return {
    name: "Morning routine",
    description: null,
    type: "custom",
    color: "emerald",
    icon: "calendar",
    version: 1,
    archived: false,
    collaboration: {
      structuralEditable: true,
    },
    activities: [templateActivity()],
    ...overrides,
  };
}

/* =========================================================
   Timing compatibility
========================================================= */

describe("sharedScheduleTimingSchema", () => {
  it.each([
    timing(),

    timing({
      durationMinutes: null,
      endsNextDay: null,
    }),

    timing({
      startTime: "23:00",
      endTime: "01:00",
      durationMinutes: 120,
      endsNextDay: true,
    }),

    timing({
      startTime: "08:00",
      endTime: "08:00",
      durationMinutes: 1440,
      endsNextDay: true,
    }),

    timing({
      mode: "flexible",
      startTime: null,
      endTime: null,
      durationMinutes: 45,
      endsNextDay: null,
    }),

    timing({
      mode: "all-day",
      startTime: null,
      endTime: null,
      durationMinutes: null,
      endsNextDay: false,
    }),

    timing({
      mode: "all-day",
      startTime: null,
      endTime: null,
      durationMinutes: null,
      endsNextDay: null,
    }),
  ])("preserves valid timing %#", (value) => {
    expect(
      sharedScheduleTimingSchema.parse(value),
    ).toEqual(value);
  });

  it.each([
    { mode: "unknown" },
    { startTime: null },
    { endTime: null },
    { startTime: "24:00" },
    { endTime: "08:60" },
    { startTime: "8:00" },
    { durationMinutes: 0 },
    { durationMinutes: -1 },
    { durationMinutes: 1.5 },
    { durationMinutes: Infinity },
    { durationMinutes: NaN },
    { durationMinutes: "30" },
    { durationMinutes: 31 },
    { endTime: "07:30" },
    { endTime: "08:00" },
    { endsNextDay: true },
    { endsNextDay: "false" },
    { startTime: undefined },
    { endTime: undefined },
    { durationMinutes: undefined },
    { endsNextDay: undefined },
    { notes: "private" },
    { timezone: "UTC" },
    { reminder: { enabled: true } },
  ])("rejects invalid timing %#", (changes) => {
    expect(
      sharedScheduleTimingSchema.safeParse(
        timing(changes),
      ).success,
    ).toBe(false);
  });

  it.each([
    timing({
      mode: "flexible",
      startTime: null,
      endTime: null,
      durationMinutes: null,
    }),

    timing({
      mode: "flexible",
      endTime: null,
    }),

    timing({
      mode: "flexible",
      startTime: null,
      endTime: null,
      endsNextDay: true,
    }),

    timing({
      mode: "all-day",
      startTime: null,
      endTime: null,
      durationMinutes: 30,
    }),

    timing({
      mode: "all-day",
      durationMinutes: null,
    }),
  ])("rejects incompatible timing %#", (value) => {
    expect(
      sharedScheduleTimingSchema.safeParse(value)
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   Activity validation
========================================================= */

describe("sharedScheduleActivitySchema", () => {
  it("preserves a valid activity", () => {
    const value = activity();

    expect(
      sharedScheduleActivitySchema.parse(value),
    ).toEqual(value);
  });

  it.each([
    "emerald",
    "purple",
    "#123456",
    "#ABCDEF",
  ])("supports color %s", (color) => {
    expect(
      sharedScheduleActivitySchema.safeParse(
        activity({ color }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { id: "" },
    { id: " activity-a" },
    { id: "activity-a " },
    { id: "activity/a" },
    { id: "a".repeat(151) },
    { title: "" },
    { title: " " },
    { title: " Morning walk" },
    { title: "Morning walk " },
    {
      title: "a".repeat(
        SCHEDULE_LIMITS.activityTitle + 1,
      ),
    },
    {
      description: "a".repeat(
        SCHEDULE_LIMITS.activityDescription + 1,
      ),
    },
    { description: " private whitespace " },
    { description: undefined },
    { category: "unknown" },
    { color: "invalid" },
    { color: "#GGGGGG" },
    { icon: "unknown" },
    { priority: "urgent" },
    { optional: "false" },
    { sortOrder: -1 },
    { sortOrder: 0.5 },
    {
      sortOrder:
        SCHEDULE_LIMITS.maximumSortOrder + 1,
    },
    { timing: null },
    { timing: undefined },
  ])("rejects invalid activity %#", (changes) => {
    expect(
      sharedScheduleActivitySchema.safeParse(
        activity(changes),
      ).success,
    ).toBe(false);
  });

  it.each([
    "notes",
    "link",
    "reminder",
    "userId",
    "createdAt",
    "updatedAt",
    "sourceActivityId",
    "sourceTemplateId",
    "linkedRecordId",
    "occurrenceId",
    "isOverride",
  ])("rejects protected field %s", (field) => {
    expect(
      sharedScheduleActivitySchema.safeParse(
        activity({
          [field]: "private",
        }),
      ).success,
    ).toBe(false);
  });

  it("accepts an activity in the journal category", () => {
    expect(
      sharedScheduleActivitySchema.safeParse(
        activity({ category: "journal" }),
      ).success,
    ).toBe(true);
  });
});

/* =========================================================
   Template validation
========================================================= */

describe("Template collaboration eligibility", () => {
  it.each([
    { editable: true, removable: true },
    { editable: true, removable: false },
    { editable: false, removable: false },
  ])("accepts valid activity eligibility %#", (collaboration) => {
    const value = template({
      activities: [
        templateActivity({ collaboration }),
      ],
    });

    expect(
      sharedScheduleTemplateContentSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts a structurally blocked template", () => {
    const value = template({
      collaboration: {
        structuralEditable: false,
      },
      activities: [
        templateActivity({
          collaboration: {
            editable: false,
            removable: false,
          },
        }),
      ],
    });

    expect(
      sharedScheduleTemplateContentSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts a blocked template at the version limit", () => {
    const value = template({
      version: Number.MAX_SAFE_INTEGER,
      collaboration: {
        structuralEditable: false,
      },
      activities: [
        templateActivity({
          collaboration: {
            editable: false,
            removable: false,
          },
        }),
      ],
    });

    expect(
      sharedScheduleTemplateContentSchema.parse(value),
    ).toEqual(value);
  });

  it("rejects removal eligibility without editing eligibility", () => {
    expect(
      sharedScheduleTemplateContentSchema.safeParse(
        template({
          activities: [
            templateActivity({
              collaboration: {
                editable: false,
                removable: true,
              },
            }),
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it.each([
    { editable: true, removable: true },
    { editable: true, removable: false },
    { editable: false, removable: true },
  ])("rejects activity eligibility on a blocked template %#", (collaboration) => {
    expect(
      sharedScheduleTemplateContentSchema.safeParse(
        template({
          collaboration: {
            structuralEditable: false,
          },
          activities: [
            templateActivity({ collaboration }),
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects structural eligibility at the version limit", () => {
    expect(
      sharedScheduleTemplateContentSchema.safeParse(
        template({
          version: Number.MAX_SAFE_INTEGER,
          activities: [],
        }),
      ).success,
    ).toBe(false);
  });

  it.each([
    undefined,
    null,
    {},
    true,
    [],
    { structuralEditable: "true" },
    { structuralEditable: 1 },
    { structuralEditable: null },
    {
      structuralEditable: true,
      dependencyCount: 2,
    },
    {
      structuralEditable: false,
      assignmentIds: ["private-assignment"],
    },
    {
      structuralEditable: false,
      overrideIds: ["private-override"],
    },
  ])("rejects malformed template eligibility %#", (collaboration) => {
    expect(
      sharedScheduleTemplateContentSchema.safeParse(
        template({ collaboration }),
      ).success,
    ).toBe(false);
  });

  it.each([
    undefined,
    null,
    {},
    true,
    [],
    { editable: true },
    { removable: false },
    { editable: "true", removable: false },
    { editable: true, removable: "false" },
    { editable: 1, removable: false },
    { editable: true, removable: null },
    {
      editable: true,
      removable: false,
      hasPrivateNotes: true,
    },
    {
      editable: false,
      removable: false,
      hasReminder: true,
    },
    {
      editable: false,
      removable: false,
      linkedResourceId: "private-resource",
    },
    {
      editable: false,
      removable: false,
      reason: "private information",
    },
  ])("rejects malformed activity eligibility %#", (collaboration) => {
    expect(
      sharedScheduleTemplateContentSchema.safeParse(
        template({
          activities: [
            templateActivity({ collaboration }),
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it("requires eligibility on every template activity", () => {
    expect(
      sharedScheduleTemplateContentSchema.safeParse(
        template({
          activities: [
            templateActivity({ id: "activity-a" }),
            activity({ id: "activity-b" }),
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it("validates eligibility independently for each activity", () => {
    const value = template({
      activities: [
        templateActivity({
          id: "activity-a",
          collaboration: {
            editable: true,
            removable: true,
          },
        }),
        templateActivity({
          id: "activity-b",
          collaboration: {
            editable: true,
            removable: false,
          },
        }),
        templateActivity({
          id: "activity-c",
          collaboration: {
            editable: false,
            removable: false,
          },
        }),
      ],
    });

    expect(
      sharedScheduleTemplateContentSchema.parse(value),
    ).toEqual(value);
  });

  it("does not accept template eligibility on ordinary activity projections", () => {
    expect(
      sharedScheduleActivitySchema.safeParse(
        templateActivity(),
      ).success,
    ).toBe(false);
  });

  it("preserves ordinary activity projections without template eligibility", () => {
    const value = activity();

    expect(
      sharedScheduleActivitySchema.parse(value),
    ).toEqual(value);
  });
});

describe("sharedScheduleTemplateContentSchema", () => {
  it("preserves valid template content", () => {
    const value = template();

    expect(
      sharedScheduleTemplateContentSchema.parse(value),
    ).toEqual(value);
  });

  it("accepts an empty activity collection", () => {
    expect(
      sharedScheduleTemplateContentSchema.safeParse(
        template({ activities: [] }),
      ).success,
    ).toBe(true);
  });

  it("accepts the maximum activity collection", () => {
    const activities = Array.from(
      {
        length: SCHEDULE_LIMITS.activitiesPerTemplate,
      },
      (_, index) =>
        templateActivity({
          id: `activity-${index}`,
        }),
    );

    expect(
      sharedScheduleTemplateContentSchema.safeParse(
        template({ activities }),
      ).success,
    ).toBe(true);
  });

  it("rejects an oversized activity collection", () => {
    const activities = Array.from(
      {
        length:
          SCHEDULE_LIMITS.activitiesPerTemplate + 1,
      },
      (_, index) =>
        templateActivity({
          id: `activity-${index}`,
        }),
    );

    expect(
      sharedScheduleTemplateContentSchema.safeParse(
        template({ activities }),
      ).success,
    ).toBe(false);
  });

  it("rejects duplicate activity identifiers", () => {
    expect(
      sharedScheduleTemplateContentSchema.safeParse(
        template({
          activities: [
            templateActivity(),
            templateActivity(),
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it("does not require unique sort order values", () => {
    const value = template({
      activities: [
        templateActivity({ id: "activity-a" }),
        templateActivity({ id: "activity-b" }),
      ],
    });

    expect(
      sharedScheduleTemplateContentSchema.parse(value),
    ).toEqual(value);
  });

  it("preserves the original activity order", () => {
    const value = template({
      activities: [
        templateActivity({
          id: "activity-b",
          sortOrder: 2,
        }),
        templateActivity({
          id: "activity-a",
          sortOrder: 1,
        }),
      ],
    });

    expect(
      sharedScheduleTemplateContentSchema.parse(value),
    ).toEqual(value);
  });

  it.each([
    { name: "" },
    { name: " " },
    { name: " Morning routine" },
    {
      name: "a".repeat(
        SCHEDULE_LIMITS.templateName + 1,
      ),
    },
    {
      description: "a".repeat(
        SCHEDULE_LIMITS.templateDescription + 1,
      ),
    },
    { description: undefined },
    { type: "unknown" },
    { color: "invalid" },
    { icon: "unknown" },
    { version: 0 },
    { version: -1 },
    { version: 1.5 },
    { version: "1" },
    { version: Number.MAX_SAFE_INTEGER + 1 },
    { archived: true },
    { archived: undefined },
    { activities: null },
    { activities: undefined },
    {
      activities: [
        templateActivity({ notes: "private" }),
      ],
    },
    {
      activities: [
        templateActivity({
          timing: timing({
            notes: "private",
          }),
        }),
      ],
    },
  ])("rejects invalid template %#", (changes) => {
    expect(
      sharedScheduleTemplateContentSchema.safeParse(
        template(changes),
      ).success,
    ).toBe(false);
  });

  it.each([
    "id",
    "userId",
    "ownerUserId",
    "sourceTemplateId",
    "createdAt",
    "updatedAt",
    "notes",
    "libraryValidationId",
    "permissions",
    "grantId",
  ])("rejects protected template field %s", (field) => {
    expect(
      sharedScheduleTemplateContentSchema.safeParse(
        template({
          [field]: "private",
        }),
      ).success,
    ).toBe(false);
  });
});
