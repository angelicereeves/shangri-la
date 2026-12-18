import "server-only";

import type {
  GrowthPersonalEntity,
  GrowthInterest,
  GrowthDevelopmentArea,
} from "@/types/growth/personal";

import type {
  GrowthCreateInterestPayload,
  GrowthCreateDevelopmentAreaPayload,
  GrowthInterestChanges,
  GrowthDevelopmentAreaChanges,
} from "@/lib/validation/growth/personalMutations";

import {
  createGrowthEntityMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

/* =========================================================
   Candidate construction contracts
========================================================= */

export interface GrowthPersonalCandidateContext {
  readonly userId: string;
  readonly timestamp: string;
}

export interface GrowthInterestCreationCandidateInput {
  readonly entityId: string;
  readonly payload: GrowthCreateInterestPayload;
}

export interface GrowthDevelopmentAreaCreationCandidateInput {
  readonly entityId: string;
  readonly payload: GrowthCreateDevelopmentAreaPayload;
}

/* =========================================================
   Shared personal entity creation
========================================================= */

function createPersonalEntityCandidate(
  context: GrowthPersonalCandidateContext,
  entityId: string,
  payload: GrowthCreateInterestPayload,
): GrowthPersonalEntity {
  const candidate: GrowthPersonalEntity = {
    ...createGrowthEntityMetadata({
      documentId: entityId,
      userId: context.userId,
      timestamp: context.timestamp,
    }),

    title: payload.title,

    normalizedTitle:
      normalizeGrowthText(payload.title),

    favorite: payload.favorite,

    tagIds: [...payload.tagIds],
  };

  if (payload.description !== undefined) {
    candidate.description = payload.description;
  }

  if (payload.motivation !== undefined) {
    candidate.motivation = payload.motivation;
  }

  if (payload.notes !== undefined) {
    candidate.notes = payload.notes;
  }

  if (payload.organization !== undefined) {
    candidate.organization = {
      ...payload.organization,
    };
  }

  return candidate;
}

/* =========================================================
   Interest creation
========================================================= */

export function createGrowthInterestCandidate(
  context: GrowthPersonalCandidateContext,
  input: GrowthInterestCreationCandidateInput,
): GrowthInterest {
  return createPersonalEntityCandidate(
    context,
    input.entityId,
    input.payload,
  );
}

/* =========================================================
   Development area creation
========================================================= */

export function createGrowthDevelopmentAreaCandidate(
  context: GrowthPersonalCandidateContext,
  input: GrowthDevelopmentAreaCreationCandidateInput,
): GrowthDevelopmentArea {
  const candidate: GrowthDevelopmentArea =
    createPersonalEntityCandidate(
      context,
      input.entityId,
      input.payload,
    );

  if (input.payload.desiredOutcome !== undefined) {
    candidate.desiredOutcome =
      input.payload.desiredOutcome;
  }

  return candidate;
}

/* =========================================================
   Shared personal entity updates
========================================================= */

/**
 * Applies ordinary editable-field changes without
 * modifying the authoritative stored entity.
 *
 * Metadata advancement, lifecycle enforcement,
 * association validation and persistence remain
 * separate responsibilities.
 */
function createPersonalEntityUpdateCandidate<
  Entity extends GrowthPersonalEntity,
>(
  stored: Entity,
  changes: GrowthInterestChanges,
): Entity {
  const candidate = structuredClone(stored);

  if (changes.title !== undefined) {
    candidate.title = changes.title;

    candidate.normalizedTitle =
      normalizeGrowthText(changes.title);
  }

  if (changes.favorite !== undefined) {
    candidate.favorite = changes.favorite;
  }

  if (changes.tagIds !== undefined) {
    candidate.tagIds = [...changes.tagIds];
  }

  if (changes.description === null) {
    delete candidate.description;
  } else if (changes.description !== undefined) {
    candidate.description = changes.description;
  }

  if (changes.motivation === null) {
    delete candidate.motivation;
  } else if (changes.motivation !== undefined) {
    candidate.motivation = changes.motivation;
  }

  if (changes.notes === null) {
    delete candidate.notes;
  } else if (changes.notes !== undefined) {
    candidate.notes = changes.notes;
  }

  if (changes.organization === null) {
    delete candidate.organization;
  } else if (changes.organization !== undefined) {
    candidate.organization = {
      ...changes.organization,
    };
  }

  return candidate;
}

/* =========================================================
   Interest updates
========================================================= */

export function createGrowthInterestUpdateCandidate(
  stored: GrowthInterest,
  changes: GrowthInterestChanges,
): GrowthInterest {
  return createPersonalEntityUpdateCandidate(
    stored,
    changes,
  );
}

/* =========================================================
   Development area updates
========================================================= */

export function createGrowthDevelopmentAreaUpdateCandidate(
  stored: GrowthDevelopmentArea,
  changes: GrowthDevelopmentAreaChanges,
): GrowthDevelopmentArea {
  const candidate =
    createPersonalEntityUpdateCandidate(
      stored,
      changes,
    );

  if (changes.desiredOutcome === null) {
    delete candidate.desiredOutcome;
  } else if (changes.desiredOutcome !== undefined) {
    candidate.desiredOutcome =
      changes.desiredOutcome;
  }

  return candidate;
}

/* =========================================================
   Personal entity lifecycle candidates
========================================================= */

export function createGrowthPersonalLifecycleCandidate<
  Entity extends GrowthPersonalEntity,
>(
  context: GrowthPersonalCandidateContext,
  stored: Entity,
  transition: "archive" | "restore",
): Entity {
  const candidate = structuredClone(stored);

  if (transition === "archive") {
    candidate.archivedAt = context.timestamp;
  } else {
    delete candidate.archivedAt;
  }

  return candidate;
}
