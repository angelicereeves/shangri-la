import { z } from "zod";

import {
  SHARING_GRANT_STATUSES,
} from "@/types/relationship/sharing";

import {
  relationshipIdentifierSchema,
} from "./connections";

import {
  relationshipResourceReferenceSchema,
  resourceSharingModeSchema,
  resourceCapabilityIdSchema,
} from "./resources";

const identifier =
  relationshipIdentifierSchema;

const timestamp =
  z.string().datetime();

export const sharingGrantStatusSchema =
  z.enum(SHARING_GRANT_STATUSES);

export const sharingCapabilitiesSchema =
  z.array(resourceCapabilityIdSchema)
    .max(50)
    .refine(
      (values) =>
        new Set(values).size === values.length,
      "Duplicate sharing capabilities.",
    );

function validateMode(
  value: {
    mode: string;
    capabilities: readonly string[];
  },
  context: z.RefinementCtx,
): void {
  if (
    value.mode === "collaborative" &&
    value.capabilities.length === 0
  ) {
    context.addIssue({
      code: "custom",
      message:
        "Collaborative sharing requires explicit capabilities.",
    });
  }

  if (
    value.mode !== "collaborative" &&
    value.capabilities.length > 0
  ) {
    context.addIssue({
      code: "custom",
      message:
        "Non-collaborative sharing cannot grant editing capabilities.",
    });
  }
}

export const sharingGrantSelectionSchema =
  z.object({
    relationshipId: identifier,

    resource:
      relationshipResourceReferenceSchema,

    mode: resourceSharingModeSchema,

    capabilities:
      sharingCapabilitiesSchema.default([]),
  })
  .strict()
  .superRefine(validateMode);

export const relationshipSharingGrantSchema =
  z.object({
    id: identifier,

    ownerUserId: identifier,
    relationshipId: identifier,

    connectionId: identifier.nullable(),
    recipientUserId: identifier.nullable(),

    resource:
      relationshipResourceReferenceSchema,

    mode: resourceSharingModeSchema,

    capabilities:
      sharingCapabilitiesSchema,

    status:
      sharingGrantStatusSchema,

    revision:
      z.number().int().positive()
        .max(Number.MAX_SAFE_INTEGER),

    createdAt: timestamp,
    updatedAt: timestamp,

    revokedAt: timestamp.nullable(),
    revokedByUserId: identifier.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    validateMode(value, context);

    if (
      value.resource.ownerUserId !==
      value.ownerUserId
    ) {
      context.addIssue({
        code: "custom",
        message: "Resource ownership mismatch.",
      });
    }

    if (value.mode === "associated") {
      if (
        value.connectionId !== null ||
        value.recipientUserId !== null
      ) {
        context.addIssue({
          code: "custom",
          message:
            "Private associations cannot authorize another account.",
        });
      }
    } else {
      if (
        value.connectionId === null ||
        value.recipientUserId === null ||
        value.recipientUserId ===
          value.ownerUserId
      ) {
        context.addIssue({
          code: "custom",
          message:
            "Sharing requires a distinct connected recipient.",
        });
      }
    }

    if (
      Date.parse(value.updatedAt) <
      Date.parse(value.createdAt)
    ) {
      context.addIssue({
        code: "custom",
        message: "Invalid grant chronology.",
      });
    }

    if (value.status === "active") {
      if (
        value.revokedAt !== null ||
        value.revokedByUserId !== null
      ) {
        context.addIssue({
          code: "custom",
          message:
            "Active grants cannot contain revocation metadata.",
        });
      }
    } else {
      if (
        value.revokedAt === null ||
        value.revokedByUserId !==
          value.ownerUserId
      ) {
        context.addIssue({
          code: "custom",
          message:
            "Revocation requires owner attribution.",
        });
      }

      if (
        value.revokedAt !== null &&
        (
          Date.parse(value.revokedAt) <
            Date.parse(value.createdAt) ||
          Date.parse(value.revokedAt) >
            Date.parse(value.updatedAt)
        )
      ) {
        context.addIssue({
          code: "custom",
          message:
            "Invalid revocation chronology.",
        });
      }
    }
  });

export const updateSharingGrantSchema =
  z.object({
    grantId: identifier,

    expectedRevision:
      z.number().int().positive(),

    mode: resourceSharingModeSchema,

    capabilities:
      sharingCapabilitiesSchema.default([]),
  })
  .strict()
  .superRefine(validateMode);

export const revokeSharingGrantSchema =
  z.object({
    grantId: identifier,

    expectedRevision:
      z.number().int().positive(),
  })
  .strict();

export const reshareGrantSchema =
  updateSharingGrantSchema;

export const MAX_BULK_SHARING_ITEMS = 25;

export const bulkSharingSelectionSchema =
  z.object({
    selections:
      z.array(sharingGrantSelectionSchema)
        .min(1)
        .max(MAX_BULK_SHARING_ITEMS),
  })
  .strict()
  .superRefine((value, context) => {
    const keys = new Set<string>();

    for (const selection of value.selections) {
      const key = JSON.stringify([
        selection.relationshipId,
        selection.resource.ownerUserId,
        selection.resource.module,
        selection.resource.resourceType,
        selection.resource.resourceId,
        selection.mode === "associated"
          ? "associated"
          : "connected",
      ]);

      if (keys.has(key)) {
        context.addIssue({
          code: "custom",
          message: "Duplicate sharing selection.",
        });
      }

      keys.add(key);
    }
  });

export const getSharingGrantSchema =
  z.object({
    grantId: identifier,
  }).strict();

export const listOwnedSharingGrantsSchema =
  z.object({
    relationshipId:
      identifier.optional(),

    status:
      sharingGrantStatusSchema.optional(),

    limit:
      z.number().int().min(1).max(100)
        .default(50),

    afterId:
      identifier.optional(),
  }).strict();
