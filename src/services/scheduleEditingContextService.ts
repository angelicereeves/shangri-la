import { scheduleRecordWithoutApproval } from "@/lib/validation/scheduleLibraryWrites";

import {
  getDocFromServer,
  getDocsFromServer,
  query,
  where,
  limit,
  Timestamp,
  type DocumentData,
  type DocumentSnapshot,
  type Transaction,
} from "firebase/firestore";

import {
  scheduleTemplatesCollection,
  scheduleAssignmentsCollection,
  scheduleOverrideDocument,
  dailyRecordDocument,
} from "@/lib/firebase/scheduleReferences";

import {
  toISOString,
  toOptionalISOString,
} from "@/lib/firebase/timestamps";

import {
  scheduleEntityIdSchema,
  scheduleDateKeySchema,
  scheduleTemplateSchema,
  scheduleAssignmentSchema,
  scheduleOverrideSchema,
  dailyScheduleRecordSchema,
} from "@/lib/validation/schedule";

import {
  dailyRecordVersionSnapshotSchema,
} from "@/lib/validation/scheduleEditing";

import {
  SCHEDULE_EDITING_LIMITS,
} from "@/config/scheduleEditing";

import {
  getScheduleRevisionSnapshot,
  areScheduleRevisionsEqual,
} from "@/services/scheduleRevisionService";

import {
  resolveDailySchedule,
} from "@/features/schedule/utils/scheduleResolver";

import {
  sortScheduleAssignments,
} from "@/features/schedule/utils/recurrence";

import {
  ScheduleReconciliationError,
} from "@/features/schedule/utils/reconciliationErrors";

import type {
  UserId,
  DateKey,
} from "@/types/common";

import type {
  ScheduleTemplate,
  ScheduleAssignment,
  ScheduleOverride,
  DailyScheduleRecord,
} from "@/types/schedule";

import type {
  ScheduleEditingContext,
  DailyRecordVersionSnapshot,
} from "@/types/scheduleEditing";

/* =========================================================
   Daily record retrieval result
========================================================= */

export interface ScheduleEditingRecordSnapshot {
  record: DailyScheduleRecord | null;

  version: DailyRecordVersionSnapshot;
}

/* =========================================================
   Transactional daily record retrieval result
========================================================= */

export interface TransactionalScheduleEditingRecord
  extends ScheduleEditingRecordSnapshot {
  snapshot: DocumentSnapshot<DocumentData>;
}

/* =========================================================
   Validate the editing timezone
========================================================= */

function validateTimezone(
  timezone: string
): string {
  if (
    typeof timezone !== "string" ||
    !timezone.trim() ||
    timezone.length > 100
  ) {
    throw new ScheduleReconciliationError(
      "invalid-schedule",

      "The editing timezone is invalid."
    );
  }

  try {
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
    });
  } catch {
    throw new ScheduleReconciliationError(
      "invalid-schedule",

      "The editing timezone is invalid."
    );
  }

  return timezone;
}

/* =========================================================
   Validate document ownership
========================================================= */

function assertDocumentOwnership(
  documentUserId: UserId,
  expectedUserId: UserId
): void {
  if (documentUserId !== expectedUserId) {
    throw new ScheduleReconciliationError(
      "invalid-schedule",

      "The schedule document ownership is invalid."
    );
  }
}

/* =========================================================
   Validate document identity
========================================================= */

function assertDocumentIdentity(
  storedId: unknown,
  documentId: string
): void {
  if (storedId !== documentId) {
    throw new ScheduleReconciliationError(
      "invalid-schedule",

      "The stored schedule document identifier is invalid."
    );
  }
}

/* =========================================================
   Deserialize a schedule template
========================================================= */

function deserializeTemplate(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId
): ScheduleTemplate {
  if (!snapshot.exists()) {
    throw new ScheduleReconciliationError(
      "invalid-schedule",

      "The schedule template does not exist."
    );
  }

  const data = snapshot.data();

  assertDocumentIdentity(
    data.id,
    snapshot.id
  );

  const template =
    scheduleTemplateSchema.parse({
      ...scheduleRecordWithoutApproval(data),

      id: snapshot.id,

      createdAt: toISOString(
        data.createdAt
      ),

      updatedAt: toISOString(
        data.updatedAt
      ),
    });

  assertDocumentOwnership(
    template.userId,
    uid
  );

  return template;
}

/* =========================================================
   Deserialize a schedule assignment
========================================================= */

function deserializeAssignment(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId
): ScheduleAssignment {
  if (!snapshot.exists()) {
    throw new ScheduleReconciliationError(
      "invalid-schedule",

      "The schedule assignment does not exist."
    );
  }

  const data = snapshot.data();

  assertDocumentIdentity(
    data.id,
    snapshot.id
  );

  const assignment =
    scheduleAssignmentSchema.parse({
      ...data,

      id: snapshot.id,

      createdAt: toISOString(
        data.createdAt
      ),

      updatedAt: toISOString(
        data.updatedAt
      ),
    });

  assertDocumentOwnership(
    assignment.userId,
    uid
  );

  return assignment;
}

/* =========================================================
   Deserialize a schedule override
========================================================= */

export function deserializeEditingOverride(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId,
  dateKey: DateKey
): ScheduleOverride | null {
  if (!snapshot.exists()) {
    return null;
  }

  const data = snapshot.data();

  assertDocumentIdentity(
    data.id,
    snapshot.id
  );

  const override =
    scheduleOverrideSchema.parse({
      ...scheduleRecordWithoutApproval(data),

      id: snapshot.id,

      createdAt: toISOString(
        data.createdAt
      ),

      updatedAt: toISOString(
        data.updatedAt
      ),
    });

  assertDocumentOwnership(
    override.userId,
    uid
  );

  if (
    override.dateKey !== dateKey ||
    override.id !== dateKey
  ) {
    throw new ScheduleReconciliationError(
      "date-mismatch",

      "The schedule override does not match the selected date."
    );
  }

  return override;
}

/* =========================================================
   Extract an exact daily record version

   Preserve the original Firestore timestamp precision.
   Do not rely exclusively on ISO timestamp strings.
========================================================= */

export function createDailyRecordVersionSnapshot(
  snapshot: DocumentSnapshot<DocumentData>
): DailyRecordVersionSnapshot {
  if (!snapshot.exists()) {
    return dailyRecordVersionSnapshotSchema.parse({
      exists: false,
    });
  }

  const data = snapshot.data();

  const updatedAt = data.updatedAt;

  if (!(updatedAt instanceof Timestamp)) {
    throw new ScheduleReconciliationError(
      "invalid-schedule",

      "The daily record does not contain a valid server timestamp."
    );
  }

  return dailyRecordVersionSnapshotSchema.parse({
    exists: true,

    updatedAt: updatedAt
      .toDate()
      .toISOString(),

    updatedAtSeconds:
      updatedAt.seconds,

    updatedAtNanoseconds:
      updatedAt.nanoseconds,

    reconciliationRevision:
      data.reconciliation?.revision ?? 0,
  });
}

/* =========================================================
   Deserialize a daily record
========================================================= */

export function deserializeEditingDailyRecord(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId,
  dateKey: DateKey
): ScheduleEditingRecordSnapshot {
  if (!snapshot.exists()) {
    return {
      record: null,

      version:
        createDailyRecordVersionSnapshot(
          snapshot
        ),
    };
  }

  const data = snapshot.data();

  assertDocumentIdentity(
    data.id,
    snapshot.id
  );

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

      finalizedAt:
        toOptionalISOString(
          data.finalizedAt
        ),
    });

  assertDocumentOwnership(
    record.userId,
    uid
  );

  if (
    record.dateKey !== dateKey ||
    record.id !== dateKey
  ) {
    throw new ScheduleReconciliationError(
      "date-mismatch",

      "The daily record does not match the selected date."
    );
  }

  return {
    record,

    version:
      createDailyRecordVersionSnapshot(
        snapshot
      ),
  };
}

/* =========================================================
   Compare daily record versions
========================================================= */

export function areDailyRecordVersionsEqual(
  first: DailyRecordVersionSnapshot,
  second: DailyRecordVersionSnapshot
): boolean {
  const validatedFirst =
    dailyRecordVersionSnapshotSchema.parse(
      first
    );

  const validatedSecond =
    dailyRecordVersionSnapshotSchema.parse(
      second
    );

  if (
    !validatedFirst.exists &&
    !validatedSecond.exists
  ) {
    return true;
  }

  if (
    !validatedFirst.exists ||
    !validatedSecond.exists
  ) {
    return false;
  }

  return (
    validatedFirst.updatedAtSeconds ===
      validatedSecond.updatedAtSeconds &&

    validatedFirst.updatedAtNanoseconds ===
      validatedSecond.updatedAtNanoseconds &&

    validatedFirst.reconciliationRevision ===
      validatedSecond.reconciliationRevision
  );
}

/* =========================================================
   Retrieve active templates from the server

   Request one additional document to detect overflow.
   Never silently return an incomplete collection.
========================================================= */

export async function getEditingTemplatesFromServer(
  uid: UserId
): Promise<ScheduleTemplate[]> {
  const templatesQuery = query(
    scheduleTemplatesCollection(uid),

    where("archived", "==", false),

    limit(
      SCHEDULE_EDITING_LIMITS
        .maximumTemplates + 1
    )
  );

  const snapshot =
    await getDocsFromServer(
      templatesQuery
    );

  if (
    snapshot.size >
    SCHEDULE_EDITING_LIMITS.maximumTemplates
  ) {
    throw new ScheduleReconciliationError(
      "invalid-schedule",

      "There are too many active schedule templates to safely construct an editing preview."
    );
  }

  return snapshot.docs
    .map((document) =>
      deserializeTemplate(
        document,
        uid
      )
    )
    .sort((first, second) =>
      first.id.localeCompare(second.id)
    );
}

/* =========================================================
   Retrieve enabled assignments from the server
========================================================= */

export async function getEditingAssignmentsFromServer(
  uid: UserId
): Promise<ScheduleAssignment[]> {
  const assignmentsQuery = query(
    scheduleAssignmentsCollection(uid),

    where("enabled", "==", true),

    limit(
      SCHEDULE_EDITING_LIMITS
        .maximumAssignments + 1
    )
  );

  const snapshot =
    await getDocsFromServer(
      assignmentsQuery
    );

  if (
    snapshot.size >
    SCHEDULE_EDITING_LIMITS.maximumAssignments
  ) {
    throw new ScheduleReconciliationError(
      "invalid-schedule",

      "There are too many active schedule assignments to safely construct an editing preview."
    );
  }

  return sortScheduleAssignments(
    snapshot.docs.map((document) =>
      deserializeAssignment(
        document,
        uid
      )
    )
  );
}

/* =========================================================
   Retrieve the selected override from the server
========================================================= */

export async function getEditingOverrideFromServer(
  uid: UserId,
  dateKey: DateKey
): Promise<ScheduleOverride | null> {
  const reference =
    scheduleOverrideDocument(
      uid,
      dateKey
    );

  const snapshot =
    await getDocFromServer(reference);

  return deserializeEditingOverride(
    snapshot,
    uid,
    dateKey
  );
}

/* =========================================================
   Retrieve the selected daily record from the server
========================================================= */

export async function getEditingDailyRecordFromServer(
  uid: UserId,
  dateKey: DateKey
): Promise<ScheduleEditingRecordSnapshot> {
  const reference =
    dailyRecordDocument(
      uid,
      dateKey
    );

  const snapshot =
    await getDocFromServer(reference);

  return deserializeEditingDailyRecord(
    snapshot,
    uid,
    dateKey
  );
}

/* =========================================================
   Read a daily record inside an existing transaction

   Retain the raw snapshot so subsequent transactions
   can preserve original server timestamps.
========================================================= */

export async function readEditingDailyRecordInTransaction(
  transaction: Transaction,
  uid: UserId,
  dateKey: DateKey
): Promise<TransactionalScheduleEditingRecord> {
  const reference =
    dailyRecordDocument(
      uid,
      dateKey
    );

  const snapshot =
    await transaction.get(reference);

  const result =
    deserializeEditingDailyRecord(
      snapshot,
      uid,
      dateKey
    );

  return {
    ...result,

    snapshot,
  };
}

/* =========================================================
   Read an override inside an existing transaction
========================================================= */

export async function readEditingOverrideInTransaction(
  transaction: Transaction,
  uid: UserId,
  dateKey: DateKey
): Promise<{
  override: ScheduleOverride | null;

  snapshot: DocumentSnapshot<DocumentData>;
}> {
  const reference =
    scheduleOverrideDocument(
      uid,
      dateKey
    );

  const snapshot =
    await transaction.get(reference);

  return {
    override:
      deserializeEditingOverride(
        snapshot,
        uid,
        dateKey
      ),

    snapshot,
  };
}

/* =========================================================
   Retrieve a consistent schedule editing context

   Structural revision checks protect against concurrent
   template, assignment and override changes.

   Daily record version checks independently protect
   against concurrent progress and reconciliation changes.
========================================================= */

export async function getScheduleEditingContext(
  uid: UserId,
  dateKey: DateKey,
  timezone: string
): Promise<ScheduleEditingContext> {
  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  const validatedDate =
    scheduleDateKeySchema.parse(dateKey);

  const validatedTimezone =
    validateTimezone(timezone);

  for (
    let attempt = 0;
    attempt <
      SCHEDULE_EDITING_LIMITS
        .maximumContextReadAttempts;
    attempt += 1
  ) {
    /* -----------------------------------------------------
       Capture the initial structural revision
    ----------------------------------------------------- */

    const initialRevision =
      await getScheduleRevisionSnapshot(
        validatedUid
      );

    /* -----------------------------------------------------
       Retrieve relevant schedule documents in parallel
    ----------------------------------------------------- */

    const [
      templates,
      assignments,
      override,
      initialRecord,
    ] = await Promise.all([
      getEditingTemplatesFromServer(
        validatedUid
      ),

      getEditingAssignmentsFromServer(
        validatedUid
      ),

      getEditingOverrideFromServer(
        validatedUid,
        validatedDate
      ),

      getEditingDailyRecordFromServer(
        validatedUid,
        validatedDate
      ),
    ]);

    /* -----------------------------------------------------
       Recheck the daily record version
    ----------------------------------------------------- */

    const finalRecord =
      await getEditingDailyRecordFromServer(
        validatedUid,
        validatedDate
      );

    /* -----------------------------------------------------
       Recheck the structural revision
    ----------------------------------------------------- */

    const finalRevision =
      await getScheduleRevisionSnapshot(
        validatedUid
      );

    const structuralRevisionMatches =
      areScheduleRevisionsEqual(
        initialRevision,
        finalRevision
      );

    const dailyRecordVersionMatches =
      areDailyRecordVersionsEqual(
        initialRecord.version,
        finalRecord.version
      );

    /* -----------------------------------------------------
       Retry if either version changed during retrieval
    ----------------------------------------------------- */

    if (
      !structuralRevisionMatches ||
      !dailyRecordVersionMatches
    ) {
      continue;
    }

    const record = finalRecord.record;

    /* -----------------------------------------------------
       Protect the recorded timezone
    ----------------------------------------------------- */

    if (
      record &&
      record.timezone !== validatedTimezone
    ) {
      throw new ScheduleReconciliationError(
        "timezone-mismatch",

        "The recorded schedule timezone does not match the editing timezone."
      );
    }

    /* -----------------------------------------------------
       Resolve the current schedule

       Existing daily records retain precedence over
       templates, assignments and overrides.
    ----------------------------------------------------- */

    const currentSchedule =
      resolveDailySchedule({
        dateKey: validatedDate,

        timezone: validatedTimezone,

        templates,

        assignments,

        override,

        record,
      });

    /* -----------------------------------------------------
       Return the verified editing context
    ----------------------------------------------------- */

    return {
      userId: validatedUid,

      dateKey: validatedDate,

      timezone: validatedTimezone,

      revision: finalRevision,

      recordVersion: finalRecord.version,

      templates,

      assignments,

      override,

      record,

      currentSchedule,

      retrievedAt:
        new Date().toISOString(),
    };
  }

  /* -------------------------------------------------------
     The schedule continued changing during retrieval
  ------------------------------------------------------- */

  throw new ScheduleReconciliationError(
    "record-conflict",

    "Your schedule changed while the editing preview was being prepared. Please try again."
  );
}