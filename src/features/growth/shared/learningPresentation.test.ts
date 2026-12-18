import { describe, expect, it } from "vitest";

import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import {
  filterLearningCatalog,
  formatLearningProgress,
  getLearningStatistics,
  type LearningCatalogFilters,
} from "./learningPresentation";

const timestamp = "2026-12-17T12:00:00.000Z";

function item(
  id: string,
  changes: Partial<GrowthLearningItem> = {},
): GrowthLearningItem {
  return {
    id,
    userId: "user-1",
    schemaVersion: 1,
    version: 1,
    createdAt: timestamp,
    updatedAt: timestamp,
    title: id,
    normalizedTitle: id.toLowerCase(),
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

const defaults: LearningCatalogFilters = {
  search: "",
  archive: "all",
  type: "all",
  status: "all",
  favoritesOnly: false,
};

describe("Learning progress presentation", () => {
  it.each([
    [0, "0%"],
    [1, "0.01%"],
    [100, "1%"],
    [3333, "33.33%"],
    [5000, "50%"],
    [9999, "99.99%"],
    [10000, "100%"],
  ])("formats %i basis points", (value, expected) => {
    expect(formatLearningProgress(value)).toBe(expected);
  });
});

describe("Learning statistics", () => {
  it("handles an empty library", () => {
    expect(getLearningStatistics([])).toEqual({
      total: 0,
      active: 0,
      archived: 0,
      planned: 0,
      inProgress: 0,
      paused: 0,
      completed: 0,
      abandoned: 0,
      favorites: 0,
      completionRate: 0,
    });
  });

  it("excludes archived items from active statistics", () => {
    const statistics = getLearningStatistics([
      item("planned"),
      item("learning", {
        status: "in-progress",
        startedAt: timestamp,
        favorite: true,
      }),
      item("complete", {
        status: "completed",
        progressBasisPoints: 10000,
        startedAt: timestamp,
        completedAt: timestamp,
      }),
      item("archived", {
        archivedAt: timestamp,
        favorite: true,
      }),
    ]);

    expect(statistics.total).toBe(4);
    expect(statistics.active).toBe(3);
    expect(statistics.archived).toBe(1);
    expect(statistics.planned).toBe(1);
    expect(statistics.inProgress).toBe(1);
    expect(statistics.completed).toBe(1);
    expect(statistics.favorites).toBe(1);
    expect(statistics.completionRate).toBe(33);
  });
});

describe("Learning catalog filters", () => {
  const items = [
    item("React course", {
      provider: "Coding Temple",
      favorite: true,
    }),
    item("Atomic Habits", {
      type: "book",
      description: "Personal development",
      status: "in-progress",
      startedAt: timestamp,
    }),
    item("Old tutorial", {
      type: "tutorial",
      archivedAt: timestamp,
    }),
  ];

  it("preserves input ordering", () => {
    expect(
      filterLearningCatalog(items, defaults),
    ).toEqual(items);
  });

  it("filters active items", () => {
    expect(
      filterLearningCatalog(items, {
        ...defaults,
        archive: "active",
      }),
    ).toEqual(items.slice(0, 2));
  });

  it("filters archived items", () => {
    expect(
      filterLearningCatalog(items, {
        ...defaults,
        archive: "archived",
      }),
    ).toEqual([items[2]]);
  });

  it("filters by type", () => {
    expect(
      filterLearningCatalog(items, {
        ...defaults,
        type: "book",
      }),
    ).toEqual([items[1]]);
  });

  it("filters by status", () => {
    expect(
      filterLearningCatalog(items, {
        ...defaults,
        status: "in-progress",
      }),
    ).toEqual([items[1]]);
  });

  it("filters favorites", () => {
    expect(
      filterLearningCatalog(items, {
        ...defaults,
        favoritesOnly: true,
      }),
    ).toEqual([items[0]]);
  });

  it("searches titles case-insensitively", () => {
    expect(
      filterLearningCatalog(items, {
        ...defaults,
        search: " REACT ",
      }),
    ).toEqual([items[0]]);
  });

  it("searches providers", () => {
    expect(
      filterLearningCatalog(items, {
        ...defaults,
        search: "coding temple",
      }),
    ).toEqual([items[0]]);
  });

  it("searches descriptions", () => {
    expect(
      filterLearningCatalog(items, {
        ...defaults,
        search: "personal development",
      }),
    ).toEqual([items[1]]);
  });

  it("combines filters", () => {
    expect(
      filterLearningCatalog(items, {
        ...defaults,
        type: "book",
        favoritesOnly: true,
      }),
    ).toEqual([]);
  });

  it("does not mutate the source collection", () => {
    const original = [...items];

    filterLearningCatalog(items, {
      ...defaults,
      archive: "active",
    });

    expect(items).toEqual(original);
  });
});
