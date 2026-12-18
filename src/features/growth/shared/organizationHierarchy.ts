import type {
  GrowthDomain,
  GrowthCategory,
  GrowthSubcategory,
  GrowthTag,
} from "@/types/growth/organization";

export type OrganizationVisibility =
  | "active"
  | "archived"
  | "all";

export type OrganizationArchiveStatus =
  | "active"
  | "direct"
  | "inherited";

export interface OrganizationNode<T> {
  entity: T;
  archiveStatus: OrganizationArchiveStatus;
}

export interface OrganizationCategoryNode
  extends OrganizationNode<GrowthCategory> {
  subcategories: OrganizationNode<GrowthSubcategory>[];
}

export interface OrganizationDomainNode
  extends OrganizationNode<GrowthDomain> {
  categories: OrganizationCategoryNode[];
}

export interface OrganizationHierarchyInput {
  domains: readonly GrowthDomain[];
  categories: readonly GrowthCategory[];
  subcategories: readonly GrowthSubcategory[];
  tags: readonly GrowthTag[];
}

export function getOrganizationArchiveStatus(
  entity: { archivedAt?: string },
  parentArchived = false,
): OrganizationArchiveStatus {
  if (entity.archivedAt !== undefined) {
    return "direct";
  }

  return parentArchived ? "inherited" : "active";
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareNamed(
  left: { normalizedName: string; id: string },
  right: { normalizedName: string; id: string },
): number {
  return (
    compareText(left.normalizedName, right.normalizedName) ||
    compareText(left.id, right.id)
  );
}

function compareOrdered(
  left: {
    order: number;
    normalizedName: string;
    id: string;
  },
  right: {
    order: number;
    normalizedName: string;
    id: string;
  },
): number {
  return left.order - right.order || compareNamed(left, right);
}

export function matchesOrganizationVisibility(
  status: OrganizationArchiveStatus,
  visibility: OrganizationVisibility,
): boolean {
  return (
    visibility === "all" ||
    (visibility === "active"
      ? status === "active"
      : status !== "active")
  );
}

export function buildOrganizationHierarchy(
  input: OrganizationHierarchyInput,
) {
  const categoriesByDomain =
    new Map<string, GrowthCategory[]>();

  const subcategoriesByCategory =
    new Map<string, GrowthSubcategory[]>();

  const domainIds = new Set(
    input.domains.map((domain) => domain.id),
  );

  const categoryIds = new Set(
    input.categories.map((category) => category.id),
  );

  const orphanedCategories = input.categories.filter(
    (category) => !domainIds.has(category.domainId),
  );

  const orphanedSubcategories = input.subcategories.filter(
    (subcategory) => !categoryIds.has(subcategory.categoryId),
  );

  for (const category of input.categories) {
    const siblings =
      categoriesByDomain.get(category.domainId) ?? [];

    siblings.push(category);

    categoriesByDomain.set(category.domainId, siblings);
  }

  for (const subcategory of input.subcategories) {
    const siblings =
      subcategoriesByCategory.get(subcategory.categoryId) ?? [];

    siblings.push(subcategory);

    subcategoriesByCategory.set(
      subcategory.categoryId,
      siblings,
    );
  }

  const domains: OrganizationDomainNode[] = [
    ...input.domains,
  ]
    .sort(compareOrdered)
    .map((domain) => {
      const archiveStatus =
        getOrganizationArchiveStatus(domain);

      const categories: OrganizationCategoryNode[] = (
        categoriesByDomain.get(domain.id) ?? []
      )
        .sort(compareOrdered)
        .map((category) => {
          const categoryStatus =
            getOrganizationArchiveStatus(
              category,
              archiveStatus !== "active",
            );

          const subcategories = (
            subcategoriesByCategory.get(category.id) ?? []
          )
            .sort(compareOrdered)
            .map((subcategory) => ({
              entity: subcategory,
              archiveStatus:
                getOrganizationArchiveStatus(
                  subcategory,
                  categoryStatus !== "active",
                ),
            }));

          return {
            entity: category,
            archiveStatus: categoryStatus,
            subcategories,
          };
        });

      return {
        entity: domain,
        archiveStatus,
        categories,
      };
    });

  const tags = [...input.tags]
    .sort(compareNamed)
    .map((tag) => ({
      entity: tag,
      archiveStatus: getOrganizationArchiveStatus(tag),
    }));

  const nodes = domains.flatMap((domain) => [
    domain,
    ...domain.categories.flatMap((category) => [
      category,
      ...category.subcategories,
    ]),
  ]);

  const allNodes = [...nodes, ...tags];

  return {
    domains,
    tags,
    orphanedCategories,
    orphanedSubcategories,
    statistics: {
      domains: domains.length,
      categories: domains.reduce(
        (total, domain) => total + domain.categories.length,
        0,
      ),
      subcategories: domains.reduce(
        (total, domain) =>
          total +
          domain.categories.reduce(
            (count, category) =>
              count + category.subcategories.length,
            0,
          ),
        0,
      ),
      tags: tags.length,
      active: allNodes.filter(
        (node) => node.archiveStatus === "active",
      ).length,
      directlyArchived: allNodes.filter(
        (node) => node.archiveStatus === "direct",
      ).length,
      inheritedArchived: allNodes.filter(
        (node) => node.archiveStatus === "inherited",
      ).length,
    },
  };
}

export type OrganizationHierarchy =
  ReturnType<typeof buildOrganizationHierarchy>;

export function filterOrganizationHierarchy(
  hierarchy: OrganizationHierarchy,
  visibility: OrganizationVisibility,
) {
  const domains = hierarchy.domains.flatMap((domain) => {
    const categories = domain.categories.flatMap((category) => {
      const subcategories = category.subcategories.filter(
        (subcategory) =>
          matchesOrganizationVisibility(
            subcategory.archiveStatus,
            visibility,
          ),
      );

      if (
        !matchesOrganizationVisibility(
          category.archiveStatus,
          visibility,
        ) &&
        subcategories.length === 0
      ) {
        return [];
      }

      return [{ ...category, subcategories }];
    });

    if (
      !matchesOrganizationVisibility(
        domain.archiveStatus,
        visibility,
      ) &&
      categories.length === 0
    ) {
      return [];
    }

    return [{ ...domain, categories }];
  });

  return {
    domains,
    tags: hierarchy.tags.filter((tag) =>
      matchesOrganizationVisibility(
        tag.archiveStatus,
        visibility,
      ),
    ),
  };
}
