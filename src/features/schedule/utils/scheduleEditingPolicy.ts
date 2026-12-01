import type {
  DateKey,
} from "@/types/common";

import type {
  DailyScheduleRecord,
  ScheduleEditScope,
} from "@/types/schedule";

import {
  scheduleDateKeySchema,
  scheduleEditScopeSchema,
} from "@/lib/validation/schedule";

import {
  getDateKey,
} from "@/lib/utils/datetime";

import {
  getDailyRecordLifecycle,
} from "./progressPreservation";

import {
  ScheduleReconciliationError,
} from "./reconciliationErrors";

/* =========================================================
   Editing policy types
========================================================= */

export type ScheduleDatePosition =
  | "past"
  | "today"
  | "future";

export type ScheduleEditingRestriction =
  | "historical-date"
  | "finalized-record"
  | "recorded-template-edit"
  | "date-mismatch"
  | "timezone-mismatch";

export interface ScheduleEditingPolicyInput {
  dateKey: DateKey;

  timezone: string;

  record?: DailyScheduleRecord | null;

  now?: Date;
}

export interface ScheduleScopeAvailability {
  scope: ScheduleEditScope;

  allowed: boolean;

  requiresReconciliation: boolean;

  restriction?: ScheduleEditingRestriction;

  reason?: string;
}

export interface ScheduleEditingPolicy {
  dateKey: DateKey;

  todayDateKey: DateKey;

  position: ScheduleDatePosition;

  lifecycle: ReturnType<
    typeof getDailyRecordLifecycle
  >;

  canEditStructure: boolean;

  canEditProgress: boolean;

  requiresReconciliation: boolean;

  scopes: Record<
    ScheduleEditScope,
    ScheduleScopeAvailability
  >;
}

/* =========================================================
   Determine the position of a schedule date
========================================================= */

export function getScheduleDatePosition(
  dateKey: DateKey,
  timezone: string,
  now = new Date()
): ScheduleDatePosition {
  const validatedDate =
    scheduleDateKeySchema.parse(dateKey);

  // Validate the timezone explicitly rather
  // than allowing an invalid timezone to fall
  // back to the browser's local timezone.

  new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
  });

  const todayDateKey =
    getDateKey(now, timezone);

  if (validatedDate < todayDateKey) {
    return "past";
  }

  if (validatedDate > todayDateKey) {
    return "future";
  }

  return "today";
}

/* =========================================================
   Create a restricted editing scope
========================================================= */

function createRestrictedScope(
  scope: ScheduleEditScope,
  restriction: ScheduleEditingRestriction,
  reason: string
): ScheduleScopeAvailability {
  return {
    scope,

    allowed: false,

    requiresReconciliation: false,

    restriction,

    reason,
  };
}

/* =========================================================
   Create an available editing scope
========================================================= */

function createAvailableScope(
  scope: ScheduleEditScope,
  requiresReconciliation = false
): ScheduleScopeAvailability {
  return {
    scope,

    allowed: true,

    requiresReconciliation,
  };
}

/* =========================================================
   Evaluate schedule editing policy
========================================================= */

export function getScheduleEditingPolicy(
  input: ScheduleEditingPolicyInput
): ScheduleEditingPolicy {
  const dateKey =
    scheduleDateKeySchema.parse(
      input.dateKey
    );

  const now = input.now ?? new Date();

  const position =
    getScheduleDatePosition(
      dateKey,
      input.timezone,
      now
    );

  const todayDateKey =
    getDateKey(now, input.timezone);

  const record = input.record ?? null;

  const lifecycle =
    getDailyRecordLifecycle(record);

  /* -------------------------------------------------------
     Validate record identity
  ------------------------------------------------------- */

  if (
    record &&
    record.dateKey !== dateKey
  ) {
    throw new ScheduleReconciliationError(
      "date-mismatch",

      "The daily record does not match the selected date."
    );
  }

  if (
    record &&
    record.timezone !== input.timezone
  ) {
    throw new ScheduleReconciliationError(
      "timezone-mismatch",

      "The daily record timezone does not match the editing timezone."
    );
  }

  /* -------------------------------------------------------
     Protect finalized records
  ------------------------------------------------------- */

  if (lifecycle === "finalized") {
    const reason =
      "This daily record has been finalized and cannot be modified.";

    return {
      dateKey,

      todayDateKey,

      position,

      lifecycle,

      canEditStructure: false,

      canEditProgress: false,

      requiresReconciliation: false,

      scopes: {
        "this-day": createRestrictedScope(
          "this-day",
          "finalized-record",
          reason
        ),

        "this-and-future":
          createRestrictedScope(
            "this-and-future",
            "finalized-record",
            reason
          ),

        template: createRestrictedScope(
          "template",
          "finalized-record",
          reason
        ),
      },
    };
  }

  /* -------------------------------------------------------
     Protect historical schedule structures
  ------------------------------------------------------- */

  if (position === "past") {
    const reason =
      "Historical schedule structures cannot be changed.";

    return {
      dateKey,

      todayDateKey,

      position,

      lifecycle,

      canEditStructure: false,

      canEditProgress: true,

      requiresReconciliation: false,

      scopes: {
        "this-day": createRestrictedScope(
          "this-day",
          "historical-date",
          reason
        ),

        "this-and-future":
          createRestrictedScope(
            "this-and-future",
            "historical-date",
            reason
          ),

        template: createRestrictedScope(
          "template",
          "historical-date",
          reason
        ),
      },
    };
  }

  /* -------------------------------------------------------
     Protect existing daily snapshots
  ------------------------------------------------------- */

  const requiresReconciliation =
    record !== null;

  return {
    dateKey,

    todayDateKey,

    position,

    lifecycle,

    canEditStructure: true,

    canEditProgress: true,

    requiresReconciliation,

    scopes: {
      "this-day": createAvailableScope(
        "this-day",
        requiresReconciliation
      ),

      "this-and-future":
        createAvailableScope(
          "this-and-future",
          requiresReconciliation
        ),

      template: requiresReconciliation
        ? createRestrictedScope(
            "template",

            "recorded-template-edit",

            "Editing the template directly will not update this recorded day. Use a date-specific editing scope instead."
          )
        : createAvailableScope(
            "template"
          ),
    },
  };
}

/* =========================================================
   Retrieve availability for one editing scope
========================================================= */

export function getScheduleScopeAvailability(
  input: ScheduleEditingPolicyInput,
  scope: ScheduleEditScope
): ScheduleScopeAvailability {
  const validatedScope =
    scheduleEditScopeSchema.parse(scope);

  const policy =
    getScheduleEditingPolicy(input);

  return policy.scopes[validatedScope];
}

/* =========================================================
   Enforce an editing scope
========================================================= */

export function assertScheduleScopeAllowed(
  input: ScheduleEditingPolicyInput,
  scope: ScheduleEditScope
): ScheduleScopeAvailability {
  const availability =
    getScheduleScopeAvailability(
      input,
      scope
    );

  if (availability.allowed) {
    return availability;
  }

  const message =
    availability.reason ??
    "The requested editing scope is unavailable.";

  switch (availability.restriction) {
    case "historical-date":
      throw new ScheduleReconciliationError(
        "historical-record",
        message
      );

    case "finalized-record":
      throw new ScheduleReconciliationError(
        "finalized-record",
        message
      );

    case "date-mismatch":
      throw new ScheduleReconciliationError(
        "date-mismatch",
        message
      );

    case "timezone-mismatch":
      throw new ScheduleReconciliationError(
        "timezone-mismatch",
        message
      );

    default:
      throw new ScheduleReconciliationError(
        "invalid-schedule",
        message
      );
  }
}

/* =========================================================
   Enforce reconciliation eligibility
========================================================= */

export function assertDailyReconciliationAllowed(
  input: ScheduleEditingPolicyInput,
  scope: ScheduleEditScope
): void {
  if (!input.record) {
    throw new ScheduleReconciliationError(
      "record-conflict",

      "The daily record must exist before it can be reconciled."
    );
  }

  assertScheduleScopeAllowed(
    input,
    scope
  );
}