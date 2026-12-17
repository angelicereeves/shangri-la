import { describe, expect, it } from "vitest";

import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import {
  buildLearningCreationRequest,
  buildLearningUpdateRequest,
  createLearningDraft,
  getLearningEditableChanges,
  hasLearningEditableChanges,
  isLearningDraftDirty,
} from "./learningEditorRequests";

import {
  getLearningEditAvailability,
} from "./learningEditorAvailability";

const operationId =
  "00000000-0000-4000-8000-000000000001";

const timestamp = "2026-12-17T12:00:00.000Z";

function item(
  changes: Partial<GrowthLearningItem> = {},
): GrowthLearningItem {
  return {
    id: "learning-1",
    userId: "user-1",
    schemaVersion: 1,
    version: 3,
    createdAt: timestamp,
    updatedAt: timestamp,
    title: "React course",
    normalizedTitle: "react course",
    type: "course",
    status: "planned",
    progressMode: "manual",
    progressBasisPoints: 0,
    totalUnits: 0,
    completedUnits: 0,
    progressSequence: 1,
    favorite: false,
    tagIds: [],
    skillIds: [],
    ...changes,
  };
}

describe("Learning editor drafts", () => {
  it("defaults to manual course learning", () => {
    const draft = createLearningDraft();

    expect(draft.title).toBe("");
    expect(draft.type).toBe("course");
    expect(draft.progressMode).toBe("manual");
    expect(draft.favorite).toBe(false);
    expect(draft.skillIds).toEqual([]);
    expect(draft.tagIds).toEqual([]);
  });

  it("copies existing editable fields", () => {
    const original = item({
      provider: "Example provider",
      notes: "Study daily",
      progressMode: "units",
    });

    const draft = createLearningDraft(original);

    expect(draft.title).toBe(original.title);
    expect(draft.provider).toBe(original.provider);
    expect(draft.notes).toBe(original.notes);
    expect(draft.progressMode).toBe("units");
  });

  it("does not share association arrays", () => {
    const original = item({
      skillIds: ["skill-1"],
      tagIds: ["tag-1"],
    });

    const draft = createLearningDraft(original);

    draft.skillIds.push("skill-2");
    draft.tagIds.push("tag-2");

    expect(original.skillIds).toEqual(["skill-1"]);
    expect(original.tagIds).toEqual(["tag-1"]);
  });

  it("detects title changes", () => {
    const initial = createLearningDraft(item());

    expect(
      isLearningDraftDirty(initial, {
        ...initial,
        title: "Updated title",
      }),
    ).toBe(true);
  });

  it("ignores association ordering", () => {
    const initial = createLearningDraft(
      item({ skillIds: ["skill-1", "skill-2"] }),
    );

    expect(
      isLearningDraftDirty(initial, {
        ...initial,
        skillIds: ["skill-2", "skill-1"],
      }),
    ).toBe(false);
  });

  it("detects progress mode changes in new drafts", () => {
    const initial = createLearningDraft();

    expect(
      isLearningDraftDirty(initial, {
        ...initial,
        progressMode: "units",
      }),
    ).toBe(true);
  });
});

describe("Learning creation requests", () => {
  it("creates a minimal valid request", () => {
    const parsed = buildLearningCreationRequest(
      {
        ...createLearningDraft(),
        title: "  React course  ",
      },
      operationId,
    );

    expect(parsed.success).toBe(true);

    if (parsed.success) {
      expect(parsed.data.operationId).toBe(operationId);
      expect(parsed.data.operationType).toBe(
        "learning.createItem",
      );
      expect(parsed.data.payload.title).toBe("React course");
      expect(parsed.data.payload.progressMode).toBe("manual");
    }
  });

  it("rejects a blank title", () => {
    expect(
      buildLearningCreationRequest(
        createLearningDraft(),
        operationId,
      ).success,
    ).toBe(false);
  });

  it("supports unit-based learning", () => {
    const parsed = buildLearningCreationRequest(
      {
        ...createLearningDraft(),
        title: "A book",
        type: "book",
        progressMode: "units",
      },
      operationId,
    );

    expect(parsed.success).toBe(true);

    if (parsed.success) {
      expect(parsed.data.payload.progressMode).toBe("units");
    }
  });

  it.each([
    "javascript:alert(1)",
    "ftp://example.com",
    "https://user:password@example.com",
    "not-a-url",
  ])("rejects invalid resource URL %s", (url) => {
    expect(
      buildLearningCreationRequest(
        {
          ...createLearningDraft(),
          title: "Course",
          url,
        },
        operationId,
      ).success,
    ).toBe(false);
  });

  it("accepts HTTPS resource URLs", () => {
    expect(
      buildLearningCreationRequest(
        {
          ...createLearningDraft(),
          title: "Course",
          url: "https://example.com/course",
        },
        operationId,
      ).success,
    ).toBe(true);
  });

  it("omits blank optional fields", () => {
    const parsed = buildLearningCreationRequest(
      {
        ...createLearningDraft(),
        title: "Course",
        provider: "  ",
        notes: " ",
      },
      operationId,
    );

    expect(parsed.success).toBe(true);

    if (parsed.success) {
      expect(parsed.data.payload.provider).toBeUndefined();
      expect(parsed.data.payload.notes).toBeUndefined();
    }
  });
});

describe("Learning update requests", () => {
  it("produces no changes for an unchanged draft", () => {
    const original = item();
    const draft = createLearningDraft(original);

    expect(
      getLearningEditableChanges(original, draft),
    ).toEqual({});

    expect(
      hasLearningEditableChanges(original, draft),
    ).toBe(false);
  });

  it("sends only changed fields", () => {
    const original = item();

    expect(
      getLearningEditableChanges(original, {
        ...createLearningDraft(original),
        favorite: true,
      }),
    ).toEqual({ favorite: true });
  });

  it("explicitly clears optional fields", () => {
    const original = item({
      description: "Description",
      provider: "Provider",
      url: "https://example.com",
      notes: "Notes",
      targetCompletionDate: "2027-01-01",
    });

    expect(
      getLearningEditableChanges(original, {
        ...createLearningDraft(original),
        description: "",
        provider: "",
        url: "",
        notes: "",
        targetCompletionDate: "",
      }),
    ).toEqual({
      description: null,
      provider: null,
      url: null,
      notes: null,
      targetCompletionDate: null,
    });
  });

  it("clears organization explicitly", () => {
    const original = item({
      organization: {
        kind: "domain",
        id: "domain-1",
      },
    });

    expect(
      getLearningEditableChanges(original, {
        ...createLearningDraft(original),
        organization: null,
      }),
    ).toEqual({ organization: null });
  });

  it("supports removing all skill associations", () => {
    const original = item({
      skillIds: ["skill-1"],
    });

    expect(
      getLearningEditableChanges(original, {
        ...createLearningDraft(original),
        skillIds: [],
      }),
    ).toEqual({ skillIds: [] });
  });

  it("does not include progress mode in metadata updates", () => {
    const original = item();

    expect(
      getLearningEditableChanges(original, {
        ...createLearningDraft(original),
        progressMode: "units",
      }),
    ).toEqual({});
  });

  it("includes the expected entity version", () => {
    const original = item();

    const parsed = buildLearningUpdateRequest(
      original,
      {
        ...createLearningDraft(original),
        title: "Updated course",
      },
      operationId,
    );

    expect(parsed.success).toBe(true);

    if (parsed.success) {
      expect(parsed.data.payload.entityId).toBe(original.id);
      expect(parsed.data.payload.expectedVersion).toBe(3);
      expect(parsed.data.payload.changes).toEqual({
        title: "Updated course",
      });
    }
  });

  it("rejects an empty update", () => {
    const original = item();

    expect(
      buildLearningUpdateRequest(
        original,
        createLearningDraft(original),
        operationId,
      ).success,
    ).toBe(false);
  });
});

describe("Learning editor availability", () => {
  it("allows creation without an original item", () => {
    expect(getLearningEditAvailability([])).toBe("current");
  });

  it("accepts the current version", () => {
    const original = item();

    expect(
      getLearningEditAvailability([original], original),
    ).toBe("current");
  });

  it("detects concurrent changes", () => {
    expect(
      getLearningEditAvailability(
        [item({ version: 4 })],
        item(),
      ),
    ).toBe("changed");
  });

  it("detects archived items", () => {
    expect(
      getLearningEditAvailability(
        [item({ archivedAt: timestamp })],
        item(),
      ),
    ).toBe("unavailable");
  });

  it("detects missing items", () => {
    expect(
      getLearningEditAvailability([], item()),
    ).toBe("unavailable");
  });
});
