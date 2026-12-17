import "server-only";

import { isDeepStrictEqual } from "node:util";

import type {
  GrowthCareerHistory,
  GrowthCareerHistorySnapshot,
} from "@/types/growth/career";

import type {
  GrowthCareerHistoryChanges,
} from "@/lib/validation/growth/careerMutations";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Career history correction contracts
========================================================= */

export interface GrowthCareerHistoryChange {
  readonly candidate: GrowthCareerHistory;
  readonly changed: boolean;
}

/* =========================================================
   Historical lifecycle restrictions
========================================================= */

export function assertGrowthCareerHistoryRecorded(
  stored: GrowthCareerHistory,
): void {
  if (stored.status !== "recorded") {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Voided career history must be restored before modification.",
    );
  }
}

export function assertGrowthCareerHistoryVoided(
  stored: GrowthCareerHistory,
): void {
  if (stored.status !== "voided") {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Career history is already recorded.",
    );
  }
}

/* =========================================================
   Career history corrections
========================================================= */

/**
 * Applies validated partial changes to an authoritative
 * career history record.
 *
 * Omitted fields are preserved.
 * Explicit null clears optional fields.
 * Supplied association arrays replace existing arrays.
 *
 * Controlled metadata and revision pointers remain
 * unchanged until authoritative execution.
 *
 * Complete candidate validation is performed by the
 * execution layer before persistence.
 */
export function applyGrowthCareerHistoryChanges(
  stored: GrowthCareerHistory,
  changes: GrowthCareerHistoryChanges,
): GrowthCareerHistoryChange {
  assertGrowthCareerHistoryRecorded(stored);

  const candidate = structuredClone(stored);

  if (changes.title !== undefined) {
    candidate.title = changes.title;
  }

  if (changes.organizationName === null) {
    delete candidate.organizationName;
  } else if (
    changes.organizationName !== undefined
  ) {
    candidate.organizationName =
      changes.organizationName;
  }

  if (changes.experienceType !== undefined) {
    candidate.experienceType =
      changes.experienceType;
  }

  if (changes.location === null) {
    delete candidate.location;
  } else if (changes.location !== undefined) {
    candidate.location = changes.location;
  }

  if (changes.startDate === null) {
    delete candidate.startDate;
  } else if (changes.startDate !== undefined) {
    candidate.startDate =
      structuredClone(changes.startDate);
  }

  if (changes.endDate === null) {
    delete candidate.endDate;
  } else if (changes.endDate !== undefined) {
    candidate.endDate =
      structuredClone(changes.endDate);
  }

  if (changes.isCurrent !== undefined) {
    candidate.isCurrent = changes.isCurrent;
  }

  if (changes.description === null) {
    delete candidate.description;
  } else if (changes.description !== undefined) {
    candidate.description = changes.description;
  }

  if (changes.responsibilities === null) {
    delete candidate.responsibilities;
  } else if (
    changes.responsibilities !== undefined
  ) {
    candidate.responsibilities =
      changes.responsibilities;
  }

  if (changes.accomplishments === null) {
    delete candidate.accomplishments;
  } else if (
    changes.accomplishments !== undefined
  ) {
    candidate.accomplishments =
      changes.accomplishments;
  }

  if (changes.notes === null) {
    delete candidate.notes;
  } else if (changes.notes !== undefined) {
    candidate.notes = changes.notes;
  }

  if (changes.organization === null) {
    delete candidate.organization;
  } else if (changes.organization !== undefined) {
    candidate.organization =
      structuredClone(changes.organization);
  }

  if (changes.directionIds !== undefined) {
    candidate.directionIds = [
      ...changes.directionIds,
    ];
  }

  if (changes.roleIds !== undefined) {
    candidate.roleIds = [...changes.roleIds];
  }

  if (changes.skillIds !== undefined) {
    candidate.skillIds = [...changes.skillIds];
  }

  if (changes.tagIds !== undefined) {
    candidate.tagIds = [...changes.tagIds];
  }

  return {
    candidate,
    changed: !isDeepStrictEqual(
      stored,
      candidate,
    ),
  };
}

/* =========================================================
   Career history voiding
========================================================= */

export function voidGrowthCareerHistory(
  stored: GrowthCareerHistory,
): GrowthCareerHistory {
  assertGrowthCareerHistoryRecorded(stored);

  const candidate = structuredClone(stored);

  candidate.status = "voided";

  return candidate;
}

/* =========================================================
   Career history restoration
========================================================= */

export function restoreGrowthCareerHistory(
  stored: GrowthCareerHistory,
): GrowthCareerHistory {
  assertGrowthCareerHistoryVoided(stored);

  const candidate = structuredClone(stored);

  candidate.status = "recorded";

  return candidate;
}

/* =========================================================
   Historical snapshot construction
========================================================= */

/**
 * Extracts only explicitly supported domain fields.
 *
 * Entity identity, ownership, timestamps, entity versions,
 * revision pointers and operation metadata are excluded.
 *
 * Nested values are isolated from the source record.
 */
export function createGrowthCareerHistorySnapshot(
  history: GrowthCareerHistorySnapshot,
): GrowthCareerHistorySnapshot {
  const snapshot: GrowthCareerHistorySnapshot = {
    title: history.title,

    experienceType: history.experienceType,

    isCurrent: history.isCurrent,

    directionIds: [...history.directionIds],

    roleIds: [...history.roleIds],

    skillIds: [...history.skillIds],

    tagIds: [...history.tagIds],

    status: history.status,
  };

  if (history.organizationName !== undefined) {
    snapshot.organizationName =
      history.organizationName;
  }

  if (history.location !== undefined) {
    snapshot.location = history.location;
  }

  if (history.startDate !== undefined) {
    snapshot.startDate =
      structuredClone(history.startDate);
  }

  if (history.endDate !== undefined) {
    snapshot.endDate =
      structuredClone(history.endDate);
  }

  if (history.description !== undefined) {
    snapshot.description = history.description;
  }

  if (history.responsibilities !== undefined) {
    snapshot.responsibilities =
      history.responsibilities;
  }

  if (history.accomplishments !== undefined) {
    snapshot.accomplishments =
      history.accomplishments;
  }

  if (history.notes !== undefined) {
    snapshot.notes = history.notes;
  }

  if (history.organization !== undefined) {
    snapshot.organization =
      structuredClone(history.organization);
  }

  return snapshot;
}
