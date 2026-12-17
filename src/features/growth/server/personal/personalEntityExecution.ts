import "server-only";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthPersonalRequestFor,
} from "@/lib/validation/growth/personalMutations";

import {
  growthInterestSchema,
  growthDevelopmentAreaSchema,
} from "@/lib/validation/growth/personal";

import type {
  GrowthPersonalEntity,
} from "@/types/growth/personal";

import type {
  GrowthEntityMutationResult,
} from "../executeEntityMutation";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import {
  loadGrowthEntity,
  stageGrowthEntityCreation,
  stageGrowthEntityUpdate,
} from "../entityPersistence";

import {
  assertGrowthOrganizationAssociations,
} from "../associationValidation";

import {
  createGrowthInterestCandidate,
  createGrowthDevelopmentAreaCandidate,
  createGrowthInterestUpdateCandidate,
  createGrowthDevelopmentAreaUpdateCandidate,
  createGrowthPersonalLifecycleCandidate,
} from "./personalCandidates";

/* =========================================================
   Personal mutation execution contracts
========================================================= */

export interface GrowthPersonalMutationIdentifiers {
  readonly entityId: string;
}

export type GrowthPersonalMutationResult =
  GrowthEntityMutationResult;

/* =========================================================
   Mutation result construction
========================================================= */

function createPersonalMutationResult(
  entity: GrowthPersonalEntity,
  changed: boolean,
): GrowthPersonalMutationResult {
  return {
    entityId: entity.id,
    version: entity.version,
    changed,
  };
}

/* =========================================================
   Interest creation execution
========================================================= */

export async function executeGrowthCreateInterest(
  context: GrowthPersistenceContext,
  request: GrowthPersonalRequestFor<
    "personal.createInterest"
  >,
  identifiers: GrowthPersonalMutationIdentifiers,
): Promise<GrowthPersonalMutationResult> {
  const candidate = createGrowthInterestCandidate(
    context,
    {
      entityId: identifiers.entityId,
      payload: request.payload,
    },
  );

  await assertGrowthOrganizationAssociations(
    context,
    candidate,
  );

  const created = stageGrowthEntityCreation(
    context,
    COLLECTIONS.GROWTH_INTERESTS,
    candidate,
    growthInterestSchema,
  );

  return createPersonalMutationResult(
    created,
    true,
  );
}

/* =========================================================
   Development area creation execution
========================================================= */

export async function executeGrowthCreateDevelopmentArea(
  context: GrowthPersistenceContext,
  request: GrowthPersonalRequestFor<
    "personal.createDevelopmentArea"
  >,
  identifiers: GrowthPersonalMutationIdentifiers,
): Promise<GrowthPersonalMutationResult> {
  const candidate =
    createGrowthDevelopmentAreaCandidate(
      context,
      {
        entityId: identifiers.entityId,
        payload: request.payload,
      },
    );

  await assertGrowthOrganizationAssociations(
    context,
    candidate,
  );

  const created = stageGrowthEntityCreation(
    context,
    COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    candidate,
    growthDevelopmentAreaSchema,
  );

  return createPersonalMutationResult(
    created,
    true,
  );
}


/* =========================================================
   Interest update execution
========================================================= */

export async function executeGrowthUpdateInterest(
  context: GrowthPersistenceContext,
  request: GrowthPersonalRequestFor<
    "personal.updateInterest"
  >,
): Promise<GrowthPersonalMutationResult> {
  const {
    entityId,
    expectedVersion,
    changes,
  } = request.payload;

  const loaded = await loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_INTERESTS,
    entityId,
    growthInterestSchema,
    {
      purpose: "target",
      archive: "active",
      expectedVersion,
    },
  );

  const candidate =
    createGrowthInterestUpdateCandidate(
      loaded.entity,
      changes,
    );

  await assertGrowthOrganizationAssociations(
    context,
    candidate,
    loaded.entity,
  );

  const updated = stageGrowthEntityUpdate(
    context,
    loaded,
    candidate,
    expectedVersion,
    growthInterestSchema,
  );

  return createPersonalMutationResult(
    updated.entity,
    updated.changed,
  );
}

/* =========================================================
   Development area update execution
========================================================= */

export async function executeGrowthUpdateDevelopmentArea(
  context: GrowthPersistenceContext,
  request: GrowthPersonalRequestFor<
    "personal.updateDevelopmentArea"
  >,
): Promise<GrowthPersonalMutationResult> {
  const {
    entityId,
    expectedVersion,
    changes,
  } = request.payload;

  const loaded = await loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    entityId,
    growthDevelopmentAreaSchema,
    {
      purpose: "target",
      archive: "active",
      expectedVersion,
    },
  );

  const candidate =
    createGrowthDevelopmentAreaUpdateCandidate(
      loaded.entity,
      changes,
    );

  await assertGrowthOrganizationAssociations(
    context,
    candidate,
    loaded.entity,
  );

  const updated = stageGrowthEntityUpdate(
    context,
    loaded,
    candidate,
    expectedVersion,
    growthDevelopmentAreaSchema,
  );

  return createPersonalMutationResult(
    updated.entity,
    updated.changed,
  );
}

/* =========================================================
   Interest lifecycle execution
========================================================= */

async function executeGrowthInterestLifecycle(
  context: GrowthPersistenceContext,
  request:
    | GrowthPersonalRequestFor<"personal.archiveInterest">
    | GrowthPersonalRequestFor<"personal.restoreInterest">,
): Promise<GrowthPersonalMutationResult> {
  const {
    entityId,
    expectedVersion,
  } = request.payload;

  const transition =
    request.operationType === "personal.archiveInterest"
      ? "archive"
      : "restore";

  const loaded = await loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_INTERESTS,
    entityId,
    growthInterestSchema,
    {
      purpose: "target",
      archive:
        transition === "archive"
          ? "active"
          : "archived",
      expectedVersion,
    },
  );

  const candidate =
    createGrowthPersonalLifecycleCandidate(
      context,
      loaded.entity,
      transition,
    );

  const updated = stageGrowthEntityUpdate(
    context,
    loaded,
    candidate,
    expectedVersion,
    growthInterestSchema,
  );

  return createPersonalMutationResult(
    updated.entity,
    updated.changed,
  );
}

export async function executeGrowthArchiveInterest(
  context: GrowthPersistenceContext,
  request: GrowthPersonalRequestFor<
    "personal.archiveInterest"
  >,
): Promise<GrowthPersonalMutationResult> {
  return executeGrowthInterestLifecycle(
    context,
    request,
  );
}

export async function executeGrowthRestoreInterest(
  context: GrowthPersistenceContext,
  request: GrowthPersonalRequestFor<
    "personal.restoreInterest"
  >,
): Promise<GrowthPersonalMutationResult> {
  return executeGrowthInterestLifecycle(
    context,
    request,
  );
}

/* =========================================================
   Development area lifecycle execution
========================================================= */

async function executeGrowthDevelopmentAreaLifecycle(
  context: GrowthPersistenceContext,
  request:
    | GrowthPersonalRequestFor<
        "personal.archiveDevelopmentArea"
      >
    | GrowthPersonalRequestFor<
        "personal.restoreDevelopmentArea"
      >,
): Promise<GrowthPersonalMutationResult> {
  const {
    entityId,
    expectedVersion,
  } = request.payload;

  const transition =
    request.operationType ===
      "personal.archiveDevelopmentArea"
      ? "archive"
      : "restore";

  const loaded = await loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    entityId,
    growthDevelopmentAreaSchema,
    {
      purpose: "target",
      archive:
        transition === "archive"
          ? "active"
          : "archived",
      expectedVersion,
    },
  );

  const candidate =
    createGrowthPersonalLifecycleCandidate(
      context,
      loaded.entity,
      transition,
    );

  const updated = stageGrowthEntityUpdate(
    context,
    loaded,
    candidate,
    expectedVersion,
    growthDevelopmentAreaSchema,
  );

  return createPersonalMutationResult(
    updated.entity,
    updated.changed,
  );
}

export async function executeGrowthArchiveDevelopmentArea(
  context: GrowthPersistenceContext,
  request: GrowthPersonalRequestFor<
    "personal.archiveDevelopmentArea"
  >,
): Promise<GrowthPersonalMutationResult> {
  return executeGrowthDevelopmentAreaLifecycle(
    context,
    request,
  );
}

export async function executeGrowthRestoreDevelopmentArea(
  context: GrowthPersistenceContext,
  request: GrowthPersonalRequestFor<
    "personal.restoreDevelopmentArea"
  >,
): Promise<GrowthPersonalMutationResult> {
  return executeGrowthDevelopmentAreaLifecycle(
    context,
    request,
  );
}
