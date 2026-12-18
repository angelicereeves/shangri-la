import "server-only";

import type { z } from "zod";

import type {
  GrowthDomain,
  GrowthCategory,
  GrowthSubcategory,
  GrowthTag,
} from "@/types/growth/organization";

import {
  growthCreateDomainPayloadSchema,
  growthCreateCategoryPayloadSchema,
  growthCreateSubcategoryPayloadSchema,
  growthCreateTagPayloadSchema,
  type GrowthCreateDomainPayload,
  type GrowthCreateCategoryPayload,
  type GrowthCreateSubcategoryPayload,
  type GrowthCreateTagPayload,
} from "@/lib/validation/growth/organizationMutations";

import {
  growthDomainSchema,
  growthCategorySchema,
  growthSubcategorySchema,
  growthTagSchema,
} from "@/lib/validation/growth/organizationDocuments";

import {
  createGrowthEntityMetadata,
  type GrowthEntityMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  prepareGrowthEntityDocument,
} from "@/features/growth/persistence/immutableMetadata";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthFirestoreObject,
} from "@/lib/firebase/growthSerialization";

/* =========================================================
   Construction contracts
========================================================= */

export interface GrowthOrganizationCreationContext {
  readonly userId: string;

  readonly generatedEntityId: string;

  readonly timestamp: string;
}

export interface GrowthConstructedEntity<Entity> {
  readonly entity: Readonly<Entity>;

  readonly document: GrowthFirestoreObject;
}

/* =========================================================
   Shared construction utilities
========================================================= */

function createMetadata(
  context: GrowthOrganizationCreationContext,
): GrowthEntityMetadata {
  if (typeof context.timestamp !== "string") {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Organization construction requires a server timestamp.",
    );
  }

  return createGrowthEntityMetadata({
    documentId: context.generatedEntityId,
    userId: context.userId,
    timestamp: context.timestamp,
  });
}

function parseCreationPayload<
  Schema extends z.ZodType,
>(
  payload: unknown,
  schema: Schema,
): z.output<Schema> {
  const parsed = schema.safeParse(payload);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid organization creation payload.",
    );
  }

  return parsed.data;
}

interface SharedPresentationInput {
  readonly name: string;

  readonly description?: string;

  readonly color?: string;
}

function createSharedPresentationFields(
  payload: SharedPresentationInput,
) {
  return {
    name: payload.name,

    normalizedName:
      normalizeGrowthText(payload.name),

    ...(payload.description !== undefined
      ? { description: payload.description }
      : {}),

    ...(payload.color !== undefined
      ? { color: payload.color }
      : {}),
  };
}

function createOrganizationPresentationFields(
  payload: GrowthCreateDomainPayload,
) {
  return {
    ...createSharedPresentationFields(payload),

    order: payload.order,

    ...(payload.icon !== undefined
      ? { icon: payload.icon }
      : {}),
  };
}

function finalizeConstruction<
  Schema extends z.ZodType,
>(
  candidate: unknown,
  schema: Schema,
  metadata: GrowthEntityMetadata,
): GrowthConstructedEntity<z.output<Schema>> {
  const document = prepareGrowthEntityDocument(
    candidate,
    schema,
    metadata,
  );

  const entity = parseCanonicalGrowthDocument(
    document,
    schema,
  );

  return {
    entity,
    document,
  };
}

/* =========================================================
   Domain construction
========================================================= */

export function createGrowthDomainCandidate(
  context: GrowthOrganizationCreationContext,
  payload: GrowthCreateDomainPayload,
): GrowthConstructedEntity<GrowthDomain> {
  const parsed = parseCreationPayload(
    payload,
    growthCreateDomainPayloadSchema,
  );

  const metadata = createMetadata(context);

  return finalizeConstruction(
    {
      ...metadata,

      kind: "domain",

      ...createOrganizationPresentationFields(parsed),
    },
    growthDomainSchema,
    metadata,
  );
}

/* =========================================================
   Category construction
========================================================= */

export function createGrowthCategoryCandidate(
  context: GrowthOrganizationCreationContext,
  payload: GrowthCreateCategoryPayload,
): GrowthConstructedEntity<GrowthCategory> {
  const parsed = parseCreationPayload(
    payload,
    growthCreateCategoryPayloadSchema,
  );

  const metadata = createMetadata(context);

  if (parsed.domainId === metadata.id) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Generated category identifier matches its parent.",
    );
  }

  return finalizeConstruction(
    {
      ...metadata,

      kind: "category",

      domainId: parsed.domainId,

      ...createOrganizationPresentationFields(parsed),
    },
    growthCategorySchema,
    metadata,
  );
}

/* =========================================================
   Subcategory construction
========================================================= */

export function createGrowthSubcategoryCandidate(
  context: GrowthOrganizationCreationContext,
  payload: GrowthCreateSubcategoryPayload,
): GrowthConstructedEntity<GrowthSubcategory> {
  const parsed = parseCreationPayload(
    payload,
    growthCreateSubcategoryPayloadSchema,
  );

  const metadata = createMetadata(context);

  if (parsed.categoryId === metadata.id) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Generated subcategory identifier matches its parent.",
    );
  }

  return finalizeConstruction(
    {
      ...metadata,

      kind: "subcategory",

      categoryId: parsed.categoryId,

      ...createOrganizationPresentationFields(parsed),
    },
    growthSubcategorySchema,
    metadata,
  );
}

/* =========================================================
   Tag construction
========================================================= */

export function createGrowthTagCandidate(
  context: GrowthOrganizationCreationContext,
  payload: GrowthCreateTagPayload,
): GrowthConstructedEntity<GrowthTag> {
  const parsed = parseCreationPayload(
    payload,
    growthCreateTagPayloadSchema,
  );

  const metadata = createMetadata(context);

  return finalizeConstruction(
    {
      ...metadata,

      ...createSharedPresentationFields(parsed),
    },
    growthTagSchema,
    metadata,
  );
}
