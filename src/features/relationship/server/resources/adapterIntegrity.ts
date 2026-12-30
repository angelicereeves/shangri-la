import "server-only";

import type {
  RelationshipResourceReference,
  RelationshipResourceSummary,
  ResourceDefinition,
} from "@/types/relationship/resources";

import type {
  ResourceDiscoveryRequest,
  ResourceDiscoveryPage,
} from "./resourceAdapter";

import {
  relationshipResourceSummarySchema,
  resourceDiscoveryPageSchema,
  resourceDiscoveryRequestSchema,
} from "@/lib/validation/relationship/resources";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

export function assertMatchingResourceReference(
  expected: RelationshipResourceReference,
  actual: RelationshipResourceReference,
): void {
  if (
    expected.module !== actual.module ||
    expected.resourceType !== actual.resourceType ||
    expected.resourceId !== actual.resourceId ||
    expected.ownerUserId !== actual.ownerUserId
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Resource reference mismatch.",
    );
  }
}

export function validateAdapterSummary(
  expected: RelationshipResourceReference,
  value: unknown,
): RelationshipResourceSummary {
  const parsed =
    relationshipResourceSummarySchema.safeParse(
      value,
    );

  if (!parsed.success) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid resource summary.",
    );
  }

  assertMatchingResourceReference(
    expected,
    parsed.data.reference,
  );

  return parsed.data;
}

export function validateAdapterDiscoveryPage(
  definition: ResourceDefinition,
  request: ResourceDiscoveryRequest,
  value: unknown,
): ResourceDiscoveryPage {
  const validatedRequest =
    resourceDiscoveryRequestSchema.parse(
      request,
    );

  const parsed =
    resourceDiscoveryPageSchema.safeParse(
      value,
    );

  if (!parsed.success) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid resource discovery page.",
    );
  }

  const page = parsed.data;

  if (
    page.items.length >
    validatedRequest.limit
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Resource discovery limit exceeded.",
    );
  }

  const identifiers = new Set<string>();

  for (const item of page.items) {
    assertMatchingResourceReference(
      {
        module: definition.module,
        resourceType:
          definition.resourceType,

        ownerUserId:
          validatedRequest.ownerUserId,

        resourceId:
          item.reference.resourceId,
      },
      item.reference,
    );

    if (
      validatedRequest.categoryId !==
        undefined &&
      item.categoryId !==
        validatedRequest.categoryId
    ) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Resource category mismatch.",
      );
    }

    if (
      identifiers.has(
        item.reference.resourceId,
      )
    ) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Duplicate discovered resource.",
      );
    }

    identifiers.add(
      item.reference.resourceId,
    );
  }

  if (
    page.nextCursor !== null &&
    (
      page.items.length === 0 ||
      page.nextCursor !==
        page.items[page.items.length - 1]
          .reference.resourceId ||
      page.nextCursor ===
        validatedRequest.afterId
    )
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid resource discovery cursor.",
    );
  }

  return page;
}
