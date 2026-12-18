import { describe, expect, it } from "vitest";

import type {
  GrowthDevelopmentArea,
} from "@/types/growth/personal";

import {
  createPersonalDraft,
  isPersonalDraftDirty,
  getPersonalChanges,
  buildCreatePersonalRequest,
  buildUpdatePersonalRequest,
  buildPersonalLifecycleRequest,
} from "./personalEditorRequests";

function entity(): GrowthDevelopmentArea {
  return {
    id: "personal-1",
    userId: "user-1",
    schemaVersion: 1,
    version: 3,
    createdAt: "2026-12-18T10:00:00.000Z",
    updatedAt: "2026-12-18T10:00:00.000Z",
    title: "Communication",
    normalizedTitle: "communication",
    description: "Improve communication",
    motivation: "Build stronger relationships",
    desiredOutcome: "Communicate more clearly",
    favorite: false,
    tagIds: ["tag-1", "tag-2"],
  };
}

describe("personal editor requests", () => {
  it("creates an interest without development-only fields", () => {
    const draft = createPersonalDraft();
    draft.title = "Philosophy";
    draft.desiredOutcome = "Not an interest field";

    const result = buildCreatePersonalRequest(
      "interest",
      draft,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.operationType)
        .toBe("personal.createInterest");

      expect(result.data.payload)
        .not.toHaveProperty("desiredOutcome");
    }
  });

  it("creates a development area with a desired outcome", () => {
    const draft = createPersonalDraft();
    draft.title = "Communication";
    draft.desiredOutcome = "Speak confidently";

    const result = buildCreatePersonalRequest(
      "development-area",
      draft,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.operationType)
        .toBe("personal.createDevelopmentArea");

      expect(result.data.payload)
        .toHaveProperty("desiredOutcome", "Speak confidently");
    }
  });

  it("rejects empty titles", () => {
    expect(
      buildCreatePersonalRequest(
        "interest",
        createPersonalDraft(),
      ).success,
    ).toBe(false);
  });

  it("clears optional fields explicitly", () => {
    const original = entity();
    const draft = createPersonalDraft(original);

    draft.motivation = "";
    draft.desiredOutcome = "";

    expect(
      getPersonalChanges(
        "development-area",
        original,
        draft,
      ),
    ).toEqual({
      motivation: null,
      desiredOutcome: null,
    });
  });

  it("ignores tag ordering and surrounding whitespace", () => {
    const initial = createPersonalDraft(entity());
    const draft = createPersonalDraft(entity());

    draft.tagIds.reverse();
    draft.title = ` ${draft.title} `;

    expect(isPersonalDraftDirty(initial, draft))
      .toBe(false);
  });

  it("preserves expected entity versions", () => {
    const original = entity();
    const draft = createPersonalDraft(original);
    draft.favorite = true;

    const result = buildUpdatePersonalRequest(
      "development-area",
      original,
      draft,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload.expectedVersion)
        .toBe(3);
    }
  });

  it("rejects unchanged updates", () => {
    const original = entity();

    expect(
      buildUpdatePersonalRequest(
        "development-area",
        original,
        createPersonalDraft(original),
      ).success,
    ).toBe(false);
  });

  it("selects the appropriate archive operation", () => {
    const result = buildPersonalLifecycleRequest(
      "interest",
      entity(),
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.operationType)
        .toBe("personal.archiveInterest");
    }
  });

  it("selects the appropriate restore operation", () => {
    const result = buildPersonalLifecycleRequest(
      "development-area",
      {
        ...entity(),
        archivedAt: "2026-12-18T10:00:00.000Z",
      },
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.operationType)
        .toBe("personal.restoreDevelopmentArea");
    }
  });
});
