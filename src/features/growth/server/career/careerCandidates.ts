import "server-only";

import type {
  GrowthCareerPlanningEntity,
  GrowthCareerDirection,
  GrowthCareerRole,
  GrowthCareerSkillRequirement,
  GrowthCareerHistory,
  GrowthCareerHistorySnapshot,
  GrowthCareerHistoryRevision,
} from "@/types/growth/career";

import type {
  GrowthCreateCareerDirectionPayload,
  GrowthCareerDirectionChanges,
  GrowthCreateCareerRolePayload,
  GrowthCareerRoleChanges,
  GrowthCreateCareerHistoryPayload,
} from "@/lib/validation/growth/careerMutations";

import {
  GROWTH_INITIAL_STATUSES,
} from "@/types/growth/lifecycle";

import {
  createGrowthEntityMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  createGrowthInitialRevisionMetadata,
  createGrowthRevisionPointer,
} from "@/features/growth/persistence/revisionMetadata";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthCareerHistorySnapshot,
} from "./careerHistoryLogic";

import {
  assertGrowthCareerPlanningActive,
} from "./careerPlanningLogic";

/* =========================================================
   Candidate construction contracts
========================================================= */

export interface GrowthCareerCandidateContext {
  readonly userId: string;
  readonly timestamp: string;
}

export interface GrowthCareerDirectionCreationCandidateInput {
  readonly entityId: string;
  readonly payload: GrowthCreateCareerDirectionPayload;
}

export interface GrowthCareerRoleCreationCandidateInput {
  readonly entityId: string;
  readonly payload: GrowthCreateCareerRolePayload;
}

export interface GrowthCareerHistoryCreationCandidateInput {
  readonly entityId: string;
  readonly revisionId: string;
  readonly operationId: string;
  readonly payload: GrowthCreateCareerHistoryPayload;
}

export interface GrowthCareerHistoryCreationCandidates {
  readonly entity: GrowthCareerHistory;
  readonly revision: GrowthCareerHistoryRevision;
}

type GrowthCareerPlanningCreationFields = Pick<
  GrowthCreateCareerDirectionPayload,
  | "title"
  | "description"
  | "notes"
  | "organization"
  | "tagIds"
  | "favorite"
>;

type GrowthCareerPlanningChanges = Pick<
  GrowthCareerDirectionChanges,
  | "title"
  | "description"
  | "notes"
  | "organization"
  | "tagIds"
  | "favorite"
>;

/* =========================================================
   Shared career planning creation
========================================================= */

function createCareerPlanningCandidate(
  context: GrowthCareerCandidateContext,
  entityId: string,
  payload: GrowthCareerPlanningCreationFields,
): GrowthCareerPlanningEntity {
  const candidate: GrowthCareerPlanningEntity = {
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

  if (payload.notes !== undefined) {
    candidate.notes = payload.notes;
  }

  if (payload.organization !== undefined) {
    candidate.organization =
      structuredClone(payload.organization);
  }

  return candidate;
}

/* =========================================================
   Career direction creation
========================================================= */

/**
 * Constructs a new active career direction from a
 * validated creation payload and trusted metadata.
 *
 * The initial lifecycle status is server-controlled.
 * Association validation and persistence are performed
 * separately by the authoritative execution layer.
 */
export function createGrowthCareerDirectionCandidate(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerDirectionCreationCandidateInput,
): GrowthCareerDirection {
  const { payload } = input;

  const candidate: GrowthCareerDirection = {
    ...createCareerPlanningCandidate(
      context,
      input.entityId,
      payload,
    ),

    status:
      GROWTH_INITIAL_STATUSES.careerDirection,

    skillIds: [...payload.skillIds],

    pathIds: [...payload.pathIds],
  };

  if (payload.motivation !== undefined) {
    candidate.motivation = payload.motivation;
  }

  if (payload.desiredOutcome !== undefined) {
    candidate.desiredOutcome =
      payload.desiredOutcome;
  }

  if (payload.targetDate !== undefined) {
    candidate.targetDate = payload.targetDate;
  }

  return candidate;
}

/* =========================================================
   Shared career planning updates
========================================================= */

/**
 * Applies explicitly supported editable fields.
 *
 * Undefined values preserve existing fields.
 * Null clears optional fields.
 * Supplied arrays replace existing arrays.
 *
 * Controlled metadata and lifecycle state are preserved.
 */
function createCareerPlanningUpdateCandidate<
  Entity extends GrowthCareerPlanningEntity,
>(
  stored: Entity,
  changes: GrowthCareerPlanningChanges,
): Entity {
  assertGrowthCareerPlanningActive(stored);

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

  return candidate;
}

/* =========================================================
   Career direction updates
========================================================= */

/**
 * Constructs a direction update candidate without
 * mutating the authoritative stored entity.
 *
 * Status changes, archive transitions, concurrency,
 * version advancement and persistence are handled
 * independently.
 */
export function createGrowthCareerDirectionUpdateCandidate(
  stored: GrowthCareerDirection,
  changes: GrowthCareerDirectionChanges,
): GrowthCareerDirection {
  const candidate =
    createCareerPlanningUpdateCandidate(
      stored,
      changes,
    );

  if (changes.motivation === null) {
    delete candidate.motivation;
  } else if (changes.motivation !== undefined) {
    candidate.motivation = changes.motivation;
  }

  if (changes.desiredOutcome === null) {
    delete candidate.desiredOutcome;
  } else if (changes.desiredOutcome !== undefined) {
    candidate.desiredOutcome =
      changes.desiredOutcome;
  }

  if (changes.targetDate === null) {
    delete candidate.targetDate;
  } else if (changes.targetDate !== undefined) {
    candidate.targetDate = changes.targetDate;
  }

  if (changes.skillIds !== undefined) {
    candidate.skillIds = [...changes.skillIds];
  }

  if (changes.pathIds !== undefined) {
    candidate.pathIds = [...changes.pathIds];
  }

  return candidate;
}

/* =========================================================
   Career skill requirement isolation
========================================================= */

/**
 * Copies validated skill requirements while preserving
 * their supplied ordering.
 *
 * Optional notes are omitted when absent.
 * Derived proficiency and readiness information must
 * never become part of a persisted requirement.
 */
function copyCareerSkillRequirements(
  requirements: readonly GrowthCareerSkillRequirement[],
): GrowthCareerSkillRequirement[] {
  return requirements.map((requirement) => ({
    skillId: requirement.skillId,

    requiredProficiency:
      requirement.requiredProficiency,

    ...(requirement.notes !== undefined
      ? { notes: requirement.notes }
      : {}),
  }));
}

/* =========================================================
   Career role creation
========================================================= */

/**
 * Constructs a new active career role from a validated
 * creation payload and trusted entity metadata.
 *
 * Skill requirements represent desired proficiency,
 * not the user's current assessed proficiency.
 *
 * Association validation and persistence are handled
 * independently by authoritative mutation execution.
 */
export function createGrowthCareerRoleCandidate(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerRoleCreationCandidateInput,
): GrowthCareerRole {
  const { payload } = input;

  const candidate: GrowthCareerRole = {
    ...createCareerPlanningCandidate(
      context,
      input.entityId,
      payload,
    ),

    directionIds: [...payload.directionIds],

    skillRequirements:
      copyCareerSkillRequirements(
        payload.skillRequirements,
      ),
  };

  if (payload.responsibilities !== undefined) {
    candidate.responsibilities =
      payload.responsibilities;
  }

  if (payload.qualifications !== undefined) {
    candidate.qualifications =
      payload.qualifications;
  }

  return candidate;
}

/* =========================================================
   Career role updates
========================================================= */

/**
 * Constructs an ordinary career role update candidate.
 *
 * Supplied skill requirements replace the existing
 * requirements in their entirety.
 *
 * Controlled metadata, archive visibility and unrelated
 * fields remain unchanged.
 */
export function createGrowthCareerRoleUpdateCandidate(
  stored: GrowthCareerRole,
  changes: GrowthCareerRoleChanges,
): GrowthCareerRole {
  const candidate =
    createCareerPlanningUpdateCandidate(
      stored,
      changes,
    );

  if (changes.responsibilities === null) {
    delete candidate.responsibilities;
  } else if (
    changes.responsibilities !== undefined
  ) {
    candidate.responsibilities =
      changes.responsibilities;
  }

  if (changes.qualifications === null) {
    delete candidate.qualifications;
  } else if (
    changes.qualifications !== undefined
  ) {
    candidate.qualifications =
      changes.qualifications;
  }

  if (changes.directionIds !== undefined) {
    candidate.directionIds = [
      ...changes.directionIds,
    ];
  }

  if (changes.skillRequirements !== undefined) {
    candidate.skillRequirements =
      copyCareerSkillRequirements(
        changes.skillRequirements,
      );
  }

  return candidate;
}

/* =========================================================
   Initial career history snapshot
========================================================= */

/**
 * Constructs the initial domain state of a professional
 * experience from a validated creation payload.
 *
 * Date precision is preserved. Unknown dates remain
 * absent rather than being replaced with invented dates.
 *
 * Revision reasons and controlled metadata are excluded
 * by the explicit historical snapshot constructor.
 */
function createInitialCareerHistorySnapshot(
  payload: GrowthCreateCareerHistoryPayload,
): GrowthCareerHistorySnapshot {
  return createGrowthCareerHistorySnapshot({
    ...payload,

    status: "recorded",
  });
}

/* =========================================================
   Career history creation candidates
========================================================= */

/**
 * Constructs the current career history entity and its
 * initial immutable revision.
 *
 * Identifiers and timestamps originate from trusted
 * mutation execution inputs.
 *
 * Both documents contain equivalent but independently
 * isolated domain snapshots.
 *
 * Association validation, complete document preparation,
 * authorization and atomic persistence remain separate
 * responsibilities of authoritative mutation execution.
 */
export function createGrowthCareerHistoryCandidates(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerHistoryCreationCandidateInput,
): GrowthCareerHistoryCreationCandidates {
  const { payload } = input;

  const metadata = createGrowthEntityMetadata({
    documentId: input.entityId,
    userId: context.userId,
    timestamp: context.timestamp,
  });

  const snapshot =
    createInitialCareerHistorySnapshot(payload);

  const revisionMetadata =
    createGrowthInitialRevisionMetadata({
      documentId: input.revisionId,

      userId: context.userId,

      entityType: "career-history",

      entityId: metadata.id,

      operationId: input.operationId,

      recordedAt: context.timestamp,

      action: "created",

      ...(payload.reason !== undefined
        ? { reason: payload.reason }
        : {}),
    });

  if (
    revisionMetadata.action !== "created" ||
    revisionMetadata.entityType !== "career-history"
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid initial career history revision metadata.",
    );
  }

  const revision: GrowthCareerHistoryRevision = {
    ...revisionMetadata,

    entityType: "career-history",

    snapshot:
      createGrowthCareerHistorySnapshot(snapshot),
  };

  const entity: GrowthCareerHistory = {
    ...metadata,

    ...createGrowthCareerHistorySnapshot(snapshot),

    ...createGrowthRevisionPointer(revision),
  };

  if (entity.version !== entity.revisionNumber) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Initial career history counters are inconsistent.",
    );
  }

  return {
    entity,
    revision,
  };
}
