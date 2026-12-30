import type {
  SharedGoalContent,
} from "@/lib/validation/relationship/projections/goals";

import {
  GOAL_CONFIGURATION_CAPABILITY,
} from "../../shared/collaboration/goalConfiguration";

import type {
  GoalCollaborationPermissions,
} from "./goalProgressEligibility";

export function canEditGoalConfiguration(
  permissions: GoalCollaborationPermissions,
  content: SharedGoalContent,
): boolean {
  const version = content.concurrency.version;

  return (
    permissions.canCollaborate &&
    permissions.capabilities.includes(
      GOAL_CONFIGURATION_CAPABILITY,
    ) &&
    Number.isSafeInteger(version) &&
    version >= 1 &&
    version < Number.MAX_SAFE_INTEGER
  );
}

export function getGoalConfigurationFingerprint(
  content: SharedGoalContent,
): string {
  return JSON.stringify({
    goal: content.goal,
    concurrency: content.concurrency,
  });
}
