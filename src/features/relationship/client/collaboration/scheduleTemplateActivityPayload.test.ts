import {
  describe,
  expect,
  it,
} from "vitest";

import { SCHEDULE_LIMITS } from "@/config/schedule";

import {
  createScheduleTemplateActivityAddDraft,
  createScheduleTemplateActivityUpdateDraft,
  createScheduleTemplateActivityRemoveDraft,
  createScheduleTemplateActivityReorderDraft,
  scheduleTemplateActivityAddPayloadSchema,
  scheduleTemplateActivityUpdatePayloadSchema,
  scheduleTemplateActivityRemovePayloadSchema,
  scheduleTemplateActivityReorderPayloadSchema,
  type ScheduleTemplateActivityAddPayload,
} from "./scheduleTemplateActivityPayload";

function createActivity(): ScheduleTemplateActivityAddPayload["activity"] {
  return {
    title: "Morning walk",
    description: "Walk around the neighborhood",
    category: "routine",
    color: "emerald",
    icon: "calendar",
    timing: {
      mode: "fixed",
      startTime: "08:00",
      endTime: "08:30",
    },
    priority: "medium",
    optional: false,
  };
}

describe("createScheduleTemplateActivityAddDraft", () => {
  it("creates the canonical activity.add operation", () => {
    const payload = {
      expectedVersion: 3,
      activity: createActivity(),
    };

    expect(
      createScheduleTemplateActivityAddDraft(payload),
    ).toEqual({
      operation: "activity.add",
      payload:
        scheduleTemplateActivityAddPayloadSchema.parse(payload),
    });
  });

  it("allows an activity without a description", () => {
    const activity = createActivity();
    delete activity.description;

    expect(
      scheduleTemplateActivityAddPayloadSchema.safeParse({
        expectedVersion: 1,
        activity,
      }).success,
    ).toBe(true);
  });

  it.each([
    "title",
    "category",
    "color",
    "icon",
    "timing",
    "priority",
    "optional",
  ])("requires the activity field %s", (field) => {
    const activity: Record<string, unknown> = {
      ...createActivity(),
    };

    delete activity[field];

    expect(
      scheduleTemplateActivityAddPayloadSchema.safeParse({
        expectedVersion: 1,
        activity,
      }).success,
    ).toBe(false);
  });

  it("rejects an empty title", () => {
    expect(
      scheduleTemplateActivityAddPayloadSchema.safeParse({
        expectedVersion: 1,
        activity: {
          ...createActivity(),
          title: "   ",
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    { mode: "fixed" },
    {
      mode: "fixed",
      startTime: "25:00",
      endTime: "26:00",
    },
    {
      mode: "flexible",
      durationMinutes: 0,
    },
    {
      mode: "flexible",
      durationMinutes: 1441,
    },
    {
      mode: "unknown",
    },
  ])("rejects invalid activity timing %j", (timing) => {
    expect(
      scheduleTemplateActivityAddPayloadSchema.safeParse({
        expectedVersion: 1,
        activity: {
          ...createActivity(),
          timing,
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    {
      mode: "fixed",
      startTime: "23:00",
      endTime: "01:00",
      endsNextDay: true,
    },
    {
      mode: "flexible",
      durationMinutes: 30,
    },
    {
      mode: "all-day",
    },
  ] as const)("accepts supported timing %j", (timing) => {
    expect(
      scheduleTemplateActivityAddPayloadSchema.safeParse({
        expectedVersion: 1,
        activity: {
          ...createActivity(),
          timing,
        },
      }).success,
    ).toBe(true);
  });
});

describe("createScheduleTemplateActivityUpdateDraft", () => {
  it("creates the canonical activity.update operation", () => {
    const payload = {
      expectedVersion: 3,
      activityId: "activity-a",
      changes: {
        title: "Evening walk",
      },
    };

    expect(
      createScheduleTemplateActivityUpdateDraft(payload),
    ).toEqual({
      operation: "activity.update",
      payload:
        scheduleTemplateActivityUpdatePayloadSchema.parse(payload),
    });
  });

  it.each([
    ["title", "Evening walk"],
    ["description", "Updated description"],
    ["category", "routine"],
    ["color", "purple"],
    ["icon", "calendar"],
    ["timing", { mode: "all-day" }],
    ["priority", "high"],
    ["optional", true],
  ])("allows updating only %s", (field, value) => {
    expect(
      scheduleTemplateActivityUpdatePayloadSchema.safeParse({
        expectedVersion: 1,
        activityId: "activity-a",
        changes: {
          [field as string]: value,
        },
      }).success,
    ).toBe(true);
  });

  it("rejects an empty changes object", () => {
    expect(
      scheduleTemplateActivityUpdatePayloadSchema.safeParse({
        expectedVersion: 1,
        activityId: "activity-a",
        changes: {},
      }).success,
    ).toBe(false);
  });

  it("allows clearing an activity description", () => {
    expect(
      scheduleTemplateActivityUpdatePayloadSchema.safeParse({
        expectedVersion: 1,
        activityId: "activity-a",
        changes: {
          description: "",
        },
      }).success,
    ).toBe(true);
  });

  it("preserves explicit false values", () => {
    const result =
      createScheduleTemplateActivityUpdateDraft({
        expectedVersion: 1,
        activityId: "activity-a",
        changes: {
          optional: false,
        },
      });

    expect(result.payload).toMatchObject({
      changes: {
        optional: false,
      },
    });
  });
});

describe("createScheduleTemplateActivityRemoveDraft", () => {
  it("creates the canonical activity.remove operation", () => {
    expect(
      createScheduleTemplateActivityRemoveDraft({
        expectedVersion: 4,
        activityId: "activity-a",
      }),
    ).toEqual({
      operation: "activity.remove",
      payload: {
        expectedVersion: 4,
        activityId: "activity-a",
      },
    });
  });

  it("rejects additional removal fields", () => {
    expect(
      scheduleTemplateActivityRemovePayloadSchema.safeParse({
        expectedVersion: 1,
        activityId: "activity-a",
        force: true,
      }).success,
    ).toBe(false);
  });
});

describe("createScheduleTemplateActivityReorderDraft", () => {
  it("creates the canonical activity.reorder operation", () => {
    expect(
      createScheduleTemplateActivityReorderDraft({
        expectedVersion: 5,
        activityIds: [
          "activity-c",
          "activity-a",
          "activity-b",
        ],
      }),
    ).toEqual({
      operation: "activity.reorder",
      payload: {
        expectedVersion: 5,
        activityIds: [
          "activity-c",
          "activity-a",
          "activity-b",
        ],
      },
    });
  });

  it("rejects duplicate activity identifiers", () => {
    expect(
      scheduleTemplateActivityReorderPayloadSchema.safeParse({
        expectedVersion: 1,
        activityIds: [
          "activity-a",
          "activity-a",
        ],
      }).success,
    ).toBe(false);
  });

  it("accepts the maximum number of activities", () => {
    expect(
      scheduleTemplateActivityReorderPayloadSchema.safeParse({
        expectedVersion: 1,
        activityIds: Array.from(
          {
            length: SCHEDULE_LIMITS.activitiesPerTemplate,
          },
          (_, index) => `activity-${index}`,
        ),
      }).success,
    ).toBe(true);
  });

  it("rejects activity ordering beyond the template limit", () => {
    expect(
      scheduleTemplateActivityReorderPayloadSchema.safeParse({
        expectedVersion: 1,
        activityIds: Array.from(
          {
            length: SCHEDULE_LIMITS.activitiesPerTemplate + 1,
          },
          (_, index) => `activity-${index}`,
        ),
      }).success,
    ).toBe(false);
  });

  it("does not mutate the supplied ordering", () => {
    const activityIds = [
      "activity-c",
      "activity-a",
      "activity-b",
    ];

    createScheduleTemplateActivityReorderDraft({
      expectedVersion: 1,
      activityIds,
    });

    expect(activityIds).toEqual([
      "activity-c",
      "activity-a",
      "activity-b",
    ]);
  });
});

describe("protected activity payload fields", () => {
  it.each([
    ["id", "private-id"],
    ["userId", "private-owner"],
    ["notes", "Private notes"],
    ["link", {}],
    ["reminder", {}],
    ["sortOrder", 5],
    ["createdAt", "2026-12-01T08:00:00.000Z"],
    ["updatedAt", "2026-12-01T08:00:00.000Z"],
    ["collaboration", { editable: true }],
    ["approval", {}],
    ["approvalMetadata", {}],
  ])("rejects protected field %s during creation and editing", (field, value) => {
    expect(
      scheduleTemplateActivityAddPayloadSchema.safeParse({
        expectedVersion: 1,
        activity: {
          ...createActivity(),
          [field as string]: value,
        },
      }).success,
    ).toBe(false);

    expect(
      scheduleTemplateActivityUpdatePayloadSchema.safeParse({
        expectedVersion: 1,
        activityId: "activity-a",
        changes: {
          title: "Updated activity",
          [field as string]: value,
        },
      }).success,
    ).toBe(false);
  });
});

const operations = [
  {
    name: "add",
    schema: scheduleTemplateActivityAddPayloadSchema,
    payload: {
      activity: createActivity(),
    },
  },
  {
    name: "update",
    schema: scheduleTemplateActivityUpdatePayloadSchema,
    payload: {
      activityId: "activity-a",
      changes: {
        title: "Updated activity",
      },
    },
  },
  {
    name: "remove",
    schema: scheduleTemplateActivityRemovePayloadSchema,
    payload: {
      activityId: "activity-a",
    },
  },
  {
    name: "reorder",
    schema: scheduleTemplateActivityReorderPayloadSchema,
    payload: {
      activityIds: [
        "activity-b",
        "activity-a",
      ],
    },
  },
];

describe.each(operations)(
  "$name payload version and integrity validation",
  ({ schema, payload }) => {
    it.each([
      0,
      -1,
      1.5,
      "1",
      null,
      undefined,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
    ])("rejects invalid expected version %s", (expectedVersion) => {
      expect(
        schema.safeParse({
          ...payload,
          expectedVersion,
        }).success,
      ).toBe(false);
    });

    it("accepts a valid expected version", () => {
      expect(
        schema.safeParse({
          ...payload,
          expectedVersion: 1,
        }).success,
      ).toBe(true);
    });

    it("rejects unexpected top-level fields", () => {
      expect(
        schema.safeParse({
          ...payload,
          expectedVersion: 1,
          ownerUserId: "another-owner",
        }).success,
      ).toBe(false);
    });
  },
);

describe("activity identifier validation", () => {
  it.each([
    "",
    "   ",
    null,
    123,
  ])("rejects invalid activity identifier %s", (activityId) => {
    expect(
      scheduleTemplateActivityUpdatePayloadSchema.safeParse({
        expectedVersion: 1,
        activityId,
        changes: {
          title: "Updated activity",
        },
      }).success,
    ).toBe(false);

    expect(
      scheduleTemplateActivityRemovePayloadSchema.safeParse({
        expectedVersion: 1,
        activityId,
      }).success,
    ).toBe(false);

    expect(
      scheduleTemplateActivityReorderPayloadSchema.safeParse({
        expectedVersion: 1,
        activityIds: [activityId],
      }).success,
    ).toBe(false);
  });
});
