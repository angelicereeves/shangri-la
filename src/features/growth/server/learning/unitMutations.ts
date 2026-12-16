import "server-only";

import { isDeepStrictEqual } from "node:util";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthLearningUnit,
  GrowthLearningProgressEventType,
} from "@/types/growth/learning";

import type {
  GrowthLearningRequestFor,
} from "@/lib/validation/growth/learningMutations";

import {
  growthLearningUnitSchema,
} from "@/lib/validation/growth/learning";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthEntityMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  stageGrowthEntityCreation,
  stageGrowthEntityUpdate,
} from "../entityPersistence";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import type {
  GrowthLearningMutationIdentifiers,
  GrowthLearningMutationResult,
} from "./itemMutations";

import {
  loadGrowthLearningItem,
  loadGrowthLearningUnit,
  loadGrowthLearningUnits,
  assertGrowthLearningProgressHistory,
  assertGrowthLearningParentMutable,
  stageGrowthLearningProgressUpdate,
} from "./learningPersistence";

import {
  projectGrowthLearningUnits,
} from "./learningProgress";

/* =========================================================
   Learning unit mutation contracts
========================================================= */

export type GrowthLearningUnitOperation =
  | "learning.createUnit"
  | "learning.updateUnit"
  | "learning.archiveUnit"
  | "learning.restoreUnit";

export type GrowthLearningUnitRequest = {
  [Operation in GrowthLearningUnitOperation]:
    GrowthLearningRequestFor<Operation>;
}[GrowthLearningUnitOperation];

/* =========================================================
   Result construction
========================================================= */

function result(
  entity: GrowthLearningUnit,
  changed: boolean,
): GrowthLearningMutationResult {
  return {
    entityId: entity.id,
    version: entity.version,
    changed,
  };
}

/* =========================================================
   Learning unit creation
========================================================= */

async function createUnit(
  context: GrowthPersistenceContext,
  request: GrowthLearningRequestFor<"learning.createUnit">,
  identifiers: GrowthLearningMutationIdentifiers,
): Promise<GrowthLearningMutationResult> {
  const payload = request.payload;

  const parent = await loadGrowthLearningItem(
    context,
    payload.learningItemId,
    {
      purpose: "reference",
      archive: "active",
    },
  );

  assertGrowthLearningParentMutable(parent.entity);

  const units = await loadGrowthLearningUnits(
    context,
    parent.entity,
  );

  await assertGrowthLearningProgressHistory(
    context,
    parent.entity,
  );

  const candidate: GrowthLearningUnit = {
    ...createGrowthEntityMetadata({
      documentId: identifiers.entityId,
      userId: context.userId,
      timestamp: context.timestamp,
    }),

    ...payload,

    status: "not-started",
  };

  const projected = projectGrowthLearningUnits(
    parent.entity,
    [...units, candidate],
    context.timestamp,
  );

  stageGrowthEntityCreation(
    context,
    COLLECTIONS.GROWTH_LEARNING_UNITS,
    candidate,
    growthLearningUnitSchema,
  );

  stageGrowthLearningProgressUpdate(
    context,
    parent,
    projected,
    {
      eventId: identifiers.eventId,
      operationId: request.operationId,
      type: "unit-created",
      unitId: candidate.id,
      forceEvent: true,
    },
  );

  return result(candidate, true);
}

/* =========================================================
   Editable learning unit fields
========================================================= */

export function applyGrowthLearningUnitChanges(
  stored: GrowthLearningUnit,
  changes: GrowthLearningRequestFor<
    "learning.updateUnit"
  >["payload"]["changes"],
  timestamp: string,
): GrowthLearningUnit {
  const candidate = { ...stored };

  if (changes.title !== undefined) {
    candidate.title = changes.title;
  }

  if (changes.order !== undefined) {
    candidate.order = changes.order;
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

  if (changes.estimatedDurationMs === null) {
    delete candidate.estimatedDurationMs;
  } else if (
    changes.estimatedDurationMs !== undefined
  ) {
    candidate.estimatedDurationMs =
      changes.estimatedDurationMs;
  }

  if (
    changes.status !== undefined &&
    changes.status !== stored.status
  ) {
    candidate.status = changes.status;

    if (changes.status === "completed") {
      candidate.completedAt = timestamp;
    } else {
      delete candidate.completedAt;
    }
  }

  return candidate;
}

/* =========================================================
   Existing unit mutations
========================================================= */

async function changeUnit(
  context: GrowthPersistenceContext,
  request:
    | GrowthLearningRequestFor<"learning.updateUnit">
    | GrowthLearningRequestFor<"learning.archiveUnit">
    | GrowthLearningRequestFor<"learning.restoreUnit">,
  identifiers: GrowthLearningMutationIdentifiers,
): Promise<GrowthLearningMutationResult> {
  const loaded = await loadGrowthLearningUnit(
    context,
    request.payload.entityId,
    {
      archive:
        request.operationType === "learning.restoreUnit"
          ? "archived"
          : "active",

      expectedVersion:
        request.payload.expectedVersion,
    },
  );

  const stored = loaded.entity;

  const parent = await loadGrowthLearningItem(
    context,
    stored.learningItemId,
    {
      archive: "active",
    },
  );

  assertGrowthLearningParentMutable(parent.entity);

  let candidate: GrowthLearningUnit;

  let eventType:
    | GrowthLearningProgressEventType
    | undefined;

  switch (request.operationType) {
    case "learning.updateUnit": {
      candidate = applyGrowthLearningUnitChanges(
        stored,
        request.payload.changes,
        context.timestamp,
      );

      if (candidate.status !== stored.status) {
        eventType = "unit-status-changed";
      }

      break;
    }

    case "learning.archiveUnit": {
      candidate = {
        ...stored,
        archivedAt: context.timestamp,
      };

      eventType = "unit-archived";

      break;
    }

    case "learning.restoreUnit": {
      candidate = { ...stored };

      delete candidate.archivedAt;

      eventType = "unit-restored";

      break;
    }
  }

  if (isDeepStrictEqual(stored, candidate)) {
    return result(stored, false);
  }

  /*
   * Descriptive changes do not affect the parent's
   * progress projection or historical event stream.
   */

  if (eventType === undefined) {
    const updated = stageGrowthEntityUpdate(
      context,
      loaded,
      candidate,
      request.payload.expectedVersion,
      growthLearningUnitSchema,
    );

    return result(
      updated.entity,
      updated.changed,
    );
  }

  /*
   * Complete every authoritative read before
   * staging either the unit or parent update.
   */

  const units = await loadGrowthLearningUnits(
    context,
    parent.entity,
  );

  await assertGrowthLearningProgressHistory(
    context,
    parent.entity,
  );

  const matching = units.find(
    (unit) => unit.id === stored.id,
  );

  if (
    matching === undefined ||
    !isDeepStrictEqual(matching, stored)
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Learning unit does not match its parent collection.",
    );
  }

  const projectedUnits = units.map(
    (unit) =>
      unit.id === candidate.id
        ? candidate
        : unit,
  );

  const projected = projectGrowthLearningUnits(
    parent.entity,
    projectedUnits,
    context.timestamp,
  );

  const updated = stageGrowthEntityUpdate(
    context,
    loaded,
    candidate,
    request.payload.expectedVersion,
    growthLearningUnitSchema,
  );

  stageGrowthLearningProgressUpdate(
    context,
    parent,
    projected,
    {
      eventId: identifiers.eventId,
      operationId: request.operationId,
      type: eventType,
      unitId: stored.id,
      forceEvent: true,
    },
  );

  return result(
    updated.entity,
    updated.changed,
  );
}

/* =========================================================
   Learning unit mutation dispatch
========================================================= */

export async function executeGrowthLearningUnitMutation(
  context: GrowthPersistenceContext,
  request: GrowthLearningUnitRequest,
  identifiers: GrowthLearningMutationIdentifiers,
): Promise<GrowthLearningMutationResult> {
  switch (request.operationType) {
    case "learning.createUnit":
      return createUnit(
        context,
        request,
        identifiers,
      );

    case "learning.updateUnit":
    case "learning.archiveUnit":
    case "learning.restoreUnit":
      return changeUnit(
        context,
        request,
        identifiers,
      );
  }
}
