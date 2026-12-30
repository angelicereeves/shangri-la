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

export const resourceDefinitionsResultSchema = z
  .array(resourceDefinitionSchema)
  .superRefine((definitions, context) => {
    const keys = new Set<string>();

    definitions.forEach((definition, index) => {
      const key =
        `${definition.module}:${definition.resourceType}`;

      if (keys.has(key)) {
        context.addIssue({
          code: "custom",
          path: [index],
          message: "Duplicate resource definition.",
        });
      }

      keys.add(key);
    });
  });

export const ownedResourcesResultSchema =
  resourceDiscoveryPageSchema.superRefine(
    (page, context) => {
      const identifiers = new Set<string>();
      const firstReference =
        page.items[0]?.reference;

      page.items.forEach((item, index) => {
        const reference = item.reference;

        if (identifiers.has(reference.resourceId)) {
          context.addIssue({
            code: "custom",
            path: [
              "items",
              index,
              "reference",
              "resourceId",
            ],
            message: "Duplicate discovered resource.",
          });
        }

        identifiers.add(reference.resourceId);

        if (
          firstReference &&
          (
            reference.module !== firstReference.module ||
            reference.resourceType !==
              firstReference.resourceType ||
            reference.ownerUserId !==
              firstReference.ownerUserId
          )
        ) {
          context.addIssue({
            code: "custom",
            path: ["items", index, "reference"],
            message: "Inconsistent discovery resource reference.",
          });
        }
      });

      if (page.nextCursor !== null) {
        const lastItem =
          page.items[page.items.length - 1];

        if (
          !lastItem ||
          lastItem.reference.resourceId !==
            page.nextCursor
        ) {
          context.addIssue({
            code: "custom",
            path: ["nextCursor"],
            message: "Invalid resource discovery cursor.",
          });
        }
      }
    },
  );

export type ListResourceDefinitionsInput =
  z.input<typeof listResourceDefinitionsSchema>;

export type ListOwnedResourcesInput =
  z.input<typeof listOwnedResourcesSchema>;

export type ResourceDefinitionsResponse =
  z.infer<typeof resourceDefinitionsResultSchema>;

export type OwnedResourcesResponse =
  z.infer<typeof ownedResourcesResultSchema>;

export function createResourceDefinitionsResponseSchema(
  input: ListResourceDefinitionsInput,
) {
  const request =
    listResourceDefinitionsSchema.parse(input);

  return resourceDefinitionsResultSchema.superRefine(
    (definitions, context) => {
      if (request.module === undefined) {
        return;
      }

      definitions.forEach((definition, index) => {
        if (definition.module !== request.module) {
          context.addIssue({
            code: "custom",
            path: [index, "module"],
            message: "Resource definition module mismatch.",
          });
        }
      });
    },
  );
}

export function createOwnedResourcesResponseSchema(
  input: ListOwnedResourcesInput,
  ownerUserId: string,
) {
  const request =
    listOwnedResourcesSchema.parse(input);

  const owner =
    relationshipIdentifierSchema.parse(ownerUserId);

  return ownedResourcesResultSchema.superRefine(
    (page, context) => {
      if (page.items.length > request.limit) {
        context.addIssue({
          code: "custom",
          path: ["items"],
          message: "Resource discovery limit exceeded.",
        });
      }

      page.items.forEach((item, index) => {
        const reference = item.reference;

        if (reference.module !== request.module) {
          context.addIssue({
            code: "custom",
            path: [
              "items",
              index,
              "reference",
              "module",
            ],
            message: "Resource discovery module mismatch.",
          });
        }

        if (
          reference.resourceType !==
          request.resourceType
        ) {
          context.addIssue({
            code: "custom",
            path: [
              "items",
              index,
              "reference",
              "resourceType",
            ],
            message: "Resource discovery type mismatch.",
          });
        }

        if (reference.ownerUserId !== owner) {
          context.addIssue({
            code: "custom",
            path: [
              "items",
              index,
              "reference",
              "ownerUserId",
            ],
            message: "Resource discovery owner mismatch.",
          });
        }

        if (
          request.categoryId !== undefined &&
          item.categoryId !== request.categoryId
        ) {
          context.addIssue({
            code: "custom",
            path: ["items", index, "categoryId"],
            message: "Resource discovery category mismatch.",
          });
        }
      });

      if (
        page.nextCursor !== null &&
        page.nextCursor === request.afterId
      ) {
        context.addIssue({
          code: "custom",
          path: ["nextCursor"],
          message: "Resource discovery cursor did not advance.",
        });
      }
    },
  );
}
