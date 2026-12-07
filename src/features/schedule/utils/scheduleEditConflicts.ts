import {
  SCHEDULE_EDITING_LIMITS,
} from "@/config/scheduleEditing";

import {
  scheduleEditPreviewVersionSchema,
  scheduleEditPreviewLifetimeSchema,
  confirmedRemovalIdsSchema,
} from "@/lib/validation/scheduleEditing";

import type {
  EntityId,
} from "@/types/common";

import type {
  ScheduleEditConflict,
  ScheduleEditConflictCode,
  ScheduleEditPreviewVersion,
  DateSpecificScheduleEditPreview,
} from "@/types/scheduleEditing";

/* =========================================================
   Schedule editing conflict error
========================================================= */

export class ScheduleEditConflictError
  extends Error {
  readonly code: ScheduleEditConflictCode;

  readonly requiresNewPreview: boolean;

  constructor(
    conflict: ScheduleEditConflict
  ) {
    super(conflict.message);

    this.name =
      "ScheduleEditConflictError";

    this.code = conflict.code;

    this.requiresNewPreview =
      conflict.requiresNewPreview;
  }
}

/* =========================================================
   Identify schedule editing conflicts
========================================================= */

export function isScheduleEditConflictError(
  error: unknown
): error is ScheduleEditConflictError {
  return (
    error instanceof
    ScheduleEditConflictError
  );
}

// A competing commit can be rejected by rules before Firestore retries the
// transaction. Recheck the preview once to distinguish a conflict from a
// genuine permissions failure.
export async function rethrowScheduleEditCommitError(
  error: unknown,
  recheckPreview: () => Promise<unknown>
): Promise<never> {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error.code === "permission-denied" || error.code === "firestore/permission-denied")
  ) {
    try {
      await recheckPreview();
    } catch (recheckError) {
      if (isScheduleEditConflictError(recheckError)) {
        throw recheckError;
      }
    }
  }

  throw error;
}

/* =========================================================
   Create a conflict
========================================================= */

export function createScheduleEditConflict(
  code: ScheduleEditConflictCode,
  message: string,
  requiresNewPreview = true
): ScheduleEditConflict {
  return {
    code,

    message,

    requiresNewPreview,
  };
}

/* =========================================================
   Throw a schedule editing conflict
========================================================= */

export function throwScheduleEditConflict(
  code: ScheduleEditConflictCode,
  message: string,
  requiresNewPreview = true
): never {
  throw new ScheduleEditConflictError(
    createScheduleEditConflict(
      code,
      message,
      requiresNewPreview
    )
  );
}

/* =========================================================
   Detect version conflicts
========================================================= */

export function getScheduleEditVersionConflict(
  expected: ScheduleEditPreviewVersion,
  current: ScheduleEditPreviewVersion
): ScheduleEditConflict | null {
  const validatedExpected =
    scheduleEditPreviewVersionSchema.parse(
      expected
    );

  const validatedCurrent =
    scheduleEditPreviewVersionSchema.parse(
      current
    );

  /* -------------------------------------------------------
     Structural revision conflict
  ------------------------------------------------------- */

  if (
    validatedExpected.schedule.exists !==
      validatedCurrent.schedule.exists ||

    validatedExpected.schedule.revision !==
      validatedCurrent.schedule.revision
  ) {
    return createScheduleEditConflict(
      "schedule-revision-changed",

      "Your schedule has changed since this preview was created. Review the updated schedule before continuing."
    );
  }

  const expectedRecord =
    validatedExpected.record;

  const currentRecord =
    validatedCurrent.record;

  /* -------------------------------------------------------
     A daily record was created
  ------------------------------------------------------- */

  if (
    !expectedRecord.exists &&
    currentRecord.exists
  ) {
    return createScheduleEditConflict(
      "daily-record-created",

      "A daily record was created after this preview was generated. Review the updated schedule before continuing."
    );
  }

  /* -------------------------------------------------------
     A daily record disappeared
  ------------------------------------------------------- */

  if (
    expectedRecord.exists &&
    !currentRecord.exists
  ) {
    return createScheduleEditConflict(
      "daily-record-missing",

      "The daily record associated with this preview is no longer available."
    );
  }

  /* -------------------------------------------------------
     An existing daily record changed
  ------------------------------------------------------- */

  if (
    expectedRecord.exists &&
    currentRecord.exists
  ) {
    const timestampsMatch =
      expectedRecord.updatedAtSeconds ===
        currentRecord.updatedAtSeconds &&

      expectedRecord.updatedAtNanoseconds ===
        currentRecord.updatedAtNanoseconds;

    const revisionsMatch =
      expectedRecord.reconciliationRevision ===
        currentRecord.reconciliationRevision;

    if (
      !timestampsMatch ||
      !revisionsMatch
    ) {
      return createScheduleEditConflict(
        "daily-record-changed",

        "Activity progress or daily record information has changed. Generate a new preview to protect your recorded progress."
      );
    }
  }

  return null;
}

/* =========================================================
   Assert that editing versions still match
========================================================= */

export function assertScheduleEditVersionsMatch(
  expected: ScheduleEditPreviewVersion,
  current: ScheduleEditPreviewVersion
): void {
  const conflict =
    getScheduleEditVersionConflict(
      expected,
      current
    );

  if (conflict) {
    throw new ScheduleEditConflictError(
      conflict
    );
  }
}

/* =========================================================
   Validate preview expiration
========================================================= */

export function assertScheduleEditPreviewFresh(
  preview: Pick<
    DateSpecificScheduleEditPreview,
    "generatedAt" | "expiresAt"
  >,
  now = new Date()
): void {
  const lifetime =
    scheduleEditPreviewLifetimeSchema.parse({
      generatedAt: preview.generatedAt,

      expiresAt: preview.expiresAt,
    });

  const currentTime =
    now.getTime();

  const generatedAt =
    Date.parse(
      lifetime.generatedAt
    );

  const expiresAt =
    Date.parse(
      lifetime.expiresAt
    );

  if (!Number.isFinite(currentTime)) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The preview verification time is invalid."
    );
  }

  if (currentTime >= expiresAt) {
    throwScheduleEditConflict(
      "preview-expired",

      "This editing preview has expired. Generate a new preview before continuing."
    );
  }

  if (
    generatedAt > currentTime ||
    currentTime - generatedAt >
      SCHEDULE_EDITING_LIMITS
        .previewLifetimeMs
  ) {
    throwScheduleEditConflict(
      "preview-expired",

      "The editing preview is no longer valid."
    );
  }
}

/* =========================================================
   Determine missing removal confirmations
========================================================= */

export function getMissingRemovalConfirmations(
  requiredIds: readonly EntityId[],
  confirmedIds: readonly EntityId[]
): EntityId[] {
  const required =
    confirmedRemovalIdsSchema.parse(
      [...requiredIds]
    );

  const confirmed =
    confirmedRemovalIdsSchema.parse(
      [...confirmedIds]
    );

  const confirmedSet =
    new Set(confirmed);

  return required.filter(
    (id) => !confirmedSet.has(id)
  );
}

/* =========================================================
   Assert exact removal confirmations

   Confirmations must belong to the current preview.
========================================================= */

export function assertScheduleEditConfirmations(
  requiredIds: readonly EntityId[],
  confirmedIds: readonly EntityId[]
): void {
  const required =
    confirmedRemovalIdsSchema.parse(
      [...requiredIds]
    );

  const confirmed =
    confirmedRemovalIdsSchema.parse(
      [...confirmedIds]
    );

  const requiredSet =
    new Set(required);

  const unexpectedConfirmations =
    confirmed.filter(
      (id) => !requiredSet.has(id)
    );

  if (
    unexpectedConfirmations.length > 0
  ) {
    throwScheduleEditConflict(
      "preview-mismatch",

      "The supplied confirmations do not belong to this editing preview."
    );
  }

  const missing =
    getMissingRemovalConfirmations(
      required,
      confirmed
    );

  if (missing.length > 0) {
    throwScheduleEditConflict(
      "confirmation-required",

      "Confirm the removal of all affected in-progress activities before continuing.",

      false
    );
  }
}