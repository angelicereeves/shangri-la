import { z } from "zod";

import {
  growthEntityShape,
  growthArchivableShape,
  growthFavoriteShape,
  growthSearchShape,
  growthOrganizationShape,
  growthOrderedShape,
} from "./common";

import {
  growthEntityIdSchema,
  growthTitleSchema,
  growthDescriptionSchema,
  growthNotesSchema,
  growthAssociationIdsSchema,
  growthDateKeySchema,
  growthEventSequenceSchema,
} from "./primitives";

import {
  growthHistoricalEventShape,
} from "./history";

import {
  growthCanonicalTimestampSchema,
} from "@/lib/firebase/growthTimestamps";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  GROWTH_LEARNING_ITEM_TYPES,
  GROWTH_LEARNING_PROGRESS_MODES,
  GROWTH_LEARNING_COMPLETE_PROGRESS,
  GROWTH_LEARNING_PROGRESS_EVENT_TYPES,
} from "@/types/growth/learning";

import {
  GROWTH_LEARNING_ITEM_STATUSES,
  GROWTH_LEARNING_UNIT_STATUSES,
} from "@/types/growth/lifecycle";

/* =========================================================
   Learning measurement primitives
========================================================= */

export const growthLearningProgressBasisPointsSchema = z
  .number()
  .int()
  .min(0)
  .max(GROWTH_LEARNING_COMPLETE_PROGRESS);

export const growthLearningUnitCountSchema = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER);

export const growthLearningProviderSchema = z
  .string()
  .trim()
  .min(1)
  .max(200);

export const growthLearningUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);

      return (
        (url.protocol === "https:" ||
          url.protocol === "http:") &&
        !url.username &&
        !url.password
      );
    } catch {
      return false;
    }
  }, "Invalid learning URL.");

export const growthLearningEstimatedDurationSchema = z
  .number()
  .int()
  .positive()
  .max(Number.MAX_SAFE_INTEGER);

/* =========================================================
   Learning progress calculation
========================================================= */

export function calculateGrowthUnitProgress(
  completedUnits: number,
  totalUnits: number,
): number {
  if (
    !Number.isSafeInteger(completedUnits) ||
    !Number.isSafeInteger(totalUnits) ||
    completedUnits < 0 ||
    totalUnits < 0 ||
    completedUnits > totalUnits
  ) {
    throw new RangeError("Invalid learning unit counts.");
  }

  if (totalUnits === 0) {
    return 0;
  }

  const numerator =
    BigInt(completedUnits) *
    BigInt(GROWTH_LEARNING_COMPLETE_PROGRESS);

  const denominator = BigInt(totalUnits);

  // Round down so incomplete learning cannot display 100%.
  return Number(numerator / denominator);
}

export const growthLearningProgressShape = {
  progressMode: z.enum(
    GROWTH_LEARNING_PROGRESS_MODES,
  ),

  progressBasisPoints:
    growthLearningProgressBasisPointsSchema,

  totalUnits: growthLearningUnitCountSchema,

  completedUnits: growthLearningUnitCountSchema,
};

function hasValidProgress(
  progress: {
    progressMode: "manual" | "units";
    progressBasisPoints: number;
    totalUnits: number;
    completedUnits: number;
  },
): boolean {
  if (
    !Number.isSafeInteger(progress.completedUnits) ||
    !Number.isSafeInteger(progress.totalUnits) ||
    progress.completedUnits < 0 ||
    progress.totalUnits < 0 ||
    progress.completedUnits > progress.totalUnits
  ) {
    return false;
  }

  return (
    progress.progressMode === "manual" ||
    progress.progressBasisPoints ===
      calculateGrowthUnitProgress(
        progress.completedUnits,
        progress.totalUnits,
      )
  );
}

function hasValidCompletionStatus(
  value: {
    status: string;
    progressBasisPoints: number;
  },
): boolean {
  return (
    (value.status === "completed") ===
    (
      value.progressBasisPoints ===
      GROWTH_LEARNING_COMPLETE_PROGRESS
    )
  );
}

/* =========================================================
   Learning item documents
========================================================= */

export const growthLearningItemSchema = z
  .strictObject({
    ...growthEntityShape,
    ...growthArchivableShape,
    ...growthFavoriteShape,
    ...growthSearchShape,
    ...growthOrganizationShape,
    ...growthLearningProgressShape,

    title: growthTitleSchema,

    description: growthDescriptionSchema.optional(),

    type: z.enum(GROWTH_LEARNING_ITEM_TYPES),

    provider: growthLearningProviderSchema.optional(),

    url: growthLearningUrlSchema.optional(),

    notes: growthNotesSchema.optional(),

    status: z.enum(GROWTH_LEARNING_ITEM_STATUSES),

    skillIds: growthAssociationIdsSchema,

    targetCompletionDate:
      growthDateKeySchema.optional(),

    startedAt:
      growthCanonicalTimestampSchema.optional(),

    completedAt:
      growthCanonicalTimestampSchema.optional(),

    progressSequence: z.union([
      z.literal(0),
      growthEventSequenceSchema,
    ]),
  })
  .refine(
    (item) =>
      item.normalizedTitle ===
      normalizeGrowthText(item.title),
    {
      path: ["normalizedTitle"],
      message: "Normalized learning title is inconsistent.",
    },
  )
  .refine(
    (item) => item.updatedAt >= item.createdAt,
    {
      path: ["updatedAt"],
      message: "Invalid entity timestamps.",
    },
  )
  .refine(
    (item) =>
      item.archivedAt === undefined ||
      (
        item.archivedAt >= item.createdAt &&
        item.archivedAt <= item.updatedAt
      ),
    {
      path: ["archivedAt"],
      message: "Invalid archive timestamp.",
    },
  )
  .refine(hasValidProgress, {
    path: ["progressBasisPoints"],
    message: "Learning progress is inconsistent.",
  })
  .refine(hasValidCompletionStatus, {
    path: ["status"],
    message: "Learning completion and progress disagree.",
  })
  .refine(
    (item) =>
      item.status !== "planned" ||
      (
        item.progressBasisPoints === 0 &&
        item.startedAt === undefined
      ),
    {
      path: ["status"],
      message: "Planned learning cannot have started.",
    },
  )
  .refine(
    (item) =>
      item.startedAt === undefined ||
      item.startedAt <= item.updatedAt,
    {
      path: ["startedAt"],
      message: "Learning start cannot be in the future.",
    },
  )
  .refine(
    (item) =>
      !["in-progress", "paused", "completed"].includes(
        item.status,
      ) ||
      item.startedAt !== undefined,
    {
      path: ["startedAt"],
      message: "Started learning requires a start timestamp.",
    },
  )
  .refine(
    (item) =>
      item.status === "completed"
        ? (
            item.startedAt !== undefined &&
            item.completedAt !== undefined &&
            item.completedAt >= item.startedAt &&
            item.completedAt <= item.updatedAt
          )
        : item.completedAt === undefined,
    {
      path: ["completedAt"],
      message: "Invalid learning completion timestamp.",
    },
  );

/* =========================================================
   Learning unit documents
========================================================= */

export const growthLearningUnitSchema = z
  .strictObject({
    ...growthEntityShape,
    ...growthArchivableShape,
    ...growthOrderedShape,

    learningItemId: growthEntityIdSchema,

    title: growthTitleSchema,

    description: growthDescriptionSchema.optional(),

    notes: growthNotesSchema.optional(),

    status: z.enum(GROWTH_LEARNING_UNIT_STATUSES),

    estimatedDurationMs:
      growthLearningEstimatedDurationSchema.optional(),

    completedAt:
      growthCanonicalTimestampSchema.optional(),
  })
  .refine(
    (unit) => unit.updatedAt >= unit.createdAt,
    {
      path: ["updatedAt"],
      message: "Invalid entity timestamps.",
    },
  )
  .refine(
    (unit) =>
      unit.archivedAt === undefined ||
      (
        unit.archivedAt >= unit.createdAt &&
        unit.archivedAt <= unit.updatedAt
      ),
    {
      path: ["archivedAt"],
      message: "Invalid archive timestamp.",
    },
  )
  .refine(
    (unit) =>
      unit.status === "completed"
        ? (
            unit.completedAt !== undefined &&
            unit.completedAt <= unit.updatedAt
          )
        : unit.completedAt === undefined,
    {
      path: ["completedAt"],
      message: "Invalid unit completion timestamp.",
    },
  );

/* =========================================================
   Historical learning progress
========================================================= */

export const growthLearningProgressSnapshotSchema = z
  .strictObject({
    ...growthLearningProgressShape,

    status: z.enum(GROWTH_LEARNING_ITEM_STATUSES),
  })
  .refine(hasValidProgress, {
    message: "Invalid historical learning progress.",
  })
  .refine(hasValidCompletionStatus, {
    message: "Historical completion and progress disagree.",
  })
  .refine(
    (snapshot) =>
      snapshot.status !== "planned" ||
      snapshot.progressBasisPoints === 0,
    {
      message: "Planned learning cannot have progress.",
    },
  );

export const growthLearningProgressEventSchema = z
  .strictObject({
    ...growthHistoricalEventShape,

    type: z.enum(
      GROWTH_LEARNING_PROGRESS_EVENT_TYPES,
    ),

    unitId: growthEntityIdSchema.optional(),

    previous:
      growthLearningProgressSnapshotSchema.optional(),

    resulting:
      growthLearningProgressSnapshotSchema,
  })
  .refine(
    (event) => event.occurredAt <= event.recordedAt,
    {
      path: ["occurredAt"],
      message: "Progress event cannot occur in the future.",
    },
  )
  .refine(
    (event) =>
      event.type === "item-created"
        ? (
            event.sequence === 1 &&
            event.previous === undefined
          )
        : (
            event.sequence > 1 &&
            event.previous !== undefined
          ),
    {
      path: ["previous"],
      message: "Invalid progress event history.",
    },
  )
  .refine(
    (event) =>
      event.type.startsWith("unit-")
        ? event.unitId !== undefined
        : event.unitId === undefined,
    {
      path: ["unitId"],
      message: "Invalid progress event unit reference.",
    },
  );
