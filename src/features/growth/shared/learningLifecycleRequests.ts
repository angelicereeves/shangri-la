import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import {
  GROWTH_LEARNING_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/learningMutations";

import { generateId } from "@/lib/utils/id";

export function buildLearningArchiveRequest(
  item: GrowthLearningItem,
  operationId = generateId(),
) {
  return GROWTH_LEARNING_REQUEST_SCHEMAS[
    "learning.archiveItem"
  ].safeParse({
    operationId,
    operationType: "learning.archiveItem",
    payload: {
      entityId: item.id,
      expectedVersion: item.version,
    },
  });
}

export function buildLearningRestoreRequest(
  item: GrowthLearningItem,
  operationId = generateId(),
) {
  return GROWTH_LEARNING_REQUEST_SCHEMAS[
    "learning.restoreItem"
  ].safeParse({
    operationId,
    operationType: "learning.restoreItem",
    payload: {
      entityId: item.id,
      expectedVersion: item.version,
    },
  });
}
