import type {
  GrowthCareerDate,
  GrowthCareerDirection,
  GrowthCareerRole,
  GrowthCareerHistory,
  GrowthCareerPlanningEntity,
} from "@/types/growth/career";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import type {
  GrowthCareerHistoryFilter,
} from "../client/careerSnapshot";

export interface CareerPlanningFilters {
  search: string;
  archive: GrowthArchiveFilter;
  favoritesOnly: boolean;
}

export interface CareerHistoryFilters {
  search: string;
  status: GrowthCareerHistoryFilter;
  currentOnly: boolean;
}

export function filterCareerPlanning<
  T extends GrowthCareerPlanningEntity,
>(
  entities: readonly T[],
  filters: CareerPlanningFilters,
): T[] {
  const search = filters.search.trim().toLowerCase();

  return entities.filter(entity => {
    const archived = entity.archivedAt !== undefined;

    if (filters.archive === "active" && archived) {
      return false;
    }

    if (filters.archive === "archived" && !archived) {
      return false;
    }

    if (filters.favoritesOnly && !entity.favorite) {
      return false;
    }

    return !search ||
      [
        entity.title,
        entity.description,
        entity.notes,
      ].some(value =>
        value?.toLowerCase().includes(search),
      );
  });
}

export function filterCareerHistory(
  records: readonly GrowthCareerHistory[],
  filters: CareerHistoryFilters,
): GrowthCareerHistory[] {
  const search = filters.search.trim().toLowerCase();

  return records.filter(record => {
    if (
      filters.status !== "all" &&
      record.status !== filters.status
    ) {
      return false;
    }

    if (filters.currentOnly && !record.isCurrent) {
      return false;
    }

    return !search ||
      [
        record.title,
        record.organizationName,
        record.location,
        record.description,
        record.responsibilities,
        record.accomplishments,
        record.notes,
      ].some(value =>
        value?.toLowerCase().includes(search),
      );
  });
}

export function getCareerStatistics(
  directions: readonly GrowthCareerDirection[],
  roles: readonly GrowthCareerRole[],
  history: readonly GrowthCareerHistory[],
) {
  const activeDirections = directions.filter(
    direction => direction.archivedAt === undefined,
  );

  const activeRoles = roles.filter(
    role => role.archivedAt === undefined,
  );

  const recordedHistory = history.filter(
    record => record.status === "recorded",
  );

  return {
    directions: activeDirections.length,
    roles: activeRoles.length,
    experiences: recordedHistory.length,
    currentExperiences: recordedHistory.filter(
      record => record.isCurrent,
    ).length,
    requiredSkills: new Set(
      activeRoles.flatMap(role =>
        role.skillRequirements.map(
          requirement => requirement.skillId,
        ),
      ),
    ).size,
  };
}

export function formatCareerDate(
  date?: GrowthCareerDate,
): string {
  if (!date) return "Unknown";

  if (date.precision === "year") {
    return date.value;
  }

  const value =
    date.precision === "month"
      ? `${date.value}-01`
      : date.value;

  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    ...(date.precision === "day"
      ? { day: "numeric" }
      : {}),
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

export function formatCareerDateRange(
  record: Pick<
    GrowthCareerHistory,
    "startDate" | "endDate" | "isCurrent"
  >,
): string {
  return [
    formatCareerDate(record.startDate),
    record.isCurrent
      ? "Present"
      : formatCareerDate(record.endDate),
  ].join(" – ");
}
