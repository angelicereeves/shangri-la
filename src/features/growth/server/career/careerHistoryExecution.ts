import "server-only";

import type {
  GrowthCareerRequestFor,
} from "@/lib/validation/growth/careerMutations";

import type {
  GrowthCareerMutationResult,
} from "@/lib/validation/growth/careerResults";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import {
  assertGrowthCareerHistoryAssociations,
} from "./careerAssociations";

import {
  prepareGrowthCareerHistoryCreation,
  prepareGrowthCareerHistoryCorrection,
  prepareGrowthCareerHistoryVoid,
  prepareGrowthCareerHistoryRestore,
} from "./careerHistoryPreparation";

import {
  loadGrowthCareerHistory,
  stageGrowthCareerHistoryCreation,
  stageGrowthCareerHistoryMutation,
} from "./careerHistoryPersistence";

/* =========================================================
   Trusted historical mutation identifiers
========================================================= */

export interface GrowthCareerHistoryCreationIdentifiers {
  readonly entityId: string;
  readonly revisionId: string;
}

export interface GrowthCareerHistoryMutationIdentifiers {
  readonly revisionId: string;
}

/* =========================================================
   Historical mutation results
========================================================= */

function createHistoryMutationResult(
  entity: {
    readonly id: string;
    readonly version: number;
  },
  changed: boolean,
): GrowthCareerMutationResult {
  return {
    entityId: entity.id,
    version: entity.version,
    changed,
  };
}

/* =========================================================
   Career history creation
========================================================= */

export async function executeGrowthCreateCareerHistory(
  context: GrowthPersistenceContext,
  request: GrowthCareerRequestFor<
    "career.createHistory"
  >,
  identifiers: GrowthCareerHistoryCreationIdentifiers,
): Promise<GrowthCareerMutationResult> {
  const prepared =
    prepareGrowthCareerHistoryCreation(
      context,
      {
        entityId: identifiers.entityId,
        revisionId: identifiers.revisionId,
        operationId: request.operationId,
        payload: request.payload,
      },
    );

  await assertGrowthCareerHistoryAssociations(
    context,
    prepared.entity,
  );

  stageGrowthCareerHistoryCreation(
    context,
    {
      entityId: identifiers.entityId,
      revisionId: identifiers.revisionId,
      operationId: request.operationId,
      prepared,
    },
  );

  return createHistoryMutationResult(
    prepared.entity,
    true,
  );
}

/* =========================================================
   Career history correction
========================================================= */

export async function executeGrowthCorrectCareerHistory(
  context: GrowthPersistenceContext,
  request: GrowthCareerRequestFor<
    "career.correctHistory"
  >,
  identifiers: GrowthCareerHistoryMutationIdentifiers,
): Promise<GrowthCareerMutationResult> {
  const {
    entityId,
    expectedVersion,
    changes,
    reason,
  } = request.payload;

  const loaded =
    await loadGrowthCareerHistory(
      context,
      entityId,
      {
        purpose: "target",
        expectedVersion,
        status: "recorded",
      },
    );

  const prepared =
    prepareGrowthCareerHistoryCorrection(
      context,
      {
        documentId: loaded.reference.id,

        revisionDocumentId:
          loaded.revisionReference.id,

        entity: loaded.entity,

        revision: loaded.revision,

        expectedVersion,

        newRevisionId: identifiers.revisionId,

        operationId: request.operationId,

        changes,

        ...(reason !== undefined
          ? { reason }
          : {}),
      },
    );

  if (prepared.changed) {
    await assertGrowthCareerHistoryAssociations(
      context,
      prepared.entity,
      loaded.entity,
    );
  }

  stageGrowthCareerHistoryMutation(
    context,
    {
      loaded,

      newRevisionId: identifiers.revisionId,

      operationId: request.operationId,

      prepared,
    },
  );

  return createHistoryMutationResult(
    prepared.entity,
    prepared.changed,
  );
}

/* =========================================================
   Historical lifecycle execution
========================================================= */

async function executeCareerHistoryLifecycle(
  context: GrowthPersistenceContext,
  request:
    | GrowthCareerRequestFor<"career.voidHistory">
    | GrowthCareerRequestFor<"career.restoreHistory">,
  identifiers: GrowthCareerHistoryMutationIdentifiers,
): Promise<GrowthCareerMutationResult> {
  const {
    entityId,
    expectedVersion,
    reason,
  } = request.payload;

  const isVoid =
    request.operationType === "career.voidHistory";

  const loaded =
    await loadGrowthCareerHistory(
      context,
      entityId,
      {
        purpose: "target",

        expectedVersion,

        status: isVoid
          ? "recorded"
          : "voided",
      },
    );

  const preparationInput = {
    documentId: loaded.reference.id,

    revisionDocumentId:
      loaded.revisionReference.id,

    entity: loaded.entity,

    revision: loaded.revision,

    expectedVersion,

    newRevisionId: identifiers.revisionId,

    operationId: request.operationId,

    ...(reason !== undefined
      ? { reason }
      : {}),
  };

  const prepared = isVoid
    ? prepareGrowthCareerHistoryVoid(
        context,
        preparationInput,
      )
    : prepareGrowthCareerHistoryRestore(
        context,
        preparationInput,
      );

  stageGrowthCareerHistoryMutation(
    context,
    {
      loaded,

      newRevisionId: identifiers.revisionId,

      operationId: request.operationId,

      prepared,
    },
  );

  return createHistoryMutationResult(
    prepared.entity,
    prepared.changed,
  );
}

/* =========================================================
   Career history void
========================================================= */

export async function executeGrowthVoidCareerHistory(
  context: GrowthPersistenceContext,
  request: GrowthCareerRequestFor<
    "career.voidHistory"
  >,
  identifiers: GrowthCareerHistoryMutationIdentifiers,
): Promise<GrowthCareerMutationResult> {
  return executeCareerHistoryLifecycle(
    context,
    request,
    identifiers,
  );
}

/* =========================================================
   Career history restoration
========================================================= */

export async function executeGrowthRestoreCareerHistory(
  context: GrowthPersistenceContext,
  request: GrowthCareerRequestFor<
    "career.restoreHistory"
  >,
  identifiers: GrowthCareerHistoryMutationIdentifiers,
): Promise<GrowthCareerMutationResult> {
  return executeCareerHistoryLifecycle(
    context,
    request,
    identifiers,
  );
}
