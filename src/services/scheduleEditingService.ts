import { approveScheduleLibraryWrite } from "@/services/scheduleLibraryApproval";

import {
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  dailyRecordDocument,
  scheduleOverrideDocument,
} from "@/lib/firebase/scheduleReferences";

import {
  prepareFirestoreData,
  assertDocumentSize,
} from "@/lib/firebase/serialization";

import {
  scheduleEntityIdSchema,
  dailyScheduleRecordSchema,
  scheduleOverrideSchema,
} from "@/lib/validation/schedule";

import {
  confirmedRemovalIdsSchema,
} from "@/lib/validation/scheduleEditing";

import {
  readScheduleRevisionInTransaction,
  incrementScheduleRevisionInTransaction,
} from "@/services/scheduleRevisionService";

import {
  readEditingDailyRecordInTransaction,
  readEditingOverrideInTransaction,
} from "@/services/scheduleEditingContextService";

import {
  verifyDateSpecificScheduleEditPreview,
  verifyScheduleEditPreviewAgainstContext,
} from "@/services/scheduleEditPreviewService";

import {
  assertScheduleEditVersionsMatch,
  assertScheduleEditPreviewFresh,
  rethrowScheduleEditCommitError,
  throwScheduleEditConflict,
} from "@/features/schedule/utils/scheduleEditConflicts";

import {
  assertScheduleScopeAllowed,
} from "@/features/schedule/utils/scheduleEditingPolicy";

import {
  reconcileDailySchedule,
} from "@/features/schedule/utils/scheduleReconciliation";

import {
  resolveDailySchedule,
} from "@/features/schedule/utils/scheduleResolver";

import {
  areScheduleEditValuesEqual,
} from "@/features/schedule/utils/scheduleEditFingerprint";

import type {
  UserId,
} from "@/types/common";

import type {
  DailyScheduleRecord,
  ScheduleOverride,
} from "@/types/schedule";

import type {
  ScheduleEditingContext,
  ApplyDateSpecificScheduleEditInput,
  DateSpecificScheduleEditResult,
} from "@/types/scheduleEditing";

import type {
  ScheduleReconciliationResult,
} from "@/types/scheduleReconciliation";

/* =========================================================
   Prepare a reconciled daily record for persistence

   Protect immutable identity and lifecycle properties.
========================================================= */

function prepareReconciledRecord(
  existing: DailyScheduleRecord,
  reconciliation: ScheduleReconciliationResult,
  now: string
): DailyScheduleRecord {
  const record =
    dailyScheduleRecordSchema.parse({
      ...reconciliation.record,

      id: existing.id,

      userId: existing.userId,

      dateKey: existing.dateKey,

      dayOfWeek: existing.dayOfWeek,

      timezone: existing.timezone,

      createdAt: existing.createdAt,

      finalizedAt: existing.finalizedAt,

      updatedAt: now,
    });

  assertDocumentSize(record);

  return record;
}

/* =========================================================
   Prepare a proposed override for persistence
========================================================= */

function prepareProposedOverride(
  uid: UserId,
  dateKey: string,
  existing: ScheduleOverride | null,
  proposed: ScheduleOverride,
  now: string
): ScheduleOverride {
  const override =
    scheduleOverrideSchema.parse({
      ...proposed,

      id: dateKey,

      userId: uid,

      dateKey,

      createdAt:
        existing?.createdAt ?? now,

      updatedAt: now,
    });

  assertDocumentSize(override);

  return override;
}

/* =========================================================
   Verify the transactional override

   Structural revision checks should already detect
   override changes. This additional comparison protects
   against inconsistent editing context information.
========================================================= */

function assertTransactionalOverrideMatches(
  expected: ScheduleOverride | null,
  current: ScheduleOverride | null
): void {
  if (
    !areScheduleEditValuesEqual(
      expected,
      current
    )
  ) {
    throwScheduleEditConflict(
      "schedule-revision-changed",

      "The selected day's schedule override has changed. Generate a new preview before continuing."
    );
  }
}

/* =========================================================
   Apply a confirmed date-specific schedule edit

   The schedule override, reconciled daily record and
   structural revision are committed atomically.

   This service must not be exposed through production
   UI until the corresponding Firestore rules are ready.
========================================================= */

export async function applyDateSpecificScheduleEdit(
  uid: UserId,
  input: ApplyDateSpecificScheduleEditInput
): Promise<DateSpecificScheduleEditResult> {
  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  /* -------------------------------------------------------
     Capture stable transaction inputs

     Protect against changes to the original input object
     while asynchronous verification is running.
  ------------------------------------------------------- */

  const stableInput:
    ApplyDateSpecificScheduleEditInput = {
      preview:
        structuredClone(input.preview),

      confirmedRemovalIds:
        confirmedRemovalIdsSchema.parse(
          input.confirmedRemovalIds
        ),
    };

  /* -------------------------------------------------------
     Perform fresh server-side preflight verification

     Collection queries cannot be performed inside
     a Firestore web SDK transaction.

     The structural revision document protects the
     retrieved template and assignment context.
  ------------------------------------------------------- */

  const verified =
    await verifyDateSpecificScheduleEditPreview(
      validatedUid,
      stableInput
    );

  const { preview } = stableInput;

  const dateKey =
    preview.request.dateKey;

  const timezone =
    preview.request.timezone;

  const overrideReference =
    scheduleOverrideDocument(
      validatedUid,
      dateKey
    );

  const recordReference =
    dailyRecordDocument(
      validatedUid,
      dateKey
    );

  /* -------------------------------------------------------
     Execute the atomic editing transaction
  ------------------------------------------------------- */

  return runTransaction(
    db,

    async (transaction) => {
      /* ---------------------------------------------------
         Read every required document before writing
      --------------------------------------------------- */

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

      /* ---------------------------------------------------
         Recheck preview expiration

         Firestore may retry a transaction, so expiration
         must be checked during each transaction attempt.
      --------------------------------------------------- */

      const now = new Date();

      const timestamp =
        now.toISOString();

      assertScheduleEditPreviewFresh(
        preview,
        now
      );

      /* ---------------------------------------------------
         Protect finalized daily records
      --------------------------------------------------- */

      if (
        recordState.record?.finalizedAt
      ) {
        throwScheduleEditConflict(
          "daily-record-finalized",

          "The daily record has been finalized and can no longer be edited."
        );
      }

      /* ---------------------------------------------------
         Verify structural and daily record versions
      --------------------------------------------------- */

      assertScheduleEditVersionsMatch(
        preview.version,
        {
          schedule:
            revisionState.current,

          record:
            recordState.version,
        }
      );

      /* ---------------------------------------------------
         Verify the preflight context remains current
      --------------------------------------------------- */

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

      assertTransactionalOverrideMatches(
        verified.context.override,

        overrideState.override
      );

      /* ---------------------------------------------------
         Recheck editing eligibility

         A preview may have crossed midnight since
         generation, making the selected date historical.
      --------------------------------------------------- */

      assertScheduleScopeAllowed(
        {
          dateKey,

          timezone,

          record:
            recordState.record,

          now,
        },
        preview.request.scope
      );

      /* ---------------------------------------------------
         Reconstruct the current schedule

         Templates and assignments come from the verified
         server context. Their revision has been checked
         inside this transaction.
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

      /* ---------------------------------------------------
         Construct the transactional editing context
      --------------------------------------------------- */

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
         Reconstruct and verify the original proposal

         Confirmation requirements are recalculated
         using the actual transactional daily record.
      --------------------------------------------------- */

      const transactionVerification =
        verifyScheduleEditPreviewAgainstContext(
          transactionContext,
          stableInput,
          now
        );

      const proposal =
        transactionVerification.proposal;

      /* ---------------------------------------------------
         Prepare daily record reconciliation
      --------------------------------------------------- */

      const reconciliation =
        recordState.record
          ? reconcileDailySchedule({
              record:
                recordState.record,

              schedule:
                proposal.schedule,

              options: {
                scope:
                  preview.request.scope,

                reason:
                  preview.request.reason,

                confirmedRemovalIds:
                  stableInput
                    .confirmedRemovalIds,

                now: timestamp,
              },
            })
          : null;

      /* ---------------------------------------------------
         Determine whether the daily record changes
      --------------------------------------------------- */

      const recordChanged =
        reconciliation?.changed ?? false;

      let resultingRecord =
        recordState.record;

      if (
        recordChanged &&
        reconciliation &&
        recordState.record
      ) {
        resultingRecord =
          prepareReconciledRecord(
            recordState.record,

            reconciliation,

            timestamp
          );
      }

      /* ---------------------------------------------------
         Determine whether the override changes
      --------------------------------------------------- */

      const overrideChanged =
        proposal.overrideAction.type !==
        "none";

      let resultingOverride =
        overrideState.override;

      switch (
        proposal.overrideAction.type
      ) {
        case "save":
          resultingOverride =
            prepareProposedOverride(
              validatedUid,

              dateKey,

              overrideState.override,

              proposal.overrideAction
                .override,

              timestamp
            );

          break;

        case "delete":
          resultingOverride = null;

          break;

        case "none":
          break;
      }

      /* ---------------------------------------------------
         Resolve the resulting schedule before writing

         This also validates the final schedule and
         prevents an invalid resolution after committing.
      --------------------------------------------------- */

      const resultingSchedule =
        resolveDailySchedule({
          dateKey,

          timezone,

          templates:
            transactionContext.templates,

          assignments:
            transactionContext.assignments,

          override:
            resultingOverride,

          record:
            resultingRecord,
        });

      /* ---------------------------------------------------
         Avoid unnecessary writes
      --------------------------------------------------- */

      if (
        !overrideChanged &&
        !recordChanged
      ) {
        return {
          previewId:
            preview.previewId,

          dateKey,

          revision:
            revisionState.current,

          override:
            resultingOverride,

          record:
            resultingRecord,

          schedule:
            resultingSchedule,

          changed: false,
        };
      }

      /* ===================================================
         WRITE PHASE

         All transaction reads and validations are complete.
         No additional transaction reads may occur below.
      =================================================== */

      /* ---------------------------------------------------
         Save or delete the schedule override
      --------------------------------------------------- */

      if (
        proposal.overrideAction.type ===
        "save"
      ) {
        if (!resultingOverride) {
          throw new Error(
            "The proposed schedule override is missing."
          );
        }

        const originalCreatedAt =
          overrideState.snapshot.exists()
            ? overrideState.snapshot
                .data().createdAt
            : serverTimestamp();

        const approval = await approveScheduleLibraryWrite(uid, "scheduleOverrides", overrideReference.id, resultingOverride, overrideState.snapshot.data());

        transaction.set(
          overrideReference,

          prepareFirestoreData({
            ...resultingOverride,
            ...approval,

            createdAt:
              originalCreatedAt,

            updatedAt:
              serverTimestamp(),
          })
        );
      }

      if (
        proposal.overrideAction.type ===
        "delete"
      ) {
        if (
          !overrideState.snapshot.exists()
        ) {
          throwScheduleEditConflict(
            "schedule-revision-changed",

            "The schedule override has already been removed."
          );
        }

        transaction.delete(
          overrideReference
        );
      }

      /* ---------------------------------------------------
         Save the reconciled daily record
      --------------------------------------------------- */

      if (recordChanged) {
        if (
          !resultingRecord ||
          !recordState.snapshot.exists()
        ) {
          throwScheduleEditConflict(
            "daily-record-missing",

            "The daily record required for reconciliation is unavailable."
          );
        }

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
         Increment the structural revision

         Record-only reconciliation does not require
         a structural revision increment.
      --------------------------------------------------- */

      const resultingRevision =
        overrideChanged
          ? incrementScheduleRevisionInTransaction(
              transaction,
              revisionState
            )
          : revisionState.current;

      /* ---------------------------------------------------
         Return the committed transaction result

         Timestamp fields in this result are provisional
         client-side representations. The database uses
         authoritative server timestamps.
      --------------------------------------------------- */

      return {
        previewId:
          preview.previewId,

        dateKey,

        revision:
          resultingRevision,

        override:
          resultingOverride,

        record:
          resultingRecord,

        schedule:
          resultingSchedule,

        changed: true,
      };
    }
  ).catch((error: unknown) =>
    rethrowScheduleEditCommitError(error, () =>
      verifyDateSpecificScheduleEditPreview(validatedUid, stableInput)
    )
  );
}