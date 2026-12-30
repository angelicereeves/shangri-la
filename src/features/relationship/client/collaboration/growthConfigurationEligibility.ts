import { GROWTH_VALIDATION_LIMITS } from "@/config/growth";

import {
  GROWTH_SKILL_CONFIGURATION_CAPABILITY,
} from "../../shared/collaboration/growthSkillConfiguration";

import {
  GROWTH_SIMPLE_CONFIGURATION_RESOURCE_TYPES,
} from "../../shared/collaboration/growthSimpleConfiguration";

import type {
  GrowthConfigurationValues,
} from "./growthConfigurationForm";

export interface GrowthCollaborationPermissions {
  canCollaborate: boolean;
  capabilities: readonly string[];
}

export const GROWTH_CONFIGURATION_RESOURCE_TYPES = [
  "skill",
  "learning-item",
  "path",
  ...GROWTH_SIMPLE_CONFIGURATION_RESOURCE_TYPES,
] as const;

export type GrowthConfigurationResourceType =
  (typeof GROWTH_CONFIGURATION_RESOURCE_TYPES)[number];

export function isGrowthConfigurationResourceType(
  resourceType: string,
): resourceType is GrowthConfigurationResourceType {
  return GROWTH_CONFIGURATION_RESOURCE_TYPES.some(
    (type) => type === resourceType,
  );
}

export function canEditGrowthConfiguration(
  resourceType: string,
  permissions: GrowthCollaborationPermissions,
  content: GrowthConfigurationValues,
): boolean {
  return (
    isGrowthConfigurationResourceType(resourceType) &&
    permissions.canCollaborate &&
    permissions.capabilities.includes(
      GROWTH_SKILL_CONFIGURATION_CAPABILITY,
    ) &&
    Number.isSafeInteger(content.version) &&
    content.version >= 1 &&
    content.version < GROWTH_VALIDATION_LIMITS.maximumVersion
  );
}

export function getGrowthConfigurationFingerprint(
  resourceType: string,
  content: GrowthConfigurationValues,
): string {
  return JSON.stringify({
    resourceType,
    title: content.title,
    description: content.description,
    version: content.version,
  });
}
