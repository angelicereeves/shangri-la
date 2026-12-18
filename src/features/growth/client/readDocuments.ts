import type { z } from "zod";

import type {
  GrowthEntity,
} from "@/types/growth/common";

import {
  assertGrowthStoredEntityIntegrity,
} from "@/features/growth/persistence/entityIntegrity";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

export interface GrowthReadDocument {
  readonly id: string;
  readonly data: unknown;
}

export function parseGrowthReadDocuments<
  Schema extends z.ZodType<GrowthEntity>,
>(
  userId: string,
  documents: readonly GrowthReadDocument[],
  schema: Schema,
): z.output<Schema>[] {
  const identifiers = new Set<string>();

  return documents.map((document) => {
    const parsed = schema.safeParse(document.data);

    if (!parsed.success) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Invalid stored Growth document.",
      );
    }

    assertGrowthStoredEntityIntegrity(
      parsed.data,
      {
        documentId: document.id,
        userId,
      },
    );

    if (identifiers.has(document.id)) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Duplicate Growth document identifier.",
      );
    }

    identifiers.add(document.id);

    return parsed.data;
  });
}

export function compareGrowthReadText(
  first: string,
  second: string,
): number {
  return first < second
    ? -1
    : first > second
      ? 1
      : 0;
}
