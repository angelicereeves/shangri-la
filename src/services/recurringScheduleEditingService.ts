import { approveScheduleLibraryWrite } from "@/services/scheduleLibraryApproval";

import {
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  scheduleTemplateDocument,
  scheduleAssignmentDocument,
  dailyRecordDocument,
} from "@/lib/firebase/scheduleReferences";

import {
  prepareFirestoreData,
  assertDocumentSize,
} from "@/lib/firebase/serialization";

import {
  scheduleEntityIdSchema,
  dailyScheduleRecordSchema,
} from "@/lib/validation/schedule";

import {
  confirmedRemovalIdsSchema,
  proposalFingerprintSchema,
  scheduleEditPreviewVersionSchema,
} from "@/lib/validation/scheduleEditing";

import {
  recurringScheduleEditRequestSchema,
  recurringScheduleEditProposalSchema,
} from "@/lib/validation/recurringScheduleEditing";

import {
  RECURRING_SCHEDULE_EDITING_LIMITS,
} from "@/config/recurringScheduleEditing";

import {
  getScheduleEditingContext,
  readEditingDailyRecordInTransaction,
  readEditingOverrideInTransaction,
} from "@/services/scheduleEditingContextService";

import {
  readScheduleRevisionInTransaction,
  incrementScheduleRevisionInTransaction,
} from "@/services/scheduleRevisionService";

import {
  buildRecurringScheduleEditProposal,
} from "@/features/schedule/utils/recurringScheduleEditProposal";

import {
  migrateRecurringDailyRecord,
} from "@/features/schedule/utils/recurringActivityIdentity";

import {
  createScheduleEntityId,
} from "@/features/schedule/utils/activities";

import {
  createScheduleEditFingerprint,
  areScheduleEditValuesEqual,
  areScheduleEditProposalsEqual,
} from "@/features/schedule/utils/scheduleEditFingerprint";

import {
  assertScheduleEditVersionsMatch,
  assertScheduleEditPreviewFresh,
  rethrowScheduleEditCommitError,
  assertScheduleEditConfirmations,
  throwScheduleEditConflict,
} from "@/features/schedule/utils/scheduleEditConflicts";

import {
  assertScheduleScopeAllowed,
} from "@/features/schedule/utils/scheduleEditingPolicy";

import {
  previewScheduleReconciliation,
  reconcileDailySchedule,
} from "@/features/schedule/utils/scheduleReconciliation";

import {
  resolveDailySchedule,
  resolveRecordedSchedule,
} from "@/features/schedule/utils/scheduleResolver";

import type {
  UserId,
  EntityId,
} from "@/types/common";

import type {
  DailyScheduleRecord,
} from "@/types/schedule";

import type {
  ScheduleEditingContext,
} from "@/types/scheduleEditing";

import type {
  ScheduleReconciliationPreview,
  ScheduleReconciliationWarning,
} from "@/types/scheduleReconciliation";

import type {
  RecurringScheduleEditRequest,
  RecurringScheduleEditProposal,
  RecurringScheduleEditPreview,
  ApplyRecurringScheduleEditInput,
  RecurringScheduleEditResult,
} from "@/types/recurringScheduleEditing";

/* =========================================================
   Verified recurring editing preview
========================================================= */

export interface VerifiedRecurringScheduleEditPreview {
  context: ScheduleEditingContext;

  preview: RecurringScheduleEditPreview;

  proposal: RecurringScheduleEditProposal;

  migratedRecord: DailyScheduleRecord | null;

  reconciliation: ScheduleReconciliationPreview | null;
}

/* =========================================================
   Prepare a recorded day for recurring reconciliation

   Existing activities retain their progress while their
   occurrence identities migrate to the revised template.
========================================================= */

function prepareMigratedRecord(
  context: ScheduleEditingContext,
  proposal: RecurringScheduleEditProposal
): DailyScheduleRecord | null {
  if (!context.record) {
    return null;
  }

  if (!proposal.hasChanges) {
    return structuredClone(context.record);
  }

  return migrateRecurringDailyRecord(
    context.record,

    proposal.originalTemplate,

    proposal.revisedTemplate,

    proposal.activityIdentities
  );
}

/* =========================================================
   Generate recurring reconciliation preview
========================================================= */

function buildRecurringReconciliation(
  record: DailyScheduleRecord | null,
  proposal: RecurringScheduleEditProposal,
  timestamp: string,
  confirmedRemovalIds?: EntityId[]
): ScheduleReconciliationPreview | null {
  if (!record || !proposal.hasChanges) {
    return null;
  }

  return previewScheduleReconciliation({
    record,

    schedule: proposal.schedule,

    options: {
      scope: proposal.request.scope,

      reason: proposal.request.reason,

      confirmedRemovalIds,

      now: timestamp,
    },
  });
}

/* =========================================================
   Generate recurring editing warnings
========================================================= */

function getRecurringWarnings(
  context: ScheduleEditingContext,
  proposal: RecurringScheduleEditProposal,
  reconciliation: ScheduleReconciliationPreview | null
): ScheduleReconciliationWarning[] {
  if (!proposal.hasChanges) {
    return [];
  }

  if (reconciliation) {
    return reconciliation.warnings;
  }

  const warnings:
    ScheduleReconciliationWarning[] = [];

  warnings.push({
    code: "template-replacement",

    message:
      "A revised recurring template will be created. The original template and existing historical records will be preserved.",

    requiresConfirmation: false,
  });

  if (
    context.currentSchedule.activities.length > 0 &&

    proposal.schedule.activities.length === 0
  ) {
    warnings.push({
      code: "schedule-cleared",

      message:
        "The revised schedule contains no activities on the selected date.",

      requiresConfirmation: false,
    });
  }

  return warnings;
}

/* =========================================================
   Build a recurring schedule editing preview

   This operation performs no Firestore writes.
========================================================= */

export function buildRecurringScheduleEditPreview(
  context: ScheduleEditingContext,
  request: RecurringScheduleEditRequest,
  now = new Date()
): RecurringScheduleEditPreview {
  const validatedRequest =
    recurringScheduleEditRequestSchema.parse(
      request
    );

  const generatedAt =
    now.toISOString();

  const expiresAt =
    new Date(
      now.getTime() +
        RECURRING_SCHEDULE_EDITING_LIMITS
          .previewLifetimeMs
    ).toISOString();

  const proposal =
    buildRecurringScheduleEditProposal(
      context,

      validatedRequest,

      { now }
    );

  const migratedRecord =
    prepareMigratedRecord(
      context,

      proposal
    );

  const reconciliation =
    buildRecurringReconciliation(
      migratedRecord,

      proposal,

      generatedAt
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

    currentSchedule:
      structuredClone(
        context.currentSchedule
      ),

    proposal,

    reconciliation,

    warnings:
      getRecurringWarnings(
        context,

        proposal,

        reconciliation
      ),

    requiredConfirmationIds:
      reconciliation
        ?.requiredConfirmationIds ?? [],

    canApply:
      reconciliation?.canApply ?? true,

    hasChanges:
      proposal.hasChanges,

    generatedAt,

    expiresAt,

    proposalFingerprint:
      createScheduleEditFingerprint(
        proposal
      ),
  };
}

/* =========================================================
   Retrieve a fresh recurring editing preview
========================================================= */

export async function getRecurringScheduleEditPreview(
  uid: UserId,
  request: RecurringScheduleEditRequest
): Promise<RecurringScheduleEditPreview> {
  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  const validatedRequest =
    recurringScheduleEditRequestSchema.parse(
      request
    );

  const context =
    await getScheduleEditingContext(
      validatedUid,

      validatedRequest.dateKey,

      validatedRequest.timezone
    );

  return buildRecurringScheduleEditPreview(
    context,

    validatedRequest
  );
}

/* =========================================================
   Verify recurring preview identity
========================================================= */

function assertRecurringPreviewIdentity(
  uid: UserId,
  preview: RecurringScheduleEditPreview
): void {
  scheduleEntityIdSchema.parse(
    preview.previewId
  );

  if (preview.userId !== uid) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The recurring editing preview belongs to a different user."
    );
  }

  const request =
    recurringScheduleEditRequestSchema.parse(
      preview.request
    );

  const proposal =
    recurringScheduleEditProposalSchema.parse(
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

      "The recurring request does not match its proposal."
    );
  }

  if (
    proposal.originalTemplate.userId !== uid ||

    proposal.originalAssignment.userId !== uid ||

    proposal.revisedTemplate.userId !== uid ||

    proposal.previousAssignment.userId !== uid ||

    proposal.futureAssignment.userId !== uid
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The recurring proposal ownership is invalid."
    );
  }

  const fingerprint =
    proposalFingerprintSchema.parse(
      preview.proposalFingerprint
    );

  if (
    fingerprint !==
    createScheduleEditFingerprint(
      proposal
    )
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The recurring schedule proposal has changed."
    );
  }
}

/* =========================================================
   Verify a recurring preview against fresh context

   Reconstruct the original proposal using its generated
   identifiers. Never trust the proposed writes directly.
========================================================= */

export function verifyRecurringScheduleEditPreviewAgainstContext(
  context: ScheduleEditingContext,
  input: ApplyRecurringScheduleEditInput,
  now = new Date()
): VerifiedRecurringScheduleEditPreview {
  const { preview } = input;

  assertRecurringPreviewIdentity(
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

      "The recurring editing context does not match the preview."
    );
  }

  if (context.record?.finalizedAt) {
    throwScheduleEditConflict(
      "daily-record-finalized",

      "The daily record has been finalized."
    );
  }

  assertScheduleEditVersionsMatch(
    preview.version,

    {
      schedule: context.revision,

      record: context.recordVersion,
    }
  );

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
     Reconstruct the proposal
  ------------------------------------------------------- */

  const reconstructedProposal =
    buildRecurringScheduleEditProposal(
      context,

      preview.request,

      {
        now: new Date(
          preview.generatedAt
        ),

        revisedTemplateId:
          preview.proposal.hasChanges
            ? preview.proposal.revisedTemplate.id
            : undefined,

        futureAssignmentId:
          preview.proposal.hasChanges
            ? preview.proposal.futureAssignment.id
            : undefined,

        generatedActivity:
          preview.proposal.generatedActivity,
      }
    );

  if (
    !areScheduleEditProposalsEqual(
      reconstructedProposal,

      preview.proposal
    )
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The recurring proposal could not be reproduced. Generate a new preview."
    );
  }

  /* -------------------------------------------------------
     Migrate existing progress in memory
  ------------------------------------------------------- */

  const migratedRecord =
    prepareMigratedRecord(
      context,

      reconstructedProposal
    );

  /* -------------------------------------------------------
     Recalculate required confirmations
  ------------------------------------------------------- */

  const reconciliation =
    buildRecurringReconciliation(
      migratedRecord,

      reconstructedProposal,

      preview.generatedAt
    );

  const confirmedRemovalIds =
    confirmedRemovalIdsSchema.parse(
      input.confirmedRemovalIds
    );

  assertScheduleEditConfirmations(
    reconciliation
      ?.requiredConfirmationIds ?? [],

    confirmedRemovalIds
  );

  const confirmedReconciliation =
    buildRecurringReconciliation(
      migratedRecord,

      reconstructedProposal,

      preview.generatedAt,

      confirmedRemovalIds
    );

  if (
    confirmedReconciliation &&

    !confirmedReconciliation.canApply
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The recurring reconciliation exceeds the current schedule limits."
    );
  }

  return {
    context,

    preview,

    proposal:
      reconstructedProposal,

    migratedRecord,

    reconciliation:
      confirmedReconciliation,
  };
}

/* =========================================================
   Verify recurring preview using fresh server data

   This is a preflight verification. The transaction
   repeats the important checks before committing.
========================================================= */

export async function verifyRecurringScheduleEditPreview(
  uid: UserId,
  input: ApplyRecurringScheduleEditInput
): Promise<VerifiedRecurringScheduleEditPreview> {
  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  assertRecurringPreviewIdentity(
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

  return verifyRecurringScheduleEditPreviewAgainstContext(
    context,

    input
  );
}

/* =========================================================
   Apply recurring schedule editing atomically

   Transaction writes may include:

   1. Revised template
   2. Previous assignment
   3. Future assignment
   4. Reconciled daily record
   5. Structural revision

   Existing overrides remain unchanged.
========================================================= */

export async function applyRecurringScheduleEdit(
  uid: UserId,
  input: ApplyRecurringScheduleEditInput
): Promise<RecurringScheduleEditResult> {
  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  const stableInput:
    ApplyRecurringScheduleEditInput = {
      preview:
        structuredClone(input.preview),

      confirmedRemovalIds:
        confirmedRemovalIdsSchema.parse(
          input.confirmedRemovalIds
        ),
    };

  /* -------------------------------------------------------
     Fresh preflight verification
  ------------------------------------------------------- */

  const verified =
    await verifyRecurringScheduleEditPreview(
      validatedUid,

      stableInput
    );

  const { preview } = stableInput;

  const dateKey =
    preview.request.dateKey;

  const timezone =
    preview.request.timezone;

  const originalTemplateReference =
    scheduleTemplateDocument(
      validatedUid,

      verified.proposal.originalTemplate.id
    );

  const originalAssignmentReference =
    scheduleAssignmentDocument(
      validatedUid,

      verified.proposal.originalAssignment.id
    );

  const revisedTemplateReference =
    scheduleTemplateDocument(
      validatedUid,

      verified.proposal.revisedTemplate.id
    );

  const futureAssignmentReference =
    scheduleAssignmentDocument(
      validatedUid,

      verified.proposal.futureAssignment.id
    );

  const recordReference =
    dailyRecordDocument(
      validatedUid,

      dateKey
    );

  return runTransaction(
    db,

    async (transaction) => {
      /* ===================================================
         READ PHASE
      =================================================== */

      const revisionState =
        await readScheduleRevisionInTransaction(
          transaction,

          validatedUid
        );

      const recordState =
        await readEditingDailyRecordInTransaction(
          transaction,

          validatedUid,

          dateKey
        );

      const overrideState =
        await readEditingOverrideInTransaction(
          transaction,

          validatedUid,

          dateKey
        );

      const originalTemplateSnapshot =
        await transaction.get(
          originalTemplateReference
        );

      const originalAssignmentSnapshot =
        await transaction.get(
          originalAssignmentReference
        );

      const revisedTemplateSnapshot =
        verified.proposal.hasChanges
          ? await transaction.get(
              revisedTemplateReference
            )
          : null;

      const futureAssignmentSnapshot =
        verified.proposal.hasChanges
          ? await transaction.get(
              futureAssignmentReference
            )
          : null;

      /* ===================================================
         VALIDATION PHASE
      =================================================== */

      const now = new Date();

      const timestamp =
        now.toISOString();

      assertScheduleEditPreviewFresh(
        preview,

        now
      );

      if (recordState.record?.finalizedAt) {
        throwScheduleEditConflict(
          "daily-record-finalized",

          "The selected daily record has been finalized."
        );
      }

      assertScheduleEditVersionsMatch(
        preview.version,

        {
          schedule: revisionState.current,

          record: recordState.version,
        }
      );

      assertScheduleEditVersionsMatch(
        {
          schedule:
            verified.context.revision,

          record:
            verified.context.recordVersion,
        },

        {
          schedule:
            revisionState.current,

          record:
            recordState.version,
        }
      );

      if (
        !areScheduleEditValuesEqual(
          verified.context.override,

          overrideState.override
        )
      ) {
        throwScheduleEditConflict(
          "schedule-revision-changed",

          "The selected day's schedule override has changed."
        );
      }

      if (
        !originalTemplateSnapshot.exists() ||

        !originalAssignmentSnapshot.exists()
      ) {
        throwScheduleEditConflict(
          "schedule-revision-changed",

          "The original recurring schedule is no longer available."
        );
      }

      const originalTemplateData =
        originalTemplateSnapshot.data();

      const originalAssignmentData =
        originalAssignmentSnapshot.data();

      if (
        originalTemplateData.userId !==
          validatedUid ||

        originalTemplateData.archived !== false ||

        originalTemplateData.version !==
          verified.proposal.originalTemplate.version ||

        originalAssignmentData.userId !==
          validatedUid ||

        originalAssignmentData.enabled !== true ||

        originalAssignmentData.templateId !==
          verified.proposal.originalTemplate.id
      ) {
        throwScheduleEditConflict(
          "schedule-revision-changed",

          "The original recurring template or assignment has changed."
        );
      }

      if (
        revisedTemplateSnapshot?.exists() ||

        futureAssignmentSnapshot?.exists()
      ) {
        throwScheduleEditConflict(
          "preview-mismatch",

          "A generated recurring schedule identifier is already in use."
        );
      }

      /* ---------------------------------------------------
         Reconstruct the current schedule
      --------------------------------------------------- */

      const currentSchedule =
        resolveDailySchedule({
          dateKey,

          timezone,

          templates:
            verified.context.templates,

          assignments:
            verified.context.assignments,

          override:
            overrideState.override,

          record:
            recordState.record,
        });

      const transactionContext:
        ScheduleEditingContext = {
          userId: validatedUid,

          dateKey,

          timezone,

          revision:
            revisionState.current,

          recordVersion:
            recordState.version,

          templates:
            verified.context.templates,

          assignments:
            verified.context.assignments,

          override:
            overrideState.override,

          record:
            recordState.record,

          currentSchedule,

          retrievedAt: timestamp,
        };

      /* ---------------------------------------------------
         Reverify the recurring proposal
      --------------------------------------------------- */

      const transactionVerification =
        verifyRecurringScheduleEditPreviewAgainstContext(
          transactionContext,

          stableInput,

          now
        );

      const proposal =
        transactionVerification.proposal;

      /* ---------------------------------------------------
         Return immediately for a no-operation edit
      --------------------------------------------------- */

      if (!proposal.hasChanges) {
        return {
          previewId:
            preview.previewId,

          dateKey,

          revision:
            revisionState.current,

          revisedTemplate:
            proposal.originalTemplate,

          previousAssignment:
            proposal.originalAssignment,

          futureAssignment:
            proposal.originalAssignment,

          record:
            recordState.record,

          schedule:
            currentSchedule,

          changed: false,
        };
      }

      /* ---------------------------------------------------
         Prepare the reconciled daily record
      --------------------------------------------------- */

      let resultingRecord =
        recordState.record;

      if (
        transactionVerification.migratedRecord &&

        recordState.record
      ) {
        const reconciliation =
          reconcileDailySchedule({
            record:
              transactionVerification.migratedRecord,

            schedule:
              proposal.schedule,

            options: {
              scope:
                preview.request.scope,

              reason:
                preview.request.reason,

              confirmedRemovalIds:
                stableInput.confirmedRemovalIds,

              now: timestamp,
            },
          });

        resultingRecord =
          dailyScheduleRecordSchema.parse({
            ...reconciliation.record,

            id:
              recordState.record.id,

            userId:
              recordState.record.userId,

            dateKey:
              recordState.record.dateKey,

            dayOfWeek:
              recordState.record.dayOfWeek,

            timezone:
              recordState.record.timezone,

            createdAt:
              recordState.record.createdAt,

            finalizedAt:
              recordState.record.finalizedAt,

            updatedAt: timestamp,
          });

        assertDocumentSize(
          resultingRecord
        );
      }

      /* ---------------------------------------------------
         Prepare committed document representations
      --------------------------------------------------- */

      const revisedTemplate = {
        ...proposal.revisedTemplate,

        createdAt: timestamp,

        updatedAt: timestamp,
      };

      const previousAssignment = {
        ...proposal.previousAssignment,

        updatedAt: timestamp,
      };

      const futureAssignment = {
        ...proposal.futureAssignment,

        createdAt: timestamp,

        updatedAt: timestamp,
      };

      assertDocumentSize(
        revisedTemplate
      );

      assertDocumentSize(
        previousAssignment
      );

      assertDocumentSize(
        futureAssignment
      );

      const resultingSchedule =
        resultingRecord
          ? resolveRecordedSchedule(
              resultingRecord
            )
          : proposal.schedule;

      /* ===================================================
         WRITE PHASE

         No additional transaction reads below this point.
      =================================================== */

      /* ---------------------------------------------------
         Create the revised template
      --------------------------------------------------- */

      const approval = await approveScheduleLibraryWrite(uid, "scheduleTemplates", revisedTemplateReference.id, revisedTemplate);

      transaction.set(
        revisedTemplateReference,

        prepareFirestoreData({
          ...revisedTemplate,
          ...approval,

          createdAt:
            serverTimestamp(),

          updatedAt:
            serverTimestamp(),
        })
      );

      /* ---------------------------------------------------
         End or disable the original assignment
      --------------------------------------------------- */

      transaction.set(
        originalAssignmentReference,

        prepareFirestoreData({
          ...previousAssignment,

          createdAt:
            originalAssignmentData.createdAt,

          updatedAt:
            serverTimestamp(),
        })
      );

      /* ---------------------------------------------------
         Create the future recurring assignment
      --------------------------------------------------- */

      transaction.set(
        futureAssignmentReference,

        prepareFirestoreData({
          ...futureAssignment,

          createdAt:
            serverTimestamp(),

          updatedAt:
            serverTimestamp(),
        })
      );

      /* ---------------------------------------------------
         Persist migrated and reconciled daily progress
      --------------------------------------------------- */

      if (
        resultingRecord &&

        recordState.snapshot.exists()
      ) {
        const approval = await approveScheduleLibraryWrite(uid, "dailyRecords", recordReference.id, resultingRecord, recordState.snapshot.data());

        transaction.set(
          recordReference,

          prepareFirestoreData({
            ...resultingRecord,
            ...approval,

            createdAt:
              recordState.snapshot
                .data().createdAt,

            updatedAt:
              serverTimestamp(),
          })
        );
      }

      /* ---------------------------------------------------
         Increment structural revision exactly once
      --------------------------------------------------- */

      const resultingRevision =
        incrementScheduleRevisionInTransaction(
          transaction,

          revisionState
        );

      /* ---------------------------------------------------
         Return the committed result

         Server timestamps will be retrieved during the
         subsequent provider cache refresh.
      --------------------------------------------------- */

      return {
        previewId:
          preview.previewId,

        dateKey,

        revision:
          resultingRevision,

        revisedTemplate,

        previousAssignment,

        futureAssignment,

        record:
          resultingRecord,

        schedule:
          resultingSchedule,

        changed: true,
      };
    }
  ).catch((error: unknown) =>
    rethrowScheduleEditCommitError(error, () =>
      verifyRecurringScheduleEditPreview(validatedUid, stableInput)
    )
  );
}