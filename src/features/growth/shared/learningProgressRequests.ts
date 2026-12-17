import type {
  GrowthLearningItem,
  GrowthLearningProgressMode,
} from "@/types/growth/learning";

import type {
  GrowthLearningItemStatus,
} from "@/types/growth/lifecycle";

import {
  GROWTH_LEARNING_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/learningMutations";

import { generateId } from "@/lib/utils/id";

export function parseLearningPercentage(
  input: string,
): number | null {
  const value = input.trim();

  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(value)) {
    return null;
  }

  const [whole, fraction = ""] = value.split(".");

  const basisPoints =
    Number(whole) * 100 +
    Number(fraction.padEnd(2, "0"));

  if (basisPoints < 0 || basisPoints > 10000) {
    return null;
  }

  return basisPoints;
}

export function buildLearningProgressRequest(
  item: GrowthLearningItem,
  percentage: string,
  operationId = generateId(),
) {
  return GROWTH_LEARNING_REQUEST_SCHEMAS[
    "learning.setProgress"
  ].safeParse({
    operationId,
    operationType: "learning.setProgress",
    payload: {
      entityId: item.id,
      expectedVersion: item.version,
      progressBasisPoints:
        parseLearningPercentage(percentage),
    },
  });
}

export function buildLearningProgressModeRequest(
  item: GrowthLearningItem,
  progressMode: GrowthLearningProgressMode,
  operationId = generateId(),
) {
  return GROWTH_LEARNING_REQUEST_SCHEMAS[
    "learning.setProgressMode"
  ].safeParse({
    operationId,
    operationType: "learning.setProgressMode",
    payload: {
      entityId: item.id,
      expectedVersion: item.version,
      progressMode,
    },
  });
}

export function buildLearningStatusRequest(
  item: GrowthLearningItem,
  status: GrowthLearningItemStatus,
  operationId = generateId(),
) {
  return GROWTH_LEARNING_REQUEST_SCHEMAS[
    "learning.setStatus"
  ].safeParse({
    operationId,
    operationType: "learning.setStatus",
    payload: {
      entityId: item.id,
      expectedVersion: item.version,
      status,
    },
  });
}
