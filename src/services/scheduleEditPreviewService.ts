import {
  SCHEDULE_EDITING_LIMITS,
} from "@/config/scheduleEditing";

import {
  dateSpecificScheduleEditRequestSchema,
  proposedScheduleEditSchema,
  proposalFingerprintSchema,
  scheduleEditPreviewVersionSchema,
} from "@/lib/validation/scheduleEditing";

import {
  scheduleActivitySchema,
  scheduleEntityIdSchema,
} from "@/lib/validation/schedule";

import {
  getScheduleEditingContext,
} from "@/services/scheduleEditingContextService";

import {
  buildScheduleEditProposal,
} from "@/features/schedule/utils/scheduleEditProposal";

import {
  createScheduleEntityId,
  getTotalPlannedMinutes,
  normalizeActivityTiming,
} from "@/features/schedule/utils/activities";

import {
  areScheduleActivitiesEqual,
  indexResolvedActivities,
} from "@/features/schedule/utils/activityMatching";

import {
  getDailyRecordLifecycle,
} from "@/features/schedule/utils/progressPreservation";

import {
  previewScheduleReconciliation,
} from "@/features/schedule/utils/scheduleReconciliation";

import {
  assertScheduleScopeAllowed,
} from "@/features/schedule/utils/scheduleEditingPolicy";

import {
  createScheduleEditFingerprint,
  areScheduleEditProposalsEqual,
  areScheduleEditValuesEqual,
} from "@/features/schedule/utils/scheduleEditFingerprint";

import {
  assertScheduleEditVersionsMatch,
  assertScheduleEditPreviewFresh,
  assertScheduleEditConfirmations,
  throwScheduleEditConflict,
} from "@/features/schedule/utils/scheduleEditConflicts";

import type {
  UserId,
} from "@/types/common";

import type {
  ScheduleActivity,
  ResolvedDailySchedule,
} from "@/types/schedule";

import type {
  ScheduleReconciliationPreview,
  ScheduleReconciliationWarning,
} from "@/types/scheduleReconciliation";

import type {
  ScheduleEditingContext,
  DateSpecificScheduleEditRequest,
  DateSpecificScheduleEditPreview,
  ApplyDateSpecificScheduleEditInput,
  ProposedScheduleEdit,
  ScheduleEditChange,
  ScheduleEditStatistics,
} from "@/types/scheduleEditing";

/* =========================================================
   Structural comparison result
========================================================= */

export interface ScheduleEditComparison {
  changes: ScheduleEditChange[];

  statistics: ScheduleEditStatistics;

  hasChanges: boolean;
}

/* =========================================================
   Verified editing preview
========================================================= */

export interface VerifiedScheduleEditPreview {
  context: ScheduleEditingContext;

  preview: DateSpecificScheduleEditPreview;

  proposal: ProposedScheduleEdit;

  reconciliation:
    ScheduleReconciliationPreview | null;
}

/* =========================================================
   Initialize structural editing statistics
========================================================= */

function createEditingStatistics(
  current: ResolvedDailySchedule,
  proposed: ResolvedDailySchedule
): ScheduleEditStatistics {
  return {
    unchanged: 0,

    updated: 0,

    added: 0,

    removed: 0,

    restored: 0,

    previousActivityCount:
      current.activities.length,

    proposedActivityCount:
      proposed.activities.length,

    previousPlannedMinutes:
      getTotalPlannedMinutes(
        current.activities
      ),

    proposedPlannedMinutes:
      getTotalPlannedMinutes(
        proposed.activities
      ),
  };
}

/* =========================================================
   Compare schedule-level metadata
========================================================= */

function hasScheduleMetadataChanged(
  current: ResolvedDailySchedule,
  proposed: ResolvedDailySchedule
): boolean {
  return (
    current.source !== proposed.source ||

    current.templateId !==
      proposed.templateId ||

    current.templateName !==
      proposed.templateName ||

    current.templateVersion !==
      proposed.templateVersion ||

    current.assignmentId !==
      proposed.assignmentId ||

    current.overrideId !==
      proposed.overrideId ||

    current.dayOfWeek !==
      proposed.dayOfWeek
  );
}

/* =========================================================
   Compare schedule activity order
========================================================= */

function hasScheduleOrderChanged(
  current: ResolvedDailySchedule,
  proposed: ResolvedDailySchedule
): boolean {
  if (
    current.activities.length !==
    proposed.activities.length
  ) {
    return true;
  }

  return current.activities.some(
    (activity, index) =>
      activity.occurrenceId !==
      proposed.activities[index]
        ?.occurrenceId
  );
}

/* =========================================================
   Compare current and proposed schedule structures
========================================================= */

export function compareScheduleEdit(
  context: ScheduleEditingContext,
  proposal: ProposedScheduleEdit
): ScheduleEditComparison {
  const current =
    context.currentSchedule;

  const proposed =
    proposal.schedule;

  const currentIndex =
    indexResolvedActivities(current);

  const proposedIndex =
    indexResolvedActivities(proposed);

  const removedHistoryIndex =
    new Map(
      (
        context.record
          ?.removedActivities ?? []
      ).map((item) => [
        item.record.activity.occurrenceId,

        item.record.activity,
      ])
    );

  const statistics =
    createEditingStatistics(
      current,
      proposed
    );

  const changes:
    ScheduleEditChange[] = [];

  /* -------------------------------------------------------
     Compare proposed activities
  ------------------------------------------------------- */

  for (
    const next of proposed.activities
  ) {
    const previous =
      currentIndex.get(
        next.occurrenceId
      );

    if (previous) {
      const type =
        areScheduleActivitiesEqual(
          previous,
          next
        )
          ? "unchanged"
          : "updated";

      statistics[type] += 1;

      changes.push({
        type,

        occurrenceId:
          next.occurrenceId,

        previous,

        next,
      });

      continue;
    }

    const removed =
      removedHistoryIndex.get(
        next.occurrenceId
      );

    if (removed) {
      statistics.restored += 1;

      changes.push({
        type: "restored",

        occurrenceId:
          next.occurrenceId,

        previous: removed,

        next,
      });

      continue;
    }

    statistics.added += 1;

    changes.push({
      type: "added",

      occurrenceId:
        next.occurrenceId,

      next,
    });
  }

  /* -------------------------------------------------------
     Identify removed activities
  ------------------------------------------------------- */

  for (
    const previous of current.activities
  ) {
    if (
      proposedIndex.has(
        previous.occurrenceId
      )
    ) {
      continue;
    }

    statistics.removed += 1;

    changes.push({
      type: "removed",

      occurrenceId:
        previous.occurrenceId,

      previous,
    });
  }

  /* -------------------------------------------------------
     Determine whether anything changed
  ------------------------------------------------------- */

  const hasChanges =
    proposal.hasStructuralChanges ||

    changes.some(
      (change) =>
        change.type !== "unchanged"
    ) ||

    hasScheduleMetadataChanged(
      current,
      proposed
    ) ||

    hasScheduleOrderChanged(
      current,
      proposed
    );

  return {
    changes,

    statistics,

    hasChanges,
  };
}

/* =========================================================
   Generate warnings for an unrecorded day
========================================================= */

function getUnrecordedScheduleWarnings(
  context: ScheduleEditingContext,
  proposal: ProposedScheduleEdit
): ScheduleReconciliationWarning[] {
  const warnings:
    ScheduleReconciliationWarning[] = [];

  const current =
    context.currentSchedule;

  const proposed =
    proposal.schedule;

  if (
    current.templateId &&
    proposed.templateId &&
    current.templateId !==
      proposed.templateId
  ) {
    warnings.push({
      code: "template-replacement",

      message:
        "The selected day's schedule template will be replaced.",

      requiresConfirmation: false,
    });
  }

  if (
    current.activities.length > 0 &&
    proposed.activities.length === 0
  ) {
    warnings.push({
      code: "schedule-cleared",

      message:
        "All activities will be removed from the selected day's schedule.",

      requiresConfirmation: false,
    });
  }

  return warnings;
}

/* =========================================================
   Construct an editing preview from a verified context

   No Firestore writes are performed.
========================================================= */

export function buildScheduleEditPreview(
  context: ScheduleEditingContext,
  request: DateSpecificScheduleEditRequest,
  now = new Date()
): DateSpecificScheduleEditPreview {
  const validatedRequest =
    dateSpecificScheduleEditRequestSchema.parse(
      request
    );

  const generatedAt =
    now.toISOString();

  const expiresAt =
    new Date(
      now.getTime() +
        SCHEDULE_EDITING_LIMITS
          .previewLifetimeMs
    ).toISOString();

  const proposal =
    buildScheduleEditProposal(
      context,
      validatedRequest,
      { now }
    );

  const comparison =
    compareScheduleEdit(
      context,
      proposal
    );

  const reconciliation =
    context.record
      ? previewScheduleReconciliation({
          record: context.record,

          schedule: proposal.schedule,

          options: {
            scope:
              validatedRequest.scope,

            reason:
              validatedRequest.reason,

            now: generatedAt,
          },
        })
      : null;

  const warnings =
    reconciliation?.warnings ??
    getUnrecordedScheduleWarnings(
      context,
      proposal
    );

  return {
    previewId:
      createScheduleEntityId(),

    userId: context.userId,

    request: validatedRequest,

    version:
      scheduleEditPreviewVersionSchema.parse({
        schedule: context.revision,

        record: context.recordVersion,
      }),

    lifecycle:
      getDailyRecordLifecycle(
        context.record
      ),

    currentSchedule:
      structuredClone(
        context.currentSchedule
      ),

    proposal,

    changes: comparison.changes,

    statistics:
      comparison.statistics,

    reconciliation,

    warnings,

    requiredConfirmationIds:
      reconciliation
        ?.requiredConfirmationIds ?? [],

    canApply:
      reconciliation?.canApply ?? true,

    hasChanges:
      comparison.hasChanges ||
      (
        reconciliation?.hasChanges ??
        false
      ),

    generatedAt,

    expiresAt,

    proposalFingerprint:
      createScheduleEditFingerprint(
        proposal
      ),
  };
}

/* =========================================================
   Retrieve and generate a date-specific editing preview
========================================================= */

export async function getDateSpecificScheduleEditPreview(
  uid: UserId,
  request: DateSpecificScheduleEditRequest
): Promise<DateSpecificScheduleEditPreview> {
  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  const validatedRequest =
    dateSpecificScheduleEditRequestSchema.parse(
      request
    );

  const context =
    await getScheduleEditingContext(
      validatedUid,

      validatedRequest.dateKey,

      validatedRequest.timezone
    );

  return buildScheduleEditPreview(
    context,
    validatedRequest
  );
}

/* =========================================================
   Extract a generated activity from an add proposal

   Reuse the original generated identity during
   verification rather than creating a different one.
========================================================= */

function getGeneratedProposalActivity(
  context: ScheduleEditingContext,
  preview: DateSpecificScheduleEditPreview
): ScheduleActivity | undefined {
  const operation =
    preview.request.operation;

  if (
    operation.type !== "add-activity"
  ) {
    return undefined;
  }

  const currentIndex =
    indexResolvedActivities(
      context.currentSchedule
    );

  const addedActivities =
    preview.proposal.schedule.activities.filter(
      (activity) =>
        !currentIndex.has(
          activity.occurrenceId
        )
    );

  if (
    addedActivities.length !== 1
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The generated activity could not be identified in the editing proposal."
    );
  }

  const {
    occurrenceId,
    sourceActivityId,
    sourceTemplateId,
    isOverride,
    ...storedActivity
  } = addedActivities[0];

  if (
    !occurrenceId ||
    sourceActivityId !== undefined ||
    sourceTemplateId !== undefined ||
    !isOverride
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The generated activity identity is invalid."
    );
  }

  const generated =
    scheduleActivitySchema.parse(
      storedActivity
    );

  /* -------------------------------------------------------
     Verify the generated activity against the request
  ------------------------------------------------------- */

  const expectedActivity =
    scheduleActivitySchema.parse({
      ...operation.activity,

      id: generated.id,

      timing:
        normalizeActivityTiming(
          operation.activity.timing
        ),

      createdAt:
        generated.createdAt,

      updatedAt:
        generated.updatedAt,
    });

  if (
    !areScheduleEditValuesEqual(
      generated,
      expectedActivity
    )
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The generated activity does not match the original editing request."
    );
  }

  return generated;
}

/* =========================================================
   Verify preview identity and internal consistency
========================================================= */

function assertPreviewIdentity(
  uid: UserId,
  preview: DateSpecificScheduleEditPreview
): void {
  scheduleEntityIdSchema.parse(
    preview.previewId
  );

  if (
    preview.userId !== uid
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The editing preview belongs to a different user."
    );
  }

  const request =
    dateSpecificScheduleEditRequestSchema.parse(
      preview.request
    );

  const proposal =
    proposedScheduleEditSchema.parse(
      preview.proposal
    );

  scheduleEditPreviewVersionSchema.parse(
    preview.version
  );

  if (
    !areScheduleEditValuesEqual(
      request,
      proposal.request
    )
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The editing request does not match its proposal."
    );
  }

  if (
    proposal.overrideAction.type ===
      "save" &&

    proposal.overrideAction.override
      .userId !== uid
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The proposed schedule override ownership is invalid."
    );
  }

  const fingerprint =
    proposalFingerprintSchema.parse(
      preview.proposalFingerprint
    );

  const expectedFingerprint =
    createScheduleEditFingerprint(
      proposal
    );

  if (
    fingerprint !== expectedFingerprint
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The schedule proposal has changed since the preview was generated."
    );
  }
}

/* =========================================================
   Verify a preview against a fresh editing context

   This function performs no Firestore reads or writes.
========================================================= */

export function verifyScheduleEditPreviewAgainstContext(
  context: ScheduleEditingContext,
  input: ApplyDateSpecificScheduleEditInput,
  now = new Date()
): VerifiedScheduleEditPreview {
  const { preview } = input;

  assertPreviewIdentity(
    context.userId,
    preview
  );

  assertScheduleEditPreviewFresh(
    preview,
    now
  );

  if (
    context.dateKey !==
      preview.request.dateKey ||

    context.timezone !==
      preview.request.timezone
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The editing context does not match the original preview."
    );
  }

  if (
    context.record?.finalizedAt
  ) {
    throwScheduleEditConflict(
      "daily-record-finalized",

      "The daily record has been finalized since the preview was created."
    );
  }

  assertScheduleEditVersionsMatch(
    preview.version,
    {
      schedule: context.revision,

      record: context.recordVersion,
    }
  );

  /* -------------------------------------------------------
     Recheck the current editing policy
  ------------------------------------------------------- */

  assertScheduleScopeAllowed(
    {
      dateKey: context.dateKey,

      timezone: context.timezone,

      record: context.record,

      now,
    },
    preview.request.scope
  );

  /* -------------------------------------------------------
     Reconstruct the original proposal
  ------------------------------------------------------- */

  const generatedActivity =
    getGeneratedProposalActivity(
      context,
      preview
    );

  const reconstructedProposal =
    buildScheduleEditProposal(
      context,
      preview.request,
      {
        now: new Date(
          preview.generatedAt
        ),

        generatedActivity,
      }
    );

  /* -------------------------------------------------------
     Compare the complete proposal structures

     Do not rely on fingerprint equality alone.
  ------------------------------------------------------- */

  if (
    !areScheduleEditProposalsEqual(
      reconstructedProposal,
      preview.proposal
    )
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The original schedule proposal could not be reproduced. Generate a new preview before continuing."
    );
  }

  /* -------------------------------------------------------
     Recalculate reconciliation requirements

     Never trust confirmation requirements supplied
     by the original preview alone.
  ------------------------------------------------------- */

  const reconciliation =
    context.record
      ? previewScheduleReconciliation({
          record: context.record,

          schedule:
            reconstructedProposal.schedule,

          options: {
            scope:
              preview.request.scope,

            reason:
              preview.request.reason,

            now:
              preview.generatedAt,
          },
        })
      : null;

  const requiredConfirmationIds =
    reconciliation
      ?.requiredConfirmationIds ?? [];

  assertScheduleEditConfirmations(
    requiredConfirmationIds,

    input.confirmedRemovalIds
  );

  /* -------------------------------------------------------
     Recalculate reconciliation with confirmations
  ------------------------------------------------------- */

  const confirmedReconciliation =
    context.record
      ? previewScheduleReconciliation({
          record: context.record,

          schedule:
            reconstructedProposal.schedule,

          options: {
            scope:
              preview.request.scope,

            reason:
              preview.request.reason,

            confirmedRemovalIds:
              input.confirmedRemovalIds,

            now:
              preview.generatedAt,
          },
        })
      : null;

  if (
    confirmedReconciliation &&
    !confirmedReconciliation.canApply
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The proposed reconciliation cannot be applied within the current schedule limits."
    );
  }

  return {
    context,

    preview,

    proposal:
      reconstructedProposal,

    reconciliation:
      confirmedReconciliation,
  };
}

/* =========================================================
   Verify an editing preview using fresh server data

   This is a preflight verification, not a write
   transaction.
========================================================= */

export async function verifyDateSpecificScheduleEditPreview(
  uid: UserId,
  input: ApplyDateSpecificScheduleEditInput
): Promise<VerifiedScheduleEditPreview> {
  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  assertPreviewIdentity(
    validatedUid,
    input.preview
  );

  assertScheduleEditPreviewFresh(
    input.preview
  );

  const context =
    await getScheduleEditingContext(
      validatedUid,

      input.preview.request.dateKey,

      input.preview.request.timezone
    );

  return verifyScheduleEditPreviewAgainstContext(
    context,
    input
  );
}