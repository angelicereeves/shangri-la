import {
  getDocsFromServer,
  query,
  where,
  limit,
} from "firebase/firestore";

import {
  scheduleAssignmentsCollection,
  scheduleOverridesCollection,
} from "@/lib/firebase/scheduleReferences";

import {
  scheduleEntityIdSchema,
  resolvedDailyScheduleSchema,
} from "@/lib/validation/schedule";

import {
  getScheduleRevisionSnapshot,
  areScheduleRevisionsEqual,
} from "@/services/scheduleRevisionService";

import {
  getScheduleEditingContext,
} from "@/services/scheduleEditingContextService";

import {
  areScheduleEditValuesEqual,
} from "@/features/schedule/utils/scheduleEditFingerprint";

import {
  resolveDailySchedule,
} from "@/features/schedule/utils/scheduleResolver";

import {
  ScheduleReconciliationError,
} from "@/features/schedule/utils/reconciliationErrors";

import type {
  UserId,
  EntityId,
} from "@/types/common";

import type {
  ResolvedDailySchedule,
} from "@/types/schedule";

import type {
  ScheduleRevisionSnapshot,
} from "@/types/scheduleRevision";

/* =========================================================
   Template dependencies
========================================================= */

export interface ScheduleTemplateDependencies {
  templateId: EntityId;

  assignmentIds: EntityId[];

  overrideIds: EntityId[];

  hasDependencies: boolean;

  revision: ScheduleRevisionSnapshot;
}

/* =========================================================
   Verified daily schedule initialization
========================================================= */

export interface VerifiedDailyScheduleInitialization {
  schedule: ResolvedDailySchedule;

  revision: ScheduleRevisionSnapshot;
}

/* =========================================================
   Retrieve template dependencies

   Read the structural revision before and after querying
   dependencies to detect concurrent structural changes.
========================================================= */

export async function getScheduleTemplateDependencies(
  uid: UserId,
  templateId: EntityId
): Promise<ScheduleTemplateDependencies> {
  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  const validatedTemplateId =
    scheduleEntityIdSchema.parse(templateId);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const initialRevision =
      await getScheduleRevisionSnapshot(
        validatedUid
      );

    const [
      assignmentSnapshot,
      overrideSnapshot,
    ] = await Promise.all([
      getDocsFromServer(
        query(
          scheduleAssignmentsCollection(
            validatedUid
          ),

          where(
            "templateId",
            "==",
            validatedTemplateId
          ),

          limit(201)
        )
      ),

      getDocsFromServer(
        query(
          scheduleOverridesCollection(
            validatedUid
          ),

          where(
            "replacementTemplateId",
            "==",
            validatedTemplateId
          ),

          limit(101)
        )
      ),
    ]);

    const finalRevision =
      await getScheduleRevisionSnapshot(
        validatedUid
      );

    if (
      !areScheduleRevisionsEqual(
        initialRevision,
        finalRevision
      )
    ) {
      continue;
    }

    if (
      assignmentSnapshot.metadata.hasPendingWrites ||
      overrideSnapshot.metadata.hasPendingWrites
    ) {
      throw new ScheduleReconciliationError(
        "record-conflict",
        "Schedule changes are still being saved. Please try again."
      );
    }

    if (
      assignmentSnapshot.size > 200 ||
      overrideSnapshot.size > 100
    ) {
      throw new Error(
        "There are too many template dependencies to verify safely."
      );
    }

    const assignmentIds =
      assignmentSnapshot.docs
        .filter(
          (document) =>
            document.data().enabled === true
        )
        .map(
          (document) => document.id
        );

    const overrideIds =
      overrideSnapshot.docs.map(
        (document) => document.id
      );

    return {
      templateId: validatedTemplateId,

      assignmentIds,

      overrideIds,

      hasDependencies:
        assignmentIds.length > 0 ||
        overrideIds.length > 0,

      revision: finalRevision,
    };
  }

  throw new ScheduleReconciliationError(
    "record-conflict",
    "The schedule changed while checking template dependencies. Please try again."
  );
}

/* =========================================================
   Prevent unsafe template archiving
========================================================= */

export function assertTemplateCanBeArchived(
  dependencies: ScheduleTemplateDependencies
): void {
  if (!dependencies.hasDependencies) {
    return;
  }

  const assignments =
    dependencies.assignmentIds.length;

  const overrides =
    dependencies.overrideIds.length;

  throw new Error(
    "This template cannot be archived because it is used by " +
      `${assignments} enabled assignment(s) and ` +
      `${overrides} date-specific override(s). ` +
      "Remove or disable these dependencies first."
  );
}

/* =========================================================
   Normalize schedule timestamps for structural comparison
========================================================= */

function normalizeScheduleStructure(
  schedule: ResolvedDailySchedule
): unknown {
  return {
    ...schedule,

    activities:
      schedule.activities.map(
        (activity) => ({
          ...activity,

          createdAt: undefined,

          updatedAt: undefined,
        })
      ),
  };
}

/* =========================================================
   Compare resolved schedule structures
========================================================= */

export function areResolvedScheduleStructuresEqual(
  first: ResolvedDailySchedule,
  second: ResolvedDailySchedule
): boolean {
  return areScheduleEditValuesEqual(
    normalizeScheduleStructure(first),

    normalizeScheduleStructure(second)
  );
}

/* =========================================================
   Verify a daily schedule before initialization

   Never initialize a record from an outdated cached
   schedule.
========================================================= */

export async function verifyDailyScheduleInitialization(
  uid: UserId,
  schedule: ResolvedDailySchedule
): Promise<VerifiedDailyScheduleInitialization> {
  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  const validatedSchedule =
    resolvedDailyScheduleSchema.parse(
      schedule
    );

  const context =
    await getScheduleEditingContext(
      validatedUid,

      validatedSchedule.dateKey,

      validatedSchedule.timezone
    );

  const currentSchedule =
    context.record
      ? context.currentSchedule
      : resolveDailySchedule({
          dateKey:
            validatedSchedule.dateKey,

          timezone:
            validatedSchedule.timezone,

          templates:
            context.templates,

          assignments:
            context.assignments,

          override:
            context.override,

          record: null,
        });

  if (
    !areResolvedScheduleStructuresEqual(
      validatedSchedule,

      currentSchedule
    )
  ) {
    throw new ScheduleReconciliationError(
      "record-conflict",
      "This schedule has changed. Refresh the selected day before saving your progress."
    );
  }

  return {
    schedule: currentSchedule,

    revision: context.revision,
  };
}

/* =========================================================
   Verify structural revision before persistence
========================================================= */

export function assertScheduleSafeguardRevision(
  expected: ScheduleRevisionSnapshot,
  current: ScheduleRevisionSnapshot
): void {
  if (
    !areScheduleRevisionsEqual(
      expected,

      current
    )
  ) {
    throw new ScheduleReconciliationError(
      "record-conflict",
      "The schedule changed before the operation could be saved. Please refresh and try again."
    );
  }
}