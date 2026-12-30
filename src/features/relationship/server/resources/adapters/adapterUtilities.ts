import "server-only";

import {
  FieldPath,
  Timestamp,
  type CollectionReference,
  type DocumentSnapshot,
} from "firebase-admin/firestore";

import {
  RelationshipDomainError,
} from "../../../shared/relationshipError";

import type {
  RelationshipResourceSummary,
} from "@/types/relationship/resources";

import type {
  ResourceDiscoveryRequest,
  ResourceDiscoveryPage,
} from "../resourceAdapter";

import {
  resourceDiscoveryRequestSchema,
} from "@/lib/validation/relationship/resources";

export function resourceIntegrityFailure(): never {
  throw new RelationshipDomainError(
    "INTEGRITY_ERROR",
    "Stored resource integrity validation failed.",
  );
}

export function normalizeResourceTimestamp(
  value: unknown,
): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }

  if (typeof value === "string") {
    const date = new Date(value);

    if (Number.isFinite(date.getTime())) {
      return date.toISOString();
    }
  }

  return resourceIntegrityFailure();
}

export function readOwnedResourceData(
  snapshot: DocumentSnapshot,
  ownerUserId: string,
): Record<string, unknown> | null {
  if (!snapshot.exists) {
    return null;
  }

  const data = snapshot.data();

  if (
    !data ||
    data.userId !== ownerUserId ||
    (
      data.id !== undefined &&
      data.id !== snapshot.id
    )
  ) {
    return resourceIntegrityFailure();
  }

  return {
    ...data,
    id: snapshot.id,
    createdAt: normalizeResourceTimestamp(
      data.createdAt,
    ),
    updatedAt: normalizeResourceTimestamp(
      data.updatedAt,
    ),
  };
}

export async function discoverUncategorizedResources(
  collection: CollectionReference,
  request: ResourceDiscoveryRequest,
  project: (
    snapshot: DocumentSnapshot,
  ) => RelationshipResourceSummary,
): Promise<ResourceDiscoveryPage> {
  const validated =
    resourceDiscoveryRequestSchema.parse(request);

  if (validated.categoryId !== undefined) {
    return {
      items: [],
      nextCursor: null,
    };
  }

  let query = collection.orderBy(
    FieldPath.documentId(),
  );

  if (validated.afterId !== undefined) {
    query = query.startAfter(validated.afterId);
  }

  const snapshot = await query
    .limit(validated.limit + 1)
    .get();

  const hasMore =
    snapshot.docs.length > validated.limit;

  const items = snapshot.docs
    .slice(0, validated.limit)
    .map(project);

  return {
    items,
    nextCursor: hasMore
      ? items[items.length - 1].reference.resourceId
      : null,
  };
}
