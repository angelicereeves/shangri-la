import { z } from "zod";

import {
  growthEntityShape,
} from "./common";

import {
  growthEntityIdSchema,
} from "./primitives";

import {
  growthOrganizationDefinitionShape,
  growthTagDefinitionShape,
} from "./organization";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

/* =========================================================
   Shared stored document integrity
========================================================= */

interface GrowthOrganizationDocumentFields {
  name: string;
  normalizedName: string;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string;
}

function validateOrganizationDocument(
  document: GrowthOrganizationDocumentFields,
  context: z.RefinementCtx,
): void {
  if (
    document.normalizedName !==
    normalizeGrowthText(document.name)
  ) {
    context.addIssue({
      code: "custom",
      path: ["normalizedName"],
      message:
        "Normalized name must match the organization name.",
    });
  }

  if (document.updatedAt < document.createdAt) {
    context.addIssue({
      code: "custom",
      path: ["updatedAt"],
      message:
        "Update timestamp cannot precede creation.",
    });
  }

  if (document.archivedAt !== undefined) {
    if (
      document.archivedAt < document.createdAt ||
      document.archivedAt > document.updatedAt
    ) {
      context.addIssue({
        code: "custom",
        path: ["archivedAt"],
        message:
          "Archival timestamp must fall within the entity lifecycle.",
      });
    }
  }
}

/* =========================================================
   Domain documents
========================================================= */

export const growthDomainSchema = z
  .strictObject({
    ...growthEntityShape,
    ...growthOrganizationDefinitionShape,

    kind: z.literal("domain"),
  })
  .superRefine(validateOrganizationDocument);

/* =========================================================
   Category documents
========================================================= */

export const growthCategorySchema = z
  .strictObject({
    ...growthEntityShape,
    ...growthOrganizationDefinitionShape,

    kind: z.literal("category"),

    domainId: growthEntityIdSchema,
  })
  .superRefine((document, context) => {
    validateOrganizationDocument(document, context);

    if (document.id === document.domainId) {
      context.addIssue({
        code: "custom",
        path: ["domainId"],
        message:
          "A category cannot reference itself as its parent.",
      });
    }
  });

/* =========================================================
   Subcategory documents
========================================================= */

export const growthSubcategorySchema = z
  .strictObject({
    ...growthEntityShape,
    ...growthOrganizationDefinitionShape,

    kind: z.literal("subcategory"),

    categoryId: growthEntityIdSchema,
  })
  .superRefine((document, context) => {
    validateOrganizationDocument(document, context);

    if (document.id === document.categoryId) {
      context.addIssue({
        code: "custom",
        path: ["categoryId"],
        message:
          "A subcategory cannot reference itself as its parent.",
      });
    }
  });

/* =========================================================
   Tag documents
========================================================= */

export const growthTagSchema = z
  .strictObject({
    ...growthEntityShape,
    ...growthTagDefinitionShape,
  })
  .superRefine(validateOrganizationDocument);

/* =========================================================
   Organization document unions
========================================================= */

export const growthCategoryRecordSchema =
  z.discriminatedUnion("kind", [
    growthCategorySchema,
    growthSubcategorySchema,
  ]);

export const growthOrganizationEntitySchema =
  z.discriminatedUnion("kind", [
    growthDomainSchema,
    growthCategorySchema,
    growthSubcategorySchema,
  ]);
