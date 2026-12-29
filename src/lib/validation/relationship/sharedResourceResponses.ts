import { z } from "zod";

import {
  relationshipIdentifierSchema,
} from "./connections";

import {
  relationshipResourceReferenceSchema,
  relationshipResourceSummarySchema,
} from "./resources";

import {
  sharingCapabilitiesSchema,
} from "./sharing";

import {
  sharingGrantIdentifierSchema,
} from "./sharingResponses";

import {
  sharedResourceContentSchema,
} from "./sharedContent";

import {
  validateSharedProjection,
} from "./projections/registry";

import {
  getSharedResourceSchema,
  listSharedResourcesSchema,
} from "./sharedResources";

import type {
  RelationshipResourceReference,
  RelationshipResourceSummary,
} from "@/types/relationship/resources";

export const MAX_SHARED_RESOURCE_PAGE_ITEMS = 50;

export const sharedResourcePermissionsSchema = z
  .object({
    canView: z.literal(true),
    canCollaborate: z.boolean(),
    canManageSharing: z.literal(false),
    capabilities: sharingCapabilitiesSchema,
  })
  .strict()
  .superRefine((permissions, context) => {
    if (
      permissions.canCollaborate &&
      permissions.capabilities.length === 0
    ) {
      context.addIssue({
        code: "custom",
        path: ["capabilities"],
        message:
          "Collaborative access requires explicit capabilities.",
      });
    }

    if (
      !permissions.canCollaborate &&
      permissions.capabilities.length > 0
    ) {
      context.addIssue({
        code: "custom",
        path: ["capabilities"],
        message:
          "Read-only access cannot grant collaborative capabilities.",
      });
    }
  });

const sharedResourceAccessShape = {
  grantId: sharingGrantIdentifierSchema,
  connectionId: relationshipIdentifierSchema,
  resource: relationshipResourceReferenceSchema,
  grantRevision: z
    .number()
    .int()
    .min(1)
    .max(Number.MAX_SAFE_INTEGER),
  permissions: sharedResourcePermissionsSchema,
};

export const sharedResourceAccessSchema = z
  .object(sharedResourceAccessShape)
  .strict();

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

function validateSharedResourceSummary(
  value: {
    resource: RelationshipResourceReference;
    summary: RelationshipResourceSummary;
  },
  context: z.RefinementCtx,
): void {
  if (
    !resourcesMatch(
      value.summary.reference,
      value.resource,
    )
  ) {
    context.addIssue({
      code: "custom",
      path: ["summary", "reference"],
      message:
        "Shared resource summary reference mismatch.",
    });
  }

  if (value.summary.archived) {
    context.addIssue({
      code: "custom",
      path: ["summary", "archived"],
      message:
        "Archived resources cannot be retrieved through sharing.",
    });
  }
}

const sharedResourceSummaryShape = {
  ...sharedResourceAccessShape,
  summary: relationshipResourceSummarySchema,
};

export const sharedResourceListItemSchema = z
  .object(sharedResourceSummaryShape)
  .strict()
  .superRefine(validateSharedResourceSummary);

export const sharedResourceViewSchema = z
  .object({
    ...sharedResourceSummaryShape,
    content: sharedResourceContentSchema,
  })
  .strict()
  .superRefine(validateSharedResourceSummary)
  .superRefine((value, context) => {
    if (
      !validateSharedProjection(
        value.resource,
        value.content,
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["content"],
        message: "Invalid shared resource projection.",
      });
    }
  });

export const sharedResourcePageSchema = z
  .object({
    items: z
      .array(sharedResourceListItemSchema)
      .max(MAX_SHARED_RESOURCE_PAGE_ITEMS),
    nextCursor: sharingGrantIdentifierSchema.nullable(),
  })
  .strict()
  .superRefine((page, context) => {
    const identifiers = new Set<string>();

    page.items.forEach((item, index) => {
      if (identifiers.has(item.grantId)) {
        addMismatch(
          context,
          ["items", index, "grantId"],
          "Duplicate shared resource grant.",
        );
      }

      identifiers.add(item.grantId);

      const previous = page.items[index - 1];

      if (
        previous &&
        previous.grantId >= item.grantId
      ) {
        addMismatch(
          context,
          ["items", index, "grantId"],
          "Invalid shared resource grant ordering.",
        );
      }
    });

    const lastItem =
      page.items[page.items.length - 1];

    if (
      page.nextCursor !== null &&
      lastItem &&
      page.nextCursor < lastItem.grantId
    ) {
      addMismatch(
        context,
        ["nextCursor"],
        "Shared resource cursor precedes the last returned grant.",
      );
    }
  });

export type SharedResourcePermissionsResponse = z.infer<
  typeof sharedResourcePermissionsSchema
>;

export type SharedResourceAccessResponse = z.infer<
  typeof sharedResourceAccessSchema
>;

export type SharedResourceListItemResponse = z.infer<
  typeof sharedResourceListItemSchema
>;

export type SharedResourceViewResponse = z.infer<
  typeof sharedResourceViewSchema
>;

export type SharedResourcePageResponse = z.infer<
  typeof sharedResourcePageSchema
>;

export type GetSharedResourceInput = z.input<
  typeof getSharedResourceSchema
>;

export type ListSharedResourcesInput = z.input<
  typeof listSharedResourcesSchema
>;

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

function validateRecipientIsolation(
  resource: RelationshipResourceReference,
  recipientUserId: string,
  context: z.RefinementCtx,
  path: ValidationPath = [],
): void {
  if (resource.ownerUserId === recipientUserId) {
    addMismatch(
      context,
      [...path, "resource", "ownerUserId"],
      "Shared resource owner cannot be the recipient.",
    );
  }
}

export function createGetSharedResourceResponseSchema(
  input: GetSharedResourceInput,
  recipientUserId: string,
) {
  const request =
    getSharedResourceSchema.parse(input);

  const recipient =
    relationshipIdentifierSchema.parse(
      recipientUserId,
    );

  return sharedResourceViewSchema.superRefine(
    (result, context) => {
      validateRecipientIsolation(
        result.resource,
        recipient,
        context,
      );

      if (result.grantId !== request.grantId) {
        addMismatch(
          context,
          ["grantId"],
          "Shared resource grant identifier mismatch.",
        );
      }
    },
  );
}

export function createListSharedResourcesResponseSchema(
  input: ListSharedResourcesInput,
  recipientUserId: string,
) {
  const request =
    listSharedResourcesSchema.parse(input);

  const recipient =
    relationshipIdentifierSchema.parse(
      recipientUserId,
    );

  return sharedResourcePageSchema.superRefine(
    (page, context) => {
      if (
        page.nextCursor !== null &&
        request.afterId !== undefined &&
        page.nextCursor <= request.afterId
      ) {
        addMismatch(
          context,
          ["nextCursor"],
          "Shared resource pagination cursor did not advance.",
        );
      }

      if (
        page.nextCursor !== null &&
        page.items.length === request.limit
      ) {
        const lastItem =
          page.items[page.items.length - 1];

        if (
          !lastItem ||
          page.nextCursor !== lastItem.grantId
        ) {
          addMismatch(
            context,
            ["nextCursor"],
            "Full shared resource pages must end at the last returned grant.",
          );
        }
      }

      if (page.items.length > request.limit) {
        addMismatch(
          context,
          ["items"],
          "Shared resource page limit exceeded.",
        );
      }

      page.items.forEach((item, index) => {
        const path = ["items", index];

        if (
          request.afterId !== undefined &&
          item.grantId <= request.afterId
        ) {
          addMismatch(
            context,
            [...path, "grantId"],
            "Shared resource grant did not advance beyond the cursor.",
          );
        }

        validateRecipientIsolation(
          item.resource,
          recipient,
          context,
          path,
        );

        if (
          request.connectionId !== undefined &&
          item.connectionId !== request.connectionId
        ) {
          addMismatch(
            context,
            [...path, "connectionId"],
            "Shared resource connection filter mismatch.",
          );
        }

        if (
          request.module !== undefined &&
          item.resource.module !== request.module
        ) {
          addMismatch(
            context,
            [...path, "resource", "module"],
            "Shared resource module filter mismatch.",
          );
        }

        if (
          request.resourceType !== undefined &&
          item.resource.resourceType !==
            request.resourceType
        ) {
          addMismatch(
            context,
            [...path, "resource", "resourceType"],
            "Shared resource type filter mismatch.",
          );
        }
      });
    },
  );
}
