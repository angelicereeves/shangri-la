import { z } from "zod";

import {
  growthCanonicalTimestampSchema,
} from "@/lib/firebase/growthTimestamps";

import {
  growthEntityIdSchema,
  growthUserIdSchema,
  growthNormalizedNameSchema,
  growthNormalizedTagNameSchema,
} from "./primitives";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

/* =========================================================
   Organization uniqueness scopes
========================================================= */

export const growthOrganizationNameScopeSchema =
  z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("domain"),
    }),

    z.strictObject({
      kind: z.literal("category"),
      domainId: growthEntityIdSchema,
    }),

    z.strictObject({
      kind: z.literal("subcategory"),
      categoryId: growthEntityIdSchema,
    }),

    z.strictObject({
      kind: z.literal("tag"),
    }),
  ]);

/* =========================================================
   Deterministic reservation identifiers
========================================================= */

export const growthOrganizationNameReservationIdSchema =
  z.string().regex(
    /^[a-f0-9]{64}$/,
    "Invalid organization name reservation identifier.",
  );

/* =========================================================
   Reservation identity
========================================================= */

const growthOrganizationNameReservationIdentityShape = {
  scope: growthOrganizationNameScopeSchema,
  normalizedName: z.string(),
};

interface ReservationIdentityFields {
  scope: z.output<
    typeof growthOrganizationNameScopeSchema
  >;

  normalizedName: string;
}

function validateReservationIdentity(
  identity: ReservationIdentityFields,
  context: z.RefinementCtx,
): void {
  const nameSchema =
    identity.scope.kind === "tag"
      ? growthNormalizedTagNameSchema
      : growthNormalizedNameSchema;

  const result = nameSchema.safeParse(
    identity.normalizedName,
  );

  if (
    !result.success ||
    result.data !== identity.normalizedName ||
    normalizeGrowthText(identity.normalizedName) !==
      identity.normalizedName
  ) {
    context.addIssue({
      code: "custom",
      path: ["normalizedName"],
      message:
        "Reservation name must be valid and canonically normalized.",
    });
  }
}

export const growthOrganizationNameReservationIdentitySchema =
  z.strictObject(
    growthOrganizationNameReservationIdentityShape,
  ).superRefine(validateReservationIdentity);

/* =========================================================
   Persisted reservation documents
========================================================= */

export const growthOrganizationNameReservationSchema =
  z.strictObject({
    ...growthOrganizationNameReservationIdentityShape,

    id: growthOrganizationNameReservationIdSchema,

    userId: growthUserIdSchema,

    entityId: growthEntityIdSchema,

    createdAt: growthCanonicalTimestampSchema,
  }).superRefine((document, context) => {
    validateReservationIdentity(document, context);

    const scope = document.scope;

    if (
      (scope.kind === "category" &&
        scope.domainId === document.entityId) ||
      (scope.kind === "subcategory" &&
        scope.categoryId === document.entityId)
    ) {
      context.addIssue({
        code: "custom",
        path: ["entityId"],
        message:
          "Reservation entity cannot be its own parent.",
      });
    }
  });
