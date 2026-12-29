import { z } from "zod";

import {
  relationshipSharingGrantSchema,
  sharingGrantSelectionSchema,
  updateSharingGrantSchema,
  revokeSharingGrantSchema,
  reshareGrantSchema,
  getSharingGrantSchema,
  listOwnedSharingGrantsSchema,
  bulkSharingSelectionSchema,
  MAX_BULK_SHARING_ITEMS,
} from "./sharing";

import {
  relationshipIdentifierSchema,
} from "./connections";

import type {
  RelationshipSharingGrant,
} from "@/types/relationship/sharing";

import type {
  RelationshipResourceReference,
} from "@/types/relationship/resources";

export const sharingGrantIdentifierSchema =
  z.string().regex(/^[a-f0-9]{64}$/);

export const MAX_SHARING_GRANT_PAGE_ITEMS = 100;

export const sharingGrantResultSchema =
  relationshipSharingGrantSchema.superRefine(
    (grant, context) => {
      if (
        !sharingGrantIdentifierSchema.safeParse(
          grant.id,
        ).success
      ) {
        context.addIssue({
          code: "custom",
          path: ["id"],
          message: "Invalid sharing grant identifier.",
        });
      }
    },
  );

export const activeSharingGrantResultSchema =
  sharingGrantResultSchema.refine(
    (grant) => grant.status === "active",
    {
      path: ["status"],
      message: "Expected an active sharing grant.",
    },
  );

export const revokedSharingGrantResultSchema =
  sharingGrantResultSchema.refine(
    (grant) => grant.status === "revoked",
    {
      path: ["status"],
      message: "Expected a revoked sharing grant.",
    },
  );

export const createdSharingGrantResultSchema =
  activeSharingGrantResultSchema;

export const updatedSharingGrantResultSchema =
  activeSharingGrantResultSchema;

export const resharedSharingGrantResultSchema =
  activeSharingGrantResultSchema.refine(
    (grant) => grant.revision >= 2,
    {
      path: ["revision"],
      message: "Reshared grants require a prior revision.",
    },
  );

export const sharingGrantListResultSchema = z
  .object({
    items: z
      .array(sharingGrantResultSchema)
      .max(MAX_SHARING_GRANT_PAGE_ITEMS),

    nextCursor:
      sharingGrantIdentifierSchema.nullable(),
  })
  .strict()
  .superRefine((page, context) => {
    const identifiers = new Set<string>();
    const ownerUserId =
      page.items[0]?.ownerUserId;

    page.items.forEach((grant, index) => {
      if (identifiers.has(grant.id)) {
        context.addIssue({
          code: "custom",
          path: ["items", index, "id"],
          message: "Duplicate sharing grant.",
        });
      }

      identifiers.add(grant.id);

      if (grant.ownerUserId !== ownerUserId) {
        context.addIssue({
          code: "custom",
          path: ["items", index, "ownerUserId"],
          message: "Inconsistent sharing grant ownership.",
        });
      }

      const previous = page.items[index - 1];

      if (previous && previous.id >= grant.id) {
        context.addIssue({
          code: "custom",
          path: ["items", index, "id"],
          message: "Invalid sharing grant ordering.",
        });
      }
    });

    if (page.nextCursor !== null) {
      const lastItem =
        page.items[page.items.length - 1];

      if (
        !lastItem ||
        lastItem.id !== page.nextCursor
      ) {
        context.addIssue({
          code: "custom",
          path: ["nextCursor"],
          message: "Invalid sharing grant cursor.",
        });
      }
    }
  });

export const bulkSharingResultSchema = z
  .object({
    grants: z
      .array(activeSharingGrantResultSchema)
      .min(1)
      .max(MAX_BULK_SHARING_ITEMS),

    createdCount: z
      .number()
      .int()
      .min(0)
      .max(MAX_BULK_SHARING_ITEMS),

    unchangedCount: z
      .number()
      .int()
      .min(0)
      .max(MAX_BULK_SHARING_ITEMS),
  })
  .strict()
  .superRefine((result, context) => {
    const identifiers = new Set<string>();
    const ownerUserId =
      result.grants[0]?.ownerUserId;

    result.grants.forEach((grant, index) => {
      if (identifiers.has(grant.id)) {
        context.addIssue({
          code: "custom",
          path: ["grants", index, "id"],
          message: "Duplicate bulk sharing grant.",
        });
      }

      identifiers.add(grant.id);

      if (grant.ownerUserId !== ownerUserId) {
        context.addIssue({
          code: "custom",
          path: ["grants", index, "ownerUserId"],
          message: "Inconsistent bulk grant ownership.",
        });
      }
    });

    if (
      result.createdCount +
        result.unchangedCount !==
      result.grants.length
    ) {
      context.addIssue({
        code: "custom",
        path: ["createdCount"],
        message: "Invalid bulk sharing result counts.",
      });
    }

    const possibleCreatedCount =
      result.grants.filter(
        (grant) =>
          grant.revision === 1 &&
          grant.createdAt === grant.updatedAt,
      ).length;

    if (
      result.createdCount > possibleCreatedCount
    ) {
      context.addIssue({
        code: "custom",
        path: ["createdCount"],
        message: "Bulk creation count exceeds possible new grants.",
      });
    }
  });

export type SharingGrantResponse =
  z.infer<typeof sharingGrantResultSchema>;

export type CreatedSharingGrantResponse =
  z.infer<typeof createdSharingGrantResultSchema>;

export type UpdatedSharingGrantResponse =
  z.infer<typeof updatedSharingGrantResultSchema>;

export type RevokedSharingGrantResponse =
  z.infer<typeof revokedSharingGrantResultSchema>;

export type ResharedSharingGrantResponse =
  z.infer<typeof resharedSharingGrantResultSchema>;

export type SharingGrantListResponse =
  z.infer<typeof sharingGrantListResultSchema>;

export type BulkSharingResponse =
  z.infer<typeof bulkSharingResultSchema>;

export type CreateSharingGrantInput =
  z.input<typeof sharingGrantSelectionSchema>;

export type UpdateSharingGrantInput =
  z.input<typeof updateSharingGrantSchema>;

export type RevokeSharingGrantInput =
  z.input<typeof revokeSharingGrantSchema>;

export type ReshareGrantInput =
  z.input<typeof reshareGrantSchema>;

export type GetSharingGrantInput =
  z.input<typeof getSharingGrantSchema>;

export type ListOwnedSharingGrantsInput =
  z.input<typeof listOwnedSharingGrantsSchema>;

export type BulkSharingInput =
  z.input<typeof bulkSharingSelectionSchema>;

type ValidationPath = (string | number)[];

function addMismatch(
  context: z.RefinementCtx,
  path: ValidationPath,
  message: string,
): void {
  context.addIssue({
    code: "custom",
    path,
    message,
  });
}

function resourcesMatch(
  actual: RelationshipResourceReference,
  expected: RelationshipResourceReference,
): boolean {
  return (
    actual.module === expected.module &&
    actual.resourceType === expected.resourceType &&
    actual.resourceId === expected.resourceId &&
    actual.ownerUserId === expected.ownerUserId
  );
}

function capabilitiesMatch(
  actual: readonly string[],
  expected: readonly string[],
): boolean {
  const sorted = [...expected].sort();

  return (
    actual.length === sorted.length &&
    actual.every(
      (capability, index) =>
        capability === sorted[index],
    )
  );
}

function validateGrantOwner(
  grant: RelationshipSharingGrant,
  ownerUserId: string,
  context: z.RefinementCtx,
  path: ValidationPath = [],
): void {
  if (grant.ownerUserId !== ownerUserId) {
    addMismatch(
      context,
      [...path, "ownerUserId"],
      "Sharing grant owner mismatch.",
    );
  }
}

function validateGrantIdentifier(
  grant: RelationshipSharingGrant,
  grantId: string,
  context: z.RefinementCtx,
): void {
  if (grant.id !== grantId) {
    addMismatch(
      context,
      ["id"],
      "Sharing grant identifier mismatch.",
    );
  }
}

function validateGrantConfiguration(
  grant: RelationshipSharingGrant,
  request: {
    mode: RelationshipSharingGrant["mode"];
    capabilities: readonly string[];
  },
  context: z.RefinementCtx,
  path: ValidationPath = [],
): void {
  if (grant.mode !== request.mode) {
    addMismatch(
      context,
      [...path, "mode"],
      "Sharing grant mode mismatch.",
    );
  }

  if (
    !capabilitiesMatch(
      grant.capabilities,
      request.capabilities,
    )
  ) {
    addMismatch(
      context,
      [...path, "capabilities"],
      "Sharing grant capability mismatch.",
    );
  }
}

function validateGrantSelection(
  grant: RelationshipSharingGrant,
  selection: z.output<
    typeof sharingGrantSelectionSchema
  >,
  ownerUserId: string,
  context: z.RefinementCtx,
  path: ValidationPath = [],
): void {
  validateGrantOwner(
    grant,
    ownerUserId,
    context,
    path,
  );

  if (
    grant.relationshipId !==
    selection.relationshipId
  ) {
    addMismatch(
      context,
      [...path, "relationshipId"],
      "Sharing grant relationship mismatch.",
    );
  }

  if (
    !resourcesMatch(
      grant.resource,
      selection.resource,
    )
  ) {
    addMismatch(
      context,
      [...path, "resource"],
      "Sharing grant resource mismatch.",
    );
  }

  validateGrantConfiguration(
    grant,
    selection,
    context,
    path,
  );
}

export function createSharingGrantResponseSchema(
  input: CreateSharingGrantInput,
  ownerUserId: string,
) {
  const request =
    sharingGrantSelectionSchema.parse(input);

  const owner =
    relationshipIdentifierSchema.parse(ownerUserId);

  return createdSharingGrantResultSchema.superRefine(
    (grant, context) => {
      validateGrantSelection(
        grant,
        request,
        owner,
        context,
      );
    },
  );
}

export function createUpdateSharingGrantResponseSchema(
  input: UpdateSharingGrantInput,
  ownerUserId: string,
) {
  const request =
    updateSharingGrantSchema.parse(input);

  const owner =
    relationshipIdentifierSchema.parse(ownerUserId);

  return updatedSharingGrantResultSchema.superRefine(
    (grant, context) => {
      validateGrantOwner(grant, owner, context);

      validateGrantIdentifier(
        grant,
        request.grantId,
        context,
      );

      validateGrantConfiguration(
        grant,
        request,
        context,
      );

      if (
        grant.revision !== request.expectedRevision &&
        grant.revision !== request.expectedRevision + 1
      ) {
        addMismatch(
          context,
          ["revision"],
          "Invalid sharing grant update revision.",
        );
      }
    },
  );
}

export function createRevokeSharingGrantResponseSchema(
  input: RevokeSharingGrantInput,
  ownerUserId: string,
) {
  const request =
    revokeSharingGrantSchema.parse(input);

  const owner =
    relationshipIdentifierSchema.parse(ownerUserId);

  return revokedSharingGrantResultSchema.superRefine(
    (grant, context) => {
      validateGrantOwner(grant, owner, context);

      validateGrantIdentifier(
        grant,
        request.grantId,
        context,
      );

      // Already-revoked grants are returned before
      // the backend checks the expected revision.
      // Do not impose a request-relative revision bound.
    },
  );
}

export function createReshareGrantResponseSchema(
  input: ReshareGrantInput,
  ownerUserId: string,
) {
  const request =
    reshareGrantSchema.parse(input);

  const owner =
    relationshipIdentifierSchema.parse(ownerUserId);

  return resharedSharingGrantResultSchema.superRefine(
    (grant, context) => {
      validateGrantOwner(grant, owner, context);

      validateGrantIdentifier(
        grant,
        request.grantId,
        context,
      );

      validateGrantConfiguration(
        grant,
        request,
        context,
      );

      if (
        grant.revision !== request.expectedRevision + 1
      ) {
        addMismatch(
          context,
          ["revision"],
          "Invalid reshared grant revision.",
        );
      }
    },
  );
}

export function createGetSharingGrantResponseSchema(
  input: GetSharingGrantInput,
  ownerUserId: string,
) {
  const request =
    getSharingGrantSchema.parse(input);

  const owner =
    relationshipIdentifierSchema.parse(ownerUserId);

  return sharingGrantResultSchema.superRefine(
    (grant, context) => {
      validateGrantOwner(grant, owner, context);

      validateGrantIdentifier(
        grant,
        request.grantId,
        context,
      );
    },
  );
}

export function createListOwnedSharingGrantsResponseSchema(
  input: ListOwnedSharingGrantsInput,
  ownerUserId: string,
) {
  const request =
    listOwnedSharingGrantsSchema.parse(input);

  const owner =
    relationshipIdentifierSchema.parse(ownerUserId);

  return sharingGrantListResultSchema.superRefine(
    (page, context) => {
      if (page.items.length > request.limit) {
        addMismatch(
          context,
          ["items"],
          "Sharing grant page limit exceeded.",
        );
      }

      page.items.forEach((grant, index) => {
        const path = ["items", index];

        validateGrantOwner(
          grant,
          owner,
          context,
          path,
        );

        if (
          request.relationshipId !== undefined &&
          grant.relationshipId !==
            request.relationshipId
        ) {
          addMismatch(
            context,
            [...path, "relationshipId"],
            "Sharing grant relationship filter mismatch.",
          );
        }

        if (
          request.status !== undefined &&
          grant.status !== request.status
        ) {
          addMismatch(
            context,
            [...path, "status"],
            "Sharing grant status filter mismatch.",
          );
        }

        if (
          request.afterId !== undefined &&
          grant.id <= request.afterId
        ) {
          addMismatch(
            context,
            [...path, "id"],
            "Sharing grant did not advance beyond the cursor.",
          );
        }
      });

      if (
        page.nextCursor !== null &&
        page.items.length !== request.limit
      ) {
        addMismatch(
          context,
          ["nextCursor"],
          "Nonterminal sharing grant pages must be full.",
        );
      }
    },
  );
}

export function createBulkSharingResponseSchema(
  input: BulkSharingInput,
  ownerUserId: string,
) {
  const request =
    bulkSharingSelectionSchema.parse(input);

  const owner =
    relationshipIdentifierSchema.parse(ownerUserId);

  return bulkSharingResultSchema.superRefine(
    (result, context) => {
      if (
        result.grants.length !==
        request.selections.length
      ) {
        addMismatch(
          context,
          ["grants"],
          "Bulk sharing result length mismatch.",
        );
      }

      result.grants.forEach((grant, index) => {
        const selection =
          request.selections[index];

        if (!selection) {
          return;
        }

        validateGrantSelection(
          grant,
          selection,
          owner,
          context,
          ["grants", index],
        );
      });
    },
  );
}

export type SharingGrantTransition =
  | "update"
  | "revoke"
  | "reshare";

function grantConfigurationsMatch(
  previous: RelationshipSharingGrant,
  current: RelationshipSharingGrant,
): boolean {
  return (
    previous.mode === current.mode &&
    previous.capabilities.length ===
      current.capabilities.length &&
    previous.capabilities.every(
      (capability, index) =>
        capability === current.capabilities[index],
    )
  );
}

function validateProtectedGrantFields(
  previous: RelationshipSharingGrant,
  current: RelationshipSharingGrant,
  context: z.RefinementCtx,
): void {
  const protectedFields = [
    "id",
    "ownerUserId",
    "relationshipId",
    "connectionId",
    "recipientUserId",
    "createdAt",
  ] as const;

  for (const field of protectedFields) {
    if (previous[field] !== current[field]) {
      addMismatch(
        context,
        [field],
        "Protected sharing grant field changed.",
      );
    }
  }

  if (
    !resourcesMatch(
      current.resource,
      previous.resource,
    )
  ) {
    addMismatch(
      context,
      ["resource"],
      "Protected sharing grant resource changed.",
    );
  }

  if (
    Date.parse(current.updatedAt) <
    Date.parse(previous.updatedAt)
  ) {
    addMismatch(
      context,
      ["updatedAt"],
      "Sharing grant chronology moved backwards.",
    );
  }
}

function validateUnchangedGrant(
  previous: RelationshipSharingGrant,
  current: RelationshipSharingGrant,
  context: z.RefinementCtx,
): void {
  const unchangedFields = [
    "status",
    "revision",
    "updatedAt",
    "revokedAt",
    "revokedByUserId",
  ] as const;

  for (const field of unchangedFields) {
    if (previous[field] !== current[field]) {
      addMismatch(
        context,
        [field],
        "Unchanged sharing grant was modified.",
      );
    }
  }

  if (
    !grantConfigurationsMatch(previous, current)
  ) {
    addMismatch(
      context,
      ["capabilities"],
      "Unchanged sharing configuration was modified.",
    );
  }
}

export function createSharingGrantTransitionSchema(
  previousGrant: RelationshipSharingGrant,
  transition: SharingGrantTransition,
) {
  const previous =
    sharingGrantResultSchema.parse(previousGrant);

  return sharingGrantResultSchema.superRefine(
    (current, context) => {
      validateProtectedGrantFields(
        previous,
        current,
        context,
      );

      const configurationChanged =
        !grantConfigurationsMatch(
          previous,
          current,
        );

      switch (transition) {
        case "update": {
          if (
            previous.status !== "active" ||
            current.status !== "active"
          ) {
            addMismatch(
              context,
              ["status"],
              "Updates require active sharing grants.",
            );
          }

          if (
            (previous.mode === "associated") !==
            (current.mode === "associated")
          ) {
            addMismatch(
              context,
              ["mode"],
              "Sharing grant scope cannot change.",
            );
          }

          if (!configurationChanged) {
            validateUnchangedGrant(
              previous,
              current,
              context,
            );

            break;
          }

          if (
            current.revision !==
            previous.revision + 1
          ) {
            addMismatch(
              context,
              ["revision"],
              "Changed grants require one revision increment.",
            );
          }

          break;
        }

        case "revoke": {
          if (current.status !== "revoked") {
            addMismatch(
              context,
              ["status"],
              "Revocation must return a revoked grant.",
            );
          }

          if (previous.status === "revoked") {
            validateUnchangedGrant(
              previous,
              current,
              context,
            );

            break;
          }

          if (configurationChanged) {
            addMismatch(
              context,
              ["capabilities"],
              "Revocation cannot modify sharing configuration.",
            );
          }

          if (
            current.revision !==
            previous.revision + 1
          ) {
            addMismatch(
              context,
              ["revision"],
              "Revocation requires one revision increment.",
            );
          }

          if (
            current.revokedAt !== current.updatedAt
          ) {
            addMismatch(
              context,
              ["revokedAt"],
              "Revocation timestamp mismatch.",
            );
          }

          break;
        }

        case "reshare": {
          if (
            previous.status !== "revoked" ||
            current.status !== "active"
          ) {
            addMismatch(
              context,
              ["status"],
              "Resharing requires a revoked grant to become active.",
            );
          }

          if (
            (previous.mode === "associated") !==
            (current.mode === "associated")
          ) {
            addMismatch(
              context,
              ["mode"],
              "Resharing cannot change grant scope.",
            );
          }

          if (
            current.revision !==
            previous.revision + 1
          ) {
            addMismatch(
              context,
              ["revision"],
              "Resharing requires one revision increment.",
            );
          }

          break;
        }

        default: {
          const exhaustive: never = transition;
          return exhaustive;
        }
      }
    },
  );
}
