import { GROWTH_VALIDATION_LIMITS } from "@/config/growth";

import type {
  SharedGrowthLearningContent,
  SharedGrowthPathContent,
} from "@/lib/validation/relationship/projections/growth";

import type {
  GrowthCollaborationPermissions,
} from "./growthConfigurationEligibility";

export type GrowthWorkspaceContent =
  | SharedGrowthLearningContent
  | SharedGrowthPathContent;

export function canAdvanceGrowthVersion(
  version: number,
): boolean {
  return (
    Number.isSafeInteger(version) &&
    version >= 1 &&
    version < GROWTH_VALIDATION_LIMITS.maximumVersion
  );
}

export function hasGrowthCapability(
  permissions: GrowthCollaborationPermissions,
  capability: string,
): boolean {
  return (
    permissions.canCollaborate &&
    permissions.capabilities.includes(capability)
  );
}

export function canEditGrowthLearningProgress(
  permissions: GrowthCollaborationPermissions,
  content: SharedGrowthLearningContent,
): boolean {
  return (
    hasGrowthCapability(permissions, "progress.edit") &&
    canAdvanceGrowthVersion(content.version) &&
    content.progress.progressMode === "manual" &&
    content.status !== "abandoned"
  );
}

export function isGrowthChildLifecycleEditable(
  content: GrowthWorkspaceContent,
): boolean {
  if (content.status === "abandoned") {
    return false;
  }

  if ("steps" in content && content.status === "completed") {
    return false;
  }

  return true;
}

export function canManageGrowthChildren(
  permissions: GrowthCollaborationPermissions,
  content: GrowthWorkspaceContent,
): boolean {
  return (
    hasGrowthCapability(permissions, "children.manage") &&
    canAdvanceGrowthVersion(content.version) &&
    isGrowthChildLifecycleEditable(content)
  );
}

export function canProgressGrowthChildren(
  permissions: GrowthCollaborationPermissions,
  content: GrowthWorkspaceContent,
): boolean {
  return (
    hasGrowthCapability(permissions, "children.progress") &&
    canAdvanceGrowthVersion(content.version) &&
    isGrowthChildLifecycleEditable(content)
  );
}

export function getGrowthWorkspaceFingerprint(
  content: GrowthWorkspaceContent,
): string {
  return JSON.stringify(content);
}
