import {
  SCHEDULE_PROGRESS_CAPABILITY,
} from "../../shared/collaboration/scheduleProgress";

import {
  SCHEDULE_TIMING_CAPABILITY,
} from "../../shared/collaboration/scheduleTiming";

import {
  SCHEDULE_TEMPLATE_OPERATIONS,
} from "../../shared/collaboration/scheduleTemplate";

import {
  SCHEDULE_ASSIGNMENT_OPERATIONS,
} from "../../shared/collaboration/scheduleAssignment";

import type {
  SharedDailyScheduleRecordContent,
  SharedScheduleAssignmentContent,
} from "@/lib/validation/relationship/projections/schedule";

import {
  getScheduleDatePosition,
} from "@/features/schedule/utils/scheduleEditingPolicy";

export interface ScheduleCollaborationPermissions {
  canCollaborate: boolean;
  capabilities: readonly string[];
}

export function hasScheduleCapability(
  permissions: ScheduleCollaborationPermissions,
  capability: string,
): boolean {
  return (
    permissions.canCollaborate &&
    permissions.capabilities.includes(capability)
  );
}

export function getScheduleTemplateEligibility(
  permissions: ScheduleCollaborationPermissions,
) {
  return {
    canEditTemplate: hasScheduleCapability(
      permissions,
      SCHEDULE_TEMPLATE_OPERATIONS["template.update"].capability,
    ),

    canAddActivity: hasScheduleCapability(
      permissions,
      SCHEDULE_TEMPLATE_OPERATIONS["activity.add"].capability,
    ),

    canEditActivity: hasScheduleCapability(
      permissions,
      SCHEDULE_TEMPLATE_OPERATIONS["activity.update"].capability,
    ),

    canRemoveActivity: hasScheduleCapability(
      permissions,
      SCHEDULE_TEMPLATE_OPERATIONS["activity.remove"].capability,
    ),

    canReorderActivities: hasScheduleCapability(
      permissions,
      SCHEDULE_TEMPLATE_OPERATIONS["activity.reorder"].capability,
    ),
  };
}

export function getScheduleAssignmentEligibility(
  permissions: ScheduleCollaborationPermissions,
  assignment: SharedScheduleAssignmentContent,
) {
  return {
    canEditAssignment:
      assignment.enabled &&
      hasScheduleCapability(
        permissions,
        SCHEDULE_ASSIGNMENT_OPERATIONS["assignment.update"].capability,
      ),

    canEditRecurrence:
      assignment.enabled &&
      hasScheduleCapability(
        permissions,
        SCHEDULE_ASSIGNMENT_OPERATIONS["recurrence.update"].capability,
      ),
  };
}

export function getDailyScheduleEligibility(
  permissions: ScheduleCollaborationPermissions,
  record: SharedDailyScheduleRecordContent,
  now = new Date(),
) {
  const position = getScheduleDatePosition(
    record.dateKey,
    record.timezone,
    now,
  );

  const finalized = record.finalizedAt !== null;

  return {
    position,
    finalized,

    canEditTiming:
      !finalized &&
      position === "today" &&
      hasScheduleCapability(
        permissions,
        SCHEDULE_TIMING_CAPABILITY,
      ),

    canEditProgress:
      !finalized &&
      hasScheduleCapability(
        permissions,
        SCHEDULE_PROGRESS_CAPABILITY,
      ),
  };
}
