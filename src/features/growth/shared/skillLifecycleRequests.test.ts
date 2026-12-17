import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GrowthSkill,
} from "@/types/growth/skills";

import {
  buildArchiveSkillRequest,
  buildRestoreSkillRequest,
} from "./skillLifecycleRequests";

const operationId =
  "00000000-0000-4000-8000-000000000001";

const timestamp =
  "2026-12-17T12:00:00.000Z";

function skill(
  changes: Partial<GrowthSkill> = {},
): GrowthSkill {
  return {
    id: "skill-1",
    userId: "user-1",
    schemaVersion: 1,
    version: 3,
    createdAt: timestamp,
    updatedAt: timestamp,
    title: "Acoustic guitar",
    normalizedTitle: "acoustic guitar",
    currentProficiency: 0,
    favorite: false,
    dependencyIds: [],
    tagIds: [],
    ...changes,
  };
}

describe("Skill lifecycle requests", () => {
  it("builds a versioned archive request", () => {
    const result = buildArchiveSkillRequest(
      skill(),
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toEqual({
        operationId,
        operationType: "skill.archiveSkill",
        payload: {
          entityId: "skill-1",
          expectedVersion: 3,
        },
      });
    }
  });

  it("builds a versioned restore request", () => {
    const result = buildRestoreSkillRequest(
      skill({ archivedAt: timestamp }),
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toEqual({
        operationId,
        operationType: "skill.restoreSkill",
        payload: {
          entityId: "skill-1",
          expectedVersion: 3,
        },
      });
    }
  });

  it("preserves the original entity version", () => {
    const result = buildArchiveSkillRequest(
      skill({ version: 17 }),
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(
        result.data.payload.expectedVersion,
      ).toBe(17);
    }
  });

  it("rejects an invalid entity identifier", () => {
    expect(
      buildArchiveSkillRequest(
        skill({ id: "" }),
        operationId,
      ).success,
    ).toBe(false);
  });

  it("rejects an invalid version", () => {
    expect(
      buildRestoreSkillRequest(
        skill({ version: 0 }),
        operationId,
      ).success,
    ).toBe(false);
  });

  it("does not mutate the original skill", () => {
    const original = skill();

    const before = structuredClone(original);

    buildArchiveSkillRequest(
      original,
      operationId,
    );

    expect(original).toEqual(before);
  });
});
