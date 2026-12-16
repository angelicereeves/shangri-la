import { describe, expect, it } from "vitest";

import type {
  GrowthLearningItem,
  GrowthLearningUnit,
} from "@/types/growth/learning";

import {
  getGrowthLearningProgressSnapshot,
  calculateGrowthLearningUnitCounts,
  assertGrowthLearningUnitProjection,
  setGrowthLearningManualProgress,
  projectGrowthLearningUnits,
  setGrowthLearningProgressMode,
  setGrowthLearningStatus,
} from "./learningProgress";

const CREATED = "2026-12-16T10:00:00.000Z";
const NOW = "2026-12-16T12:00:00.000Z";
const LATER = "2026-12-16T13:00:00.000Z";

function item(
  changes: Partial<GrowthLearningItem> = {},
): GrowthLearningItem {
  return {
    id: "learning-001",
    userId: "user-001",
    schemaVersion: 1,
    version: 1,
    createdAt: CREATED,
    updatedAt: CREATED,
    title: "TypeScript course",
    normalizedTitle: "typescript course",
    type: "course",
    favorite: false,
    tagIds: [],
    skillIds: [],
    status: "planned",
    progressMode: "manual",
    progressBasisPoints: 0,
    totalUnits: 0,
    completedUnits: 0,
    progressSequence: 1,
    ...changes,
  };
}

function unit(
  id: string,
  changes: Partial<GrowthLearningUnit> = {},
): GrowthLearningUnit {
  return {
    id,
    userId: "user-001",
    schemaVersion: 1,
    version: 1,
    createdAt: CREATED,
    updatedAt: CREATED,
    learningItemId: "learning-001",
    title: id,
    order: 0,
    status: "not-started",
    ...changes,
  };
}

function completedUnit(id: string): GrowthLearningUnit {
  return unit(id, {
    status: "completed",
    completedAt: CREATED,
  });
}

/* =========================================================
   Manual learning progress
========================================================= */

describe("Manual learning progress", () => {
  it("starts planned learning when progress increases", () => {
    const result = setGrowthLearningManualProgress(
      item(),
      2500,
      NOW,
    );

    expect(result).toMatchObject({
      progressBasisPoints: 2500,
      status: "in-progress",
      startedAt: NOW,
    });
  });

  it("preserves planned status at zero progress", () => {
    expect(
      setGrowthLearningManualProgress(
        item(),
        0,
        NOW,
      ),
    ).toEqual(item());
  });

  it("automatically completes learning at 100%", () => {
    const result = setGrowthLearningManualProgress(
      item(),
      10000,
      NOW,
    );

    expect(result).toMatchObject({
      status: "completed",
      progressBasisPoints: 10000,
      startedAt: NOW,
      completedAt: NOW,
    });
  });

  it("preserves the original start timestamp", () => {
    const started = setGrowthLearningManualProgress(
      item(),
      2500,
      NOW,
    );

    const completed = setGrowthLearningManualProgress(
      started,
      10000,
      LATER,
    );

    expect(completed.startedAt).toBe(NOW);
    expect(completed.completedAt).toBe(LATER);
  });

  it("preserves completion time on repeated completion", () => {
    const completed = setGrowthLearningManualProgress(
      item(),
      10000,
      NOW,
    );

    expect(
      setGrowthLearningManualProgress(
        completed,
        10000,
        LATER,
      ),
    ).toEqual(completed);
  });

  it("reopens completed learning when progress decreases", () => {
    const completed = setGrowthLearningManualProgress(
      item(),
      10000,
      NOW,
    );

    const reopened = setGrowthLearningManualProgress(
      completed,
      7500,
      LATER,
    );

    expect(reopened.status).toBe("in-progress");
    expect(reopened.startedAt).toBe(NOW);
    expect(reopened.completedAt).toBeUndefined();
  });

  it("preserves paused status during partial progress changes", () => {
    const paused = item({
      status: "paused",
      startedAt: CREATED,
      progressBasisPoints: 2000,
    });

    expect(
      setGrowthLearningManualProgress(
        paused,
        4000,
        NOW,
      ).status,
    ).toBe("paused");
  });

  it("rejects manual changes to unit-based progress", () => {
    expect(() =>
      setGrowthLearningManualProgress(
        item({ progressMode: "units" }),
        5000,
        NOW,
      ),
    ).toThrow();
  });

  it("rejects progress changes to abandoned learning", () => {
    expect(() =>
      setGrowthLearningManualProgress(
        item({ status: "abandoned" }),
        5000,
        NOW,
      ),
    ).toThrow();
  });

  it.each([-1, 10001, 0.5, NaN, Infinity])(
    "rejects invalid progress %s",
    (progress) => {
      expect(() =>
        setGrowthLearningManualProgress(
          item(),
          progress,
          NOW,
        ),
      ).toThrow();
    },
  );

  it("does not mutate the original item", () => {
    const original = Object.freeze(item());

    setGrowthLearningManualProgress(
      original,
      5000,
      NOW,
    );

    expect(original).toEqual(item());
  });
});

/* =========================================================
   Unit-derived learning progress
========================================================= */

describe("Learning unit projections", () => {
  it("counts active and completed units", () => {
    expect(
      calculateGrowthLearningUnitCounts(
        item(),
        [
          completedUnit("unit-001"),
          unit("unit-002"),
          unit("unit-003", {
            status: "in-progress",
          }),
        ],
      ),
    ).toEqual({
      totalUnits: 3,
      completedUnits: 1,
    });
  });

  it("excludes archived units", () => {
    expect(
      calculateGrowthLearningUnitCounts(
        item(),
        [
          completedUnit("unit-001"),
          unit("unit-002", {
            archivedAt: CREATED,
          }),
          {
            ...completedUnit("unit-003"),
            archivedAt: CREATED,
          },
        ],
      ),
    ).toEqual({
      totalUnits: 1,
      completedUnits: 1,
    });
  });

  it("rejects duplicate unit identities", () => {
    expect(() =>
      calculateGrowthLearningUnitCounts(
        item(),
        [
          unit("unit-001"),
          unit("unit-001"),
        ],
      ),
    ).toThrow();
  });

  it("rejects units belonging to another item", () => {
    expect(() =>
      calculateGrowthLearningUnitCounts(
        item(),
        [
          unit("unit-001", {
            learningItemId: "another-item",
          }),
        ],
      ),
    ).toThrow();
  });

  it("rejects units belonging to another user", () => {
    expect(() =>
      calculateGrowthLearningUnitCounts(
        item(),
        [
          unit("unit-001", {
            userId: "another-user",
          }),
        ],
      ),
    ).toThrow();
  });

  it("derives exact unit-based progress", () => {
    const result = projectGrowthLearningUnits(
      item({ progressMode: "units" }),
      [
        completedUnit("unit-001"),
        unit("unit-002"),
        unit("unit-003"),
      ],
      NOW,
    );

    expect(result).toMatchObject({
      totalUnits: 3,
      completedUnits: 1,
      progressBasisPoints: 3333,
      status: "in-progress",
      startedAt: NOW,
    });
  });

  it("preserves manual progress when unit counts change", () => {
    const result = projectGrowthLearningUnits(
      item({
        status: "in-progress",
        startedAt: CREATED,
        progressBasisPoints: 2500,
      }),
      [completedUnit("unit-001")],
      NOW,
    );

    expect(result).toMatchObject({
      progressBasisPoints: 2500,
      totalUnits: 1,
      completedUnits: 1,
      status: "in-progress",
    });
  });

  it("completes learning when all active units are completed", () => {
    const result = projectGrowthLearningUnits(
      item({ progressMode: "units" }),
      [
        completedUnit("unit-001"),
        completedUnit("unit-002"),
      ],
      NOW,
    );

    expect(result).toMatchObject({
      status: "completed",
      progressBasisPoints: 10000,
      completedAt: NOW,
    });
  });

  it("reopens learning when an incomplete unit is added", () => {
    const completed = projectGrowthLearningUnits(
      item({ progressMode: "units" }),
      [completedUnit("unit-001")],
      NOW,
    );

    const reopened = projectGrowthLearningUnits(
      completed,
      [
        completedUnit("unit-001"),
        unit("unit-002"),
      ],
      LATER,
    );

    expect(reopened).toMatchObject({
      status: "in-progress",
      progressBasisPoints: 5000,
      totalUnits: 2,
      completedUnits: 1,
    });

    expect(reopened.completedAt).toBeUndefined();
  });

  it("completes learning when its last incomplete unit is archived", () => {
    const result = projectGrowthLearningUnits(
      item({ progressMode: "units" }),
      [
        completedUnit("unit-001"),
        unit("unit-002", {
          archivedAt: NOW,
        }),
      ],
      NOW,
    );

    expect(result.status).toBe("completed");
    expect(result.progressBasisPoints).toBe(10000);
  });

  it("reopens learning when an incomplete unit is restored", () => {
    const completed = projectGrowthLearningUnits(
      item({ progressMode: "units" }),
      [
        completedUnit("unit-001"),
        unit("unit-002", {
          archivedAt: NOW,
        }),
      ],
      NOW,
    );

    const restored = projectGrowthLearningUnits(
      completed,
      [
        completedUnit("unit-001"),
        unit("unit-002"),
      ],
      LATER,
    );

    expect(restored.status).toBe("in-progress");
    expect(restored.progressBasisPoints).toBe(5000);
  });

  it("returns zero progress when all units are archived", () => {
    const completed = projectGrowthLearningUnits(
      item({ progressMode: "units" }),
      [completedUnit("unit-001")],
      NOW,
    );

    const result = projectGrowthLearningUnits(
      completed,
      [
        {
          ...completedUnit("unit-001"),
          archivedAt: LATER,
        },
      ],
      LATER,
    );

    expect(result).toMatchObject({
      status: "in-progress",
      totalUnits: 0,
      completedUnits: 0,
      progressBasisPoints: 0,
    });
  });

  it("accepts a consistent stored projection", () => {
    const units = [
      completedUnit("unit-001"),
      unit("unit-002"),
    ];

    const projected = projectGrowthLearningUnits(
      item({ progressMode: "units" }),
      units,
      NOW,
    );

    expect(() =>
      assertGrowthLearningUnitProjection(
        projected,
        units,
      ),
    ).not.toThrow();
  });

  it("rejects inconsistent stored unit counts", () => {
    expect(() =>
      assertGrowthLearningUnitProjection(
        item(),
        [unit("unit-001")],
      ),
    ).toThrow();
  });

  it("rejects inconsistent stored unit-based progress", () => {
    expect(() =>
      assertGrowthLearningUnitProjection(
        item({
          progressMode: "units",
          totalUnits: 2,
          completedUnits: 1,
          progressBasisPoints: 9000,
        }),
        [
          completedUnit("unit-001"),
          unit("unit-002"),
        ],
      ),
    ).toThrow();
  });
});

/* =========================================================
   Progress measurement transitions
========================================================= */

describe("Learning measurement modes", () => {
  it("recalculates progress when switching to units", () => {
    const result = setGrowthLearningProgressMode(
      item({
        totalUnits: 2,
        completedUnits: 1,
        progressBasisPoints: 8000,
        status: "in-progress",
        startedAt: CREATED,
      }),
      "units",
      [
        completedUnit("unit-001"),
        unit("unit-002"),
      ],
      NOW,
    );

    expect(result.progressMode).toBe("units");
    expect(result.progressBasisPoints).toBe(5000);
  });

  it("preserves progress when switching to manual", () => {
    const result = setGrowthLearningProgressMode(
      item({
        progressMode: "units",
        totalUnits: 2,
        completedUnits: 1,
        progressBasisPoints: 5000,
        status: "in-progress",
        startedAt: CREATED,
      }),
      "manual",
      [
        completedUnit("unit-001"),
        unit("unit-002"),
      ],
      NOW,
    );

    expect(result.progressMode).toBe("manual");
    expect(result.progressBasisPoints).toBe(5000);
  });

  it("reopens completed learning when switching to empty units", () => {
    const completed = setGrowthLearningManualProgress(
      item(),
      10000,
      NOW,
    );

    const result = setGrowthLearningProgressMode(
      completed,
      "units",
      [],
      LATER,
    );

    expect(result.status).toBe("in-progress");
    expect(result.progressBasisPoints).toBe(0);
    expect(result.completedAt).toBeUndefined();
  });

  it("preserves an unchanged measurement mode", () => {
    expect(
      setGrowthLearningProgressMode(
        item(),
        "manual",
        [],
        NOW,
      ),
    ).toEqual(item());
  });

  it("rejects mode changes to abandoned learning", () => {
    expect(() =>
      setGrowthLearningProgressMode(
        item({ status: "abandoned" }),
        "units",
        [],
        NOW,
      ),
    ).toThrow();
  });

  it("rejects mode changes against inconsistent unit counts", () => {
    expect(() =>
      setGrowthLearningProgressMode(
        item(),
        "units",
        [unit("unit-001")],
        NOW,
      ),
    ).toThrow();
  });
});

/* =========================================================
   Explicit learning lifecycle
========================================================= */

describe("Learning lifecycle transitions", () => {
  it("starts planned learning", () => {
    expect(
      setGrowthLearningStatus(
        item(),
        "in-progress",
        NOW,
      ),
    ).toMatchObject({
      status: "in-progress",
      startedAt: NOW,
    });
  });

  it("pauses and resumes without losing progress", () => {
    const started = item({
      status: "in-progress",
      startedAt: CREATED,
      progressBasisPoints: 4000,
    });

    const paused = setGrowthLearningStatus(
      started,
      "paused",
      NOW,
    );

    const resumed = setGrowthLearningStatus(
      paused,
      "in-progress",
      LATER,
    );

    expect(paused.status).toBe("paused");
    expect(resumed).toEqual(started);
  });

  it("abandons and resumes learning without losing progress", () => {
    const started = item({
      status: "in-progress",
      startedAt: CREATED,
      progressBasisPoints: 4000,
    });

    const abandoned = setGrowthLearningStatus(
      started,
      "abandoned",
      NOW,
    );

    expect(abandoned.progressBasisPoints).toBe(4000);

    expect(
      setGrowthLearningStatus(
        abandoned,
        "in-progress",
        LATER,
      ),
    ).toEqual(started);
  });

  it("allows explicit manual completion", () => {
    expect(
      setGrowthLearningStatus(
        item(),
        "completed",
        NOW,
      ),
    ).toMatchObject({
      status: "completed",
      progressBasisPoints: 10000,
      startedAt: NOW,
      completedAt: NOW,
    });
  });

  it("rejects pausing planned learning", () => {
    expect(() =>
      setGrowthLearningStatus(
        item(),
        "paused",
        NOW,
      ),
    ).toThrow();
  });

  it("rejects returning started learning to planned", () => {
    expect(() =>
      setGrowthLearningStatus(
        item({
          status: "in-progress",
          startedAt: CREATED,
        }),
        "planned",
        NOW,
      ),
    ).toThrow();
  });

  it("rejects explicit completion of incomplete unit-based learning", () => {
    expect(() =>
      setGrowthLearningStatus(
        item({ progressMode: "units" }),
        "completed",
        NOW,
      ),
    ).toThrow();
  });

  it("rejects abandoning completed learning", () => {
    const completed = setGrowthLearningStatus(
      item(),
      "completed",
      NOW,
    );

    expect(() =>
      setGrowthLearningStatus(
        completed,
        "abandoned",
        LATER,
      ),
    ).toThrow();
  });

  it("rejects reopening without reducing completion progress", () => {
    const completed = setGrowthLearningStatus(
      item(),
      "completed",
      NOW,
    );

    expect(() =>
      setGrowthLearningStatus(
        completed,
        "in-progress",
        LATER,
      ),
    ).toThrow();
  });

  it("rejects completing abandoned learning directly", () => {
    expect(() =>
      setGrowthLearningStatus(
        item({ status: "abandoned" }),
        "completed",
        NOW,
      ),
    ).toThrow();
  });

  it("preserves an unchanged lifecycle status", () => {
    expect(
      setGrowthLearningStatus(
        item(),
        "planned",
        NOW,
      ),
    ).toEqual(item());
  });
});

/* =========================================================
   Historical progress snapshots
========================================================= */

describe("Learning progress snapshots", () => {
  it("extracts only historical progress fields", () => {
    expect(
      getGrowthLearningProgressSnapshot(item()),
    ).toEqual({
      status: "planned",
      progressMode: "manual",
      progressBasisPoints: 0,
      totalUnits: 0,
      completedUnits: 0,
    });
  });

  it("returns an independent snapshot", () => {
    const original = item();

    const snapshot =
      getGrowthLearningProgressSnapshot(original);

    snapshot.progressBasisPoints = 5000;

    expect(original.progressBasisPoints).toBe(0);
  });
});
