import { describe, expect, it } from "vitest";

import {
  getGrowthArchiveState,
  isGrowthArchived,
  isGrowthActive,
} from "./archiveState";

import type {
  GrowthArchivableFields,
} from "@/types/growth/common";

import type {
  GrowthLearningItemStatus,
} from "@/types/growth/lifecycle";

const archivedAt = "2026-12-11T12:00:00.000Z";

describe("Growth archive state", () => {
  it("treats a missing archive timestamp as active", () => {
    expect(getGrowthArchiveState({})).toBe("active");
  });

  it("treats an undefined archive timestamp as active", () => {
    expect(
      getGrowthArchiveState({
        archivedAt: undefined,
      }),
    ).toBe("active");
  });

  it("derives archived visibility from a timestamp", () => {
    expect(
      getGrowthArchiveState({ archivedAt }),
    ).toBe("archived");
  });

  it("identifies archived entities", () => {
    expect(isGrowthArchived({ archivedAt })).toBe(true);
    expect(isGrowthArchived({})).toBe(false);
  });

  it("identifies active entities", () => {
    expect(isGrowthActive({})).toBe(true);
    expect(isGrowthActive({ archivedAt })).toBe(false);
  });

  it("keeps archive visibility independent of lifecycle", () => {
    const entity: GrowthArchivableFields & {
      status: GrowthLearningItemStatus;
    } = {
      status: "completed",
      archivedAt,
    };

    expect(getGrowthArchiveState(entity))
      .toBe("archived");

    expect(entity.status).toBe("completed");
  });

  it("preserves operational status after restoration", () => {
    const entity: GrowthArchivableFields & {
      status: GrowthLearningItemStatus;
    } = {
      status: "completed",
      archivedAt,
    };

    delete entity.archivedAt;

    expect(getGrowthArchiveState(entity)).toBe("active");
    expect(entity.status).toBe("completed");
  });

  it("does not mutate the supplied entity", () => {
    const entity = Object.freeze({
      archivedAt,
      status: "completed",
    });

    const before = { ...entity };

    getGrowthArchiveState(entity);
    isGrowthArchived(entity);
    isGrowthActive(entity);

    expect(entity).toEqual(before);
  });
});
