import { z } from "zod";

import {
  growthEntityIdSchema,
  growthEntityVersionSchema,
  growthTitleSchema,
  growthDescriptionSchema,
  growthOrderSchema,
  growthTimestampSchema,
  growthDateKeySchema,
  growthProficiencySchema,
} from "@/lib/validation/growth/primitives";

import {
  growthCareerDirectionStatusSchema,
} from "@/lib/validation/growth/career";

import {
  growthLearningProgressBasisPointsSchema,
  growthLearningUnitCountSchema,
  growthLearningEstimatedDurationSchema,
} from "@/lib/validation/growth/learning";

import {
  growthPathStatusSchema,
  growthPathStepStatusSchema,
} from "@/lib/validation/growth/paths";

import {
  growthPathProgressBasisPointsSchema,
  growthPathStepCountSchema,
} from "@/lib/validation/growth/pathProgress";

import {
  GROWTH_LEARNING_ITEM_TYPES,
  GROWTH_LEARNING_PROGRESS_MODES,
} from "@/types/growth/learning";

import {
  GROWTH_LEARNING_ITEM_STATUSES,
  GROWTH_LEARNING_UNIT_STATUSES,
} from "@/types/growth/lifecycle";

const presentationFields = {
  title: growthTitleSchema,
  description: growthDescriptionSchema.nullable(),
  version: growthEntityVersionSchema,
};

export const sharedGrowthPresentationSchema =
  z.strictObject(presentationFields);

/* =========================================================
   Skills
========================================================= */

export const sharedGrowthSkillContentSchema =
  z.strictObject({
    ...presentationFields,
    currentProficiency: growthProficiencySchema,
    targetProficiency: growthProficiencySchema.nullable(),
  });

/* =========================================================
   Personal Growth
========================================================= */

export const sharedGrowthInterestContentSchema =
  z.strictObject(presentationFields);

export const sharedGrowthDevelopmentAreaContentSchema =
  z.strictObject(presentationFields);

/* =========================================================
   Career
========================================================= */

export const sharedGrowthCareerDirectionContentSchema =
  z.strictObject({
    ...presentationFields,
    status: growthCareerDirectionStatusSchema,
    targetDate: growthDateKeySchema.nullable(),
  });

export const sharedGrowthCareerRoleContentSchema =
  z.strictObject(presentationFields);

/* =========================================================
   Shared child resources
========================================================= */

const childFields = {
  ...presentationFields,
  id: growthEntityIdSchema,
  order: growthOrderSchema,
  completedAt: growthTimestampSchema.nullable(),
};

export const sharedGrowthLearningUnitSchema =
  z.strictObject({
    ...childFields,
    status: z.enum(GROWTH_LEARNING_UNIT_STATUSES),
    estimatedDurationMs:
      growthLearningEstimatedDurationSchema.nullable(),
  });

export const sharedGrowthPathStepSchema =
  z.strictObject({
    ...childFields,
    status: growthPathStepStatusSchema,
    targetCompletionDate:
      growthDateKeySchema.nullable(),
  });

export const SHARED_GROWTH_CHILD_LIMIT = 100;

function validateChildCollection(
  page: {
    items: readonly {
      id: string;
      order: number;
    }[];
    hasMore: boolean;
    limit: number;
  },
  context: z.RefinementCtx,
): void {
  const identifiers = new Set<string>();

  for (const [index, item] of page.items.entries()) {
    if (identifiers.has(item.id)) {
      context.addIssue({
        code: "custom",
        path: ["items", index, "id"],
        message: "Duplicate shared Growth child.",
      });
    }

    identifiers.add(item.id);

    if (
      index > 0 &&
      page.items[index - 1].order > item.order
    ) {
      context.addIssue({
        code: "custom",
        path: ["items", index, "order"],
        message: "Shared Growth children must be ordered.",
      });
    }
  }

  if (
    page.hasMore &&
    page.items.length !== page.limit
  ) {
    context.addIssue({
      code: "custom",
      path: ["hasMore"],
      message: "Truncated child collections must be full.",
    });
  }
}

export const sharedGrowthLearningUnitsSchema =
  z.strictObject({
    items: z.array(sharedGrowthLearningUnitSchema)
      .max(SHARED_GROWTH_CHILD_LIMIT),
    hasMore: z.boolean(),
    limit: z.literal(SHARED_GROWTH_CHILD_LIMIT),
  }).superRefine(validateChildCollection);

export const sharedGrowthPathStepsSchema =
  z.strictObject({
    items: z.array(sharedGrowthPathStepSchema)
      .max(SHARED_GROWTH_CHILD_LIMIT),
    hasMore: z.boolean(),
    limit: z.literal(SHARED_GROWTH_CHILD_LIMIT),
  }).superRefine(validateChildCollection);

/* =========================================================
   Learning
========================================================= */

export const sharedGrowthLearningProgressSchema =
  z.strictObject({
    progressMode: z.enum(GROWTH_LEARNING_PROGRESS_MODES),
    progressBasisPoints:
      growthLearningProgressBasisPointsSchema,
    totalUnits: growthLearningUnitCountSchema,
    completedUnits: growthLearningUnitCountSchema,
  }).superRefine((progress, context) => {
    if (progress.completedUnits > progress.totalUnits) {
      context.addIssue({
        code: "custom",
        path: ["completedUnits"],
        message: "Completed units cannot exceed total units.",
      });
    }
  });

export const sharedGrowthLearningContentSchema =
  z.strictObject({
    ...presentationFields,
    type: z.enum(GROWTH_LEARNING_ITEM_TYPES),
    status: z.enum(GROWTH_LEARNING_ITEM_STATUSES),
    targetCompletionDate:
      growthDateKeySchema.nullable(),
    startedAt: growthTimestampSchema.nullable(),
    completedAt: growthTimestampSchema.nullable(),
    progress: sharedGrowthLearningProgressSchema,
    units: sharedGrowthLearningUnitsSchema,
  });

/* =========================================================
   Development Paths
========================================================= */

export const sharedGrowthPathProgressSchema =
  z.strictObject({
    totalSteps: growthPathStepCountSchema,
    completedSteps: growthPathStepCountSchema,
    progressBasisPoints:
      growthPathProgressBasisPointsSchema,
  }).superRefine((progress, context) => {
    if (progress.completedSteps > progress.totalSteps) {
      context.addIssue({
        code: "custom",
        path: ["completedSteps"],
        message: "Completed steps cannot exceed total steps.",
      });
    }
  });

export const sharedGrowthPathContentSchema =
  z.strictObject({
    ...presentationFields,
    status: growthPathStatusSchema,
    targetCompletionDate:
      growthDateKeySchema.nullable(),
    startedAt: growthTimestampSchema.nullable(),
    completedAt: growthTimestampSchema.nullable(),
    progress: sharedGrowthPathProgressSchema,
    steps: sharedGrowthPathStepsSchema,
  });

/* =========================================================
   Public projection types
========================================================= */

export type SharedGrowthSkillContent =
  z.output<typeof sharedGrowthSkillContentSchema>;

export type SharedGrowthInterestContent =
  z.output<typeof sharedGrowthInterestContentSchema>;

export type SharedGrowthDevelopmentAreaContent =
  z.output<typeof sharedGrowthDevelopmentAreaContentSchema>;

export type SharedGrowthCareerDirectionContent =
  z.output<typeof sharedGrowthCareerDirectionContentSchema>;

export type SharedGrowthCareerRoleContent =
  z.output<typeof sharedGrowthCareerRoleContentSchema>;

export type SharedGrowthLearningContent =
  z.output<typeof sharedGrowthLearningContentSchema>;

export type SharedGrowthLearningUnit =
  z.output<typeof sharedGrowthLearningUnitSchema>;

export type SharedGrowthPathContent =
  z.output<typeof sharedGrowthPathContentSchema>;

export type SharedGrowthPathStep =
  z.output<typeof sharedGrowthPathStepSchema>;
