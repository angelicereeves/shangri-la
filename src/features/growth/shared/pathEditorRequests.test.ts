import { describe, expect, it } from "vitest";

import type { GrowthPath } from "@/types/growth/paths";

import {
  createPathDraft,
  buildCreatePathRequest,
  buildUpdatePathRequest,
  getPathChanges,
  isPathDraftDirty,
} from "./pathEditorRequests";

function path(): GrowthPath {
  return {
    id: "path-1",
    version: 3,
    title: "Learn Albanian",
    description: "Improve conversation",
    notes: "Practice daily",
    status: "active",
    favorite: false,
    tagIds: ["tag-1"],
    skillIds: ["skill-1", "skill-2"],
    totalSteps: 0,
    completedSteps: 0,
    progressBasisPoints: 0,
  } as GrowthPath;
}

describe("path editor requests", () => {
  it("creates a valid path request", () => {
    const draft = createPathDraft();
    draft.title = "Learn guitar";

    expect(
      buildCreatePathRequest(draft).success,
    ).toBe(true);
  });

  it("rejects empty titles", () => {
    expect(
      buildCreatePathRequest(createPathDraft()).success,
    ).toBe(false);
  });

  it("includes only changed fields", () => {
    const original = path();
    const draft = createPathDraft(original);

    draft.favorite = true;

    expect(getPathChanges(original, draft)).toEqual({
      favorite: true,
    });
  });

  it("clears optional text with null", () => {
    const original = path();
    const draft = createPathDraft(original);

    draft.notes = "";

    expect(getPathChanges(original, draft)).toEqual({
      notes: null,
    });
  });

  it("preserves version expectations", () => {
    const original = path();
    const draft = createPathDraft(original);

    draft.title = "Conversational Albanian";

    const result = buildUpdatePathRequest(original, draft);

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload.entityId).toBe(original.id);
      expect(result.data.payload.expectedVersion).toBe(3);
    }
  });

  it("ignores association ordering", () => {
    const original = path();
    const initial = createPathDraft(original);
    const draft = createPathDraft(original);

    draft.skillIds.reverse();

    expect(isPathDraftDirty(initial, draft)).toBe(false);
    expect(getPathChanges(original, draft)).toEqual({});
  });

  it("rejects unchanged update requests", () => {
    const original = path();

    expect(
      buildUpdatePathRequest(
        original,
        createPathDraft(original),
      ).success,
    ).toBe(false);
  });
});
