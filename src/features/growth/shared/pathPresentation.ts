import type {
  GrowthPath,
  GrowthPathStep,
  GrowthPathProgress,
} from "@/types/growth/paths";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

export interface PathFilters {
  search: string;
  archive: GrowthArchiveFilter;
  status: "all" | GrowthPath["status"];
  favoritesOnly: boolean;
}

export interface PathStatistics {
  activePaths: number;
  completedPaths: number;
  totalSteps: number;
  completedSteps: number;
  progressPercent: number;
}

export function getPathProgressPercent(
  progress: GrowthPathProgress,
): number {
  return progress.progressBasisPoints / 100;
}

export function getPathStatistics(
  paths: readonly GrowthPath[],
): PathStatistics {
  const current = paths.filter(
    (path) => path.archivedAt === undefined,
  );

  const totalSteps = current.reduce(
    (total, path) => total + path.totalSteps,
    0,
  );

  const completedSteps = current.reduce(
    (total, path) => total + path.completedSteps,
    0,
  );

  return {
    activePaths: current.filter(
      (path) => path.status === "active",
    ).length,

    completedPaths: current.filter(
      (path) => path.status === "completed",
    ).length,

    totalSteps,
    completedSteps,

    progressPercent:
      totalSteps === 0
        ? 0
        : (completedSteps / totalSteps) * 100,
  };
}

export function filterGrowthPaths(
  paths: readonly GrowthPath[],
  filters: PathFilters,
): GrowthPath[] {
  const search = filters.search.trim().toLowerCase();

  return paths.filter((path) => {
    if (
      filters.archive === "active" &&
      path.archivedAt !== undefined
    ) {
      return false;
    }

    if (
      filters.archive === "archived" &&
      path.archivedAt === undefined
    ) {
      return false;
    }

    if (
      filters.status !== "all" &&
      path.status !== filters.status
    ) {
      return false;
    }

    if (filters.favoritesOnly && !path.favorite) {
      return false;
    }

    return (
      !search ||
      [path.title, path.description, path.notes].some(
        (value) => value?.toLowerCase().includes(search),
      )
    );
  });
}

export function getIncompletePathDependencies(
  step: GrowthPathStep,
  steps: readonly GrowthPathStep[],
): string[] {
  const byId = new Map(
    steps.map((candidate) => [candidate.id, candidate]),
  );

  return step.dependencyIds.filter((id) => {
    const dependency = byId.get(id);

    return (
      !dependency ||
      dependency.archivedAt !== undefined ||
      dependency.status !== "completed"
    );
  });
}

export function wouldCreatePathDependencyCycle(
  stepId: string,
  dependencyId: string,
  steps: readonly GrowthPathStep[],
): boolean {
  const byId = new Map(
    steps.map((step) => [step.id, step]),
  );

  const visited = new Set<string>();
  const pending = [dependencyId];

  while (pending.length > 0) {
    const current = pending.pop()!;

    if (current === stepId) {
      return true;
    }

    if (visited.has(current)) {
      continue;
    }

    visited.add(current);

    pending.push(
      ...(byId.get(current)?.dependencyIds ?? []),
    );
  }

  return false;
}
