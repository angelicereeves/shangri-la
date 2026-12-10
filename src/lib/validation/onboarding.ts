import { z } from "zod";

import { midnightAccentSchema } from "./preferences";

import {
  isValidTheme,
  type ThemeId,
} from "@/config/themes";

import {
  CURRENT_ONBOARDING_VERSION,
} from "@/config/onboarding";

import {
  ONBOARDING_STEP_IDS,
  LEGACY_ONBOARDING_STEP_IDS,
  INTENTION_IDS,
  SCHEDULE_STARTING_OPTIONS,
  type OnboardingStepId,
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

/* =========================================================
   Active onboarding step validation
========================================================= */

export const onboardingStepSchema = z.enum(
  ONBOARDING_STEP_IDS
);

/* =========================================================
   Legacy step validation
========================================================= */

const legacyOnboardingStepSchema = z.enum(
  LEGACY_ONBOARDING_STEP_IDS
);

/* =========================================================
   Normalize stored current step

   Users previously on the removed schedule step
   continue directly to completion.
========================================================= */

const storedCurrentStepSchema =
  legacyOnboardingStepSchema.transform(
    (step): OnboardingStepId =>
      step === "schedule"
        ? "completion"
        : step
  );

/* =========================================================
   Normalize stored completed steps

   Previously reviewed schedule steps are removed
   from the active onboarding progress.
========================================================= */

const storedCompletedStepsSchema = z
  .array(legacyOnboardingStepSchema)
  .max(LEGACY_ONBOARDING_STEP_IDS.length)
  .refine(
    (values) =>
      new Set(values).size === values.length,
    "Completed steps must be unique."
  )
  .transform(
    (steps): OnboardingStepId[] =>
      steps.filter(
        (step): step is OnboardingStepId =>
          step !== "schedule"
      )
  );

/* =========================================================
   Personalization validation
========================================================= */

export const intentionSchema = z.enum(
  INTENTION_IDS
);

export const scheduleStartingOptionSchema = z.enum(
  SCHEDULE_STARTING_OPTIONS
);

/* =========================================================
   Onboarding data validation
========================================================= */

export const onboardingDataSchema = z.object({
  displayName: displayNameSchema,

  firstName: firstNameSchema,

  theme: z.custom<ThemeId>(
    isValidTheme,
    "Please select a valid theme."
  ),

  appearanceMode: z.enum(["light", "dark", "system"]).optional(),
  midnightAccent: midnightAccentSchema,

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

  /*
   * Retained for compatibility with existing
   * personalization and onboarding documents.
   */
  scheduleStartingOption:
    scheduleStartingOptionSchema.default("blank"),
});

/* =========================================================
   Onboarding progress validation
========================================================= */

export const onboardingProgressSchema = z.object({
  version: z.number().int().positive(),

  currentStep: storedCurrentStepSchema,

  completedSteps: storedCompletedStepsSchema,

  data: onboardingDataSchema,

  startedAt: z.string().datetime(),

  updatedAt: z.string().datetime(),

  completedAt: z.string().datetime().optional(),
});

/* =========================================================
   Onboarding completion validation
========================================================= */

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

      if (
        progress.currentStep !== "completion"
      ) {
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

      const allStepsVisited =
        requiredSteps.every(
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

/* =========================================================
   Validated types
========================================================= */

export type ValidatedOnboardingData = z.infer<
  typeof onboardingDataSchema
>;

export type ValidatedOnboardingProgress = z.infer<
  typeof onboardingProgressSchema
>;