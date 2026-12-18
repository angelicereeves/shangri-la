import "server-only";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import type {
  GrowthLearningRequestFor,
  GrowthLearningOperation,
} from "@/lib/validation/growth/learningMutations";

import {
  growthLearningItemSchema,
} from "@/lib/validation/growth/learning";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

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

import {
  assertGrowthOrganizationAssociations,
  assertGrowthAssociatedSkills,
} from "../associationValidation";

import {
  loadGrowthLearningItem,
  loadGrowthLearningUnits,
  assertGrowthLearningProgressHistory,
  stageGrowthLearningProgressEvent,
  stageGrowthLearningProgressUpdate,
} from "./learningPersistence";

import {
  setGrowthLearningManualProgress,
  setGrowthLearningProgressMode,
  setGrowthLearningStatus,
} from "./learningProgress";

/* =========================================================
   Mutation contracts
========================================================= */

export interface GrowthLearningMutationResult {
  readonly entityId: string;
  readonly version: number;
  readonly changed: boolean;
}

export interface GrowthLearningMutationIdentifiers {
  readonly entityId: string;
  readonly eventId: string;
}

export type GrowthLearningItemOperation = Exclude<
  GrowthLearningOperation,
  | "learning.createUnit"
  | "learning.updateUnit"
  | "learning.archiveUnit"
  | "learning.restoreUnit"
>;

export type GrowthLearningItemRequest = {
  [Operation in GrowthLearningItemOperation]:
    GrowthLearningRequestFor<Operation>;
}[GrowthLearningItemOperation];

/* =========================================================
   Result construction
========================================================= */

function result(
  entity: GrowthLearningItem,
  changed: boolean,
): GrowthLearningMutationResult {
  return {
    entityId: entity.id,
    version: entity.version,
    changed,
  };
}

/* =========================================================
   Learning item creation
========================================================= */

async function createItem(
  context: GrowthPersistenceContext,
  request: GrowthLearningRequestFor<"learning.createItem">,
  identifiers: GrowthLearningMutationIdentifiers,
): Promise<GrowthLearningMutationResult> {
  const payload = request.payload;

  const candidate: GrowthLearningItem = {
    ...createGrowthEntityMetadata({
      documentId: identifiers.entityId,
      userId: context.userId,
      timestamp: context.timestamp,
    }),

    ...payload,

    normalizedTitle:
      normalizeGrowthText(payload.title),

    status: "planned",

    progressBasisPoints: 0,

    totalUnits: 0,

    completedUnits: 0,

    progressSequence: 1,
  };

  await assertGrowthOrganizationAssociations(
    context,
    candidate,
  );

  await assertGrowthAssociatedSkills(
    context,
    candidate.skillIds,
  );

  stageGrowthEntityCreation(
    context,
    COLLECTIONS.GROWTH_LEARNING_ITEMS,
    candidate,
    growthLearningItemSchema,
  );

  stageGrowthLearningProgressEvent(
    context,
    {
      eventId: identifiers.eventId,
      operationId: request.operationId,
      type: "item-created",
      resulting: candidate,
    },
  );

  return result(candidate, true);
}

/* =========================================================
   Learning item editable fields
========================================================= */

export function applyGrowthLearningItemChanges(
  stored: GrowthLearningItem,
  changes: GrowthLearningRequestFor<
    "learning.updateItem"
  >["payload"]["changes"],
): GrowthLearningItem {
  const candidate = { ...stored };

  if (changes.title !== undefined) {
    candidate.title = changes.title;

    candidate.normalizedTitle =
      normalizeGrowthText(changes.title);
  }

  if (changes.type !== undefined) {
    candidate.type = changes.type;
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

  if (changes.provider === null) {
    delete candidate.provider;
  } else if (changes.provider !== undefined) {
    candidate.provider = changes.provider;
  }

  if (changes.url === null) {
    delete candidate.url;
  } else if (changes.url !== undefined) {
    candidate.url = changes.url;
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
   Learning item updates
========================================================= */

async function updateItem(
  context: GrowthPersistenceContext,
  request: GrowthLearningRequestFor<"learning.updateItem">,
): Promise<GrowthLearningMutationResult> {
  const payload = request.payload;

  const loaded = await loadGrowthLearningItem(
    context,
    payload.entityId,
    {
      archive: "active",
      expectedVersion: payload.expectedVersion,
    },
  );

  const candidate = applyGrowthLearningItemChanges(
    loaded.entity,
    payload.changes,
  );

  await assertGrowthOrganizationAssociations(
    context,
    candidate,
    loaded.entity,
  );

  await assertGrowthAssociatedSkills(
    context,
    candidate.skillIds,
    loaded.entity.skillIds,
  );

  const updated = stageGrowthEntityUpdate(
    context,
    loaded,
    candidate,
    payload.expectedVersion,
    growthLearningItemSchema,
  );

  return result(updated.entity, updated.changed);
}

/* =========================================================
   Learning item archival and restoration
========================================================= */

async function changeItemArchiveState(
  context: GrowthPersistenceContext,
  request:
    | GrowthLearningRequestFor<"learning.archiveItem">
    | GrowthLearningRequestFor<"learning.restoreItem">,
): Promise<GrowthLearningMutationResult> {
  const payload = request.payload;

  const archive =
    request.operationType === "learning.archiveItem";

  const loaded = await loadGrowthLearningItem(
    context,
    payload.entityId,
    {
      archive: archive ? "active" : "archived",
      expectedVersion: payload.expectedVersion,
    },
  );

  const candidate = { ...loaded.entity };

  if (archive) {
    candidate.archivedAt = context.timestamp;
  } else {
    delete candidate.archivedAt;
  }

  const updated = stageGrowthEntityUpdate(
    context,
    loaded,
    candidate,
    payload.expectedVersion,
    growthLearningItemSchema,
  );

  return result(updated.entity, updated.changed);
}

/* =========================================================
   Learning progress and status mutations
========================================================= */

async function changeItemProgress(
  context: GrowthPersistenceContext,
  request:
    | GrowthLearningRequestFor<"learning.setProgress">
    | GrowthLearningRequestFor<"learning.setProgressMode">
    | GrowthLearningRequestFor<"learning.setStatus">,
  identifiers: GrowthLearningMutationIdentifiers,
): Promise<GrowthLearningMutationResult> {
  const loaded = await loadGrowthLearningItem(
    context,
    request.payload.entityId,
    {
      archive: "active",
      expectedVersion:
        request.payload.expectedVersion,
    },
  );

  const stored = loaded.entity;

  const units = await loadGrowthLearningUnits(
    context,
    stored,
  );

  await assertGrowthLearningProgressHistory(
    context,
    stored,
  );

  let candidate: GrowthLearningItem;

  let eventType:
    | "progress-updated"
    | "progress-mode-changed"
    | "status-changed";

  switch (request.operationType) {
    case "learning.setProgress": {
      candidate = setGrowthLearningManualProgress(
        stored,
        request.payload.progressBasisPoints,
        context.timestamp,
      );

      eventType = "progress-updated";

      break;
    }

    case "learning.setProgressMode": {
      candidate = setGrowthLearningProgressMode(
        stored,
        request.payload.progressMode,
        units,
        context.timestamp,
      );

      eventType = "progress-mode-changed";

      break;
    }

    case "learning.setStatus": {
      candidate = setGrowthLearningStatus(
        stored,
        request.payload.status,
        context.timestamp,
      );

      eventType = "status-changed";

      break;
    }
  }

  const updated = stageGrowthLearningProgressUpdate(
    context,
    loaded,
    candidate,
    {
      eventId: identifiers.eventId,
      operationId: request.operationId,
      type: eventType,
    },
  );

  return result(updated.entity, updated.changed);
}

/* =========================================================
   Learning item mutation dispatch
========================================================= */

export async function executeGrowthLearningItemMutation(
  context: GrowthPersistenceContext,
  request: GrowthLearningItemRequest,
  identifiers: GrowthLearningMutationIdentifiers,
): Promise<GrowthLearningMutationResult> {
  switch (request.operationType) {
    case "learning.createItem":
      return createItem(
        context,
        request,
        identifiers,
      );

    case "learning.updateItem":
      return updateItem(context, request);

    case "learning.archiveItem":
    case "learning.restoreItem":
      return changeItemArchiveState(
        context,
        request,
      );

    case "learning.setProgress":
    case "learning.setProgressMode":
    case "learning.setStatus":
      return changeItemProgress(
        context,
        request,
        identifiers,
      );
  }
}
