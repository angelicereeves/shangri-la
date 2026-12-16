import type { z } from "zod";

import type {
  GrowthDomain,
  GrowthCategory,
  GrowthSubcategory,
  GrowthTag,
} from "@/types/growth/organization";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import type {
  GrowthArchiveState,
} from "@/types/growth/lifecycle";

import {
  growthDomainSchema,
  growthCategoryRecordSchema,
  growthTagSchema,
} from "@/lib/validation/growth/organizationDocuments";

import {
  assertGrowthStoredEntityIntegrity,
} from "@/features/growth/persistence/entityIntegrity";

import {
  getGrowthArchiveState,
} from "@/features/growth/shared/archiveState";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

export interface GrowthOrganizationReadDocument {
  readonly id: string;
  readonly data: unknown;
}

export interface GrowthOrganizationReadDocuments {
  readonly domains:
    readonly GrowthOrganizationReadDocument[];

  readonly categories:
    readonly GrowthOrganizationReadDocument[];

  readonly tags:
    readonly GrowthOrganizationReadDocument[];
}

export interface GrowthOrganizationReadRecord<Entity> {
  readonly entity: Readonly<Entity>;

  readonly ownState: GrowthArchiveState;

  readonly effectiveState: GrowthArchiveState;
}

export interface GrowthOrganizationSnapshot {
  readonly domains:
    readonly GrowthOrganizationReadRecord<GrowthDomain>[];

  readonly categories:
    readonly GrowthOrganizationReadRecord<GrowthCategory>[];

  readonly subcategories:
    readonly GrowthOrganizationReadRecord<GrowthSubcategory>[];

  readonly tags:
    readonly GrowthOrganizationReadRecord<GrowthTag>[];
}

function integrityError(message: string): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

function parseDocument<Schema extends z.ZodType>(
  schema: Schema,
  document: GrowthOrganizationReadDocument,
  userId: string,
): z.output<Schema> {
  const parsed = schema.safeParse(document.data);

  if (!parsed.success) {
    return integrityError(
      "Invalid stored Growth organization document.",
    );
  }

  assertGrowthStoredEntityIntegrity(
    parsed.data,
    {
      documentId: document.id,
      userId,
    },
  );

  return parsed.data;
}

function compareText(
  first: string,
  second: string,
): number {
  return first < second
    ? -1
    : first > second
      ? 1
      : 0;
}

function compareNames(
  first: {
    normalizedName: string;
    id: string;
  },
  second: {
    normalizedName: string;
    id: string;
  },
): number {
  return (
    compareText(
      first.normalizedName,
      second.normalizedName,
    ) ||
    compareText(first.id, second.id)
  );
}

function compareOrderedEntities(
  first: {
    order: number;
    normalizedName: string;
    id: string;
  },
  second: {
    order: number;
    normalizedName: string;
    id: string;
  },
): number {
  return (
    first.order - second.order ||
    compareNames(first, second)
  );
}

function indexEntities<Entity extends { id: string }>(
  entities: readonly Entity[],
): Map<string, Entity> {
  const index = new Map<string, Entity>();

  for (const entity of entities) {
    if (index.has(entity.id)) {
      return integrityError(
        "Duplicate Growth organization identifier.",
      );
    }

    index.set(entity.id, entity);
  }

  return index;
}

function createRecord<
  Entity extends { archivedAt?: string },
>(
  entity: Entity,
  ancestorsAvailable = true,
): GrowthOrganizationReadRecord<Entity> {
  const ownState = getGrowthArchiveState(entity);

  return {
    entity,
    ownState,
    effectiveState:
      ownState === "active" &&
      ancestorsAvailable
        ? "active"
        : "archived",
  };
}

function matchesArchiveFilter<Entity>(
  record: GrowthOrganizationReadRecord<Entity>,
  archive: GrowthArchiveFilter,
): boolean {
  return (
    archive === "all" ||
    record.effectiveState === archive
  );
}

/**
 * Validates complete organization collections before
 * resolving hierarchy relationships or applying filters.
 */
export function buildGrowthOrganizationSnapshot(
  userId: string,
  documents: GrowthOrganizationReadDocuments,
  archive: GrowthArchiveFilter = "all",
): GrowthOrganizationSnapshot {
  if (
    archive !== "all" &&
    archive !== "active" &&
    archive !== "archived"
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth archive filter.",
    );
  }

  const domains: GrowthDomain[] =
    documents.domains.map((document) =>
      parseDocument(
        growthDomainSchema,
        document,
        userId,
      ),
    );

  const categoryRecords =
    documents.categories.map((document) =>
      parseDocument(
        growthCategoryRecordSchema,
        document,
        userId,
      ),
    );

  const categories: GrowthCategory[] =
    categoryRecords.filter(
      (entity) => entity.kind === "category",
    );

  const subcategories: GrowthSubcategory[] =
    categoryRecords.filter(
      (entity) => entity.kind === "subcategory",
    );

  const tags: GrowthTag[] =
    documents.tags.map((document) =>
      parseDocument(
        growthTagSchema,
        document,
        userId,
      ),
    );

  indexEntities(categoryRecords);
  indexEntities(tags);

  const domainsById = indexEntities(domains);
  const categoriesById = indexEntities(categories);

  const domainRecords = domains
    .sort(compareOrderedEntities)
    .map((domain) => createRecord(domain));

  const resolvedCategories = categories
    .sort(compareOrderedEntities)
    .map((category) => {
      const domain = domainsById.get(
        category.domainId,
      );

      if (!domain) {
        return integrityError(
          "Growth category parent domain is missing.",
        );
      }

      return createRecord(
        category,
        getGrowthArchiveState(domain) === "active",
      );
    });

  const resolvedSubcategories = subcategories
    .sort(compareOrderedEntities)
    .map((subcategory) => {
      const category = categoriesById.get(
        subcategory.categoryId,
      );

      if (!category) {
        return integrityError(
          "Growth subcategory parent category is missing.",
        );
      }

      const domain = domainsById.get(
        category.domainId,
      );

      if (!domain) {
        return integrityError(
          "Growth subcategory ancestor domain is missing.",
        );
      }

      return createRecord(
        subcategory,
        getGrowthArchiveState(domain) === "active" &&
        getGrowthArchiveState(category) === "active",
      );
    });

  const tagRecords = tags
    .sort(compareNames)
    .map((tag) => createRecord(tag));

  return {
    domains: domainRecords.filter(
      (record) => matchesArchiveFilter(record, archive),
    ),

    categories: resolvedCategories.filter(
      (record) => matchesArchiveFilter(record, archive),
    ),

    subcategories: resolvedSubcategories.filter(
      (record) => matchesArchiveFilter(record, archive),
    ),

    tags: tagRecords.filter(
      (record) => matchesArchiveFilter(record, archive),
    ),
  };
}
