import { scheduleRecordWithoutApproval } from "@/lib/validation/scheduleLibraryWrites";

import { approveScheduleLibraryWrite } from "@/services/scheduleLibraryApproval";

import {
  getDocFromServer,
  runTransaction,
  serverTimestamp,
  type DocumentData,
  type DocumentSnapshot,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  dailyRecordDocument,
} from "@/lib/firebase/scheduleReferences";

import {
  prepareFirestoreData,
  assertDocumentSize,
} from "@/lib/firebase/serialization";

import {
  toISOString,
  toOptionalISOString,
} from "@/lib/firebase/timestamps";

import {
  dailyScheduleRecordSchema,
  resolvedDailyScheduleSchema,
  scheduleDateKeySchema,
  scheduleEntityIdSchema,
  scheduleTimestampSchema,
} from "@/lib/validation/schedule";

import {
  previewScheduleReconciliation,
  reconcileDailySchedule,
} from "@/features/schedule/utils/scheduleReconciliation";

import {
  ScheduleReconciliationError,
} from "@/features/schedule/utils/reconciliationErrors";

import type {
  UserId,
  DateKey,
} from "@/types/common";

import type {
  DailyScheduleRecord,
  ResolvedDailySchedule,
} from "@/types/schedule";

import type {
  ScheduleReconciliationOptions,
  ScheduleReconciliationPreview,
  ScheduleReconciliationResult,
  ReconcileDailyRecordInput,
} from "@/types/scheduleReconciliation";

/* =========================================================
   Deserialize a daily record
========================================================= */

function deserializeReconciliationRecord(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId
): DailyScheduleRecord {
  if (!snapshot.exists()) {
    throw new ScheduleReconciliationError(
      "record-conflict",

      "The daily record no longer exists. Refresh the schedule before continuing."
    );
  }

  const data = snapshot.data();

  const record =
    dailyScheduleRecordSchema.parse({
      ...scheduleRecordWithoutApproval(data),

      id: snapshot.id,

      createdAt: toISOString(
        data.createdAt
      ),

      updatedAt: toISOString(
        data.updatedAt
      ),

      finalizedAt: toOptionalISOString(
        data.finalizedAt
      ),
    });

  if (record.userId !== uid) {
    throw new Error(
      "The daily record ownership is invalid."
    );
  }

  return record;
}

/* =========================================================
   Validate the proposed schedule
========================================================= */

function validateProposedSchedule(
  dateKey: DateKey,
  schedule: ResolvedDailySchedule
): ResolvedDailySchedule {
  const validatedSchedule =
    resolvedDailyScheduleSchema.parse(
      schedule
    );

  if (
    validatedSchedule.dateKey !== dateKey
  ) {
    throw new ScheduleReconciliationError(
      "date-mismatch",

      "The proposed schedule does not match the requested date."
    );
  }

  return validatedSchedule;
}

/* =========================================================
   Validate the expected record revision
========================================================= */

function validateExpectedRevision(
  revision: number
): number {
  if (
    !Number.isSafeInteger(revision) ||
    revision < 0
  ) {
    throw new ScheduleReconciliationError(
      "record-conflict",

      "The expected reconciliation revision is invalid."
    );
  }

  return revision;
}

/* =========================================================
   Verify that the record has not changed
========================================================= */

function assertRecordVersion(
  record: DailyScheduleRecord,
  expectedUpdatedAt: string,
  expectedRevision: number
): void {
  const currentRevision =
    record.reconciliation?.revision ?? 0;

  if (
    record.updatedAt !== expectedUpdatedAt ||
    currentRevision !== expectedRevision
  ) {
    throw new ScheduleReconciliationError(
      "record-conflict",

      "This daily record has changed since the reconciliation preview was generated. Refresh the schedule and review the changes again."
    );
  }
}

/* =========================================================
   Protect finalized records
========================================================= */

function assertRecordIsEditable(
  record: DailyScheduleRecord
): void {
  if (record.finalizedAt) {
    throw new ScheduleReconciliationError(
      "finalized-record",

      "This daily record has been finalized and cannot be reconciled."
    );
  }
}

/* =========================================================
   Generate a reconciliation preview
========================================================= */

export async function getDailyReconciliationPreview(
  uid: UserId,
  dateKey: DateKey,
  schedule: ResolvedDailySchedule,
  options: ScheduleReconciliationOptions
): Promise<ScheduleReconciliationPreview> {
  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  const validatedDate =
    scheduleDateKeySchema.parse(dateKey);

  const validatedSchedule =
    validateProposedSchedule(
      validatedDate,
      schedule
    );

  const reference =
    dailyRecordDocument(
      validatedUid,
      validatedDate
    );

  // A reconciliation preview must use the
  // latest available server-side record.

  const snapshot =
    await getDocFromServer(reference);

  const record =
    deserializeReconciliationRecord(
      snapshot,
      validatedUid
    );

  assertRecordIsEditable(record);

  return previewScheduleReconciliation({
    record,

    schedule: validatedSchedule,

    options: {
      ...options,

      now: new Date().toISOString(),
    },
  });
}

/* =========================================================
   Reconcile a daily record transactionally
========================================================= */

/**
 * Internal reconciliation persistence operation.
 *
 * Do not expose this operation through production UI
 * until editing-scope safeguards, atomic schedule
 * coordination and Firestore security rules are ready.
 */

export async function reconcileDailyRecord(
  uid: UserId,
  dateKey: DateKey,
  input: ReconcileDailyRecordInput
): Promise<ScheduleReconciliationResult> {
  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  const validatedDate =
    scheduleDateKeySchema.parse(dateKey);

  const validatedSchedule =
    validateProposedSchedule(
      validatedDate,
      input.schedule
    );

  const expectedUpdatedAt =
    scheduleTimestampSchema.parse(
      input.expectedRecordUpdatedAt
    );

  const expectedRevision =
    validateExpectedRevision(
      input.expectedRevision
    );

  const reference =
    dailyRecordDocument(
      validatedUid,
      validatedDate
    );

  // Keep transaction inputs stable if Firestore
  // needs to retry the transaction.

  const options: ScheduleReconciliationOptions = {
    ...structuredClone(input.options),

    now: new Date().toISOString(),
  };

  /* -------------------------------------------------------
     Execute reconciliation transaction
  ------------------------------------------------------- */

  const result = await runTransaction(
    db,

    async (transaction) => {
      const snapshot =
        await transaction.get(reference);

      const existing =
        deserializeReconciliationRecord(
          snapshot,
          validatedUid
        );

      /* ---------------------------------------------------
         Verify that reconciliation remains valid
      --------------------------------------------------- */

      assertRecordIsEditable(existing);

      assertRecordVersion(
        existing,
        expectedUpdatedAt,
        expectedRevision
      );

      /* ---------------------------------------------------
         Recalculate using the latest record
      --------------------------------------------------- */

      const reconciliation =
        reconcileDailySchedule({
          record: existing,

          schedule: validatedSchedule,

          options,
        });

      /* ---------------------------------------------------
         Avoid unnecessary database writes
      --------------------------------------------------- */

      if (!reconciliation.changed) {
        return reconciliation;
      }

      /* ---------------------------------------------------
         Protect immutable record properties
      --------------------------------------------------- */

      const updatedRecord =
        dailyScheduleRecordSchema.parse({
          ...reconciliation.record,

          id: existing.id,

          userId: existing.userId,

          dateKey: existing.dateKey,

          dayOfWeek: existing.dayOfWeek,

          timezone: existing.timezone,

          createdAt: existing.createdAt,

          finalizedAt: existing.finalizedAt,

          updatedAt: options.now,
        });

      /* ---------------------------------------------------
         Protect document size
      --------------------------------------------------- */

      assertDocumentSize(updatedRecord);

      /* ---------------------------------------------------
         Persist the reconciled record
      --------------------------------------------------- */

      const approval = await approveScheduleLibraryWrite(uid, "dailyRecords", reference.id, updatedRecord, snapshot.data());

      transaction.set(
        reference,

        prepareFirestoreData({
          ...updatedRecord,
          ...approval,

          createdAt:
            snapshot.data()!.createdAt,

          updatedAt: serverTimestamp(),
        })
      );

      return {
        ...reconciliation,

        record: updatedRecord,
      };
    }
  );

  /* -------------------------------------------------------
     Return unchanged records without another read
  ------------------------------------------------------- */

  if (!result.changed) {
    return result;
  }

  /* -------------------------------------------------------
     Retrieve the committed server-side record
  ------------------------------------------------------- */

  const committedSnapshot =
    await getDocFromServer(reference);

  const committedRecord =
    deserializeReconciliationRecord(
      committedSnapshot,
      validatedUid
    );

  return {
    ...result,

    record: committedRecord,
  };
}