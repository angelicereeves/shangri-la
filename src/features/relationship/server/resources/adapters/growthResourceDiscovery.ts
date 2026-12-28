import "server-only";

import type { z } from "zod";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  GrowthEntity,
  GrowthArchivableFields,
} from "@/types/growth/common";

import type {
  ResourceDefinition,
  RelationshipResourceReference,
  RelationshipResourceSummary,
} from "@/types/relationship/resources";

import type {
  ResourceDiscoveryRequest,
  ResourceDiscoveryPage,
} from "../resourceAdapter";

import {
  resourceDiscoveryRequestSchema,
} from "@/lib/validation/relationship/resources";

import {
  growthEntityIdSchema,
  growthUserIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  validateAdapterSummary,
  validateAdapterDiscoveryPage,
} from "../adapterIntegrity";

import {
  discoverUncategorizedResources,
  resourceIntegrityFailure,
} from "./adapterUtilities";

import {
  assertGrowthAdapterReference,
  resolveGrowthShareableCollection,
  growthResourceCollection,
  readGrowthResourceSnapshot,
  readGrowthResourceEntity,
  type GrowthShareableResourceType,
} from "./growthAdapterUtilities";

export interface GrowthDiscoverableResource
  extends GrowthEntity, GrowthArchivableFields {
  title: string;
  description?: string;
  updatedAt: string;
}

export function summarizeGrowthResource(
  definition: ResourceDefinition,
  resource: GrowthDiscoverableResource,
): RelationshipResourceSummary {
  const reference: RelationshipResourceReference = {
    module: "growth",
    resourceType: definition.resourceType,
    ownerUserId: resource.userId,
    resourceId: resource.id,
  };

  assertGrowthAdapterReference(
    definition,
    reference,
  );

  return validateAdapterSummary(reference, {
    reference,

    title: resource.title,
    description: resource.description ?? null,

    categoryId: null,
    categoryLabel: null,

    archived: resource.archivedAt !== undefined,

    updatedAt: resource.updatedAt,
  });
}

export async function discoverGrowthResources<
  Schema extends z.ZodType<GrowthDiscoverableResource>,
>(
  definition: ResourceDefinition,
  request: ResourceDiscoveryRequest,
  schema: Schema,
): Promise<ResourceDiscoveryPage> {
  const validated =
    resourceDiscoveryRequestSchema.parse(request);

  if (
    definition.module !== "growth" ||
    !growthUserIdSchema.safeParse(
      validated.ownerUserId,
    ).success ||
    (
      validated.afterId !== undefined &&
      !growthEntityIdSchema.safeParse(
        validated.afterId,
      ).success
    )
  ) {
    return resourceIntegrityFailure();
  }

  resolveGrowthShareableCollection(
    definition.resourceType,
  );

  if (validated.categoryId !== undefined) {
    return {
      items: [],
      nextCursor: null,
    };
  }

  const collection = growthResourceCollection(
    validated.ownerUserId,
    definition.resourceType as GrowthShareableResourceType,
  );

  const page = await discoverUncategorizedResources(
    collection,
    validated,
    (snapshot) => {
      const resource = readGrowthResourceSnapshot(
        snapshot,
        validated.ownerUserId,
        schema,
      );

      if (resource === null) {
        return resourceIntegrityFailure();
      }

      return summarizeGrowthResource(
        definition,
        resource,
      );
    },
  );

  return validateAdapterDiscoveryPage(
    definition,
    validated,
    page,
  );
}

export async function readGrowthOwnedSummary<
  Schema extends z.ZodType<GrowthDiscoverableResource>,
>(
  transaction: Transaction,
  definition: ResourceDefinition,
  reference: RelationshipResourceReference,
  schema: Schema,
): Promise<RelationshipResourceSummary | null> {
  const resource = await readGrowthResourceEntity(
    transaction,
    definition,
    reference,
    schema,
  );

  if (resource === null) {
    return null;
  }

  return validateAdapterSummary(
    reference,
    summarizeGrowthResource(
      definition,
      resource,
    ),
  );
}
