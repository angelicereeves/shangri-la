import "server-only";

import { isDeepStrictEqual } from "node:util";

import type {
  GrowthInterest,
  GrowthDevelopmentArea,
} from "@/types/growth/personal";

import type {
  GrowthCareerDirection,
  GrowthCareerRole,
} from "@/types/growth/career";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  createGrowthProtectedFieldValidator,
} from "./growthProtectedFields";

import type {
  CollaborativeGrowthSimpleConfiguration,
} from "./growthSimpleConfigurationPayload";

export type GrowthSimpleConfigurationEntity =
  | GrowthInterest
  | GrowthDevelopmentArea
  | GrowthCareerDirection
  | GrowthCareerRole;

export type GrowthSimpleConfigurationUpdates =
  CollaborativeGrowthSimpleConfiguration["updates"];

const validateProtectedFields =
  createGrowthProtectedFieldValidator({
    editableFields: [
      "title",
      "description",
    ],
    derivedFields: [
      "normalizedTitle",
    ],
    metadataFields: [
      "version",
      "updatedAt",
    ],
  });

export interface GrowthSimpleConfigurationExpectation<
  Entity extends GrowthSimpleConfigurationEntity,
> {
  readonly candidate: Entity;
  readonly changed: boolean;
  readonly changedFields: readonly string[];
}

function integrityFailure(): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    "Invalid prepared collaborative Growth configuration.",
  );
}

export function calculateGrowthSimpleConfigurationExpectation<
  Entity extends GrowthSimpleConfigurationEntity,
>(
  stored: Entity,
  updates: GrowthSimpleConfigurationUpdates,
  timestamp: string,
): GrowthSimpleConfigurationExpectation<Entity> {
  const candidate = structuredClone(stored);

  if (updates.title !== undefined) {
    candidate.title = updates.title;
    candidate.normalizedTitle =
      normalizeGrowthText(updates.title);
  }

  if (updates.description === null) {
    delete candidate.description;
  } else if (updates.description !== undefined) {
    candidate.description = updates.description;
  }

  const changedFields: string[] = [];

  if (stored.title !== candidate.title) {
    changedFields.push("title");
  }

  if (
    stored.description !== candidate.description ||
    Object.hasOwn(stored, "description") !==
      Object.hasOwn(candidate, "description")
  ) {
    changedFields.push("description");
  }

  const changed = changedFields.length > 0;

  if (changed) {
    const nextVersion = stored.version + 1;

    if (!Number.isSafeInteger(nextVersion)) {
      integrityFailure();
    }

    candidate.version = nextVersion;
    candidate.updatedAt = timestamp;
  }

  return {
    candidate,
    changed,
    changedFields: Object.freeze(changedFields),
  };
}

export interface GrowthSimpleConfigurationIntegrityInput<
  Entity extends GrowthSimpleConfigurationEntity,
> {
  readonly stored: Entity;
  readonly proposed: Entity;
  readonly updates: GrowthSimpleConfigurationUpdates;
  readonly timestamp: string;

  readonly result: {
    readonly entityId: string;
    readonly version: number;
    readonly changed: boolean;
  };

  readonly writeCount: number;
}

export function assertGrowthSimpleConfigurationIntegrity<
  Entity extends GrowthSimpleConfigurationEntity,
>(
  input: GrowthSimpleConfigurationIntegrityInput<Entity>,
): GrowthSimpleConfigurationExpectation<Entity> {
  const {
    stored,
    proposed,
    updates,
    timestamp,
    result,
    writeCount,
  } = input;

  const expected =
    calculateGrowthSimpleConfigurationExpectation(
      stored,
      updates,
      timestamp,
    );

  validateProtectedFields(
    { ...stored },
    { ...proposed },
  );

  if (
    !isDeepStrictEqual(
      proposed,
      expected.candidate,
    )
  ) {
    integrityFailure();
  }

  if (
    result.entityId !== stored.id ||
    result.version !== expected.candidate.version ||
    result.changed !== expected.changed ||
    writeCount !== Number(expected.changed)
  ) {
    integrityFailure();
  }

  return expected;
}
