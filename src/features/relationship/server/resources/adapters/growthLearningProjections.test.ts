import { describe, expect, it } from "vitest";

import type {
  GrowthLearningItem,
  GrowthLearningUnit,
} from "@/types/growth/learning";

import {
  growthLearningItemSchema,
  growthLearningUnitSchema,
} from "@/lib/validation/growth/learning";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  GROWTH_SHARED_CHILD_LIMIT,
} from "./growthProjections";

import {
  projectGrowthLearningItem,
  projectGrowthLearningUnit,
} from "./growthLearningProjections";

const timestamp = "2026-12-28T12:00:00.000Z";

function makeItem(
  overrides: Partial<GrowthLearningItem> = {},
): GrowthLearningItem {
  return growthLearningItemSchema.parse({
    id: "learning-item",
    userId: "private-owner",
    schemaVersion: 1,
    version: 3,
    createdAt: timestamp,
    updatedAt: timestamp,
    title: "Learn TypeScript",
    normalizedTitle: normalizeGrowthText("Learn TypeScript"),
    description: "Study TypeScript fundamentals",
    type: "course",
    provider: "private-provider",
    url: "https://example.com/?token=private-token",
    notes: "private-notes",
    favorite: true,
    organization: {
      kind: "domain",
      id: "private-domain",
    },
    tagIds: ["private-tag"],
    skillIds: ["private-skill"],
    status: "in-progress",
    progressMode: "manual",
    progressBasisPoints: 2500,
    totalUnits: 0,
    completedUnits: 0,
    progressSequence: 2,
    startedAt: timestamp,
    targetCompletionDate: "2027-01-31",
    ...overrides,
  });
}

function makeUnit(
  overrides: Partial<GrowthLearningUnit> = {},
): GrowthLearningUnit {
  return growthLearningUnitSchema.parse({
    id: "learning-unit",
    userId: "private-owner",
    learningItemId: "learning-item",
    schemaVersion: 1,
    version: 2,
    createdAt: timestamp,
    updatedAt: timestamp,
    title: "Introduction",
    description: "Basic concepts",
    notes: "private-unit-notes",
    status: "completed",
    completedAt: timestamp,
    estimatedDurationMs: 3600000,
    order: 0,
    ...overrides,
  });
}

describe("shared Growth Learning item projections", () => {
  it("returns exactly the permitted item fields", () => {
    expect(projectGrowthLearningItem(makeItem(), [])).toEqual({
      title: "Learn TypeScript",
      description: "Study TypeScript fundamentals",
      version: 3,
      type: "course",
      status: "in-progress",
      targetCompletionDate: "2027-01-31",
      startedAt: timestamp,
      completedAt: null,
      progress: {
        progressMode: "manual",
        progressBasisPoints: 2500,
        totalUnits: 0,
        completedUnits: 0,
      },
      units: {
        items: [],
        hasMore: false,
        limit: GROWTH_SHARED_CHILD_LIMIT,
      },
    });
  });

  it.each([0, 1, 2500, 5000, 9999])(
    "preserves manual progress of %i basis points",
    (progressBasisPoints) => {
      const result = projectGrowthLearningItem(
        makeItem({ progressBasisPoints }),
        [],
      );

      expect(result.progress).toMatchObject({
        progressMode: "manual",
        progressBasisPoints,
      });
    },
  );

  it("preserves completed manual learning", () => {
    const result = projectGrowthLearningItem(
      makeItem({
        status: "completed",
        progressBasisPoints: 10000,
        completedAt: timestamp,
      }),
      [],
    );

    expect(result).toMatchObject({
      status: "completed",
      completedAt: timestamp,
      progress: {
        progressMode: "manual",
        progressBasisPoints: 10000,
      },
    });
  });

  it("preserves canonical unit-based progress", () => {
    const result = projectGrowthLearningItem(
      makeItem({
        progressMode: "units",
        progressBasisPoints: 5000,
        totalUnits: 2,
        completedUnits: 1,
      }),
      [
        makeUnit(),
        makeUnit({
          id: "second-unit",
          order: 1,
          status: "not-started",
          completedAt: undefined,
        }),
      ],
    );

    expect(result.progress).toEqual({
      progressMode: "units",
      progressBasisPoints: 5000,
      totalUnits: 2,
      completedUnits: 1,
    });
  });

  it("preserves zero-unit progress", () => {
    const result = projectGrowthLearningItem(
      makeItem({
        progressMode: "units",
        progressBasisPoints: 0,
        totalUnits: 0,
        completedUnits: 0,
      }),
      [],
    );

    expect(result.progress).toEqual({
      progressMode: "units",
      progressBasisPoints: 0,
      totalUnits: 0,
      completedUnits: 0,
    });
  });

  it("normalizes absent optional presentation fields", () => {
    const result = projectGrowthLearningItem(
      makeItem({
        description: undefined,
        targetCompletionDate: undefined,
        startedAt: undefined,
        status: "planned",
        progressBasisPoints: 0,
      }),
      [],
    );

    expect(result).toMatchObject({
      description: null,
      targetCompletionDate: null,
      startedAt: null,
      completedAt: null,
    });
  });

  it("does not expose private item or unit values", () => {
    const result = projectGrowthLearningItem(
      makeItem({
        totalUnits: 1,
        completedUnits: 1,
      }),
      [makeUnit()],
    );

    expect(JSON.stringify(result)).not.toContain("private-");

    for (const key of [
      "userId",
      "schemaVersion",
      "normalizedTitle",
      "provider",
      "url",
      "notes",
      "favorite",
      "organization",
      "tagIds",
      "skillIds",
      "progressSequence",
      "createdAt",
      "updatedAt",
      "archivedAt",
    ]) {
      expect(result).not.toHaveProperty(key);
    }
  });

  it("rejects archived parent items", () => {
    expect(() =>
      projectGrowthLearningItem(
        makeItem({ archivedAt: timestamp }),
        [],
      ),
    ).toThrow();
  });

  it("rejects units belonging to another learning item", () => {
    expect(() =>
      projectGrowthLearningItem(makeItem(), [
        makeUnit({ learningItemId: "different-item" }),
      ]),
    ).toThrow();
  });

  it("rejects units belonging to another owner", () => {
    expect(() =>
      projectGrowthLearningItem(makeItem(), [
        makeUnit({ userId: "different-owner" }),
      ]),
    ).toThrow();
  });

  it("rejects duplicate unit identifiers", () => {
    expect(() =>
      projectGrowthLearningItem(makeItem(), [
        makeUnit(),
        makeUnit(),
      ]),
    ).toThrow();
  });

  it("rejects mismatched archived units as well", () => {
    expect(() =>
      projectGrowthLearningItem(makeItem(), [
        makeUnit({
          userId: "different-owner",
          archivedAt: timestamp,
        }),
      ]),
    ).toThrow();
  });

  it("excludes archived units from shared content", () => {
    const result = projectGrowthLearningItem(
      makeItem({
        totalUnits: 1,
        completedUnits: 1,
      }),
      [
        makeUnit(),
        makeUnit({
          id: "archived-unit",
          archivedAt: timestamp,
        }),
      ],
    );

    expect(result.units).toEqual({
      items: [projectGrowthLearningUnit(makeUnit())],
      hasMore: false,
      limit: GROWTH_SHARED_CHILD_LIMIT,
    });
  });

  it("sorts visible units deterministically", () => {
    const first = makeUnit({ id: "first-unit", order: 0 });
    const second = makeUnit({ id: "second-unit", order: 1 });

    const result = projectGrowthLearningItem(
      makeItem({
        totalUnits: 2,
        completedUnits: 2,
      }),
      [second, first],
    );

    expect(result.units).toMatchObject({
      items: [
        projectGrowthLearningUnit(first),
        projectGrowthLearningUnit(second),
      ],
    });
  });

  it("preserves aggregate counts when child output is truncated", () => {
    const count = GROWTH_SHARED_CHILD_LIMIT + 1;

    const units = Array.from(
      { length: count },
      (_, index) =>
        makeUnit({
          id: `unit-${index}`,
          order: index,
        }),
    );

    const result = projectGrowthLearningItem(
      makeItem({
        status: "completed",
        completedAt: timestamp,
        progressMode: "units",
        progressBasisPoints: 10000,
        totalUnits: count,
        completedUnits: count,
      }),
      units,
    );

    expect(result.progress).toMatchObject({
      totalUnits: count,
      completedUnits: count,
      progressBasisPoints: 10000,
    });

    expect(result.units).toMatchObject({
      hasMore: true,
      limit: GROWTH_SHARED_CHILD_LIMIT,
    });

    expect(
      (result.units as { items: unknown[] }).items,
    ).toHaveLength(GROWTH_SHARED_CHILD_LIMIT);
  });

  it("does not mutate canonical input documents", () => {
    const item = Object.freeze(
      makeItem({
        totalUnits: 1,
        completedUnits: 1,
      }),
    );

    const units = Object.freeze([
      Object.freeze(makeUnit()),
    ]);

    const before = JSON.stringify({ item, units });

    projectGrowthLearningItem(item, units);

    expect(JSON.stringify({ item, units })).toBe(before);
  });
});

describe("shared Growth Learning unit projections", () => {
  it("returns exactly the permitted unit fields", () => {
    expect(projectGrowthLearningUnit(makeUnit())).toEqual({
      id: "learning-unit",
      title: "Introduction",
      description: "Basic concepts",
      status: "completed",
      order: 0,
      version: 2,
      completedAt: timestamp,
      estimatedDurationMs: 3600000,
    });
  });

  it("normalizes absent optional fields", () => {
    const result = projectGrowthLearningUnit(
      makeUnit({
        description: undefined,
        estimatedDurationMs: undefined,
        status: "not-started",
        completedAt: undefined,
      }),
    );

    expect(result).toMatchObject({
      description: null,
      estimatedDurationMs: null,
      completedAt: null,
    });
  });

  it("does not expose private unit metadata", () => {
    const result = projectGrowthLearningUnit(makeUnit());

    for (const key of [
      "userId",
      "learningItemId",
      "notes",
      "schemaVersion",
      "createdAt",
      "updatedAt",
      "archivedAt",
    ]) {
      expect(result).not.toHaveProperty(key);
    }

    expect(JSON.stringify(result)).not.toContain("private-");
  });
});
