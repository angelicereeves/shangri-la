import {
  dailyScheduleRecordSchema,
} from "@/lib/validation/schedule";

import {
  recurringActivityIdentitiesSchema,
} from "@/lib/validation/recurringScheduleEditing";

import {
  createOccurrenceId,
} from "./scheduleResolver";

import {
  ScheduleReconciliationError,
} from "./reconciliationErrors";

import type {
  DateKey,
} from "@/types/common";

import type {
  ScheduleTemplate,
  DailyScheduleRecord,
  DailyActivityRecord,
} from "@/types/schedule";

import type {
  RecurringActivityIdentity,
} from "@/types/recurringScheduleEditing";

/* =========================================================
   Construct recurring activity identity mappings

   Only activities present in both templates are eligible
   for identity migration.
========================================================= */

export function buildRecurringActivityIdentities(
  dateKey: DateKey,
  originalTemplate: ScheduleTemplate,
  revisedTemplate: ScheduleTemplate
): RecurringActivityIdentity[] {
  if (
    originalTemplate.userId !==
    revisedTemplate.userId
  ) {
    throw new ScheduleReconciliationError(
      "invalid-schedule",
      "The recurring templates must belong to the same user."
    );
  }

  const revisedActivityIds = new Set(
    revisedTemplate.activities.map(
      (activity) => activity.id
    )
  );

  const identities =
    originalTemplate.activities
      .filter((activity) =>
        revisedActivityIds.has(
          activity.id
        )
      )
      .map((activity) => ({
        activityId: activity.id,

        previousOccurrenceId:
          createOccurrenceId(
            dateKey,
            activity.id,
            originalTemplate.id
          ),

        nextOccurrenceId:
          createOccurrenceId(
            dateKey,
            activity.id,
            revisedTemplate.id
          ),
      }));

  return recurringActivityIdentitiesSchema.parse(
    identities
  );
}

/* =========================================================
   Migrate an individual daily activity identity

   Preserve all recorded activity information and progress.
========================================================= */

function migrateDailyActivityIdentity(
  record: DailyActivityRecord,
  identities: ReadonlyMap<
    string,
    RecurringActivityIdentity
  >,
  originalTemplate: ScheduleTemplate,
  revisedTemplate: ScheduleTemplate
): DailyActivityRecord {
  const identity = identities.get(
    record.activity.occurrenceId
  );

  if (!identity) {
    return structuredClone(record);
  }

  if (
    record.activity.sourceTemplateId !==
      originalTemplate.id ||

    record.activity.sourceActivityId !==
      identity.activityId ||

    record.activity.id !==
      identity.activityId ||

    record.progress.occurrenceId !==
      identity.previousOccurrenceId
  ) {
    throw new ScheduleReconciliationError(
      "invalid-schedule",
      "The recorded activity identity cannot be safely migrated."
    );
  }

  return {
    activity: {
      ...structuredClone(record.activity),

      occurrenceId:
        identity.nextOccurrenceId,

      sourceTemplateId:
        revisedTemplate.id,
    },

    progress: {
      ...structuredClone(record.progress),

      occurrenceId:
        identity.nextOccurrenceId,
    },
  };
}

/* =========================================================
   Migrate recurring activity identities in a daily record

   This operation is entirely in memory.

   Reconciliation must subsequently apply the actual
   schedule changes and persist the resulting record.
========================================================= */

export function migrateRecurringDailyRecord(
  record: DailyScheduleRecord,
  originalTemplate: ScheduleTemplate,
  revisedTemplate: ScheduleTemplate,
  identities: readonly RecurringActivityIdentity[]
): DailyScheduleRecord {
  if (record.finalizedAt) {
    throw new ScheduleReconciliationError(
      "finalized-record",
      "A finalized daily record cannot be migrated."
    );
  }

  if (
    record.userId !== originalTemplate.userId ||
    record.userId !== revisedTemplate.userId
  ) {
    throw new ScheduleReconciliationError(
      "invalid-schedule",
      "The daily record and recurring templates must belong to the same user."
    );
  }

  const validatedIdentities =
    recurringActivityIdentitiesSchema.parse(
      [...identities]
    );

  const expectedIdentities =
    buildRecurringActivityIdentities(
      record.dateKey,
      originalTemplate,
      revisedTemplate
    );

  const expectedIndex = new Map(
    expectedIdentities.map(
      (identity) => [
        identity.previousOccurrenceId,
        identity,
      ]
    )
  );

  if (
    validatedIdentities.length !==
    expectedIdentities.length
  ) {
    throw new ScheduleReconciliationError(
      "invalid-schedule",
      "The recurring activity identity mappings are incomplete."
    );
  }

  for (const identity of validatedIdentities) {
    const expected = expectedIndex.get(
      identity.previousOccurrenceId
    );

    if (
      !expected ||

      expected.activityId !==
        identity.activityId ||

      expected.nextOccurrenceId !==
        identity.nextOccurrenceId
    ) {
      throw new ScheduleReconciliationError(
        "invalid-schedule",
        "A recurring activity identity mapping is invalid."
      );
    }
  }

  const identityIndex = new Map(
    validatedIdentities.map(
      (identity) => [
        identity.previousOccurrenceId,
        identity,
      ]
    )
  );

  const activities =
    record.activities.map((activity) =>
      migrateDailyActivityIdentity(
        activity,
        identityIndex,
        originalTemplate,
        revisedTemplate
      )
    );

  const removedActivities =
    record.removedActivities?.map(
      (removed) => ({
        ...structuredClone(removed),

        record:
          migrateDailyActivityIdentity(
            removed.record,
            identityIndex,
            originalTemplate,
            revisedTemplate
          ),
      })
    );

  /* -------------------------------------------------------
     Protect active and removed occurrence identities
  ------------------------------------------------------- */

  const occurrenceIds = new Set<string>();

  const allActivities = [
    ...activities,

    ...(removedActivities ?? []).map(
      (removed) => removed.record
    ),
  ];

  for (const activity of allActivities) {
    const occurrenceId =
      activity.activity.occurrenceId;

    if (occurrenceIds.has(occurrenceId)) {
      throw new ScheduleReconciliationError(
        "duplicate-occurrence",
        "Recurring activity migration would create a duplicate occurrence."
      );
    }

    occurrenceIds.add(occurrenceId);
  }

  return dailyScheduleRecordSchema.parse({
    ...structuredClone(record),

    activities,

    removedActivities,
  });
}