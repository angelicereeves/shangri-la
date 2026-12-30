import "server-only";

import type { z } from "zod";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  ResourceDefinition,
} from "@/types/relationship/resources";

import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

import type {
  RelationshipResourceAdapter,
} from "../resourceAdapter";

import {
  validateAdapterSummary,
} from "../adapterIntegrity";

import {
  validateSharedResourceContent,
} from "../sharedContentIntegrity";

import {
  resourceIntegrityFailure,
} from "./adapterUtilities";

import {
  resolveGrowthShareableCollection,
  readGrowthResourceEntity,
} from "./growthAdapterUtilities";

import {
  summarizeGrowthResource,
  discoverGrowthResources,
  readGrowthOwnedSummary,
  type GrowthDiscoverableResource,
} from "./growthResourceDiscovery";

interface GrowthAdapterConfiguration<
  Schema extends z.ZodType<GrowthDiscoverableResource>,
> {
  readonly definition: ResourceDefinition;

  readonly schema: Schema;

  readonly project: (
    resource: z.output<Schema>,
    transaction: Transaction,
  ) =>
    | Record<string, SharedResourceValue>
    | Promise<Record<string, SharedResourceValue>>;
}

export function createGrowthResourceAdapter<
  Schema extends z.ZodType<GrowthDiscoverableResource>,
>(
  configuration: GrowthAdapterConfiguration<Schema>,
): RelationshipResourceAdapter {
  const {
    definition,
    schema,
    project,
  } = configuration;

  if (definition.module !== "growth") {
    return resourceIntegrityFailure();
  }

  resolveGrowthShareableCollection(
    definition.resourceType,
  );

  return {
    definition,

    async discoverOwnedResources(request) {
      return discoverGrowthResources(
        definition,
        request,
        schema,
      );
    },

    async readOwnedSummary(transaction, reference) {
      return readGrowthOwnedSummary(
        transaction,
        definition,
        reference,
        schema,
      );
    },

    async readSharedContent(transaction, reference) {
      const resource = await readGrowthResourceEntity(
        transaction,
        definition,
        reference,
        schema,
      );

      if (resource === null) {
        return null;
      }

      const summary = validateAdapterSummary(
        reference,
        summarizeGrowthResource(
          definition,
          resource,
        ),
      );

      if (summary.archived) {
        return null;
      }

      const content = await project(
        resource,
        transaction,
      );

      return {
        summary,
        content: validateSharedResourceContent(
          content,
        ),
      };
    },
  };
}
