import "server-only";

import {
  assertGrowthPathReferenceIdentity,
  assertGrowthPathStepReferenceIdentity,
} from "./pathMutationReferences";

import {
  assertGrowthPathCandidateStructure,
} from "./pathMutationStructure";

import {
  assertGrowthExpectedVersion,
} from "@/features/growth/shared/concurrency";

import {
  hasGrowthPathMutationChanges,
  hasGrowthPathStepMutationChanges,
} from "./pathMutationChanges";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import type {
  GrowthFirestoreObject,
} from "@/lib/firebase/growthSerialization";

import {
  growthPathSchema,
  growthPathStepSchema,
} from "@/lib/validation/growth/paths";

import {
  createGrowthEntityMetadata,
  resolveGrowthEntityUpdateMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  prepareGrowthEntityDocument,
} from "@/features/growth/persistence/immutableMetadata";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthPathMutationIntegrity,
  assertGrowthPathStepMutationIntegrity,
} from "./pathMutationIntegrity";

import {
  resolveGrowthPathMutationVersion,
  resolveGrowthPathStepCreationVersions,
  resolveGrowthPathStepMutationVersions,
} from "./pathMutationVersions";

import type {
  GrowthLoadedPath,
  GrowthLoadedPathStep,
} from "./pathPersistence";

/* =========================================================
   Preparation contracts
========================================================= */

export interface GrowthPathPreparationContext {
  readonly userId: string;
  readonly timestamp: string;
}

export interface GrowthPreparedMutationEntity<Entity> {
  readonly entity: Entity;
  readonly changed: boolean;
  readonly document: GrowthFirestoreObject | null;
}

export interface GrowthPathMutationPreparationInput {
  readonly loaded: GrowthLoadedPath;
  readonly candidate: GrowthPath;
  readonly expectedVersion: number;
}

export interface GrowthPathStepMutationPreparationInput {
  readonly path: GrowthLoadedPath;
  readonly step: GrowthLoadedPathStep;

  readonly pathCandidate: GrowthPath;
  readonly stepCandidate: GrowthPathStep;

  readonly expectedPathVersion: number;
  readonly expectedStepVersion: number;
}

export interface GrowthPreparedPathStepMutation {
  readonly path: GrowthPreparedMutationEntity<GrowthPath>;
  readonly step: GrowthPreparedMutationEntity<GrowthPathStep>;
  readonly changed: boolean;
}

/* =========================================================
   Trusted path document preparation
========================================================= */

function preparePathDocument(
  context: GrowthPathPreparationContext,
  loaded: GrowthLoadedPath,
  candidate: GrowthPath,
  expectedVersion: number,
  changed: boolean,
  resolvedVersion: number,
): GrowthPreparedMutationEntity<GrowthPath> {
  const metadata =
    resolveGrowthEntityUpdateMetadata({
      stored: loaded.entity,
      documentId: loaded.reference.id,
      userId: context.userId,
      expectedVersion,
      changed,
      timestamp: context.timestamp,
    });

  if (metadata.version !== resolvedVersion) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Development path version resolution is inconsistent.",
    );
  }

  if (!changed) {
    return {
      entity: structuredClone(loaded.entity),
      changed: false,
      document: null,
    };
  }

  const entity = {
    ...candidate,
    ...metadata,
  };

  const document = prepareGrowthEntityDocument(
    entity,
    growthPathSchema,
    metadata,
  );

  return {
    entity: parseCanonicalGrowthDocument(
      document,
      growthPathSchema,
    ),
    changed: true,
    document,
  };
}

/* =========================================================
   Trusted step document preparation
========================================================= */

function prepareStepDocument(
  context: GrowthPathPreparationContext,
  loaded: GrowthLoadedPathStep,
  candidate: GrowthPathStep,
  expectedVersion: number,
  changed: boolean,
  resolvedVersion: number,
): GrowthPreparedMutationEntity<GrowthPathStep> {
  const metadata =
    resolveGrowthEntityUpdateMetadata({
      stored: loaded.entity,
      documentId: loaded.reference.id,
      userId: context.userId,
      expectedVersion,
      changed,
      timestamp: context.timestamp,
    });

  if (metadata.version !== resolvedVersion) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Development path step version resolution is inconsistent.",
    );
  }

  if (!changed) {
    return {
      entity: structuredClone(loaded.entity),
      changed: false,
      document: null,
    };
  }

  const entity = {
    ...candidate,
    ...metadata,
  };

  const document = prepareGrowthEntityDocument(
    entity,
    growthPathStepSchema,
    metadata,
  );

  return {
    entity: parseCanonicalGrowthDocument(
      document,
      growthPathStepSchema,
    ),
    changed: true,
    document,
  };
}

/* =========================================================
   Standalone path mutation preparation
========================================================= */

export function prepareGrowthPathMutation(
  context: GrowthPathPreparationContext,
  input: GrowthPathMutationPreparationInput,
): GrowthPreparedMutationEntity<GrowthPath> {
  const stored = input.loaded.entity;

  assertGrowthPathMutationIntegrity(
    stored,
    input.candidate,
    input.loaded.reference?.id,
    context.userId,
  );

  assertGrowthPathReferenceIdentity(
    input.loaded.reference,
    {
      userId: context.userId,
      entityId: stored.id,
    },
  );

  assertGrowthExpectedVersion(
    stored.version,
    input.expectedVersion,
  );

  const changed = hasGrowthPathMutationChanges(
    stored,
    input.candidate,
    context.timestamp,
  );

  const versions =
    resolveGrowthPathMutationVersion({
      currentVersion: stored.version,
      expectedVersion: input.expectedVersion,
      changed,
    });

  return preparePathDocument(
    context,
    input.loaded,
    input.candidate,
    input.expectedVersion,
    versions.pathChanged,
    versions.pathVersion,
  );
}

/* =========================================================
   Existing step aggregate mutation preparation
========================================================= */

export function prepareGrowthPathStepMutation(
  context: GrowthPathPreparationContext,
  input: GrowthPathStepMutationPreparationInput,
): GrowthPreparedPathStepMutation {
  const storedPath = input.path.entity;
  const storedStep = input.step.entity;

  assertGrowthPathMutationIntegrity(
    storedPath,
    input.pathCandidate,
    input.path.reference?.id,
    context.userId,
  );

  assertGrowthPathStepMutationIntegrity(
    storedStep,
    input.stepCandidate,
    input.step.reference?.id,
    context.userId,
  );

  assertGrowthPathReferenceIdentity(
    input.path.reference,
    {
      userId: context.userId,
      entityId: storedPath.id,
    },
  );

  assertGrowthPathStepReferenceIdentity(
    input.step.reference,
    {
      userId: context.userId,
      entityId: storedStep.id,
    },
  );

  if (storedStep.pathId !== storedPath.id) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Development path step belongs to an unexpected aggregate.",
    );
  }

  assertGrowthExpectedVersion(
    storedPath.version,
    input.expectedPathVersion,
  );

  assertGrowthExpectedVersion(
    storedStep.version,
    input.expectedStepVersion,
  );

  const pathDomainChanged =
    hasGrowthPathMutationChanges(
      storedPath,
      input.pathCandidate,
      context.timestamp,
    );

  const stepChanged =
    hasGrowthPathStepMutationChanges(
      storedStep,
      input.stepCandidate,
      context.timestamp,
    );

  const versions =
    resolveGrowthPathStepMutationVersions({
      currentPathVersion: storedPath.version,
      expectedPathVersion: input.expectedPathVersion,
      currentStepVersion: storedStep.version,
      expectedStepVersion: input.expectedStepVersion,
      pathChanged: pathDomainChanged,
      stepChanged,
    });

  const path = preparePathDocument(
    context,
    input.path,
    input.pathCandidate,
    input.expectedPathVersion,
    versions.pathChanged,
    versions.pathVersion,
  );

  const step = prepareStepDocument(
    context,
    input.step,
    input.stepCandidate,
    input.expectedStepVersion,
    versions.stepChanged,
    versions.stepVersion,
  );

  return {
    path,
    step,
    changed: versions.changed,
  };
}

/* =========================================================
   Step creation preparation contracts
========================================================= */

export interface GrowthPathStepCreationPreparationInput {
  readonly path: GrowthLoadedPath;
  readonly pathCandidate: GrowthPath;

  readonly stepId: string;
  readonly stepCandidate: GrowthPathStep;

  readonly expectedPathVersion: number;
}

export interface GrowthPreparedPathStepCreation {
  readonly path: {
    readonly entity: GrowthPath;
    readonly changed: true;
    readonly document: GrowthFirestoreObject;
  };

  readonly step: {
    readonly entity: GrowthPathStep;
    readonly changed: true;
    readonly document: GrowthFirestoreObject;
  };

  readonly changed: true;
}

/* =========================================================
   Development path step creation preparation
========================================================= */

export function prepareGrowthPathStepCreation(
  context: GrowthPathPreparationContext,
  input: GrowthPathStepCreationPreparationInput,
): GrowthPreparedPathStepCreation {
  const storedPath = input.path.entity;

  assertGrowthPathMutationIntegrity(
    storedPath,
    input.pathCandidate,
    input.path.reference?.id,
    context.userId,
  );

  assertGrowthPathReferenceIdentity(
    input.path.reference,
    {
      userId: context.userId,
      entityId: storedPath.id,
    },
  );

  /*
   * Validate authoritative parent state independently.
   * A creation candidate must never repair or conceal
   * corruption in the stored parent document.
   */

  parseCanonicalGrowthDocument(
    storedPath,
    growthPathSchema,
  );

  assertGrowthPathCandidateStructure(
    input.stepCandidate,
  );

  if (
    input.stepCandidate.pathId !== storedPath.id
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "New development path step belongs to an unexpected aggregate.",
    );
  }

  const versions =
    resolveGrowthPathStepCreationVersions({
      currentPathVersion: storedPath.version,
      expectedPathVersion: input.expectedPathVersion,
    });

  /*
   * Construct trusted creation metadata independently
   * of the supplied step candidate.
   */

  const metadata = createGrowthEntityMetadata({
    documentId: input.stepId,
    userId: context.userId,
    timestamp: context.timestamp,
  });

  if (metadata.version !== versions.stepVersion) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Development path step creation version is inconsistent.",
    );
  }

  /*
   * A new step must begin active and not started.
   * Completion and archival require separate mutations.
   */

  if (
    input.stepCandidate.status !== "not-started" ||
    input.stepCandidate.archivedAt !== undefined ||
    input.stepCandidate.completedAt !== undefined
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid initial development path step lifecycle.",
    );
  }

  /*
   * Reject unexpected creation metadata rather than
   * silently replacing candidate-controlled values.
   */

  const stepDocument = prepareGrowthEntityDocument(
    input.stepCandidate,
    growthPathStepSchema,
    metadata,
  );

  const step = parseCanonicalGrowthDocument(
    stepDocument,
    growthPathStepSchema,
  );

  const path = preparePathDocument(
    context,
    input.path,
    input.pathCandidate,
    input.expectedPathVersion,
    versions.pathChanged,
    versions.pathVersion,
  );

  if (!path.changed || path.document === null) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Development path step creation must advance its parent.",
    );
  }

  return {
    path: {
      entity: path.entity,
      changed: true,
      document: path.document,
    },

    step: {
      entity: step,
      changed: true,
      document: stepDocument,
    },

    changed: true,
  };
}
