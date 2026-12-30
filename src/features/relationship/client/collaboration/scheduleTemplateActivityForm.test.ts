import {
  describe,
  expect,
  it,
} from "vitest";

import {
  sharedScheduleTemplateActivitySchema,
  type SharedScheduleTemplateActivity,
} from "@/lib/validation/relationship/projections/schedule";

import {
  createTemplateActivityFormDraft,
  isTemplateActivityFormDirty,
  validateTemplateActivityAddForm,
  validateTemplateActivityUpdateForm,
} from "./scheduleTemplateActivityForm";

function createActivity(
  overrides: Partial<SharedScheduleTemplateActivity> = {},
): SharedScheduleTemplateActivity {
  return {
    id: "activity-a",
    title: "Morning walk",
    description: "Walk around the neighborhood",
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

function createValidDraft() {
  return {
    ...createTemplateActivityFormDraft(),
    title: "Morning walk",
  };
}

describe("createTemplateActivityFormDraft", () => {
  it("creates the expected default activity draft", () => {
    expect(
      createTemplateActivityFormDraft(),
    ).toEqual({
      title: "",
      description: "",
      category: "routine",
      color: "emerald",
      icon: "calendar",
      priority: "medium",
      optional: false,
      timing: {
        mode: "fixed",
        startTime: "09:00",
        endTime: "10:00",
        durationMinutes: "30",
        endsNextDay: false,
      },
    });
  });

  it("initializes editable fields from an existing activity", () => {
    const activity = createActivity();

    expect(
      createTemplateActivityFormDraft(activity),
    ).toMatchObject({
      title: activity.title,
      description: activity.description,
      category: activity.category,
      color: activity.color,
      icon: activity.icon,
      priority: activity.priority,
      optional: activity.optional,
      timing: {
        mode: "fixed",
        startTime: "08:00",
        endTime: "08:30",
      },
    });
  });

  it("converts a null description into an empty input", () => {
    expect(
      createTemplateActivityFormDraft(
        createActivity({ description: null }),
      ).description,
    ).toBe("");
  });

  it("rejects shared flexible activities without a duration", () => {
    const activity = createActivity({
      timing: {
        mode: "flexible",
        startTime: null,
        endTime: null,
        durationMinutes: null,
        endsNextDay: null,
      },
    });

    expect(
      sharedScheduleTemplateActivitySchema.safeParse(
        activity,
      ).success,
    ).toBe(false);
  });

  it("preserves a specified flexible duration", () => {
    const activity = createActivity({
      timing: {
        mode: "flexible",
        startTime: null,
        endTime: null,
        durationMinutes: 45,
        endsNextDay: null,
      },
    });

    expect(
      createTemplateActivityFormDraft(activity).timing
        .durationMinutes,
    ).toBe("45");
  });

  it("preserves overnight timing", () => {
    const activity = createActivity({
      timing: {
        mode: "fixed",
        startTime: "23:00",
        endTime: "01:00",
        durationMinutes: null,
        endsNextDay: true,
      },
    });

    expect(
      createTemplateActivityFormDraft(activity).timing,
    ).toMatchObject({
      startTime: "23:00",
      endTime: "01:00",
      endsNextDay: true,
    });
  });

  it("excludes identity and collaboration metadata", () => {
    const draft =
      createTemplateActivityFormDraft(createActivity());

    for (const field of [
      "id",
      "sortOrder",
      "collaboration",
      "notes",
      "link",
      "reminder",
      "userId",
    ]) {
      expect(draft).not.toHaveProperty(field);
    }
  });
});

describe("isTemplateActivityFormDirty", () => {
  it("treats a new default draft as clean", () => {
    expect(
      isTemplateActivityFormDirty(
        createTemplateActivityFormDraft(),
      ),
    ).toBe(false);
  });

  it("detects changes to a new draft", () => {
    expect(
      isTemplateActivityFormDirty(createValidDraft()),
    ).toBe(true);
  });

  it("treats an unchanged existing activity as clean", () => {
    const activity = createActivity();

    expect(
      isTemplateActivityFormDirty(
        createTemplateActivityFormDraft(activity),
        activity,
      ),
    ).toBe(false);
  });

  it("ignores surrounding title and description whitespace", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.title = `  ${draft.title}  `;
    draft.description = `  ${draft.description}  `;

    expect(
      isTemplateActivityFormDirty(draft, activity),
    ).toBe(false);
  });

  it("ignores equivalent hexadecimal casing", () => {
    const activity = createActivity({
      color: "#aabbcc",
    });

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.color = "#AABBCC";

    expect(
      isTemplateActivityFormDirty(draft, activity),
    ).toBe(false);
  });

  it("treats a null and empty description as equivalent", () => {
    const activity = createActivity({
      description: null,
    });

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.description = "   ";

    expect(
      isTemplateActivityFormDirty(draft, activity),
    ).toBe(false);
  });

  it("detects a timing mode change", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.timing.mode = "all-day";

    expect(
      isTemplateActivityFormDirty(draft, activity),
    ).toBe(true);
  });

  it("ignores inactive flexible duration fields", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.timing.durationMinutes = "120";

    expect(
      isTemplateActivityFormDirty(draft, activity),
    ).toBe(false);
  });

  it("ignores inactive fixed timing fields for all-day activities", () => {
    const activity = createActivity({
      timing: {
        mode: "all-day",
        startTime: null,
        endTime: null,
        durationMinutes: null,
        endsNextDay: null,
      },
    });

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.timing.startTime = "17:00";
    draft.timing.endTime = "19:00";
    draft.timing.endsNextDay = true;
    draft.timing.durationMinutes = "90";

    expect(
      isTemplateActivityFormDirty(draft, activity),
    ).toBe(false);
  });

  it("detects invalid timing input", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.timing.startTime = "";

    expect(
      isTemplateActivityFormDirty(draft, activity),
    ).toBe(true);
  });

  it("treats invalid custom color input as dirty", () => {
    const activity = createActivity();

    expect(
      isTemplateActivityFormDirty(
        createTemplateActivityFormDraft(activity),
        activity,
        true,
      ),
    ).toBe(true);
  });

  it("becomes clean after reverting a change", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.title = "Changed title";

    expect(
      isTemplateActivityFormDirty(draft, activity),
    ).toBe(true);

    draft.title = activity.title;

    expect(
      isTemplateActivityFormDirty(draft, activity),
    ).toBe(false);
  });
});

describe("validateTemplateActivityAddForm", () => {
  it("rejects an untouched draft without marking it dirty", () => {
    expect(
      validateTemplateActivityAddForm(
        1,
        createTemplateActivityFormDraft(),
      ),
    ).toMatchObject({
      success: false,
      dirty: false,
    });
  });

  it("creates a valid canonical activity payload", () => {
    const result =
      validateTemplateActivityAddForm(
        3,
        createValidDraft(),
      );

    expect(result).toMatchObject({
      success: true,
      dirty: true,
      payload: {
        expectedVersion: 3,
        activity: {
          title: "Morning walk",
          category: "routine",
          color: "emerald",
          icon: "calendar",
          priority: "medium",
          optional: false,
          timing: {
            mode: "fixed",
            startTime: "09:00",
            endTime: "10:00",
          },
        },
      },
    });
  });

  it("normalizes title and description whitespace", () => {
    const draft = createValidDraft();

    draft.title = "  Morning walk  ";
    draft.description = "  Walk outside  ";

    expect(
      validateTemplateActivityAddForm(1, draft),
    ).toMatchObject({
      success: true,
      payload: {
        activity: {
          title: "Morning walk",
          description: "Walk outside",
        },
      },
    });
  });

  it("normalizes a custom hexadecimal color", () => {
    const draft = createValidDraft();

    draft.color = "#AABBCC";

    expect(
      validateTemplateActivityAddForm(1, draft),
    ).toMatchObject({
      success: true,
      payload: {
        activity: {
          color: "#aabbcc",
        },
      },
    });
  });

  it("does not include an empty description value", () => {
    const result =
      validateTemplateActivityAddForm(
        1,
        createValidDraft(),
      );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(
        result.payload.activity.description,
      ).toBeUndefined();
    }
  });

  it("rejects whitespace-only titles", () => {
    const draft = createValidDraft();

    draft.title = "   ";

    expect(
      validateTemplateActivityAddForm(1, draft),
    ).toMatchObject({
      success: false,
    });
  });

  it("rejects invalid custom color input", () => {
    expect(
      validateTemplateActivityAddForm(
        1,
        createValidDraft(),
        true,
      ),
    ).toMatchObject({
      success: false,
      dirty: true,
      errors: ["Enter a valid activity color."],
    });
  });

  it("rejects incomplete fixed timing", () => {
    const draft = createValidDraft();

    draft.timing.endTime = "";

    expect(
      validateTemplateActivityAddForm(1, draft),
    ).toMatchObject({
      success: false,
      dirty: true,
    });
  });

  it("accepts overnight timing", () => {
    const draft = createValidDraft();

    draft.timing.startTime = "23:00";
    draft.timing.endTime = "01:00";
    draft.timing.endsNextDay = true;

    expect(
      validateTemplateActivityAddForm(1, draft),
    ).toMatchObject({
      success: true,
      payload: {
        activity: {
          timing: {
            mode: "fixed",
            startTime: "23:00",
            endTime: "01:00",
            endsNextDay: true,
          },
        },
      },
    });
  });

  it("rejects flexible timing without a duration", () => {
    const draft = createValidDraft();

    draft.timing.mode = "flexible";
    draft.timing.durationMinutes = "";

    expect(
      validateTemplateActivityAddForm(1, draft),
    ).toMatchObject({
      success: false,
      dirty: true,
      errors: ["Enter an estimated duration."],
    });
  });

  it("uses the default duration when switching to flexible timing", () => {
    const draft = createValidDraft();

    draft.timing.mode = "flexible";

    expect(
      validateTemplateActivityAddForm(1, draft),
    ).toMatchObject({
      success: true,
      payload: {
        activity: {
          timing: {
            mode: "flexible",
            durationMinutes: 30,
          },
        },
      },
    });
  });

  it("accepts flexible timing with a duration", () => {
    const draft = createValidDraft();

    draft.timing.mode = "flexible";
    draft.timing.durationMinutes = "45";

    expect(
      validateTemplateActivityAddForm(1, draft),
    ).toMatchObject({
      success: true,
      payload: {
        activity: {
          timing: {
            mode: "flexible",
            durationMinutes: 45,
          },
        },
      },
    });
  });

  it.each([
    "0",
    "-1",
    "1.5",
    "1441",
    "invalid",
  ])("rejects invalid flexible duration %s", (duration) => {
    const draft = createValidDraft();

    draft.timing.mode = "flexible";
    draft.timing.durationMinutes = duration;

    expect(
      validateTemplateActivityAddForm(1, draft),
    ).toMatchObject({
      success: false,
    });
  });

  it("accepts all-day timing without inactive timing fields", () => {
    const draft = createValidDraft();

    draft.timing.mode = "all-day";

    expect(
      validateTemplateActivityAddForm(1, draft),
    ).toMatchObject({
      success: true,
      payload: {
        activity: {
          timing: {
            mode: "all-day",
          },
        },
      },
    });
  });

  it("does not leak protected fields into the payload", () => {
    const draft = {
      ...createValidDraft(),
      id: "private-id",
      notes: "Private notes",
      link: {},
      reminder: {},
      sortOrder: 10,
      collaboration: {},
      userId: "private-owner",
    };

    const result =
      validateTemplateActivityAddForm(1, draft);

    expect(result.success).toBe(true);

    if (result.success) {
      for (const field of [
        "id",
        "notes",
        "link",
        "reminder",
        "sortOrder",
        "collaboration",
        "userId",
      ]) {
        expect(
          result.payload.activity,
        ).not.toHaveProperty(field);
      }
    }
  });
});

describe("validateTemplateActivityUpdateForm", () => {
  it("returns no payload for an unchanged activity", () => {
    const activity = createActivity();

    expect(
      validateTemplateActivityUpdateForm(
        3,
        activity,
        createTemplateActivityFormDraft(activity),
      ),
    ).toEqual({
      success: true,
      dirty: false,
      payload: null,
    });
  });

  it("creates a minimal title-only update", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.title = "Evening walk";

    expect(
      validateTemplateActivityUpdateForm(
        3,
        activity,
        draft,
      ),
    ).toEqual({
      success: true,
      dirty: true,
      payload: {
        expectedVersion: 3,
        activityId: "activity-a",
        changes: {
          title: "Evening walk",
        },
      },
    });
  });

  it("supports clearing an existing description", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.description = "   ";

    expect(
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      ),
    ).toMatchObject({
      success: true,
      payload: {
        changes: {
          description: "",
        },
      },
    });
  });

  it("preserves an explicit false optional value", () => {
    const activity = createActivity({
      optional: true,
    });

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.optional = false;

    expect(
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      ),
    ).toMatchObject({
      success: true,
      payload: {
        changes: {
          optional: false,
        },
      },
    });
  });

  it("supports changing a preset color", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.color = "purple";

    expect(
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      ),
    ).toMatchObject({
      success: true,
      payload: {
        changes: {
          color: "purple",
        },
      },
    });
  });

  it("normalizes a changed custom hexadecimal color", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.color = "#AABBCC";

    expect(
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      ),
    ).toMatchObject({
      success: true,
      payload: {
        changes: {
          color: "#aabbcc",
        },
      },
    });
  });

  it("does not submit equivalent hexadecimal casing", () => {
    const activity = createActivity({
      color: "#aabbcc",
    });

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.color = "#AABBCC";

    expect(
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      ),
    ).toEqual({
      success: true,
      dirty: false,
      payload: null,
    });
  });

  it("supports multiple changes without including unchanged fields", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.title = "Evening walk";
    draft.priority = "high";
    draft.optional = true;
    draft.icon = "moon";

    expect(
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      ),
    ).toEqual({
      success: true,
      dirty: true,
      payload: {
        expectedVersion: 1,
        activityId: "activity-a",
        changes: {
          title: "Evening walk",
          priority: "high",
          optional: true,
          icon: "moon",
        },
      },
    });
  });

  it("supports a timing-only update", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.timing.mode = "all-day";

    const result =
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      );

    expect(result).toMatchObject({
      success: true,
      dirty: true,
      payload: {
        changes: {
          timing: {
            mode: "all-day",
          },
        },
      },
    });

    if (result.success && result.payload) {
      expect(
        Object.keys(result.payload.changes),
      ).toEqual(["timing"]);
    }
  });

  it.each([
    1,
    30,
    45,
    1440,
  ])("preserves unchanged flexible duration %s during a title update", (durationMinutes) => {
    const activity = createActivity({
      timing: {
        mode: "flexible",
        startTime: null,
        endTime: null,
        durationMinutes,
        endsNextDay: null,
      },
    });

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.title = "Updated activity";

    expect(
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      ),
    ).toEqual({
      success: true,
      dirty: true,
      payload: {
        expectedVersion: 1,
        activityId: "activity-a",
        changes: {
          title: "Updated activity",
        },
      },
    });
  });

  it("preserves unchanged overnight timing", () => {
    const activity = createActivity({
      timing: {
        mode: "fixed",
        startTime: "23:00",
        endTime: "01:00",
        durationMinutes: null,
        endsNextDay: true,
      },
    });

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.title = "Night walk";

    expect(
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      ),
    ).toMatchObject({
      success: true,
      payload: {
        changes: {
          title: "Night walk",
        },
      },
    });

    const result =
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      );

    if (result.success && result.payload) {
      expect(
        result.payload.changes,
      ).not.toHaveProperty("timing");
    }
  });

  it("rejects an invalid changed title", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.title = "";

    expect(
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      ),
    ).toMatchObject({
      success: false,
      dirty: true,
    });
  });

  it("rejects invalid timing alongside a valid title change", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.title = "Updated activity";
    draft.timing.endTime = "";

    expect(
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      ),
    ).toMatchObject({
      success: false,
      dirty: true,
    });
  });

  it("rejects invalid color input alongside a valid title change", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.title = "Updated activity";

    expect(
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
        true,
      ),
    ).toMatchObject({
      success: false,
      dirty: true,
      errors: ["Enter a valid activity color."],
    });
  });

  it("excludes protected fields from an update", () => {
    const activity = createActivity();

    const draft = {
      ...createTemplateActivityFormDraft(activity),
      title: "Updated activity",
      notes: "Private notes",
      sortOrder: 20,
      reminder: {},
      link: {},
      collaboration: {},
    };

    expect(
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      ),
    ).toEqual({
      success: true,
      dirty: true,
      payload: {
        expectedVersion: 1,
        activityId: "activity-a",
        changes: {
          title: "Updated activity",
        },
      },
    });
  });

  it("does not mutate the original activity or draft", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.title = "  Updated activity  ";

    const activityBefore = JSON.stringify(activity);
    const draftBefore = JSON.stringify(draft);

    validateTemplateActivityUpdateForm(
      1,
      activity,
      draft,
    );

    expect(JSON.stringify(activity)).toBe(activityBefore);
    expect(JSON.stringify(draft)).toBe(draftBefore);
  });
});

describe("activity form template version validation", () => {
  it.each([
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects creation and changed updates at version %s", (version) => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.title = "Updated activity";

    expect(
      validateTemplateActivityAddForm(
        version,
        createValidDraft(),
      ),
    ).toMatchObject({
      success: false,
      dirty: true,
    });

    expect(
      validateTemplateActivityUpdateForm(
        version,
        activity,
        draft,
      ),
    ).toMatchObject({
      success: false,
      dirty: true,
    });
  });

  it("accepts the final available template version", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.title = "Updated activity";

    expect(
      validateTemplateActivityAddForm(
        Number.MAX_SAFE_INTEGER - 1,
        createValidDraft(),
      ).success,
    ).toBe(true);

    expect(
      validateTemplateActivityUpdateForm(
        Number.MAX_SAFE_INTEGER - 1,
        activity,
        draft,
      ).success,
    ).toBe(true);
  });
});

describe("activity form timing transitions", () => {
  it("switches fixed timing to flexible using the default duration", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.timing.mode = "flexible";

    expect(
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      ),
    ).toMatchObject({
      success: true,
      dirty: true,
      payload: {
        changes: {
          timing: {
            mode: "flexible",
            durationMinutes: 30,
          },
        },
      },
    });
  });

  it("rejects clearing an existing flexible duration", () => {
    const activity = createActivity({
      timing: {
        mode: "flexible",
        startTime: null,
        endTime: null,
        durationMinutes: 45,
        endsNextDay: null,
      },
    });

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.timing.durationMinutes = "";

    expect(
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      ),
    ).toMatchObject({
      success: false,
      dirty: true,
      errors: ["Enter an estimated duration."],
    });
  });

  it("becomes clean after reverting a timing mode change", () => {
    const activity = createActivity();

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.timing.mode = "flexible";

    expect(
      isTemplateActivityFormDirty(draft, activity),
    ).toBe(true);

    draft.timing.mode = "fixed";

    expect(
      isTemplateActivityFormDirty(draft, activity),
    ).toBe(false);
  });

  it("excludes inactive flexible duration when switching to all-day", () => {
    const activity = createActivity({
      timing: {
        mode: "flexible",
        startTime: null,
        endTime: null,
        durationMinutes: 45,
        endsNextDay: null,
      },
    });

    const draft =
      createTemplateActivityFormDraft(activity);

    draft.timing.mode = "all-day";

    const result =
      validateTemplateActivityUpdateForm(
        1,
        activity,
        draft,
      );

    expect(result).toMatchObject({
      success: true,
      dirty: true,
      payload: {
        changes: {
          timing: {
            mode: "all-day",
          },
        },
      },
    });

    if (result.success && result.payload) {
      expect(
        result.payload.changes.timing?.durationMinutes,
      ).toBeUndefined();
    }
  });
});
