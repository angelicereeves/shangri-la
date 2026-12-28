import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

export interface GrowthPresentationResource {
  readonly title: string;
  readonly description?: string | null;
  readonly version: number;
}

export function projectGrowthPresentation(
  resource: GrowthPresentationResource,
): Record<string, SharedResourceValue> {
  return {
    title: resource.title,
    description: resource.description ?? null,
    version: resource.version,
  };
}

export interface GrowthOrderedChild {
  readonly id: string;
  readonly title: string;
  readonly description?: string | null;
  readonly status: string;
  readonly order: number;
  readonly version: number;
  readonly completedAt?: string | null;
  readonly archivedAt?: string | null;
}

export const GROWTH_SHARED_CHILD_LIMIT = 100;

export function projectGrowthChild(
  child: GrowthOrderedChild,
): Record<string, SharedResourceValue> {
  return {
    id: child.id,
    title: child.title,
    description: child.description ?? null,
    status: child.status,
    order: child.order,
    version: child.version,
    completedAt: child.completedAt ?? null,
  };
}

export function projectGrowthChildren<
  T extends GrowthOrderedChild,
>(
  children: readonly T[],
  project: (child: T) => SharedResourceValue =
    projectGrowthChild,
): Record<string, SharedResourceValue> {
  const visible = children
    .filter((child) => !child.archivedAt)
    .sort(
      (first, second) =>
        first.order - second.order ||
        first.id.localeCompare(second.id),
    );

  return {
    items: visible
      .slice(0, GROWTH_SHARED_CHILD_LIMIT)
      .map(project),
    hasMore: visible.length > GROWTH_SHARED_CHILD_LIMIT,
    limit: GROWTH_SHARED_CHILD_LIMIT,
  };
}
