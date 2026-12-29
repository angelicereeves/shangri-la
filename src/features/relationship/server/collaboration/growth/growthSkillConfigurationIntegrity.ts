import "server-only";

import { isDeepStrictEqual } from "node:util";

import type { GrowthSkill } from "@/types/growth/skills";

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
  CollaborativeGrowthSkillConfigurationUpdates,
} from "./growthSkillConfigurationPayload";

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

export interface GrowthSkillConfigurationExpectation {
  readonly candidate: GrowthSkill;
  readonly changed: boolean;
  readonly changedFields: readonly string[];
}

function integrityFailure(): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    "Invalid prepared collaborative Skill configuration.",
  );
}

/* =========================================================
   Independent authorized change calculation
========================================================= */

export function calculateGrowthSkillConfigurationExpectation(
  stored: GrowthSkill,
  updates: CollaborativeGrowthSkillConfigurationUpdates,
  timestamp: string,
): GrowthSkillConfigurationExpectation {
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

/* =========================================================
   Prepared canonical result verification
========================================================= */

export interface GrowthSkillConfigurationIntegrityInput {
  readonly stored: GrowthSkill;
  readonly proposed: GrowthSkill;

  readonly updates:
    CollaborativeGrowthSkillConfigurationUpdates;

  readonly timestamp: string;

  readonly result: {
    readonly entityId: string;
    readonly version: number;
    readonly changed: boolean;
  };

  readonly writeCount: number;
}

export function assertGrowthSkillConfigurationIntegrity(
  input: GrowthSkillConfigurationIntegrityInput,
): GrowthSkillConfigurationExpectation {
  const {
    stored,
    proposed,
    updates,
    timestamp,
    result,
    writeCount,
  } = input;

  const expected =
    calculateGrowthSkillConfigurationExpectation(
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
