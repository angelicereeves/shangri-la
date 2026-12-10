import { scheduleRecordWithoutApproval } from "@/lib/validation/scheduleLibraryWrites";

import { approveScheduleLibraryWrite } from "@/services/scheduleLibraryApproval";

import {
  getDoc,
  getDocFromServer,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  runTransaction,
  serverTimestamp,
  type DocumentData,
  type DocumentSnapshot,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  dailyRecordsCollection,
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
  updateScheduleActivityProgressSchema,
} from "@/lib/validation/schedule";

import {
  createDailyActivityRecords,
  updateDailyActivityRecord,
  resetActivityProgress,
} from "@/features/schedule/utils/progress";

import {
  getCalendarDayOfWeek,
} from "@/features/schedule/utils/recurrence";

import {
  readScheduleRevisionInTransaction,
} from "@/services/scheduleRevisionService";

import {
  verifyDailyScheduleInitialization,
  assertScheduleSafeguardRevision,
} from "@/services/scheduleSafeguardService";

import {
  ScheduleReconciliationError,
} from "@/features/schedule/utils/reconciliationErrors";

import type {
  UserId,
  DateKey,
  EntityId,
  ActivityStatus,
} from "@/types/common";

import type {
  DailyScheduleRecord,
  ResolvedDailySchedule,
  UpdateScheduleActivityProgressInput,
} from "@/types/schedule";

import type {
  VerifiedDailyScheduleInitialization,
} from "@/services/scheduleSafeguardService";

const MAX_DAILY_RECORD_RESULTS = 100;

/* =========================================================
   Deserialize a daily record
========================================================= */

function deserializeDailyRecord(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId
): DailyScheduleRecord {
  if (!snapshot.exists()) {
    throw new Error(
      "The requested daily record does not exist."
    );
  }

  const data = snapshot.data();

  const record =
    dailyScheduleRecordSchema.parse({
      ...scheduleRecordWithoutApproval(data),

      id: snapshot.id,

      createdAt:
        toISOString(data.createdAt),

      updatedAt:
        toISOString(data.updatedAt),

      finalizedAt:
        toOptionalISOString(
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
   Retrieve an individual daily record
========================================================= */

export async function getDailyRecord(
  uid: UserId,
  dateKey: DateKey
): Promise<DailyScheduleRecord | null> {
  const snapshot =
    await getDoc(
      dailyRecordDocument(
        uid,
        dateKey
      )
    );

  if (!snapshot.exists()) {
    return null;
  }

  return deserializeDailyRecord(
    snapshot,

    uid
  );
}

/* =========================================================
   Retrieve a committed daily record
========================================================= */

async function getCommittedDailyRecord(
  uid: UserId,
  dateKey: DateKey
): Promise<DailyScheduleRecord> {
  const snapshot =
    await getDocFromServer(
      dailyRecordDocument(
        uid,
        dateKey
      )
    );

  return deserializeDailyRecord(
    snapshot,

    uid
  );
}

/* =========================================================
   Retrieve records within a date range
========================================================= */

export async function getDailyRecords(
  uid: UserId,
  startDate: DateKey,
  endDate: DateKey
): Promise<DailyScheduleRecord[]> {
  const validatedStart =
    scheduleDateKeySchema.parse(
      startDate
    );

  const validatedEnd =
    scheduleDateKeySchema.parse(
      endDate
    );

  if (
    validatedEnd < validatedStart
  ) {
    throw new Error(
      "The end date cannot be before the start date."
    );
  }

  const recordsQuery = query(
    dailyRecordsCollection(uid),

    where(
      "dateKey",
      ">=",
      validatedStart
    ),

    where(
      "dateKey",
      "<=",
      validatedEnd
    ),

    orderBy("dateKey", "asc"),

    limit(MAX_DAILY_RECORD_RESULTS + 1)
  );

  const snapshot =
    await getDocs(recordsQuery);

  if (
    snapshot.size >
    MAX_DAILY_RECORD_RESULTS
  ) {
    throw new Error(
      "The selected date range contains too many records. Please select a smaller date range."
    );
  }

  return snapshot.docs.map(
    (document) =>
      deserializeDailyRecord(
        document,
        uid
      )
  );
}

/* =========================================================
   Retrieve recent daily records
========================================================= */

export async function getRecentDailyRecords(
  uid: UserId,
  numberOfRecords = 30
): Promise<DailyScheduleRecord[]> {
  const requestedLimit =
    Math.min(
      MAX_DAILY_RECORD_RESULTS,

      Math.max(
        1,

        Math.floor(numberOfRecords)
      )
    );

  const recordsQuery = query(
    dailyRecordsCollection(uid),

    orderBy("dateKey", "desc"),

    limit(requestedLimit)
  );

  const snapshot =
    await getDocs(recordsQuery);

  return snapshot.docs.map(
    (document) =>
      deserializeDailyRecord(
        document,

        uid
      )
  );
}

/* =========================================================
   Construct a new daily record
========================================================= */

function buildDailyRecord(
  uid: UserId,
  schedule: ResolvedDailySchedule
): DailyScheduleRecord {
  const validatedSchedule =
    resolvedDailyScheduleSchema.parse(
      schedule
    );

  const now =
    new Date().toISOString();

  return dailyScheduleRecordSchema.parse({
    id:
      validatedSchedule.dateKey,

    userId: uid,

    dateKey:
      validatedSchedule.dateKey,

    dayOfWeek:
      getCalendarDayOfWeek(
        validatedSchedule.dateKey
      ),

    timezone:
      validatedSchedule.timezone,

    source:
      validatedSchedule.source,

    templateId:
      validatedSchedule.templateId,

    templateName:
      validatedSchedule.templateName,

    templateVersion:
      validatedSchedule.templateVersion,

    assignmentId:
      validatedSchedule.assignmentId,

    overrideId:
      validatedSchedule.overrideId,

    activities:
      createDailyActivityRecords(
        validatedSchedule
      ),

    createdAt: now,

    updatedAt: now,
  });
}

/* =========================================================
   Prepare safe lazy initialization

   Existing records do not require structural verification.
========================================================= */

async function prepareDailyInitialization(
  uid: UserId,
  dateKey: DateKey,
  schedule?: ResolvedDailySchedule
): Promise<VerifiedDailyScheduleInitialization | null> {
  if (!schedule) {
    return null;
  }

  if (schedule.dateKey !== dateKey) {
    throw new Error(
      "The initial schedule does not match the requested date."
    );
  }

  const snapshot =
    await getDocFromServer(
      dailyRecordDocument(
        uid,
        dateKey
      )
    );

  if (snapshot.exists()) {
    deserializeDailyRecord(
      snapshot,

      uid
    );

    return null;
  }

  return verifyDailyScheduleInitialization(
    uid,

    schedule
  );
}

/* =========================================================
   Initialize a daily record
========================================================= */

export async function initializeDailyRecord(
  uid: UserId,
  schedule: ResolvedDailySchedule
): Promise<DailyScheduleRecord> {
  const validatedSchedule =
    resolvedDailyScheduleSchema.parse(
      schedule
    );

  const dateKey =
    validatedSchedule.dateKey;

  const reference =
    dailyRecordDocument(
      uid,

      dateKey
    );

  const verifiedInitialization =
    await prepareDailyInitialization(
      uid,

      dateKey,

      validatedSchedule
    );

  await runTransaction(
    db,

    async (transaction) => {
      const snapshot =
        await transaction.get(reference);

      if (snapshot.exists()) {
        deserializeDailyRecord(
          snapshot,

          uid
        );

        return;
      }

      if (!verifiedInitialization) {
        throw new ScheduleReconciliationError(
          "record-conflict",
          "The daily record changed before initialization. Please refresh."
        );
      }

      const revisionState =
        await readScheduleRevisionInTransaction(
          transaction,

          uid
        );

      assertScheduleSafeguardRevision(
        verifiedInitialization.revision,

        revisionState.current
      );

      const initialRecord =
        buildDailyRecord(
          uid,

          verifiedInitialization.schedule
        );

      assertDocumentSize(
        initialRecord
      );

      const approval = await approveScheduleLibraryWrite(uid, "dailyRecords", reference.id, initialRecord);

      transaction.set(
        reference,

        prepareFirestoreData({
          ...initialRecord,
          ...approval,

          createdAt:
            serverTimestamp(),

          updatedAt:
            serverTimestamp(),
        })
      );
    }
  );

  return getCommittedDailyRecord(
    uid,

    dateKey
  );
}

/* =========================================================
   Internal transactional daily record mutation
========================================================= */

async function mutateDailyRecord(
  uid: UserId,
  dateKey: DateKey,
  mutate: (
    record: DailyScheduleRecord
  ) => DailyScheduleRecord,
  initialSchedule?: ResolvedDailySchedule
): Promise<DailyScheduleRecord> {
  const validatedDate =
    scheduleDateKeySchema.parse(
      dateKey
    );

  const reference =
    dailyRecordDocument(
      uid,

      validatedDate
    );

  const verifiedInitialization =
    await prepareDailyInitialization(
      uid,

      validatedDate,

      initialSchedule
    );

  await runTransaction(
    db,

    async (transaction) => {
      const snapshot =
        await transaction.get(reference);

      let existing:
        DailyScheduleRecord;

      /* ---------------------------------------------------
         Preserve an existing daily snapshot
      --------------------------------------------------- */

      if (snapshot.exists()) {
        existing =
          deserializeDailyRecord(
            snapshot,

            uid
          );
      } else {
        /* -------------------------------------------------
           Verify the schedule before lazy initialization
        ------------------------------------------------- */

        if (!verifiedInitialization) {
          throw new Error(
            "The daily record has not been initialized. Refresh the selected day before saving."
          );
        }

        const revisionState =
          await readScheduleRevisionInTransaction(
            transaction,

            uid
          );

        assertScheduleSafeguardRevision(
          verifiedInitialization.revision,

          revisionState.current
        );

        existing =
          buildDailyRecord(
            uid,

            verifiedInitialization.schedule
          );
      }

      if (existing.finalizedAt) {
        throw new Error(
          "This day has been finalized and cannot be modified."
        );
      }

      const updatedRecord =
        dailyScheduleRecordSchema.parse({
          ...mutate(existing),

          id: existing.id,

          userId:
            existing.userId,

          dateKey:
            existing.dateKey,

          createdAt:
            existing.createdAt,

          updatedAt:
            new Date().toISOString(),
        });

      assertDocumentSize(
        updatedRecord
      );

      const approval = snapshot.exists() ? {} :
        await approveScheduleLibraryWrite(uid, "dailyRecords", reference.id, updatedRecord);

      transaction.set(
        reference,

        prepareFirestoreData({
          ...updatedRecord,
          ...approval,

          createdAt:
            snapshot.exists()
              ? snapshot.data()!.createdAt
              : serverTimestamp(),

          updatedAt:
            serverTimestamp(),

          finalizedAt:
            updatedRecord.finalizedAt
              ? serverTimestamp()
              : undefined,
        })
      );
    }
  );

  return getCommittedDailyRecord(
    uid,

    validatedDate
  );
}

/* =========================================================
   Update activity progress
========================================================= */

export async function updateActivityProgress(
  uid: UserId,
  dateKey: DateKey,
  occurrenceId: EntityId,
  changes: UpdateScheduleActivityProgressInput,
  initialSchedule?: ResolvedDailySchedule
): Promise<DailyScheduleRecord> {
  const validatedId =
    scheduleEntityIdSchema.parse(
      occurrenceId
    );

  const validatedChanges =
    updateScheduleActivityProgressSchema.parse(
      changes
    );

  return mutateDailyRecord(
    uid,

    dateKey,

    (record) => {
      const activityExists =
        record.activities.some(
          (item) =>
            item.activity.occurrenceId ===
            validatedId
        );

      if (!activityExists) {
        throw new ScheduleReconciliationError(
          "record-conflict",
          "The requested activity is no longer available in this daily record. Please refresh the schedule."
        );
      }

      return {
        ...record,

        activities:
          record.activities.map(
            (item) =>
              item.activity.occurrenceId ===
              validatedId
                ? updateDailyActivityRecord(
                    item,

                    validatedChanges
                  )
                : item
          ),
      };
    },

    initialSchedule
  );
}

/* =========================================================
   Set an activity status
========================================================= */

export async function setActivityStatus(
  uid: UserId,
  dateKey: DateKey,
  occurrenceId: EntityId,
  status: ActivityStatus,
  initialSchedule?: ResolvedDailySchedule
): Promise<DailyScheduleRecord> {
  return updateActivityProgress(
    uid,

    dateKey,

    occurrenceId,

    { status },

    initialSchedule
  );
}

/* =========================================================
   Start an activity
========================================================= */

export async function startActivity(
  uid: UserId,
  dateKey: DateKey,
  occurrenceId: EntityId,
  initialSchedule?: ResolvedDailySchedule
): Promise<DailyScheduleRecord> {
  return setActivityStatus(
    uid,

    dateKey,

    occurrenceId,

    "in-progress",

    initialSchedule
  );
}

/* =========================================================
   Complete an activity
========================================================= */

export async function completeActivity(
  uid: UserId,
  dateKey: DateKey,
  occurrenceId: EntityId,
  initialSchedule?: ResolvedDailySchedule
): Promise<DailyScheduleRecord> {
  return setActivityStatus(
    uid,

    dateKey,

    occurrenceId,

    "completed",

    initialSchedule
  );
}

/* =========================================================
   Partially complete an activity
========================================================= */

export async function partiallyCompleteActivity(
  uid: UserId,
  dateKey: DateKey,
  occurrenceId: EntityId,
  percentage: number,
  initialSchedule?: ResolvedDailySchedule
): Promise<DailyScheduleRecord> {
  if (
    !Number.isFinite(percentage) ||
    percentage <= 0 ||
    percentage >= 100
  ) {
    throw new Error(
      "Partial completion must be between 0% and 100%."
    );
  }

  return updateActivityProgress(
    uid,

    dateKey,

    occurrenceId,

    {
      status: "partially-completed",

      completionPercentage:
        percentage,
    },

    initialSchedule
  );
}

/* =========================================================
   Skip an activity
========================================================= */

export async function skipActivity(
  uid: UserId,
  dateKey: DateKey,
  occurrenceId: EntityId,
  initialSchedule?: ResolvedDailySchedule
): Promise<DailyScheduleRecord> {
  return setActivityStatus(
    uid,

    dateKey,

    occurrenceId,

    "skipped",

    initialSchedule
  );
}

/* =========================================================
   Cancel an activity
========================================================= */

export async function cancelActivity(
  uid: UserId,
  dateKey: DateKey,
  occurrenceId: EntityId,
  initialSchedule?: ResolvedDailySchedule
): Promise<DailyScheduleRecord> {
  return setActivityStatus(
    uid,

    dateKey,

    occurrenceId,

    "cancelled",

    initialSchedule
  );
}

/* =========================================================
   Reset activity progress
========================================================= */

export async function resetDailyActivity(
  uid: UserId,
  dateKey: DateKey,
  occurrenceId: EntityId
): Promise<DailyScheduleRecord> {
  const validatedId =
    scheduleEntityIdSchema.parse(
      occurrenceId
    );

  return mutateDailyRecord(
    uid,

    dateKey,

    (record) => {
      if (
        !record.activities.some(
          (item) =>
            item.activity.occurrenceId ===
            validatedId
        )
      ) {
        throw new Error(
          "The requested activity could not be found."
        );
      }

      return {
        ...record,

        activities:
          record.activities.map(
            (item) =>
              item.activity.occurrenceId ===
              validatedId
                ? {
                    activity:
                      item.activity,

                    progress:
                      resetActivityProgress(
                        validatedId
                      ),
                  }
                : item
          ),
      };
    }
  );
}

/* =========================================================
   Update daily notes
========================================================= */

export async function updateDailyNotes(
  uid: UserId,
  dateKey: DateKey,
  notes: string,
  initialSchedule?: ResolvedDailySchedule
): Promise<DailyScheduleRecord> {
  return mutateDailyRecord(
    uid,

    dateKey,

    (record) => ({
      ...record,

      notes: notes.trim(),
    }),

    initialSchedule
  );
}

/* =========================================================
   Finalize a daily record
========================================================= */

export async function finalizeDailyRecord(
  uid: UserId,
  dateKey: DateKey
): Promise<DailyScheduleRecord> {
  return mutateDailyRecord(
    uid,

    dateKey,

    (record) => ({
      ...record,

      finalizedAt:
        new Date().toISOString(),
    })
  );
}