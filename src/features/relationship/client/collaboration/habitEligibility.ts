import type {
  SharedHabitContent,
} from "@/lib/validation/relationship/projections/habits";

import {
  HABIT_CONFIGURATION_CAPABILITY,
} from "../../shared/collaboration/habitConfiguration";

import {
  HABIT_PROGRESS_CAPABILITY,
  HABIT_CORRECTION_CAPABILITY,
} from "../../shared/collaboration/habitProgress";

export interface HabitCollaborationPermissions {
  canCollaborate: boolean;
  capabilities: readonly string[];
}

export function hasHabitCapability(
  permissions: HabitCollaborationPermissions,
  capability: string,
): boolean {
  return (
    permissions.canCollaborate &&
    permissions.capabilities.includes(capability)
  );
}

function isEditableVersion(version: number): boolean {
  return (
    Number.isSafeInteger(version) &&
    version >= 1 &&
    version < Number.MAX_SAFE_INTEGER
  );
}

export function getHabitCollaborationEligibility(
  permissions: HabitCollaborationPermissions,
  content: SharedHabitContent,
) {
  const active = content.habit.status !== "archived";

  const currentDay = content.currentDay;

  const versionAvailable = isEditableVersion(
    content.concurrency.version,
  );

  const currentRecordEditable =
    currentDay.expectedRecord === null ||
    isEditableVersion(currentDay.expectedRecord.version);

  return {
    canEditConfiguration:
      active &&
      versionAvailable &&
      hasHabitCapability(
        permissions,
        HABIT_CONFIGURATION_CAPABILITY,
      ),

    canEditProgress:
      active &&
      currentDay.eligible &&
      currentDay.recordEditable &&
      currentDay.effectiveTracking != null &&
      currentRecordEditable &&
      hasHabitCapability(
        permissions,
        HABIT_PROGRESS_CAPABILITY,
      ),

    canCorrectHistory:
      active &&
      hasHabitCapability(
        permissions,
        HABIT_CORRECTION_CAPABILITY,
      ),
  };
}

export function getHabitHistoryEligibility(
  permissions: HabitCollaborationPermissions,
  content: SharedHabitContent,
  dateKey: string,
): boolean {
  const eligibility = getHabitCollaborationEligibility(
    permissions,
    content,
  );

  if (
    !eligibility.canCorrectHistory ||
    dateKey >= content.currentDay.dateKey ||
    dateKey < content.statistics.historyStart ||
    dateKey > content.statistics.historyEnd
  ) {
    return false;
  }

  const record = content.recentHistory.find(
    (item) => item.dateKey === dateKey,
  );

  return (
    record !== undefined &&
    record.recordEditable &&
    record.effectiveTracking != null &&
    isEditableVersion(record.expectedRecord.version)
  );
}
