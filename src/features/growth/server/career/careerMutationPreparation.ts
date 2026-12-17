import "server-only";

import { isDeepStrictEqual } from "node:util";

import type {
  GrowthCareerDirection,
  GrowthCareerRole,
  GrowthCareerPlanningEntity,
} from "@/types/growth/career";

import type {
  GrowthFirestoreObject,
} from "@/lib/firebase/growthSerialization";

import {
  growthCareerDirectionSchema,
  growthCareerRoleSchema,
} from "@/lib/validation/growth/career";

import {
  createGrowthEntityMetadata,
  resolveGrowthEntityUpdateMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  GROWTH_INITIAL_STATUSES,
} from "@/types/growth/lifecycle";

import {
  prepareGrowthEntityDocument,
} from "@/features/growth/persistence/immutableMetadata";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  assertGrowthExpectedVersion,
} from "@/features/growth/shared/concurrency";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertCanonicalGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

import type {
  GrowthCareerCandidateContext,
} from "./careerCandidates";

import {
  assertGrowthCareerPlanningActive,
  applyGrowthCareerDirectionStatus,
  createGrowthCareerPlanningLifecycleCandidate,
} from "./careerPlanningLogic";

import type {
  GrowthCareerPlanningTransition,
} from "./careerPlanningLogic";

import type {
  GrowthCareerDirectionStatus,
} from "@/types/growth/lifecycle";

/* =========================================================
   Preparation contracts
========================================================= */

export interface GrowthCareerMutationPreparationInput<
  Entity extends GrowthCareerPlanningEntity,
> {
  readonly documentId: string;
  readonly stored: Entity;
  readonly candidate: Entity;
  readonly expectedVersion: number;
}

export type GrowthPreparedCareerMutation<Entity> =
  | {
      readonly entity: Entity;
      readonly changed: false;
      readonly document: null;
    }
  | {
      readonly entity: Entity;
      readonly changed: true;
      readonly document: GrowthFirestoreObject;
    };

/* =========================================================
   Protected planning metadata
========================================================= */

const protectedPlanningFields = [
  "id",
  "userId",
  "schemaVersion",
  "version",
  "createdAt",
  "updatedAt",
  "archivedAt",
] as const;

function assertProtectedPlanningFields(
  stored: GrowthCareerPlanningEntity,
  candidate: GrowthCareerPlanningEntity,
): void {
  for (const field of protectedPlanningFields) {
    if (
      Object.hasOwn(stored, field) !==
        Object.hasOwn(candidate, field) ||
      stored[field] !== candidate[field]
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        `Career mutation contains unexpected controlled metadata: ${field}.`,
      );
    }
  }
}

/* =========================================================
   Authoritative planning mutation validation
========================================================= */

function assertPlanningMutationIntegrity<
  Entity extends GrowthCareerPlanningEntity,
>(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerMutationPreparationInput<Entity>,
): void {
  const { stored, candidate } = input;

  if (
    stored.id !== input.documentId ||
    stored.userId !== context.userId ||
    candidate.id !== input.documentId ||
    candidate.userId !== context.userId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career mutation contains unexpected entity identity.",
    );
  }

  assertProtectedPlanningFields(stored, candidate);

  assertGrowthExpectedVersion(
    stored.version,
    input.expectedVersion,
  );

  assertGrowthCareerPlanningActive(stored);

  assertCanonicalGrowthTimestamp(context.timestamp);

  if (context.timestamp < stored.updatedAt) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career mutation timestamp precedes its previous update.",
    );
  }
}

/* =========================================================
   Career direction mutation preparation
========================================================= */

export function prepareGrowthCareerDirectionMutation(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerMutationPreparationInput<
    GrowthCareerDirection
  >,
): GrowthPreparedCareerMutation<GrowthCareerDirection> {
  const stored = parseCanonicalGrowthDocument(
    input.stored,
    growthCareerDirectionSchema,
  );

  const candidate = parseCanonicalGrowthDocument(
    input.candidate,
    growthCareerDirectionSchema,
  );

  assertPlanningMutationIntegrity(context, input);

  if (stored.status !== candidate.status) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Ordinary career direction mutations cannot change lifecycle status.",
    );
  }

  const changed = !isDeepStrictEqual(
    stored,
    candidate,
  );

  const metadata =
    resolveGrowthEntityUpdateMetadata({
      stored,
      documentId: input.documentId,
      userId: context.userId,
      expectedVersion: input.expectedVersion,
      changed,
      timestamp: context.timestamp,
    });

  if (!changed) {
    return {
      entity: structuredClone(stored),
      changed: false,
      document: null,
    };
  }

  const document = prepareGrowthEntityDocument(
    {
      ...candidate,
      ...metadata,
    },
    growthCareerDirectionSchema,
    metadata,
  );

  return {
    entity: parseCanonicalGrowthDocument(
      document,
      growthCareerDirectionSchema,
    ),
    changed: true,
    document,
  };
}

/* =========================================================
   Career role mutation preparation
========================================================= */

export function prepareGrowthCareerRoleMutation(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerMutationPreparationInput<
    GrowthCareerRole
  >,
): GrowthPreparedCareerMutation<GrowthCareerRole> {
  const stored = parseCanonicalGrowthDocument(
    input.stored,
    growthCareerRoleSchema,
  );

  const candidate = parseCanonicalGrowthDocument(
    input.candidate,
    growthCareerRoleSchema,
  );

  assertPlanningMutationIntegrity(context, input);

  const changed = !isDeepStrictEqual(
    stored,
    candidate,
  );

  const metadata =
    resolveGrowthEntityUpdateMetadata({
      stored,
      documentId: input.documentId,
      userId: context.userId,
      expectedVersion: input.expectedVersion,
      changed,
      timestamp: context.timestamp,
    });

  if (!changed) {
    return {
      entity: structuredClone(stored),
      changed: false,
      document: null,
    };
  }

  const document = prepareGrowthEntityDocument(
    {
      ...candidate,
      ...metadata,
    },
    growthCareerRoleSchema,
    metadata,
  );

  return {
    entity: parseCanonicalGrowthDocument(
      document,
      growthCareerRoleSchema,
    ),
    changed: true,
    document,
  };
}

/* =========================================================
   Creation preparation contracts
========================================================= */

export interface GrowthCareerCreationPreparationInput<
  Entity extends GrowthCareerPlanningEntity,
> {
  readonly documentId: string;
  readonly candidate: Entity;
}

export interface GrowthPreparedCareerChangedEntity<Entity> {
  readonly entity: Entity;
  readonly changed: true;
  readonly document: GrowthFirestoreObject;
}

export type GrowthPreparedCareerCreation<Entity> =
  GrowthPreparedCareerChangedEntity<Entity>;

/* =========================================================
   Initial career planning lifecycle
========================================================= */

function assertInitialCareerPlanningLifecycle(
  candidate: GrowthCareerPlanningEntity,
): void {
  if (Object.hasOwn(candidate, "archivedAt")) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "A new career planning entity cannot be archived.",
    );
  }
}

/* =========================================================
   Career direction creation preparation
========================================================= */

export function prepareGrowthCareerDirectionCreation(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerCreationPreparationInput<
    GrowthCareerDirection
  >,
): GrowthPreparedCareerCreation<GrowthCareerDirection> {
  const candidate = parseCanonicalGrowthDocument(
    input.candidate,
    growthCareerDirectionSchema,
  );

  assertInitialCareerPlanningLifecycle(candidate);

  if (
    candidate.status !==
    GROWTH_INITIAL_STATUSES.careerDirection
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid initial career direction status.",
    );
  }

  const metadata = createGrowthEntityMetadata({
    documentId: input.documentId,
    userId: context.userId,
    timestamp: context.timestamp,
  });

  const document = prepareGrowthEntityDocument(
    candidate,
    growthCareerDirectionSchema,
    metadata,
  );

  return {
    entity: parseCanonicalGrowthDocument(
      document,
      growthCareerDirectionSchema,
    ),
    changed: true,
    document,
  };
}

/* =========================================================
   Career role creation preparation
========================================================= */

export function prepareGrowthCareerRoleCreation(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerCreationPreparationInput<
    GrowthCareerRole
  >,
): GrowthPreparedCareerCreation<GrowthCareerRole> {
  const candidate = parseCanonicalGrowthDocument(
    input.candidate,
    growthCareerRoleSchema,
  );

  assertInitialCareerPlanningLifecycle(candidate);

  const metadata = createGrowthEntityMetadata({
    documentId: input.documentId,
    userId: context.userId,
    timestamp: context.timestamp,
  });

  const document = prepareGrowthEntityDocument(
    candidate,
    growthCareerRoleSchema,
    metadata,
  );

  return {
    entity: parseCanonicalGrowthDocument(
      document,
      growthCareerRoleSchema,
    ),
    changed: true,
    document,
  };
}

/* =========================================================
   Lifecycle preparation contracts
========================================================= */

export interface GrowthCareerLifecyclePreparationInput<
  Entity extends GrowthCareerPlanningEntity,
> {
  readonly documentId: string;
  readonly stored: Entity;
  readonly expectedVersion: number;
}

export interface GrowthCareerDirectionStatusPreparationInput
  extends GrowthCareerLifecyclePreparationInput<
    GrowthCareerDirection
  > {
  readonly status: GrowthCareerDirectionStatus;
}

export interface GrowthCareerPlanningTransitionPreparationInput<
  Entity extends GrowthCareerPlanningEntity,
> extends GrowthCareerLifecyclePreparationInput<Entity> {
  readonly transition: GrowthCareerPlanningTransition;
}

/* =========================================================
   Authoritative lifecycle state validation
========================================================= */

function assertCareerLifecyclePreparationIntegrity<
  Entity extends GrowthCareerPlanningEntity,
>(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerLifecyclePreparationInput<Entity>,
): void {
  if (
    input.stored.id !== input.documentId ||
    input.stored.userId !== context.userId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career lifecycle mutation contains unexpected entity identity.",
    );
  }

  assertGrowthExpectedVersion(
    input.stored.version,
    input.expectedVersion,
  );

  assertCanonicalGrowthTimestamp(context.timestamp);

  if (context.timestamp < input.stored.updatedAt) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Career lifecycle timestamp precedes its previous update.",
    );
  }
}

/* =========================================================
   Career direction status preparation
========================================================= */

export function prepareGrowthCareerDirectionStatus(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerDirectionStatusPreparationInput,
): GrowthPreparedCareerMutation<GrowthCareerDirection> {
  const stored = parseCanonicalGrowthDocument(
    input.stored,
    growthCareerDirectionSchema,
  );

  assertCareerLifecyclePreparationIntegrity(
    context,
    input,
  );

  const { candidate, changed } =
    applyGrowthCareerDirectionStatus(
      stored,
      input.status,
    );

  const validatedCandidate =
    parseCanonicalGrowthDocument(
      candidate,
      growthCareerDirectionSchema,
    );

  const metadata =
    resolveGrowthEntityUpdateMetadata({
      stored,
      documentId: input.documentId,
      userId: context.userId,
      expectedVersion: input.expectedVersion,
      changed,
      timestamp: context.timestamp,
    });

  if (!changed) {
    return {
      entity: structuredClone(stored),
      changed: false,
      document: null,
    };
  }

  const document = prepareGrowthEntityDocument(
    {
      ...validatedCandidate,
      ...metadata,
    },
    growthCareerDirectionSchema,
    metadata,
  );

  return {
    entity: parseCanonicalGrowthDocument(
      document,
      growthCareerDirectionSchema,
    ),
    changed: true,
    document,
  };
}

/* =========================================================
   Career direction archive and restore preparation
========================================================= */

export function prepareGrowthCareerDirectionLifecycle(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerPlanningTransitionPreparationInput<
    GrowthCareerDirection
  >,
): GrowthPreparedCareerChangedEntity<GrowthCareerDirection> {
  const stored = parseCanonicalGrowthDocument(
    input.stored,
    growthCareerDirectionSchema,
  );

  assertCareerLifecyclePreparationIntegrity(
    context,
    input,
  );

  const candidate =
    createGrowthCareerPlanningLifecycleCandidate(
      stored,
      input.transition,
      context.timestamp,
    );

  const metadata =
    resolveGrowthEntityUpdateMetadata({
      stored,
      documentId: input.documentId,
      userId: context.userId,
      expectedVersion: input.expectedVersion,
      changed: true,
      timestamp: context.timestamp,
    });

  const document = prepareGrowthEntityDocument(
    {
      ...candidate,
      ...metadata,
    },
    growthCareerDirectionSchema,
    metadata,
  );

  return {
    entity: parseCanonicalGrowthDocument(
      document,
      growthCareerDirectionSchema,
    ),
    changed: true,
    document,
  };
}

/* =========================================================
   Career role archive and restore preparation
========================================================= */

export function prepareGrowthCareerRoleLifecycle(
  context: GrowthCareerCandidateContext,
  input: GrowthCareerPlanningTransitionPreparationInput<
    GrowthCareerRole
  >,
): GrowthPreparedCareerChangedEntity<GrowthCareerRole> {
  const stored = parseCanonicalGrowthDocument(
    input.stored,
    growthCareerRoleSchema,
  );

  assertCareerLifecyclePreparationIntegrity(
    context,
    input,
  );

  const candidate =
    createGrowthCareerPlanningLifecycleCandidate(
      stored,
      input.transition,
      context.timestamp,
    );

  const metadata =
    resolveGrowthEntityUpdateMetadata({
      stored,
      documentId: input.documentId,
      userId: context.userId,
      expectedVersion: input.expectedVersion,
      changed: true,
      timestamp: context.timestamp,
    });

  const document = prepareGrowthEntityDocument(
    {
      ...candidate,
      ...metadata,
    },
    growthCareerRoleSchema,
    metadata,
  );

  return {
    entity: parseCanonicalGrowthDocument(
      document,
      growthCareerRoleSchema,
    ),
    changed: true,
    document,
  };
}
