import {
  getDocsFromServer,
} from "firebase/firestore";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  growthCollection,
} from "@/lib/firebase/growthReferences";

import {
  growthUserIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  throwIfRequestCancelled,
} from "@/lib/utils/requestCancellation";

import type {
  RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  buildGrowthOrganizationSnapshot,
} from "./organizationSnapshot";

import type {
  GrowthOrganizationSnapshot,
} from "./organizationSnapshot";

export interface GrowthOrganizationReadOptions
  extends RequestCancellationOptions {
  readonly archive?: GrowthArchiveFilter;
}

/**
 * Retrieves the owner's organization collections.
 *
 * Uses server reads to avoid presenting stale cached
 * records as authoritative organization state.
 */
export async function readGrowthOrganization(
  userId: string,
  options: GrowthOrganizationReadOptions = {},
): Promise<GrowthOrganizationSnapshot> {
  const {
    archive = "all",
    signal,
  } = options;

  throwIfRequestCancelled(signal);

  if (!growthUserIdSchema.safeParse(userId).success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth user identifier.",
    );
  }

  if (
    archive !== "all" &&
    archive !== "active" &&
    archive !== "archived"
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth archive filter.",
    );
  }

  const references = [
    growthCollection(
      userId,
      COLLECTIONS.GROWTH_DOMAINS,
    ),

    growthCollection(
      userId,
      COLLECTIONS.GROWTH_CATEGORIES,
    ),

    growthCollection(
      userId,
      COLLECTIONS.GROWTH_TAGS,
    ),
  ] as const;

  const [
    domains,
    categories,
    tags,
  ] = await Promise.all(
    references.map((reference) =>
      getDocsFromServer(reference),
    ),
  );

  throwIfRequestCancelled(signal);

  const result = buildGrowthOrganizationSnapshot(
    userId,
    {
      domains: domains.docs.map((document) => ({
        id: document.id,
        data: document.data(),
      })),

      categories: categories.docs.map((document) => ({
        id: document.id,
        data: document.data(),
      })),

      tags: tags.docs.map((document) => ({
        id: document.id,
        data: document.data(),
      })),
    },
    archive,
  );

  throwIfRequestCancelled(signal);

  return result;
}
