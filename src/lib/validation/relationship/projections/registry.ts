import { z } from "zod";

import {
  sharedScheduleTemplateContentSchema,
  sharedScheduleAssignmentContentSchema,
  sharedDailyScheduleRecordContentSchema,
} from "./schedule";

import {
  sharedHabitContentSchema,
} from "./habits";

import {
  sharedGoalContentSchema,
} from "./goals";

import {
  sharedGrowthSkillContentSchema,
  sharedGrowthInterestContentSchema,
  sharedGrowthDevelopmentAreaContentSchema,
  sharedGrowthCareerDirectionContentSchema,
  sharedGrowthCareerRoleContentSchema,
  sharedGrowthLearningContentSchema,
  sharedGrowthPathContentSchema,
} from "./growth";

export const sharedProjectionSchemas = Object.freeze({
  schedule: Object.freeze({
    template: sharedScheduleTemplateContentSchema,
    assignment: sharedScheduleAssignmentContentSchema,
    "daily-record": sharedDailyScheduleRecordContentSchema,
  }),

  habits: Object.freeze({
    habit: sharedHabitContentSchema,
  }),

  goals: Object.freeze({
    goal: sharedGoalContentSchema,
  }),

  growth: Object.freeze({
    skill: sharedGrowthSkillContentSchema,
    interest: sharedGrowthInterestContentSchema,
    "development-area": sharedGrowthDevelopmentAreaContentSchema,
    "career-direction": sharedGrowthCareerDirectionContentSchema,
    "career-role": sharedGrowthCareerRoleContentSchema,
    "learning-item": sharedGrowthLearningContentSchema,
    path: sharedGrowthPathContentSchema,
  }),
});

export type SharedProjectionRegistry =
  typeof sharedProjectionSchemas;

export type SharedProjectionModule =
  keyof SharedProjectionRegistry;

export type SharedProjectionResourceType<
  Module extends SharedProjectionModule,
> = keyof SharedProjectionRegistry[Module] & string;

export type SharedProjectionContent<
  Module extends SharedProjectionModule,
  ResourceType extends SharedProjectionResourceType<Module>,
> = z.output<
  Extract<
    SharedProjectionRegistry[Module][ResourceType],
    z.ZodType
  >
>;

export interface SharedProjectionReference {
  readonly module: string;
  readonly resourceType: string;
}

export function getSharedProjectionSchema(
  reference: SharedProjectionReference,
): z.ZodType | undefined {
  if (
    !Object.hasOwn(
      sharedProjectionSchemas,
      reference.module,
    )
  ) {
    return undefined;
  }

  const moduleSchemas =
    sharedProjectionSchemas[
      reference.module as SharedProjectionModule
    ];

  if (
    !Object.hasOwn(
      moduleSchemas,
      reference.resourceType,
    )
  ) {
    return undefined;
  }

  return (
    moduleSchemas as Readonly<Record<string, z.ZodType>>
  )[reference.resourceType];
}

export function isSupportedSharedProjection(
  reference: SharedProjectionReference,
): boolean {
  return getSharedProjectionSchema(reference) !== undefined;
}

export function listSupportedSharedProjections():
  readonly SharedProjectionReference[] {
  return Object.entries(sharedProjectionSchemas)
    .flatMap(([module, schemas]) =>
      Object.keys(schemas).map((resourceType) => ({
        module,
        resourceType,
      })),
    );
}

export function validateSharedProjection(
  reference: SharedProjectionReference,
  content: unknown,
): boolean {
  const schema = getSharedProjectionSchema(reference);

  if (!schema) {
    return false;
  }

  return schema.safeParse(content).success;
}
