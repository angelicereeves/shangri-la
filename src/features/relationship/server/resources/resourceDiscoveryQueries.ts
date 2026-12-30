import "server-only";

import {
  listResourceDefinitionsSchema,
  listOwnedResourcesSchema,
} from "@/lib/validation/relationship/resourceDiscovery";

import type {
  ResourceDefinition,
} from "@/types/relationship/resources";

import type {
  ResourceDiscoveryPage,
} from "./resourceAdapter";

import {
  resolveRelationshipAccount,
} from "../identity/accountResolution";

import {
  createProductionRelationshipRegistries,
} from "./productionRegistry";

export async function listResourceDefinitions(
  actorUserId: string,
  input: unknown,
): Promise<readonly ResourceDefinition[]> {
  const request =
    listResourceDefinitionsSchema.parse(input);

  await resolveRelationshipAccount(actorUserId);

  const { resources } =
    createProductionRelationshipRegistries();

  return resources.registry.listDefinitions(
    request.module,
  );
}

export async function listOwnedResources(
  actorUserId: string,
  input: unknown,
): Promise<ResourceDiscoveryPage> {
  const request =
    listOwnedResourcesSchema.parse(input);

  await resolveRelationshipAccount(actorUserId);

  const { resources } =
    createProductionRelationshipRegistries();

  return resources.discoverOwnedResources(
    request.module,
    request.resourceType,
    {
      ownerUserId: actorUserId,

      limit: request.limit,

      ...(request.categoryId !== undefined
        ? { categoryId: request.categoryId }
        : {}),

      ...(request.afterId !== undefined
        ? { afterId: request.afterId }
        : {}),
    },
  );
}
