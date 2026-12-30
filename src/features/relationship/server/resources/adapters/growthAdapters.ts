import "server-only";

import {
  growthSkillSchema,
} from "@/lib/validation/growth/skills";

import {
  growthInterestSchema,
  growthDevelopmentAreaSchema,
} from "@/lib/validation/growth/personal";

import {
  growthCareerDirectionSchema,
  growthCareerRoleSchema,
} from "@/lib/validation/growth/career";

import {
  GROWTH_RESOURCE_DEFINITIONS,
} from "../../../shared/resources/growthResourceDefinitions";

import {
  createGrowthResourceAdapter,
} from "./growthAdapterFactory";

import {
  projectGrowthSkill,
} from "./growthSkillProjections";

import {
  projectGrowthInterest,
  projectGrowthDevelopmentArea,
} from "./growthPersonalProjections";

import {
  projectGrowthCareerDirection,
  projectGrowthCareerRole,
} from "./growthCareerProjections";

export const growthSkillAdapter =
  createGrowthResourceAdapter({
    definition:
      GROWTH_RESOURCE_DEFINITIONS.skill,

    schema: growthSkillSchema,

    project: projectGrowthSkill,
  });

export const growthInterestAdapter =
  createGrowthResourceAdapter({
    definition:
      GROWTH_RESOURCE_DEFINITIONS.interest,

    schema: growthInterestSchema,

    project: projectGrowthInterest,
  });

export const growthDevelopmentAreaAdapter =
  createGrowthResourceAdapter({
    definition:
      GROWTH_RESOURCE_DEFINITIONS.developmentArea,

    schema: growthDevelopmentAreaSchema,

    project: projectGrowthDevelopmentArea,
  });

export const growthCareerDirectionAdapter =
  createGrowthResourceAdapter({
    definition:
      GROWTH_RESOURCE_DEFINITIONS.careerDirection,

    schema: growthCareerDirectionSchema,

    project: projectGrowthCareerDirection,
  });

export const growthCareerRoleAdapter =
  createGrowthResourceAdapter({
    definition:
      GROWTH_RESOURCE_DEFINITIONS.careerRole,

    schema: growthCareerRoleSchema,

    project: projectGrowthCareerRole,
  });

export const growthSimpleResourceAdapters = [
  growthSkillAdapter,
  growthInterestAdapter,
  growthDevelopmentAreaAdapter,
  growthCareerDirectionAdapter,
  growthCareerRoleAdapter,
] as const;
