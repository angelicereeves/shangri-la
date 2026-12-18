import type {
  GrowthPersonalEntity,
  GrowthDevelopmentArea,
} from "@/types/growth/personal";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import type {
  GrowthPersonalSnapshot,
} from "../client/personalSnapshot";

export type PersonalKind =
  | "interest"
  | "development-area";

export interface PersonalFilters {
  search: string;
  archive: GrowthArchiveFilter;
  favoritesOnly: boolean;
}

export const PERSONAL_LABELS = {
  interest: {
    singular: "Interest",
    plural: "Interests",
    lowercase: "interest",
  },
  "development-area": {
    singular: "Development area",
    plural: "Development areas",
    lowercase: "development area",
  },
} as const;

export function filterPersonalEntities<
  Entity extends GrowthPersonalEntity,
>(
  entities: readonly Entity[],
  filters: PersonalFilters,
): Entity[] {
  const search = filters.search.trim().toLowerCase();

  return entities.filter((entity) => {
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

    const desiredOutcome =
      (entity as GrowthDevelopmentArea).desiredOutcome;

    return !search || [
      entity.title,
      entity.description,
      entity.motivation,
      entity.notes,
      desiredOutcome,
    ].some((value) =>
      value?.toLowerCase().includes(search),
    );
  });
}

export function getPersonalStatistics(
  snapshot: GrowthPersonalSnapshot,
) {
  const interests = snapshot.interests.filter(
    (entity) => entity.archivedAt === undefined,
  );

  const developmentAreas =
    snapshot.developmentAreas.filter(
      (entity) => entity.archivedAt === undefined,
    );

  const active = [...interests, ...developmentAreas];

  return {
    interests: interests.length,
    developmentAreas: developmentAreas.length,
    favorites: active.filter(
      (entity) => entity.favorite,
    ).length,
    archived:
      snapshot.interests.length +
      snapshot.developmentAreas.length -
      active.length,
  };
}
