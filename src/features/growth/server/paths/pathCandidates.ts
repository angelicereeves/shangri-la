import "server-only";

import {
  GROWTH_INITIAL_PATH_PROGRESS,
  GROWTH_PATH_LIMITS,
} from "@/config/growthPaths";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import type {
  GrowthCreatePathPayload,
  GrowthCreatePathStepPayload,
  GrowthPathChanges,
  GrowthPathStepChanges,
} from "@/lib/validation/growth/pathMutations";

import {
  createGrowthEntityMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import type {
  GrowthPathPreparationContext,
} from "./pathMutationPreparation";

/* =========================================================
   Candidate construction contracts
========================================================= */

export interface GrowthPathCreationCandidateInput {
  readonly entityId: string;
  readonly payload: GrowthCreatePathPayload;
}

export interface GrowthPathStepCreationCandidateInput {
  readonly entityId: string;

  /**
   * Authoritative parent identity resolved by the
   * transaction execution layer.
   */
  readonly pathId: string;

  /**
   * Order resolved from the authoritative aggregate.
   */
  readonly order: number;

  readonly payload: GrowthCreatePathStepPayload;
}

/* =========================================================
   Development path creation
========================================================= */

/**
 * Constructs a new development path from validated input
 * and trusted execution metadata.
 *
 * Association validation, persistence preparation and
 * historical event creation remain separate responsibilities.
 */
export function createGrowthPathCandidate(
  context: GrowthPathPreparationContext,
  input: GrowthPathCreationCandidateInput,
): GrowthPath {
  const { payload } = input;

  const candidate: GrowthPath = {
    ...createGrowthEntityMetadata({
      documentId: input.entityId,
      userId: context.userId,
      timestamp: context.timestamp,
    }),

    title: payload.title,

    normalizedTitle:
      normalizeGrowthText(payload.title),

    tagIds: [...payload.tagIds],

    skillIds: [...payload.skillIds],

    favorite: payload.favorite,

    status: "planned",

    ...GROWTH_INITIAL_PATH_PROGRESS,

    eventSequence:
      GROWTH_PATH_LIMITS.initialEventSequence,
  };

  if (payload.description !== undefined) {
    candidate.description = payload.description;
  }

  if (payload.notes !== undefined) {
    candidate.notes = payload.notes;
  }

  if (payload.organization !== undefined) {
    candidate.organization = {
      ...payload.organization,
    };
  }

  if (payload.targetCompletionDate !== undefined) {
    candidate.targetCompletionDate =
      payload.targetCompletionDate;
  }

  return candidate;
}

/* =========================================================
   Development path step creation
========================================================= */

/**
 * Constructs a new step using trusted parent identity,
 * resolved ordering and execution metadata.
 *
 * Request concurrency fields are deliberately excluded
 * from the persisted candidate.
 */
export function createGrowthPathStepCandidate(
  context: GrowthPathPreparationContext,
  input: GrowthPathStepCreationCandidateInput,
): GrowthPathStep {
  const { payload } = input;

  const candidate: GrowthPathStep = {
    ...createGrowthEntityMetadata({
      documentId: input.entityId,
      userId: context.userId,
      timestamp: context.timestamp,
    }),

    pathId: input.pathId,

    title: payload.title,


    order: input.order,

    status: "not-started",

    dependencyIds: [...payload.dependencyIds],

    skillIds: [...payload.skillIds],

    learningItemIds: [...payload.learningItemIds],

    practiceSessionIds: [...payload.practiceSessionIds],
  };

  if (payload.description !== undefined) {
    candidate.description = payload.description;
  }

  if (payload.notes !== undefined) {
    candidate.notes = payload.notes;
  }

  if (payload.targetCompletionDate !== undefined) {
    candidate.targetCompletionDate =
      payload.targetCompletionDate;
  }

  return candidate;
}

/* =========================================================
   Editable development path fields
========================================================= */

/**
 * Applies ordinary editable-field changes without
 * modifying the authoritative stored entity.
 *
 * Metadata, lifecycle, progress and historical sequencing
 * remain controlled by their dedicated execution layers.
 */
export function createGrowthPathUpdateCandidate(
  stored: GrowthPath,
  changes: GrowthPathChanges,
): GrowthPath {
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

  if (changes.skillIds !== undefined) {
    candidate.skillIds = [...changes.skillIds];
  }

  if (changes.description === null) {
    delete candidate.description;
  } else if (changes.description !== undefined) {
    candidate.description = changes.description;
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

  if (changes.targetCompletionDate === null) {
    delete candidate.targetCompletionDate;
  } else if (
    changes.targetCompletionDate !== undefined
  ) {
    candidate.targetCompletionDate =
      changes.targetCompletionDate;
  }

  return candidate;
}

/* =========================================================
   Editable development path step fields
========================================================= */

/**
 * Applies ordinary step edits without changing parent
 * identity, ordering, dependencies or lifecycle state.
 *
 * Version advancement and aggregate coordination are
 * handled by mutation preparation.
 */
export function createGrowthPathStepUpdateCandidate(
  stored: GrowthPathStep,
  changes: GrowthPathStepChanges,
): GrowthPathStep {
  const candidate = structuredClone(stored);

  if (changes.title !== undefined) {
    candidate.title = changes.title;

  }

  if (changes.skillIds !== undefined) {
    candidate.skillIds = [...changes.skillIds];
  }

  if (changes.learningItemIds !== undefined) {
    candidate.learningItemIds = [
      ...changes.learningItemIds,
    ];
  }

  if (changes.practiceSessionIds !== undefined) {
    candidate.practiceSessionIds = [
      ...changes.practiceSessionIds,
    ];
  }

  if (changes.description === null) {
    delete candidate.description;
  } else if (changes.description !== undefined) {
    candidate.description = changes.description;
  }

  if (changes.notes === null) {
    delete candidate.notes;
  } else if (changes.notes !== undefined) {
    candidate.notes = changes.notes;
  }

  if (changes.targetCompletionDate === null) {
    delete candidate.targetCompletionDate;
  } else if (
    changes.targetCompletionDate !== undefined
  ) {
    candidate.targetCompletionDate =
      changes.targetCompletionDate;
  }

  return candidate;
}
