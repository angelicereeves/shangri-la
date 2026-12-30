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
  SharedScheduleTemplateContent,
} from "@/lib/validation/relationship/projections/schedule";

import { SCHEDULE_LIMITS } from "@/config/schedule";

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

export function getScheduleTemplateContentEligibility(
  permissions: ScheduleCollaborationPermissions,
  template: SharedScheduleTemplateContent,
) {
  const capabilities =
    getScheduleTemplateEligibility(permissions);

  const versionAvailable =
    Number.isSafeInteger(template.version) &&
    template.version >= 1 &&
    template.version < Number.MAX_SAFE_INTEGER;

  const structuralEditable =
    versionAvailable &&
    template.collaboration.structuralEditable;

  const activityLimitReached =
    template.activities.length >=
    SCHEDULE_LIMITS.activitiesPerTemplate;

  return {
    versionAvailable,
    structuralEditable,
    activityLimitReached,

    canEditTemplate:
      versionAvailable &&
      capabilities.canEditTemplate,

    canAddActivity:
      structuralEditable &&
      !activityLimitReached &&
      capabilities.canAddActivity,

    canEditActivity:
      structuralEditable &&
      capabilities.canEditActivity,

    canRemoveActivity:
      structuralEditable &&
      capabilities.canRemoveActivity,

    canReorderActivities:
      structuralEditable &&
      template.activities.length >= 2 &&
      capabilities.canReorderActivities,
  };
}

export function getScheduleTemplateActivityEligibility(
  permissions: ScheduleCollaborationPermissions,
  template: SharedScheduleTemplateContent,
  activityId: string,
) {
  const eligibility =
    getScheduleTemplateContentEligibility(
      permissions,
      template,
    );

  const activity = template.activities.find(
    (item) => item.id === activityId,
  );

  return {
    canEdit:
      eligibility.canEditActivity &&
      activity?.collaboration.editable === true,

    canRemove:
      eligibility.canRemoveActivity &&
      activity?.collaboration.editable === true &&
      activity?.collaboration.removable === true,
  };
}

export function getScheduleAssignmentEligibility(
  permissions: ScheduleCollaborationPermissions,
  assignment: SharedScheduleAssignmentContent,
) {
  const collaboration = assignment.collaboration;

  const canEditAssignment =
    assignment.enabled &&
    collaboration?.detailsEditable === true &&
    hasScheduleCapability(
      permissions,
      SCHEDULE_ASSIGNMENT_OPERATIONS["assignment.update"].capability,
    );

  return {
    canEditAssignment,

    canEditPriority:
      canEditAssignment &&
      collaboration?.priorityEditable === true,

    canEditRecurrence:
      assignment.enabled &&
      collaboration?.recurrenceEditable === true &&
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
