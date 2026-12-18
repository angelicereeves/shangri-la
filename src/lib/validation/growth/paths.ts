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
  growthCanonicalTimestampSchema,
} from "@/lib/firebase/growthTimestamps";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  GROWTH_PATH_LIMITS,
} from "@/config/growthPaths";

import {
  GROWTH_PATH_STEP_STATUSES,
  GROWTH_PATH_COMPLETE_PROGRESS,
} from "@/types/growth/paths";

import {
  GROWTH_PATH_STATUSES,
} from "@/types/growth/lifecycle";

import {
  growthPathProgressShape,
  hasValidGrowthPathProgress,
} from "./pathProgress";

/* =========================================================
   Path lifecycle primitives
========================================================= */

export const growthPathStatusSchema = z.enum(
  GROWTH_PATH_STATUSES,
);

export const growthPathStepStatusSchema = z.enum(
  GROWTH_PATH_STEP_STATUSES,
);

/* =========================================================
   Path association primitives
========================================================= */

export const growthPathDependencyIdsSchema =
  growthAssociationIdsSchema.refine(
    (ids) =>
      ids.length <=
      GROWTH_PATH_LIMITS.maximumDependenciesPerStep,
    {
      message: "Too many path step dependencies.",
    },
  );

export const growthPathSkillIdsSchema =
  growthAssociationIdsSchema.refine(
    (ids) =>
      ids.length <=
      GROWTH_PATH_LIMITS.maximumSkillAssociations,
    {
      message: "Too many path skill associations.",
    },
  );

export const growthPathLearningIdsSchema =
  growthAssociationIdsSchema.refine(
    (ids) =>
      ids.length <=
      GROWTH_PATH_LIMITS.maximumLearningAssociations,
    {
      message: "Too many path learning associations.",
    },
  );

export const growthPathPracticeIdsSchema =
  growthAssociationIdsSchema.refine(
    (ids) =>
      ids.length <=
      GROWTH_PATH_LIMITS.maximumPracticeAssociations,
    {
      message: "Too many path practice associations.",
    },
  );

/* =========================================================
   Shared timestamp integrity
========================================================= */

function hasValidEntityTimestamps(value: {
  createdAt: string;
  updatedAt: string;
}): boolean {
  return value.updatedAt >= value.createdAt;
}

function hasValidArchiveTimestamp(value: {
  createdAt: string;
  updatedAt: string;
  archivedAt?: string;
}): boolean {
  return (
    value.archivedAt === undefined ||
    (
      value.archivedAt >= value.createdAt &&
      value.archivedAt <= value.updatedAt
    )
  );
}

/* =========================================================
   Path completion integrity

   Reaching 100% permits explicit completion.
   It does not automatically complete a path.
========================================================= */

export function hasValidGrowthPathCompletion(
  value: {
    status: string;
    totalSteps: number;
    completedSteps: number;
    progressBasisPoints: number;
  },
): boolean {
  if (value.status !== "completed") {
    return true;
  }

  return (
    value.totalSteps > 0 &&
    value.completedSteps === value.totalSteps &&
    value.progressBasisPoints ===
      GROWTH_PATH_COMPLETE_PROGRESS
  );
}

/* =========================================================
   Development path documents
========================================================= */

export const growthPathSchema = z
  .strictObject({
    ...growthEntityShape,
    ...growthArchivableShape,
    ...growthFavoriteShape,
    ...growthSearchShape,
    ...growthOrganizationShape,
    ...growthPathProgressShape,

    title: growthTitleSchema,

    description:
      growthDescriptionSchema.optional(),

    notes: growthNotesSchema.optional(),

    status: growthPathStatusSchema,

    skillIds: growthPathSkillIdsSchema,

    targetCompletionDate:
      growthDateKeySchema.optional(),

    startedAt:
      growthCanonicalTimestampSchema.optional(),

    completedAt:
      growthCanonicalTimestampSchema.optional(),

    eventSequence: growthEventSequenceSchema,
  })
  .refine(
    (path) =>
      path.normalizedTitle ===
      normalizeGrowthText(path.title),
    {
      path: ["normalizedTitle"],
      message: "Normalized path title is inconsistent.",
    },
  )
  .refine(hasValidEntityTimestamps, {
    path: ["updatedAt"],
    message: "Invalid path entity timestamps.",
  })
  .refine(hasValidArchiveTimestamp, {
    path: ["archivedAt"],
    message: "Invalid path archive timestamp.",
  })
  .refine(
    (path) =>
      path.archivedAt === undefined ||
      (
        (
          path.startedAt === undefined ||
          path.archivedAt >= path.startedAt
        ) &&
        (
          path.completedAt === undefined ||
          path.archivedAt >= path.completedAt
        )
      ),
    {
      path: ["archivedAt"],
      message: "Path archival cannot precede start or completion.",
    },
  )
  .refine(hasValidGrowthPathProgress, {
    path: ["progressBasisPoints"],
    message: "Development path progress is inconsistent.",
  })
  .refine(hasValidGrowthPathCompletion, {
    path: ["status"],
    message: "Completed paths require complete progress.",
  })
  .refine(
    (path) =>
      path.status !== "planned" ||
      (
        path.startedAt === undefined &&
        path.completedSteps === 0 &&
        path.progressBasisPoints === 0
      ),
    {
      path: ["status"],
      message: "Planned paths cannot have started.",
    },
  )
  .refine(
    (path) =>
      path.startedAt === undefined ||
      (
        path.startedAt >= path.createdAt &&
        path.startedAt <= path.updatedAt
      ),
    {
      path: ["startedAt"],
      message: "Invalid path start timestamp.",
    },
  )
  .refine(
    (path) =>
      !["active", "paused", "completed"].includes(
        path.status,
      ) ||
      path.startedAt !== undefined,
    {
      path: ["startedAt"],
      message: "Started paths require a start timestamp.",
    },
  )
  .refine(
    (path) =>
      path.completedSteps === 0 ||
      path.startedAt !== undefined,
    {
      path: ["startedAt"],
      message: "Path progress requires a start timestamp.",
    },
  )
  .refine(
    (path) =>
      path.status === "completed"
        ? (
            path.startedAt !== undefined &&
            path.completedAt !== undefined &&
            path.completedAt >= path.startedAt &&
            path.completedAt <= path.updatedAt
          )
        : path.completedAt === undefined,
    {
      path: ["completedAt"],
      message: "Invalid path completion timestamp.",
    },
  );

/* =========================================================
   Development path step documents
========================================================= */

export const growthPathStepSchema = z
  .strictObject({
    ...growthEntityShape,
    ...growthArchivableShape,
    ...growthOrderedShape,

    pathId: growthEntityIdSchema,

    title: growthTitleSchema,

    description:
      growthDescriptionSchema.optional(),

    notes: growthNotesSchema.optional(),

    status: growthPathStepStatusSchema,

    dependencyIds: growthPathDependencyIdsSchema,

    skillIds: growthPathSkillIdsSchema,

    learningItemIds: growthPathLearningIdsSchema,

    practiceSessionIds: growthPathPracticeIdsSchema,

    targetCompletionDate:
      growthDateKeySchema.optional(),

    completedAt:
      growthCanonicalTimestampSchema.optional(),
  })
  .refine(hasValidEntityTimestamps, {
    path: ["updatedAt"],
    message: "Invalid path step entity timestamps.",
  })
  .refine(hasValidArchiveTimestamp, {
    path: ["archivedAt"],
    message: "Invalid path step archive timestamp.",
  })
  .refine(
    (step) =>
      step.archivedAt === undefined ||
      step.completedAt === undefined ||
      step.archivedAt >= step.completedAt,
    {
      path: ["archivedAt"],
      message: "Step archival cannot precede completion.",
    },
  )
  .refine(
    (step) =>
      !step.dependencyIds.includes(step.id),
    {
      path: ["dependencyIds"],
      message: "A path step cannot depend on itself.",
    },
  )
  .refine(
    (step) =>
      step.status === "completed"
        ? (
            step.completedAt !== undefined &&
            step.completedAt >= step.createdAt &&
            step.completedAt <= step.updatedAt
          )
        : step.completedAt === undefined,
    {
      path: ["completedAt"],
      message: "Invalid path step completion timestamp.",
    },
  );

/* =========================================================
   Parsed document types
========================================================= */

export type ParsedGrowthPath =
  z.infer<typeof growthPathSchema>;

export type ParsedGrowthPathStep =
  z.infer<typeof growthPathStepSchema>;
