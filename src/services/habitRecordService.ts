import {
  getDocFromServer,
  getDocsFromServer,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  type DocumentData,
  type QueryDocumentSnapshot,
  type QueryConstraint,
} from "firebase/firestore";

import {
  habitRecordsCollection,
  habitRecordDocument,
  habitRecordForDateDocument,
} from "@/lib/firebase/habitReferences";

import {
  deserializeHabitRecord,
} from "@/lib/firebase/habitSerialization";

import {
  habitEntityIdSchema,
  habitDateKeySchema,
  habitDateRangeSchema,
  habitPageSizeSchema,
} from "@/lib/validation/habits";

import {
  HabitRecordIntegrityError,
  HabitRecordConflictError,
} from "@/features/habits/utils/records";

import { HABIT_LIMITS } from "@/config/habits";

import {
  throwIfRequestCancelled,
  type RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

import type {
  DateKey,
  EntityId,
  UserId,
} from "@/types/common";

import type {
  HabitRecord,
} from "@/types/habits";

/* =========================================================
   Pagination contracts
========================================================= */

export type HabitRecordPageCursor =
  QueryDocumentSnapshot<DocumentData>;

export interface HabitRecordsPage {
  records: HabitRecord[];

  cursor: HabitRecordPageCursor | null;

  hasMore: boolean;
}

/* =========================================================
   Record filtering contracts
========================================================= */

export interface HabitRecordFilters {
  habitId?: EntityId;

  startDate?: DateKey;

  endDate?: DateKey;
}

export interface GetHabitRecordsPageOptions
  extends HabitRecordFilters,
    RequestCancellationOptions {
  pageSize?: number;

  cursor?: HabitRecordPageCursor | null;
}

export interface HabitRecordDateRange {
  startDate: DateKey;

  endDate: DateKey;
}

/* =========================================================
   Validate record filters
========================================================= */

export function validateHabitRecordFilters(
  filters: HabitRecordFilters
): HabitRecordFilters {
  const habitId =
    filters.habitId === undefined
      ? undefined
      : habitEntityIdSchema.parse(
          filters.habitId
        );

  const startDate =
    filters.startDate === undefined
      ? undefined
      : habitDateKeySchema.parse(
          filters.startDate
        );

  const endDate =
    filters.endDate === undefined
      ? undefined
      : habitDateKeySchema.parse(
          filters.endDate
        );

  if (
    startDate !== undefined &&
    endDate !== undefined
  ) {
    habitDateRangeSchema.parse({
      startDate,
      endDate,
    });
  }

  return {
    habitId,
    startDate,
    endDate,
  };
}

/* =========================================================
   Verify record matches requested filters

   Historical records remain retrievable regardless
   of the habit's current lifecycle status.
========================================================= */

export function assertHabitRecordMatchesFilters(
  record: HabitRecord,
  filters: HabitRecordFilters
): void {
  if (
    filters.habitId !== undefined &&
    record.habitId !== filters.habitId
  ) {
    throw new HabitRecordIntegrityError(
      "The retrieved record belongs to another habit."
    );
  }

  if (
    filters.startDate !== undefined &&
    record.dateKey < filters.startDate
  ) {
    throw new HabitRecordIntegrityError(
      "The retrieved record precedes the requested date range."
    );
  }

  if (
    filters.endDate !== undefined &&
    record.dateKey > filters.endDate
  ) {
    throw new HabitRecordIntegrityError(
      "The retrieved record exceeds the requested date range."
    );
  }
}

/* =========================================================
   Retrieve individual habit record
========================================================= */

export async function getHabitRecord(
  uid: UserId,
  recordId: EntityId
): Promise<HabitRecord | null> {
  const validatedUid =
    habitEntityIdSchema.parse(uid);

  const validatedRecordId =
    habitEntityIdSchema.parse(recordId);

  const reference = habitRecordDocument(
    validatedUid,
    validatedRecordId
  );

  const snapshot =
    await getDocFromServer(reference);

  if (!snapshot.exists()) {
    return null;
  }

  const record = deserializeHabitRecord(
    snapshot,
    validatedUid
  );

  if (record.id !== validatedRecordId) {
    throw new HabitRecordIntegrityError(
      "The retrieved habit record identifier is invalid."
    );
  }

  return record;
}

/* =========================================================
   Retrieve record for a habit and calendar date

   Deterministic identifiers guarantee that only one
   record can exist for each habit and calendar date.
========================================================= */

export async function getHabitRecordForDate(
  uid: UserId,
  habitId: EntityId,
  dateKey: DateKey
): Promise<HabitRecord | null> {
  const validatedUid =
    habitEntityIdSchema.parse(uid);

  const validatedHabitId =
    habitEntityIdSchema.parse(habitId);

  const validatedDate =
    habitDateKeySchema.parse(dateKey);

  const reference =
    habitRecordForDateDocument(
      validatedUid,
      validatedHabitId,
      validatedDate
    );

  const snapshot =
    await getDocFromServer(reference);

  if (!snapshot.exists()) {
    return null;
  }

  const record = deserializeHabitRecord(
    snapshot,
    validatedUid
  );

  assertHabitRecordMatchesFilters(
    record,
    {
      habitId: validatedHabitId,
      startDate: validatedDate,
      endDate: validatedDate,
    }
  );

  return record;
}

/* =========================================================
   Retrieve a bounded page of habit records

   Records are ordered by calendar date and original
   creation time rather than modification time.

   Ordinary record edits therefore do not change
   their position within pagination.
========================================================= */

export async function getHabitRecordsPage(
  uid: UserId,
  options: GetHabitRecordsPageOptions = {}
): Promise<HabitRecordsPage> {
  throwIfRequestCancelled(options.signal);

  const validatedUid =
    habitEntityIdSchema.parse(uid);

  const validatedPageSize =
    habitPageSizeSchema.parse(
      options.pageSize ??
        HABIT_LIMITS.PAGE_SIZE
    );

  const filters = validateHabitRecordFilters({
    habitId: options.habitId,

    startDate: options.startDate,

    endDate: options.endDate,
  });

  const reference =
    habitRecordsCollection(validatedUid);

  const constraints: QueryConstraint[] = [];

  /* -------------------------------------------------------
     Habit filter
  ------------------------------------------------------- */

  if (filters.habitId !== undefined) {
    constraints.push(
      where(
        "habitId",
        "==",
        filters.habitId
      )
    );
  }

  /* -------------------------------------------------------
     Date range filters

     Use equality for single-day queries and inclusive
     boundaries for date range queries.
  ------------------------------------------------------- */

  if (
    filters.startDate !== undefined &&
    filters.startDate === filters.endDate
  ) {
    constraints.push(
      where(
        "dateKey",
        "==",
        filters.startDate
      )
    );
  } else {
    if (filters.startDate !== undefined) {
      constraints.push(
        where(
          "dateKey",
          ">=",
          filters.startDate
        )
      );
    }

    if (filters.endDate !== undefined) {
      constraints.push(
        where(
          "dateKey",
          "<=",
          filters.endDate
        )
      );
    }
  }

  /* -------------------------------------------------------
     Stable ordering
  ------------------------------------------------------- */

  constraints.push(
    orderBy("dateKey", "desc"),

    orderBy("createdAt", "desc")
  );

  /* -------------------------------------------------------
     Pagination cursor validation
  ------------------------------------------------------- */

  const cursor = options.cursor ?? null;

  if (cursor !== null) {
    if (
      cursor.ref.parent.path !==
      reference.path
    ) {
      throw new HabitRecordIntegrityError(
        "The habit record pagination cursor is invalid."
      );
    }

    const cursorRecord =
      deserializeHabitRecord(
        cursor,
        validatedUid
      );

    assertHabitRecordMatchesFilters(
      cursorRecord,
      filters
    );

    constraints.push(
      startAfter(cursor)
    );
  }

  /* -------------------------------------------------------
     Bounded query

     Retrieve one additional document to determine
     whether another page exists.
  ------------------------------------------------------- */

  constraints.push(
    limit(validatedPageSize + 1)
  );

  const recordsQuery = query(
    reference,
    ...constraints
  );

  throwIfRequestCancelled(options.signal);

  const snapshot =
    await getDocsFromServer(
      recordsQuery
    );

  throwIfRequestCancelled(options.signal);

  const hasMore =
    snapshot.docs.length >
    validatedPageSize;

  const documents = snapshot.docs.slice(
    0,
    validatedPageSize
  );

  /* -------------------------------------------------------
     Validate retrieved documents
  ------------------------------------------------------- */

  const recordIds = new Set<EntityId>();

  const records = documents.map(
    (document) => {
      const record =
        deserializeHabitRecord(
          document,
          validatedUid
        );

      assertHabitRecordMatchesFilters(
        record,
        filters
      );

      if (recordIds.has(record.id)) {
        throw new HabitRecordIntegrityError(
          "Duplicate habit records were retrieved."
        );
      }

      recordIds.add(record.id);

      return record;
    }
  );

  throwIfRequestCancelled(options.signal);

  return {
    records,

    cursor:
      documents.length > 0
        ? documents[documents.length - 1]
        : null,

    hasMore,
  };
}

/* =========================================================
   Retrieve paginated records for an individual habit
========================================================= */

export async function getHabitRecordsForHabitPage(
  uid: UserId,
  habitId: EntityId,
  pageSize: number = HABIT_LIMITS.PAGE_SIZE,
  cursor: HabitRecordPageCursor | null = null,
  options: RequestCancellationOptions = {}
): Promise<HabitRecordsPage> {
  throwIfRequestCancelled(options.signal);

  const validatedHabitId =
    habitEntityIdSchema.parse(habitId);

  return getHabitRecordsPage(
    uid,
    {
      habitId: validatedHabitId,

      pageSize,

      cursor,

      signal: options.signal,
    }
  );
}

/* =========================================================
   Retrieve all matching records through bounded queries

   This function does not issue an unbounded Firestore
   query, even when the requested history is large.
========================================================= */

export async function listHabitRecords(
  uid: UserId,
  filters: HabitRecordFilters = {},
  options: RequestCancellationOptions = {}
): Promise<HabitRecord[]> {
  throwIfRequestCancelled(options.signal);

  const validatedUid =
    habitEntityIdSchema.parse(uid);

  const validatedFilters =
    validateHabitRecordFilters(filters);

  const records: HabitRecord[] = [];

  const recordIds = new Set<EntityId>();

  let cursor: HabitRecordPageCursor | null =
    null;

  let hasMore = true;

  while (hasMore) {
    throwIfRequestCancelled(options.signal);

    const page = await getHabitRecordsPage(
      validatedUid,
      {
        ...validatedFilters,

        pageSize:
          HABIT_LIMITS.MAX_PAGE_SIZE,

        cursor,

        signal: options.signal,
      }
    );

    throwIfRequestCancelled(options.signal);

    for (const record of page.records) {
      if (recordIds.has(record.id)) {
        throw new HabitRecordConflictError(
          "Habit records changed while they were " +
            "being retrieved. Please try again."
        );
      }

      recordIds.add(record.id);

      records.push(record);
    }

    if (
      page.hasMore &&
      (
        page.cursor === null ||
        page.cursor.id === cursor?.id
      )
    ) {
      throw new HabitRecordIntegrityError(
        "Habit record pagination failed to advance."
      );
    }

    cursor = page.cursor;

    hasMore = page.hasMore;
  }

  throwIfRequestCancelled(options.signal);

  return records;
}

/* =========================================================
   Retrieve complete record history for one habit
========================================================= */

export async function listHabitRecordsForHabit(
  uid: UserId,
  habitId: EntityId,
  options: RequestCancellationOptions = {}
): Promise<HabitRecord[]> {
  throwIfRequestCancelled(options.signal);

  const validatedHabitId =
    habitEntityIdSchema.parse(habitId);

  return listHabitRecords(
    uid,
    {
      habitId: validatedHabitId,
    },
    options
  );
}

/* =========================================================
   Retrieve records for one habit within a date range

   Both boundaries are inclusive.
========================================================= */

export async function listHabitRecordsForHabitDateRange(
  uid: UserId,
  habitId: EntityId,
  startDate: DateKey,
  endDate: DateKey,
  options: RequestCancellationOptions = {}
): Promise<HabitRecord[]> {
  throwIfRequestCancelled(options.signal);

  const validatedHabitId =
    habitEntityIdSchema.parse(habitId);

  const range = habitDateRangeSchema.parse({
    startDate,

    endDate,
  });

  return listHabitRecords(
    uid,
    {
      habitId: validatedHabitId,

      startDate: range.startDate,

      endDate: range.endDate,
    },
    options
  );
}

/* =========================================================
   Retrieve records across all habits for a date range
========================================================= */

export async function listHabitRecordsForDateRange(
  uid: UserId,
  startDate: DateKey,
  endDate: DateKey,
  options: RequestCancellationOptions = {}
): Promise<HabitRecord[]> {
  throwIfRequestCancelled(options.signal);

  const range = habitDateRangeSchema.parse({
    startDate,

    endDate,
  });

  return listHabitRecords(
    uid,
    {
      startDate: range.startDate,

      endDate: range.endDate,
    },
    options
  );
}

/* =========================================================
   Retrieve all habit records for one calendar date

   Intended for the daily habit overview and dashboard.
========================================================= */

export async function listHabitRecordsForDate(
  uid: UserId,
  dateKey: DateKey,
  options: RequestCancellationOptions = {}
): Promise<HabitRecord[]> {
  throwIfRequestCancelled(options.signal);

  const validatedDate =
    habitDateKeySchema.parse(dateKey);

  return listHabitRecordsForDateRange(
    uid,

    validatedDate,

    validatedDate,

    options
  );
}