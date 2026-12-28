import { z } from "zod";

import {
  relationshipIdentifierSchema,
} from "./connections";

import {
  relationshipResourceReferenceSchema,
  resourceCapabilityIdSchema,
  relationshipResourceModuleSchema,
  resourceTypeSchema,
} from "./resources";

export const getSharedResourceSchema =
  z.object({
    grantId: relationshipIdentifierSchema,
  }).strict();

export const sharedResourceAccessRequestSchema =
  z.object({
    grantId: relationshipIdentifierSchema,

    resource:
      relationshipResourceReferenceSchema,

    requiredCapability:
      resourceCapabilityIdSchema.optional(),
  }).strict();

export const listSharedResourcesSchema =
  z.object({
    connectionId:
      relationshipIdentifierSchema.optional(),

    module:
      relationshipResourceModuleSchema.optional(),

    resourceType:
      resourceTypeSchema.optional(),

    limit:
      z.number().int().min(1).max(50)
        .default(25),

    afterId:
      relationshipIdentifierSchema.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.resourceType !== undefined &&
      value.module === undefined
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Resource type filtering requires a module.",
      });
    }
  });
