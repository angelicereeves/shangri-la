import {
  describe,
  expect,
  it,
} from "vitest";

import { SCHEDULE_LIMITS } from "@/config/schedule";

import type {
  SharedScheduleTemplateActivity,
  SharedScheduleTemplateContent,
} from "@/lib/validation/relationship/projections/schedule";

import {
  getScheduleTemplateContentEligibility,
  getScheduleTemplateActivityEligibility,
} from "./scheduleEligibility";

const capabilities = [
  "template.edit",
  "activities.add",
  "activities.edit",
  "activities.remove",
  "activities.reorder",
] as const;

const permissions = {
  canCollaborate: true,
  capabilities,
};

function createActivity(
  overrides: Partial<SharedScheduleTemplateActivity> = {},
): SharedScheduleTemplateActivity {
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
    timing: {
      mode: "fixed",
      startTime: "08:00",
      endTime: "08:30",
      durationMinutes: null,
      endsNextDay: null,
    },
    collaboration: {
      editable: true,
      removable: true,
    },
    ...overrides,
  };
}

function createTemplate(
  overrides: Partial<SharedScheduleTemplateContent> = {},
): SharedScheduleTemplateContent {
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
    activities: [
      createActivity(),
      createActivity({
        id: "activity-b",
        sortOrder: 1,
      }),
    ],
    ...overrides,
  };
}

const operationFields = [
  "canEditTemplate",
  "canAddActivity",
  "canEditActivity",
  "canRemoveActivity",
  "canReorderActivities",
] as const;

describe("getScheduleTemplateContentEligibility", () => {
  it("allows all granted operations for an unrestricted template", () => {
    expect(
      getScheduleTemplateContentEligibility(
        permissions,
        createTemplate(),
      ),
    ).toEqual({
      versionAvailable: true,
      structuralEditable: true,
      activityLimitReached: false,
      canEditTemplate: true,
      canAddActivity: true,
      canEditActivity: true,
      canRemoveActivity: true,
      canReorderActivities: true,
    });
  });

  it.each([
    ["template.edit", "canEditTemplate"],
    ["activities.add", "canAddActivity"],
    ["activities.edit", "canEditActivity"],
    ["activities.remove", "canRemoveActivity"],
    ["activities.reorder", "canReorderActivities"],
  ] as const)(
    "isolates the %s capability",
    (capability, expectedField) => {
      const result =
        getScheduleTemplateContentEligibility(
          {
            canCollaborate: true,
            capabilities: [capability],
          },
          createTemplate(),
        );

      for (const field of operationFields) {
        expect(result[field]).toBe(
          field === expectedField,
        );
      }
    },
  );

  it("blocks every operation for view-only access", () => {
    const result =
      getScheduleTemplateContentEligibility(
        {
          ...permissions,
          canCollaborate: false,
        },
        createTemplate(),
      );

    for (const field of operationFields) {
      expect(result[field]).toBe(false);
    }
  });

  it("blocks every operation without granted capabilities", () => {
    const result =
      getScheduleTemplateContentEligibility(
        {
          canCollaborate: true,
          capabilities: [],
        },
        createTemplate(),
      );

    for (const field of operationFields) {
      expect(result[field]).toBe(false);
    }
  });

  it("preserves metadata editing when structural editing is blocked", () => {
    const result =
      getScheduleTemplateContentEligibility(
        permissions,
        createTemplate({
          collaboration: {
            structuralEditable: false,
          },
        }),
      );

    expect(result).toMatchObject({
      versionAvailable: true,
      structuralEditable: false,
      canEditTemplate: true,
      canAddActivity: false,
      canEditActivity: false,
      canRemoveActivity: false,
      canReorderActivities: false,
    });
  });

  it.each([
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects unavailable template version %s", (version) => {
    const result =
      getScheduleTemplateContentEligibility(
        permissions,
        createTemplate({ version }),
      );

    expect(result.versionAvailable).toBe(false);
    expect(result.structuralEditable).toBe(false);

    for (const field of operationFields) {
      expect(result[field]).toBe(false);
    }
  });

  it("allows the final available template version", () => {
    const result =
      getScheduleTemplateContentEligibility(
        permissions,
        createTemplate({
          version: Number.MAX_SAFE_INTEGER - 1,
        }),
      );

    expect(result.versionAvailable).toBe(true);

    for (const field of operationFields) {
      expect(result[field]).toBe(true);
    }
  });

  it.each([
    0,
    1,
    2,
    SCHEDULE_LIMITS.activitiesPerTemplate - 1,
    SCHEDULE_LIMITS.activitiesPerTemplate,
    SCHEDULE_LIMITS.activitiesPerTemplate + 1,
  ])("enforces activity capacity at count %s", (count) => {
    const activities = Array.from(
      { length: count },
      (_, index) =>
        createActivity({
          id: `activity-${index}`,
          sortOrder: index,
        }),
    );

    const result =
      getScheduleTemplateContentEligibility(
        permissions,
        createTemplate({ activities }),
      );

    const atCapacity =
      count >= SCHEDULE_LIMITS.activitiesPerTemplate;

    expect(result.activityLimitReached).toBe(atCapacity);
    expect(result.canAddActivity).toBe(!atCapacity);
    expect(result.canReorderActivities).toBe(count >= 2);
    expect(result.canEditTemplate).toBe(true);
    expect(result.canEditActivity).toBe(true);
    expect(result.canRemoveActivity).toBe(true);
  });

  it("allows reordering protected activities", () => {
    const template = createTemplate({
      activities: [
        createActivity({
          collaboration: {
            editable: false,
            removable: false,
          },
        }),
        createActivity({
          id: "activity-b",
          sortOrder: 1,
          collaboration: {
            editable: false,
            removable: false,
          },
        }),
      ],
    });

    expect(
      getScheduleTemplateContentEligibility(
        permissions,
        template,
      ).canReorderActivities,
    ).toBe(true);
  });

  it("recalculates eligibility when dependencies change without a version change", () => {
    const template = createTemplate();

    const before =
      getScheduleTemplateContentEligibility(
        permissions,
        template,
      );

    const after =
      getScheduleTemplateContentEligibility(
        permissions,
        {
          ...template,
          collaboration: {
            structuralEditable: false,
          },
        },
      );

    expect(before.canAddActivity).toBe(true);
    expect(after.canAddActivity).toBe(false);
    expect(after.canEditTemplate).toBe(true);
  });
});

describe("getScheduleTemplateActivityEligibility", () => {
  it("allows editing and removal of an unrestricted activity", () => {
    expect(
      getScheduleTemplateActivityEligibility(
        permissions,
        createTemplate(),
        "activity-a",
      ),
    ).toEqual({
      canEdit: true,
      canRemove: true,
    });
  });

  it.each([
    [true, true, true, true],
    [true, false, true, false],
    [false, false, false, false],
    [false, true, false, false],
  ] as const)(
    "enforces activity flags editable=%s removable=%s",
    (editable, removable, canEdit, canRemove) => {
      const template = createTemplate({
        activities: [
          createActivity({
            collaboration: {
              editable,
              removable,
            },
          }),
        ],
      });

      expect(
        getScheduleTemplateActivityEligibility(
          permissions,
          template,
          "activity-a",
        ),
      ).toEqual({
        canEdit,
        canRemove,
      });
    },
  );

  it.each([
    ["activities.edit", true, false],
    ["activities.remove", false, true],
    ["activities.add", false, false],
    ["activities.reorder", false, false],
    ["template.edit", false, false],
  ] as const)(
    "isolates individual activity capability %s",
    (capability, canEdit, canRemove) => {
      expect(
        getScheduleTemplateActivityEligibility(
          {
            canCollaborate: true,
            capabilities: [capability],
          },
          createTemplate(),
          "activity-a",
        ),
      ).toEqual({
        canEdit,
        canRemove,
      });
    },
  );

  it("blocks activity operations for view-only access", () => {
    expect(
      getScheduleTemplateActivityEligibility(
        {
          ...permissions,
          canCollaborate: false,
        },
        createTemplate(),
        "activity-a",
      ),
    ).toEqual({
      canEdit: false,
      canRemove: false,
    });
  });

  it("blocks activity operations without capabilities", () => {
    expect(
      getScheduleTemplateActivityEligibility(
        {
          canCollaborate: true,
          capabilities: [],
        },
        createTemplate(),
        "activity-a",
      ),
    ).toEqual({
      canEdit: false,
      canRemove: false,
    });
  });

  it("blocks activity operations when template structure is protected", () => {
    expect(
      getScheduleTemplateActivityEligibility(
        permissions,
        createTemplate({
          collaboration: {
            structuralEditable: false,
          },
        }),
        "activity-a",
      ),
    ).toEqual({
      canEdit: false,
      canRemove: false,
    });
  });

  it("blocks activity operations at the version limit", () => {
    expect(
      getScheduleTemplateActivityEligibility(
        permissions,
        createTemplate({
          version: Number.MAX_SAFE_INTEGER,
        }),
        "activity-a",
      ),
    ).toEqual({
      canEdit: false,
      canRemove: false,
    });
  });

  it("rejects an unknown activity identifier", () => {
    expect(
      getScheduleTemplateActivityEligibility(
        permissions,
        createTemplate(),
        "missing-activity",
      ),
    ).toEqual({
      canEdit: false,
      canRemove: false,
    });
  });

  it("isolates eligibility between activities", () => {
    const template = createTemplate({
      activities: [
        createActivity({
          collaboration: {
            editable: true,
            removable: false,
          },
        }),
        createActivity({
          id: "activity-b",
          sortOrder: 1,
          collaboration: {
            editable: false,
            removable: false,
          },
        }),
        createActivity({
          id: "activity-c",
          sortOrder: 2,
        }),
      ],
    });

    expect(
      getScheduleTemplateActivityEligibility(
        permissions,
        template,
        "activity-a",
      ),
    ).toEqual({
      canEdit: true,
      canRemove: false,
    });

    expect(
      getScheduleTemplateActivityEligibility(
        permissions,
        template,
        "activity-b",
      ),
    ).toEqual({
      canEdit: false,
      canRemove: false,
    });

    expect(
      getScheduleTemplateActivityEligibility(
        permissions,
        template,
        "activity-c",
      ),
    ).toEqual({
      canEdit: true,
      canRemove: true,
    });
  });

  it("preserves editing and removal at maximum activity capacity", () => {
    const template = createTemplate({
      activities: Array.from(
        {
          length: SCHEDULE_LIMITS.activitiesPerTemplate,
        },
        (_, index) =>
          createActivity({
            id: `activity-${index}`,
            sortOrder: index,
          }),
      ),
    });

    expect(
      getScheduleTemplateActivityEligibility(
        permissions,
        template,
        "activity-0",
      ),
    ).toEqual({
      canEdit: true,
      canRemove: true,
    });
  });

  it("does not mutate the supplied template or permissions", () => {
    const template = createTemplate();
    const before = JSON.stringify(template);
    const permissionsBefore = JSON.stringify(permissions);

    getScheduleTemplateContentEligibility(
      permissions,
      template,
    );

    getScheduleTemplateActivityEligibility(
      permissions,
      template,
      "activity-a",
    );

    expect(JSON.stringify(template)).toBe(before);
    expect(JSON.stringify(permissions)).toBe(
      permissionsBefore,
    );
  });
});
