import { z } from "zod";

import {
  isValidTheme,
  type ThemeId,
} from "@/config/themes";

import {
  CURRENT_ONBOARDING_VERSION,
} from "@/config/onboarding";

import {
  ONBOARDING_STEP_IDS,
  INTENTION_IDS,
  SCHEDULE_STARTING_OPTIONS,
} from "@/types/onboarding";

import {
  displayNameSchema,
  firstNameSchema,
} from "./user";

import {
  featurePreferencesSchema,
  regionalPreferencesSchema,
  wellnessPreferencesSchema,
} from "./preferences";

export const onboardingStepSchema = z.enum(
  ONBOARDING_STEP_IDS
);

export const intentionSchema = z.enum(
  INTENTION_IDS
);

export const scheduleStartingOptionSchema = z.enum(
  SCHEDULE_STARTING_OPTIONS
);

export const onboardingDataSchema = z.object({
  displayName: displayNameSchema,

  firstName: firstNameSchema,

  theme: z.custom<ThemeId>(
    isValidTheme,
    "Please select a valid theme."
  ),

  intentions: z
    .array(intentionSchema)
    .max(INTENTION_IDS.length)
    .refine(
      (values) =>
        new Set(values).size === values.length,
      "Intentions must be unique."
    ),

  features: featurePreferencesSchema,

  regional: regionalPreferencesSchema,

  wellness: wellnessPreferencesSchema,

  scheduleStartingOption:
    scheduleStartingOptionSchema,
});

export const onboardingProgressSchema = z.object({
  version: z.number().int().positive(),

  currentStep: onboardingStepSchema,

  completedSteps: z
    .array(onboardingStepSchema)
    .max(ONBOARDING_STEP_IDS.length)
    .refine(
      (values) =>
        new Set(values).size === values.length,
      "Completed steps must be unique."
    ),

  data: onboardingDataSchema,

  startedAt: z.string().datetime(),

  updatedAt: z.string().datetime(),

  completedAt: z.string().datetime().optional(),
});

export const onboardingCompletionSchema =
  onboardingProgressSchema.superRefine(
    (progress, context) => {
      if (
        progress.version !==
        CURRENT_ONBOARDING_VERSION
      ) {
        context.addIssue({
          code: "custom",
          path: ["version"],
          message:
            "This onboarding version is no longer current.",
        });
      }

      if (progress.currentStep !== "completion") {
        context.addIssue({
          code: "custom",
          path: ["currentStep"],
          message:
            "Please finish onboarding before continuing.",
        });
      }

      const requiredSteps =
        ONBOARDING_STEP_IDS.filter(
          (step) => step !== "completion"
        );

      const allStepsVisited = requiredSteps.every(
        (step) =>
          progress.completedSteps.includes(step)
      );

      if (!allStepsVisited) {
        context.addIssue({
          code: "custom",
          path: ["completedSteps"],
          message:
            "Please review each onboarding step.",
        });
      }
    }
  );

export type ValidatedOnboardingData = z.infer<
  typeof onboardingDataSchema
>;

export type ValidatedOnboardingProgress = z.infer<
  typeof onboardingProgressSchema
>;