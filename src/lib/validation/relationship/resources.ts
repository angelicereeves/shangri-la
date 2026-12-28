import { z } from "zod";

import {
  RELATIONSHIP_RESOURCE_MODULES,
  RESOURCE_SHARING_MODES,
} from "@/types/relationship/resources";

import {
  relationshipIdentifierSchema,
} from "./connections";

export const relationshipResourceModuleSchema =
  z.enum(RELATIONSHIP_RESOURCE_MODULES);

export const resourceSharingModeSchema =
  z.enum(RESOURCE_SHARING_MODES);

export const resourceTypeSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z][a-z0-9-]*$/);

export const resourceCapabilityIdSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/);

export const relationshipResourceReferenceSchema =
  z.object({
    module: relationshipResourceModuleSchema,
    resourceType: resourceTypeSchema,
    resourceId: relationshipIdentifierSchema,
    ownerUserId: relationshipIdentifierSchema,
  }).strict();

export const resourceCapabilitySchema =
  z.object({
    id: resourceCapabilityIdSchema,
    label: z.string().trim().min(1).max(100),
    description: z.string().trim().min(1).max(500),
  }).strict();

export const resourceDefinitionSchema =
  z.object({
    module: relationshipResourceModuleSchema,
    resourceType: resourceTypeSchema,

    singularLabel:
      z.string().trim().min(1).max(100),

    pluralLabel:
      z.string().trim().min(1).max(100),

    supportedModes:
      z.array(resourceSharingModeSchema)
        .min(1)
        .max(3),

    collaborativeCapabilities:
      z.array(resourceCapabilitySchema)
        .max(50),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      new Set(value.supportedModes).size !==
      value.supportedModes.length
    ) {
      context.addIssue({
        code: "custom",
        message: "Duplicate sharing modes.",
      });
    }

    const capabilityIds =
      value.collaborativeCapabilities.map(
        (capability) => capability.id,
      );

    if (
      new Set(capabilityIds).size !==
      capabilityIds.length
    ) {
      context.addIssue({
        code: "custom",
        message: "Duplicate collaborative capabilities.",
      });
    }

    const collaborative =
      value.supportedModes.includes(
        "collaborative",
      );

    if (
      collaborative !==
      (capabilityIds.length > 0)
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Collaborative mode requires explicit capabilities.",
      });
    }

    if (
      collaborative &&
      !value.supportedModes.includes("shared")
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Collaborative resources must support shared access.",
      });
    }
  });

export const relationshipResourceSummarySchema =
  z.object({
    reference:
      relationshipResourceReferenceSchema,

    title:
      z.string().trim().min(1).max(500),

    description:
      z.string().max(10000).nullable(),

    categoryId:
      relationshipIdentifierSchema.nullable(),

    categoryLabel:
      z.string().max(500).nullable(),

    archived: z.boolean(),

    updatedAt:
      z.string().datetime().nullable(),
  }).strict();

export const resourceDiscoveryRequestSchema =
  z.object({
    ownerUserId:
      relationshipIdentifierSchema,

    categoryId:
      relationshipIdentifierSchema.optional(),

    afterId:
      relationshipIdentifierSchema.optional(),

    limit:
      z.number().int().min(1).max(100),
  }).strict();

export const resourceDiscoveryPageSchema =
  z.object({
    items:
      z.array(
        relationshipResourceSummarySchema,
      ).max(100),

    nextCursor:
      relationshipIdentifierSchema.nullable(),
  }).strict();
