import { z } from "zod";

import {
  relationshipIdentifierSchema,
} from "./connections";

import {
  relationshipResourceModuleSchema,
  resourceTypeSchema,
  resourceDefinitionSchema,
  resourceDiscoveryPageSchema,
} from "./resources";

export const listResourceDefinitionsSchema =
  z.object({
    module: relationshipResourceModuleSchema.optional(),
  }).strict();

export const listOwnedResourcesSchema =
  z.object({
    module: relationshipResourceModuleSchema,

    resourceType: resourceTypeSchema,

    categoryId:
      relationshipIdentifierSchema.optional(),

    afterId:
      relationshipIdentifierSchema.optional(),

    limit:
      z.number().int().min(1).max(100).default(25),
  }).strict();

export const resourceDefinitionsResultSchema =
  z.array(resourceDefinitionSchema);

export const ownedResourcesResultSchema =
  resourceDiscoveryPageSchema;

export type ListResourceDefinitionsInput =
  z.input<typeof listResourceDefinitionsSchema>;

export type ListOwnedResourcesInput =
  z.input<typeof listOwnedResourcesSchema>;
