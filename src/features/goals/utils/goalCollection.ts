import type { Goal } from "@/types/goals";

import {
  getGoalDisplayProgress,
} from "./goalPresentation";

export type GoalSort =
  | "custom"
  | "newest"
  | "oldest"
  | "title"
  | "priority"
  | "progress"
  | "target_date";

export interface GoalFilters {
  search: string;
  category?: string;
  status: string;
  measurement: string;
  priority: string;
  favoritesOnly: boolean;
  archive: "current" | "archived" | "all";
  sort: GoalSort;
}

export const initialGoalFilters: GoalFilters = {
  search: "",
  category: "all",
  status: "all",
  measurement: "all",
  priority: "all",
  favoritesOnly: false,
  archive: "current",
  sort: "custom",
};

const priorityRank: Record<string, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export function filterAndSortGoals(
  goals: readonly Goal[],
  filters: GoalFilters,
): Goal[] {
  const search = filters.search.trim().toLowerCase();

  const filtered = goals.filter((goal) => {
    const archived = goal.archivedAt !== undefined;

    const category = filters.category ?? "all";

    if (
      category === "none" &&
      goal.associations.categoryId !== undefined
    ) {
      return false;
    }

    if (
      category.startsWith("id:") &&
      goal.associations.categoryId !== category.slice(3)
    ) {
      return false;
    }

    if (filters.archive === "current" && archived) {
      return false;
    }

    if (filters.archive === "archived" && !archived) {
      return false;
    }

    if (
      filters.status !== "all" &&
      goal.status !== filters.status
    ) {
      return false;
    }

    if (
      filters.measurement !== "all" &&
      goal.measurement.type !== filters.measurement
    ) {
      return false;
    }

    if (filters.priority === "none" && goal.priority) {
      return false;
    }

    if (
      filters.priority !== "all" &&
      filters.priority !== "none" &&
      goal.priority !== filters.priority
    ) {
      return false;
    }

    if (filters.favoritesOnly && !goal.isFavorite) {
      return false;
    }

    if (search) {
      const searchable = [
        goal.title,
        goal.description,
        goal.motivation,
        goal.successCriteria,
        ...(goal.associations.tags ?? []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      if (!searchable.includes(search)) {
        return false;
      }
    }

    return true;
  });

  const progress = new Map(
    filters.sort === "progress"
      ? filtered.map((goal) => [
          goal.id,
          getGoalDisplayProgress(goal),
        ] as const)
      : [],
  );

  return filtered.sort((a, b) => {
    let comparison = 0;

    switch (filters.sort) {
      case "newest":
        comparison = b.createdAt.localeCompare(a.createdAt);
        break;

      case "oldest":
        comparison = a.createdAt.localeCompare(b.createdAt);
        break;

      case "title":
        comparison = a.title.localeCompare(b.title);
        break;

      case "priority":
        comparison =
          (priorityRank[b.priority ?? ""] ?? 0) -
          (priorityRank[a.priority ?? ""] ?? 0);
        break;

      case "progress":
        comparison =
          (progress.get(b.id) ?? -1) -
          (progress.get(a.id) ?? -1);
        break;

      case "target_date":
        comparison = (
          a.planning.targetDate ?? "9999-12-31"
        ).localeCompare(
          b.planning.targetDate ?? "9999-12-31",
        );
        break;

      case "custom":
        comparison =
          Number(b.isPinned) - Number(a.isPinned) ||
          a.order - b.order;
        break;
    }

    return (
      comparison ||
      a.order - b.order ||
      a.id.localeCompare(b.id)
    );
  });
}
