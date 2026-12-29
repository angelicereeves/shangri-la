import {
  collaborativeGrowthSkillConfigurationSchema,
  GROWTH_SKILL_CONFIGURATION_OPERATION,
  GROWTH_SKILL_CONFIGURATION_CAPABILITY,
} from "./growthSkillConfigurationPayload";

import type { z } from "zod";

export const GROWTH_SIMPLE_CONFIGURATION_OPERATION =
  GROWTH_SKILL_CONFIGURATION_OPERATION;

export const GROWTH_SIMPLE_CONFIGURATION_CAPABILITY =
  GROWTH_SKILL_CONFIGURATION_CAPABILITY;

export const GROWTH_SIMPLE_CONFIGURATION_RESOURCE_TYPES = [
  "interest",
  "development-area",
  "career-direction",
  "career-role",
] as const;

export type GrowthSimpleConfigurationResourceType =
  (typeof GROWTH_SIMPLE_CONFIGURATION_RESOURCE_TYPES)[number];

export const collaborativeGrowthSimpleConfigurationSchema =
  collaborativeGrowthSkillConfigurationSchema;

export type CollaborativeGrowthSimpleConfiguration =
  z.output<typeof collaborativeGrowthSimpleConfigurationSchema>;
