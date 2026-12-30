import {
  describe,
  expect,
  it,
} from "vitest";

import {
  SCHEDULE_LIMITS,
} from "@/config/schedule";

import {
  createTemplateFormDraft,
  getTemplateFormChanges,
  validateTemplateFormDraft,
  type ScheduleTemplateFormSource,
  type ScheduleTemplateFormDraft,
} from "./scheduleTemplateForm";

const original: ScheduleTemplateFormSource = {
  name: "Morning routine",
  description: "Start the day well.",
  color: "emerald",
  icon: "calendar",
  version: 7,
};

function draft(
  changes: Partial<ScheduleTemplateFormDraft> = {},
): ScheduleTemplateFormDraft {
  return {
    ...createTemplateFormDraft(original),
    ...changes,
  };
}

describe("Collaborative Schedule template form", () => {
  it("initializes only editable metadata", () => {
    expect(createTemplateFormDraft(original)).toEqual({
      name: original.name,
      description: original.description,
      color: original.color,
      icon: original.icon,
    });
  });

  it("represents an absent description as an empty field", () => {
    expect(
      createTemplateFormDraft({
        ...original,
        description: null,
      }).description,
    ).toBe("");
  });

  it("does not submit unchanged metadata", () => {
    expect(
      validateTemplateFormDraft(original, draft()),
    ).toEqual({
      success: true,
      dirty: false,
      payload: null,
    });
  });

  it("does not submit an unchanged absent description", () => {
    const source = {
      ...original,
      description: null,
    };

    expect(
      getTemplateFormChanges(
        source,
        createTemplateFormDraft(source),
      ),
    ).toEqual({});
  });

  it("ignores surrounding whitespace", () => {
    expect(
      validateTemplateFormDraft(
        original,
        draft({
          name: `  ${original.name}  `,
          description: `  ${original.description}  `,
        }),
      ),
    ).toEqual({
      success: true,
      dirty: false,
      payload: null,
    });
  });

  it("submits only a changed name", () => {
    expect(
      validateTemplateFormDraft(
        original,
        draft({ name: "  Evening routine  " }),
      ),
    ).toEqual({
      success: true,
      dirty: true,
      payload: {
        expectedVersion: 7,
        changes: {
          name: "Evening routine",
        },
      },
    });
  });

  it("submits only a changed description", () => {
    expect(
      getTemplateFormChanges(
        original,
        draft({ description: "  Updated description  " }),
      ),
    ).toEqual({
      description: "Updated description",
    });
  });

  it("explicitly clears an existing description", () => {
    expect(
      validateTemplateFormDraft(
        original,
        draft({ description: "" }),
      ),
    ).toEqual({
      success: true,
      dirty: true,
      payload: {
        expectedVersion: 7,
        changes: {
          description: "",
        },
      },
    });
  });

  it("treats whitespace-only descriptions as cleared", () => {
    expect(
      getTemplateFormChanges(
        original,
        draft({ description: "   " }),
      ),
    ).toEqual({
      description: "",
    });
  });

  it("allows adding a previously absent description", () => {
    const source = {
      ...original,
      description: null,
    };

    expect(
      getTemplateFormChanges(source, {
        ...createTemplateFormDraft(source),
        description: "New description",
      }),
    ).toEqual({
      description: "New description",
    });
  });

  it("accepts a valid custom color", () => {
    expect(
      validateTemplateFormDraft(
        original,
        draft({ color: "#336699" }),
      ),
    ).toEqual({
      success: true,
      dirty: true,
      payload: {
        expectedVersion: 7,
        changes: {
          color: "#336699",
        },
      },
    });
  });

  it("ignores equivalent hexadecimal color casing", () => {
    const source: ScheduleTemplateFormSource = {
      ...original,
      color: "#AABBCC",
    };

    expect(
      getTemplateFormChanges(source, {
        ...createTemplateFormDraft(source),
        color: "#aabbcc",
      }),
    ).toEqual({});
  });

  it("submits multiple changed fields together", () => {
    expect(
      getTemplateFormChanges(
        original,
        draft({
          name: "New routine",
          description: "",
          color: "#123456",
        }),
      ),
    ).toEqual({
      name: "New routine",
      description: "",
      color: "#123456",
    });
  });

  it("protects invalid custom color input as a dirty draft", () => {
    expect(
      validateTemplateFormDraft(
        original,
        draft(),
        true,
      ),
    ).toEqual({
      success: false,
      dirty: true,
      errors: ["Enter a valid template color."],
    });
  });

  it("blocks invalid color input alongside valid changes", () => {
    expect(
      validateTemplateFormDraft(
        original,
        draft({ name: "New routine" }),
        true,
      ),
    ).toMatchObject({
      success: false,
      dirty: true,
    });
  });

  it.each(["", " ", "   "])(
    "rejects an invalid name %j",
    (name) => {
      expect(
        validateTemplateFormDraft(
          original,
          draft({ name }),
        ),
      ).toMatchObject({
        success: false,
        dirty: true,
      });
    },
  );

  it("rejects an oversized name", () => {
    expect(
      validateTemplateFormDraft(
        original,
        draft({
          name: "a".repeat(
            SCHEDULE_LIMITS.templateName + 1,
          ),
        }),
      ),
    ).toMatchObject({
      success: false,
      dirty: true,
    });
  });

  it("rejects an oversized description", () => {
    expect(
      validateTemplateFormDraft(
        original,
        draft({
          description: "a".repeat(
            SCHEDULE_LIMITS.templateDescription + 1,
          ),
        }),
      ),
    ).toMatchObject({
      success: false,
      dirty: true,
    });
  });

  it("blocks changes at the maximum template version", () => {
    expect(
      validateTemplateFormDraft(
        {
          ...original,
          version: Number.MAX_SAFE_INTEGER,
        },
        draft({ name: "New routine" }),
      ),
    ).toEqual({
      success: false,
      dirty: true,
      errors: [
        "The template version limit has been reached.",
      ],
    });
  });

  it("rejects invalid expected versions", () => {
    expect(
      validateTemplateFormDraft(
        {
          ...original,
          version: 0,
        },
        draft({ name: "New routine" }),
      ),
    ).toMatchObject({
      success: false,
      dirty: true,
    });
  });

  it("does not mutate the original metadata or draft", () => {
    const source = structuredClone(original);
    const edited = draft({
      name: "  New routine  ",
      description: "",
    });

    const sourceBefore = structuredClone(source);
    const draftBefore = structuredClone(edited);

    validateTemplateFormDraft(source, edited);

    expect(source).toEqual(sourceBefore);
    expect(edited).toEqual(draftBefore);
  });

  it("ignores protected properties on a supplied draft", () => {
    const edited = {
      ...draft({ name: "New routine" }),
      type: "unauthorized",
      activities: [],
      archived: true,
      version: 100,
      ownerUserId: "unauthorized-owner",
    };

    expect(
      getTemplateFormChanges(original, edited),
    ).toEqual({
      name: "New routine",
    });
  });
});
