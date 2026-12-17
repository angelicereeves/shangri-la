import type {
  filterOrganizationHierarchy,
} from "./organizationHierarchy";

type VisibleOrganization =
  ReturnType<typeof filterOrganizationHierarchy>;

interface SearchableEntity {
  name: string;
  description?: string;
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .toLowerCase();
}

function matches(
  entity: SearchableEntity,
  terms: readonly string[],
): boolean {
  const searchable = normalizeSearch(
    `${entity.name} ${entity.description ?? ""}`,
  );

  return terms.every(
    (term) => searchable.includes(term),
  );
}

export function searchOrganizationHierarchy(
  hierarchy: VisibleOrganization,
  search: string,
): VisibleOrganization {
  const normalized = normalizeSearch(search);

  if (!normalized) {
    return hierarchy;
  }

  const terms = normalized.split(/\s+/);

  const domains = hierarchy.domains.flatMap(
    (domain) => {
      if (matches(domain.entity, terms)) {
        return [domain];
      }

      const categories = domain.categories.flatMap(
        (category) => {
          if (matches(category.entity, terms)) {
            return [category];
          }

          const subcategories =
            category.subcategories.filter(
              (subcategory) =>
                matches(subcategory.entity, terms),
            );

          return subcategories.length > 0
            ? [
                {
                  ...category,
                  subcategories,
                },
              ]
            : [];
        },
      );

      return categories.length > 0
        ? [
            {
              ...domain,
              categories,
            },
          ]
        : [];
    },
  );

  const tags = hierarchy.tags.filter(
    (tag) => matches(tag.entity, terms),
  );

  return {
    domains,
    tags,
  };
}

export function countVisibleOrganizationEntities(
  hierarchy: VisibleOrganization,
): number {
  return (
    hierarchy.domains.length +
    hierarchy.domains.reduce(
      (total, domain) =>
        total +
        domain.categories.length +
        domain.categories.reduce(
          (subtotal, category) =>
            subtotal + category.subcategories.length,
          0,
        ),
      0,
    ) +
    hierarchy.tags.length
  );
}
