import { z } from "zod";

import {
  growthTitleSchema,
  growthDescriptionSchema,
  growthEntityVersionSchema,
} from "@/lib/validation/growth/primitives";

export const GROWTH_SKILL_CONFIGURATION_OPERATION =
  "configuration.update";

export const GROWTH_SKILL_CONFIGURATION_CAPABILITY =
  "configuration.edit";

/**
 * Explicit collaborative Skill presentation allowlist.
 *
 * Proficiency, assessments, organization, tags,
 * dependencies, favorites, lifecycle, ownership,
 * and persistence metadata remain owner-controlled
 * or server-controlled.
 */
export const collaborativeGrowthSkillConfigurationUpdatesSchema =
  z.strictObject({
    title: growthTitleSchema.optional(),

    description:
      growthDescriptionSchema.nullable().optional(),
  }).refine(
    (updates) =>
      Object.values(updates).some(
        (value) => value !== undefined,
      ),
    "At least one Skill presentation field is required.",
  );

export const collaborativeGrowthSkillConfigurationSchema =
  z.strictObject({
    expectedVersion: growthEntityVersionSchema,

    updates:
      collaborativeGrowthSkillConfigurationUpdatesSchema,
  });

export type CollaborativeGrowthSkillConfiguration =
  z.infer<
    typeof collaborativeGrowthSkillConfigurationSchema
  >;

export type CollaborativeGrowthSkillConfigurationUpdates =
  z.infer<
    typeof collaborativeGrowthSkillConfigurationUpdatesSchema
  >;
