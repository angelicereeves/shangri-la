import { describe, expect, it } from "vitest";

import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import {
  buildLearningArchiveRequest,
  buildLearningRestoreRequest,
} from "./learningLifecycleRequests";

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

describe("Learning item lifecycle requests", () => {
  it("builds a versioned archive request", () => {
    const result = buildLearningArchiveRequest(
      item(),
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toEqual({
        operationId,
        operationType: "learning.archiveItem",
        payload: {
          entityId: "learning-1",
          expectedVersion: 3,
        },
      });
    }
  });

  it("builds a versioned restore request", () => {
    const result = buildLearningRestoreRequest(
      item({ archivedAt: timestamp }),
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toEqual({
        operationId,
        operationType: "learning.restoreItem",
        payload: {
          entityId: "learning-1",
          expectedVersion: 3,
        },
      });
    }
  });

  it("preserves the original version", () => {
    const result = buildLearningArchiveRequest(
      item({ version: 15 }),
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload.expectedVersion).toBe(15);
    }
  });

  it("rejects invalid versions", () => {
    expect(
      buildLearningArchiveRequest(
        item({ version: 0 }),
        operationId,
      ).success,
    ).toBe(false);
  });

  it("rejects invalid entity identifiers", () => {
    expect(
      buildLearningRestoreRequest(
        item({ id: "" }),
        operationId,
      ).success,
    ).toBe(false);
  });

  it("does not mutate the original item", () => {
    const original = item();
    const before = structuredClone(original);

    buildLearningArchiveRequest(original, operationId);
    buildLearningRestoreRequest(original, operationId);

    expect(original).toEqual(before);
  });
});
