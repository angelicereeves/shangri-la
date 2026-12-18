import { describe, expect, it } from "vitest";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import {
  filterGrowthPaths,
  getPathStatistics,
  getPathProgressPercent,
  getIncompletePathDependencies,
  wouldCreatePathDependencyCycle,
} from "./pathPresentation";

function path(
  overrides: Partial<GrowthPath> = {},
): GrowthPath {
  return {
    id: "path-1",
    title: "Learn guitar",
    description: "Music development",
    status: "active",
    favorite: false,
    totalSteps: 4,
    completedSteps: 2,
    progressBasisPoints: 5000,
    ...overrides,
  } as GrowthPath;
}

function step(
  id: string,
  dependencyIds: string[] = [],
  overrides: Partial<GrowthPathStep> = {},
): GrowthPathStep {
  return {
    id,
    pathId: "path-1",
    title: id,
    status: "not-started",
    dependencyIds,
    ...overrides,
  } as GrowthPathStep;
}

describe("path presentation", () => {
  it("converts basis points to percentages", () => {
    expect(getPathProgressPercent(path())).toBe(50);
  });

  it("handles empty statistics", () => {
    expect(getPathStatistics([])).toEqual({
      activePaths: 0,
      completedPaths: 0,
      totalSteps: 0,
      completedSteps: 0,
      progressPercent: 0,
    });
  });

  it("calculates weighted progress", () => {
    const result = getPathStatistics([
      path(),
      path({
        id: "path-2",
        totalSteps: 6,
        completedSteps: 6,
        progressBasisPoints: 10000,
        status: "completed",
      }),
    ]);

    expect(result.activePaths).toBe(1);
    expect(result.completedPaths).toBe(1);
    expect(result.progressPercent).toBe(80);
  });

  it("excludes archived paths from statistics", () => {
    expect(
      getPathStatistics([
        path(),
        path({
          archivedAt: "2026-12-18T10:00:00.000Z",
        }),
      ]).totalSteps,
    ).toBe(4);
  });

  it("combines search, status and favorite filters", () => {
    const favorite = path({ favorite: true });

    expect(
      filterGrowthPaths(
        [favorite, path({ id: "path-2" })],
        {
          search: "GUITAR",
          archive: "active",
          status: "active",
          favoritesOnly: true,
        },
      ),
    ).toEqual([favorite]);
  });

  it("identifies incomplete dependencies", () => {
    const first = step("first", [], {
      status: "completed",
    });

    const second = step("second");
    const third = step("third", [
      "first",
      "second",
      "missing",
    ]);

    expect(
      getIncompletePathDependencies(
        third,
        [first, second, third],
      ),
    ).toEqual(["second", "missing"]);
  });

  it("detects self dependencies", () => {
    expect(
      wouldCreatePathDependencyCycle("a", "a", []),
    ).toBe(true);
  });

  it("detects indirect dependency cycles", () => {
    const steps = [
      step("a"),
      step("b", ["a"]),
      step("c", ["b"]),
    ];

    expect(
      wouldCreatePathDependencyCycle("a", "c", steps),
    ).toBe(true);

    expect(
      wouldCreatePathDependencyCycle("c", "a", steps),
    ).toBe(false);
  });
});
