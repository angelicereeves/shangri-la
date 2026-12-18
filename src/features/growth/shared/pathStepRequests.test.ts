import { describe, expect, it } from "vitest";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import {
  createPathStepDraft,
  buildCreatePathStepRequest,
  buildUpdatePathStepRequest,
  buildPathStepDependenciesRequest,
  buildPathStepStatusRequest,
  buildPathStepReorderRequest,
  getPathStepChanges,
  isPathStepDraftDirty,
} from "./pathStepRequests";

const path = {
  id: "path-1",
  version: 5,
} as GrowthPath;

function step(): GrowthPathStep {
  return {
    id: "step-1",
    pathId: path.id,
    userId: "user-1",
    schemaVersion: 1,
    createdAt: "2026-12-18T10:00:00.000Z",
    updatedAt: "2026-12-18T10:00:00.000Z",
    version: 3,
    title: "Learn basic vocabulary",
    status: "not-started",
    order: 0,
    dependencyIds: [],
    skillIds: [],
    learningItemIds: [],
    practiceSessionIds: [],
  };
}

describe("path step requests", () => {
  it("creates a valid step with a parent version", () => {
    const draft = createPathStepDraft();

    draft.title = "Practice pronunciation";

    const result = buildCreatePathStepRequest(path, draft);

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload.pathId).toBe(path.id);
      expect(result.data.payload.expectedPathVersion).toBe(5);
    }
  });

  it("rejects empty step titles", () => {
    expect(
      buildCreatePathStepRequest(
        path,
        createPathStepDraft(),
      ).success,
    ).toBe(false);
  });

  it("includes both version expectations", () => {
    const original = step();
    const draft = createPathStepDraft(original);

    draft.title = "Learn conversational vocabulary";

    const result = buildUpdatePathStepRequest(
      path,
      original,
      draft,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload.expectedVersion).toBe(3);
      expect(result.data.payload.expectedPathVersion).toBe(5);
    }
  });

  it("keeps dependency changes separate from metadata changes", () => {
    const original = step();
    const draft = createPathStepDraft(original);

    draft.dependencyIds = ["step-2"];

    expect(getPathStepChanges(original, draft)).toEqual({});

    expect(
      isPathStepDraftDirty(
        createPathStepDraft(original),
        draft,
      ),
    ).toBe(true);
  });

  it("rejects self dependencies", () => {
    expect(
      buildPathStepDependenciesRequest(
        path,
        step(),
        ["step-1"],
      ).success,
    ).toBe(false);
  });

  it("builds a step completion request", () => {
    const result = buildPathStepStatusRequest(
      path,
      step(),
      "completed",
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload.status).toBe("completed");
    }
  });

  it("builds a versioned reorder request", () => {
    const result = buildPathStepReorderRequest(
      path,
      step(),
      1,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload.order).toBe(1);
      expect(result.data.payload.expectedPathVersion).toBe(5);
    }
  });
});
