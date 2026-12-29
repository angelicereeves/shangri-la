import "server-only";

import {
  growthInterestSchema,
  growthDevelopmentAreaSchema,
} from "@/lib/validation/growth/personal";

import {
  growthCareerDirectionSchema,
  growthCareerRoleSchema,
} from "@/lib/validation/growth/career";

import {
  GROWTH_PERSONAL_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/personalMutations";

import {
  GROWTH_CAREER_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/careerMutations";

import {
  executeGrowthUpdateInterest,
  executeGrowthUpdateDevelopmentArea,
} from "@/features/growth/server/personal/personalEntityExecution";

import {
  executeGrowthCareerDirection,
  executeGrowthCareerRole,
} from "@/features/growth/server/career/careerPlanningExecution";

import {
  createGrowthSimpleConfigurationAdapter,
} from "./growthSimpleConfigurationAdapter";

export const growthInterestConfigurationAdapter =
  createGrowthSimpleConfigurationAdapter({
    resourceType: "interest",
    actionLabel: "Updated Interest configuration",
    schema: growthInterestSchema,

    createRequest(operationId, entityId, configuration) {
      return GROWTH_PERSONAL_REQUEST_SCHEMAS[
        "personal.updateInterest"
      ].parse({
        operationId,
        operationType: "personal.updateInterest",
        payload: {
          entityId,
          expectedVersion: configuration.expectedVersion,
          changes: configuration.updates,
        },
      });
    },

    execute(context, request) {
      return executeGrowthUpdateInterest(context, request);
    },
  });

export const growthDevelopmentAreaConfigurationAdapter =
  createGrowthSimpleConfigurationAdapter({
    resourceType: "development-area",
    actionLabel: "Updated Development Area configuration",
    schema: growthDevelopmentAreaSchema,

    createRequest(operationId, entityId, configuration) {
      return GROWTH_PERSONAL_REQUEST_SCHEMAS[
        "personal.updateDevelopmentArea"
      ].parse({
        operationId,
        operationType: "personal.updateDevelopmentArea",
        payload: {
          entityId,
          expectedVersion: configuration.expectedVersion,
          changes: configuration.updates,
        },
      });
    },

    execute(context, request) {
      return executeGrowthUpdateDevelopmentArea(
        context,
        request,
      );
    },
  });

export const growthCareerDirectionConfigurationAdapter =
  createGrowthSimpleConfigurationAdapter({
    resourceType: "career-direction",
    actionLabel: "Updated Career Direction configuration",
    schema: growthCareerDirectionSchema,

    createRequest(operationId, entityId, configuration) {
      return GROWTH_CAREER_REQUEST_SCHEMAS[
        "career.updateDirection"
      ].parse({
        operationId,
        operationType: "career.updateDirection",
        payload: {
          entityId,
          expectedVersion: configuration.expectedVersion,
          changes: configuration.updates,
        },
      });
    },

    execute(context, request, entityId) {
      return executeGrowthCareerDirection(
        context,
        request,
        { entityId },
      );
    },
  });

export const growthCareerRoleConfigurationAdapter =
  createGrowthSimpleConfigurationAdapter({
    resourceType: "career-role",
    actionLabel: "Updated Career Role configuration",
    schema: growthCareerRoleSchema,

    createRequest(operationId, entityId, configuration) {
      return GROWTH_CAREER_REQUEST_SCHEMAS[
        "career.updateRole"
      ].parse({
        operationId,
        operationType: "career.updateRole",
        payload: {
          entityId,
          expectedVersion: configuration.expectedVersion,
          changes: configuration.updates,
        },
      });
    },

    execute(context, request, entityId) {
      return executeGrowthCareerRole(
        context,
        request,
        { entityId },
      );
    },
  });

export const growthSimpleConfigurationAdapters = Object.freeze([
  growthInterestConfigurationAdapter,
  growthDevelopmentAreaConfigurationAdapter,
  growthCareerDirectionConfigurationAdapter,
  growthCareerRoleConfigurationAdapter,
]);
