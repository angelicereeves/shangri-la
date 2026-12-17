import type {
  GrowthLearningItem,
  GrowthLearningItemType,
} from "@/types/growth/learning";

import type {
  GrowthLearningItemStatus,
} from "@/types/growth/lifecycle";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

export const LEARNING_TYPE_LABELS = {
  course: "Course",
  book: "Book",
  tutorial: "Tutorial",
  certification: "Certification",
  workshop: "Workshop",
  "independent-study": "Independent study",
  other: "Other",
} satisfies Record<GrowthLearningItemType, string>;

export const LEARNING_STATUS_LABELS = {
  planned: "Planned",
  "in-progress": "In progress",
  paused: "Paused",
  completed: "Completed",
  abandoned: "Abandoned",
} satisfies Record<GrowthLearningItemStatus, string>;

export interface LearningCatalogFilters {
  search: string;
  archive: GrowthArchiveFilter;
  type: GrowthLearningItemType | "all";
  status: GrowthLearningItemStatus | "all";
  favoritesOnly: boolean;
}

export function formatLearningProgress(
  basisPoints: number,
): string {
  return `${basisPoints / 100}%`;
}

export function getLearningStatistics(
  items: readonly GrowthLearningItem[],
) {
  const active = items.filter(
    (item) => item.archivedAt === undefined,
  );

  const completed = active.filter(
    (item) => item.status === "completed",
  ).length;

  return {
    total: items.length,
    active: active.length,
    archived: items.length - active.length,
    planned: active.filter(
      (item) => item.status === "planned",
    ).length,
    inProgress: active.filter(
      (item) => item.status === "in-progress",
    ).length,
    paused: active.filter(
      (item) => item.status === "paused",
    ).length,
    completed,
    abandoned: active.filter(
      (item) => item.status === "abandoned",
    ).length,
    favorites: active.filter(
      (item) => item.favorite,
    ).length,
    completionRate:
      active.length === 0
        ? 0
        : Math.floor(
            (completed / active.length) * 100,
          ),
  };
}

export function filterLearningCatalog(
  items: readonly GrowthLearningItem[],
  filters: LearningCatalogFilters,
): GrowthLearningItem[] {
  const search = filters.search.trim().toLowerCase();

  return items.filter((item) => {
    const archived = item.archivedAt !== undefined;

    if (filters.archive === "active" && archived) {
      return false;
    }

    if (filters.archive === "archived" && !archived) {
      return false;
    }

    if (
      filters.type !== "all" &&
      item.type !== filters.type
    ) {
      return false;
    }

    if (
      filters.status !== "all" &&
      item.status !== filters.status
    ) {
      return false;
    }

    if (filters.favoritesOnly && !item.favorite) {
      return false;
    }

    if (!search) {
      return true;
    }

    return [
      item.title,
      item.normalizedTitle,
      item.description,
      item.provider,
      item.notes,
      LEARNING_TYPE_LABELS[item.type],
    ].some(
      (value) =>
        value?.toLowerCase().includes(search),
    );
  });
}
