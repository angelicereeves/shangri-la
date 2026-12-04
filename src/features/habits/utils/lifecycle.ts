import {
  habitSchema,
  habitDateKeySchema,
  habitEntityIdSchema,
  habitExpectedVersionSchema,
  habitStatusSchema,
} from "@/lib/validation/habits";

import {
  extractHabitConfiguration,
  getHabitConfigurationChanges,
  getLatestHabitRevision,
  getNextHabitRevisionNumber,
  getHabitStructuralRevisionDate,
  createHabitRevisionSnapshot,
  validateHabitRevisionHistory,
  type HabitConfigurationChanges,
} from "./revisions";

import {
  HabitUpdateConflictError,
  HabitPendingRevisionError,
  getPendingHabitRevision,
} from "./updates";

import type {
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  Habit,
  HabitRevision,
  HabitStatus,
} from "@/types/habits";

/* =========================================================
   Lifecycle actions
========================================================= */

export const HABIT_LIFECYCLE_ACTIONS = [
  "pause",
  "resume",
  "archive",
  "restore",
] as const;

export type HabitLifecycleAction =
  (typeof HABIT_LIFECYCLE_ACTIONS)[number];

/* =========================================================
   Supported lifecycle transitions
========================================================= */

const HABIT_LIFECYCLE_TRANSITIONS: Readonly<
  Record<
    HabitStatus,
    Readonly<
      Partial<
        Record<HabitLifecycleAction, HabitStatus>
      >
    >
  >
> = {
  active: {
    pause: "paused",
    archive: "archived",
  },

  paused: {
    resume: "active",
    archive: "archived",
  },

  archived: {
    restore: "active",
  },
};

/* =========================================================
   Lifecycle errors
========================================================= */

export class HabitInvalidLifecycleActionError extends Error {
  constructor(action: unknown) {
    super(
      `Unsupported habit lifecycle action: ${String(action)}.`
    );

    this.name =
      "HabitInvalidLifecycleActionError";
  }
}

export class HabitInvalidLifecycleTransitionError extends Error {
  readonly status: HabitStatus;

  readonly action: HabitLifecycleAction;

  constructor(
    status: HabitStatus,
    action: HabitLifecycleAction
  ) {
    super(
      `Cannot ${action} a habit with status "${status}".`
    );

    this.name =
      "HabitInvalidLifecycleTransitionError";

    this.status = status;

    this.action = action;
  }
}

export class HabitLifecycleIntegrityError extends Error {
  constructor(message: string) {
    super(message);

    this.name =
      "HabitLifecycleIntegrityError";
  }
}

/* =========================================================
   Lifecycle planning contracts
========================================================= */

export interface PlanHabitLifecycleTransitionInput {
  habit: Habit;

  revisions: readonly HabitRevision[];

  action: HabitLifecycleAction;

  expectedVersion: number;

  revisionId: EntityId;

  today: DateKey;

  timestamp: string;
}

export interface HabitLifecycleTransitionPlan {
  changed: true;

  action: HabitLifecycleAction;

  previousStatus: HabitStatus;

  nextStatus: HabitStatus;

  habit: Habit;

  revision: HabitRevision;

  effectiveFrom: DateKey;

  changes: HabitConfigurationChanges;
}

/* =========================================================
   Validate lifecycle action
========================================================= */

export function isHabitLifecycleAction(
  action: unknown
): action is HabitLifecycleAction {
  return (
    typeof action === "string" &&
    HABIT_LIFECYCLE_ACTIONS.some(
      (supportedAction) =>
        supportedAction === action
    )
  );
}

export function validateHabitLifecycleAction(
  action: unknown
): HabitLifecycleAction {
  if (!isHabitLifecycleAction(action)) {
    throw new HabitInvalidLifecycleActionError(
      action
    );
  }

  return action;
}

/* =========================================================
   Resolve available lifecycle actions
========================================================= */

export function getAvailableHabitLifecycleActions(
  status: HabitStatus
): HabitLifecycleAction[] {
  const validatedStatus =
    habitStatusSchema.parse(status);

  const transitions =
    HABIT_LIFECYCLE_TRANSITIONS[
      validatedStatus
    ];

  return HABIT_LIFECYCLE_ACTIONS.filter(
    (action) =>
      transitions[action] !== undefined
  );
}

/* =========================================================
   Check lifecycle transition
========================================================= */

export function canApplyHabitLifecycleAction(
  status: HabitStatus,
  action: HabitLifecycleAction
): boolean {
  const validatedStatus =
    habitStatusSchema.parse(status);

  const validatedAction =
    validateHabitLifecycleAction(action);

  return (
    HABIT_LIFECYCLE_TRANSITIONS[
      validatedStatus
    ][validatedAction] !== undefined
  );
}

/* =========================================================
   Resolve next lifecycle status
========================================================= */

export function getNextHabitLifecycleStatus(
  status: HabitStatus,
  action: HabitLifecycleAction
): HabitStatus {
  const validatedStatus =
    habitStatusSchema.parse(status);

  const validatedAction =
    validateHabitLifecycleAction(action);

  const nextStatus =
    HABIT_LIFECYCLE_TRANSITIONS[
      validatedStatus
    ][validatedAction];

  if (nextStatus === undefined) {
    throw new HabitInvalidLifecycleTransitionError(
      validatedStatus,
      validatedAction
    );
  }

  return nextStatus;
}

/* =========================================================
   Validate complete lifecycle revision history
========================================================= */

function requireLatestLifecycleRevision(
  habit: Habit,
  revisions: readonly HabitRevision[]
): HabitRevision {
  const validatedRevisions =
    validateHabitRevisionHistory(
      habit,
      revisions
    );

  if (validatedRevisions.length === 0) {
    throw new HabitLifecycleIntegrityError(
      "The habit has no revision history."
    );
  }

  const numberedRevisions = [
    ...validatedRevisions,
  ].sort(
    (first, second) =>
      first.revisionNumber -
      second.revisionNumber
  );

  const initialRevision =
    numberedRevisions[0];

  if (
    initialRevision.revisionNumber !== 1 ||
    initialRevision.effectiveFrom !==
      habit.startDate
  ) {
    throw new HabitLifecycleIntegrityError(
      "The initial habit revision is invalid."
    );
  }

  for (
    let index = 0;
    index < numberedRevisions.length;
    index += 1
  ) {
    const revision =
      numberedRevisions[index];

    if (
      revision.revisionNumber !==
      index + 1
    ) {
      throw new HabitLifecycleIntegrityError(
        "The habit revision history contains missing revisions."
      );
    }

    if (
      revision.effectiveFrom <
      habit.startDate
    ) {
      throw new HabitLifecycleIntegrityError(
        "A habit revision cannot become effective before the original start date."
      );
    }

    if (index > 0) {
      const previousRevision =
        numberedRevisions[index - 1];

      if (
        revision.effectiveFrom <
        previousRevision.effectiveFrom
      ) {
        throw new HabitLifecycleIntegrityError(
          "Habit revision effective dates are out of order."
        );
      }
    }
  }

  const latestRevision =
    getLatestHabitRevision(
      validatedRevisions
    );

  if (latestRevision === null) {
    throw new HabitLifecycleIntegrityError(
      "The latest habit revision could not be resolved."
    );
  }

  if (
    latestRevision.id !==
    habit.currentRevisionId
  ) {
    throw new HabitLifecycleIntegrityError(
      "The habit does not reference its latest revision."
    );
  }

  const changes =
    getHabitConfigurationChanges(
      habit,
      latestRevision,
      habit.status,
      latestRevision.status
    );

  if (changes.any) {
    throw new HabitLifecycleIntegrityError(
      "The habit configuration or status does not match its latest revision."
    );
  }

  return latestRevision;
}

/* =========================================================
   Resolve lifecycle effective date
========================================================= */

export function getHabitLifecycleEffectiveDate(
  habit: Habit,
  today: DateKey
): DateKey {
  const validatedHabit =
    habitSchema.parse(habit);

  const validatedToday =
    habitDateKeySchema.parse(today);

  const effectiveFrom =
    getHabitStructuralRevisionDate(
      validatedHabit,
      validatedToday
    );

  return habitDateKeySchema.parse(
    effectiveFrom
  );
}

/* =========================================================
   Plan lifecycle transition
========================================================= */

export function planHabitLifecycleTransition(
  input: PlanHabitLifecycleTransitionInput
): HabitLifecycleTransitionPlan {
  const habit =
    habitSchema.parse(input.habit);

  const action =
    validateHabitLifecycleAction(
      input.action
    );

  const today =
    habitDateKeySchema.parse(
      input.today
    );

  const expectedVersion =
    habitExpectedVersionSchema.parse(
      input.expectedVersion
    );

  const revisionId =
    habitEntityIdSchema.parse(
      input.revisionId
    );

  /* -------------------------------------------------------
     Reject stale habit versions
  ------------------------------------------------------- */

  if (
    habit.version !== expectedVersion
  ) {
    throw new HabitUpdateConflictError();
  }

  /* -------------------------------------------------------
     Validate existing revision history
  ------------------------------------------------------- */

  const latestRevision =
    requireLatestLifecycleRevision(
      habit,
      input.revisions
    );

  /* -------------------------------------------------------
     Reject invalid lifecycle transitions
  ------------------------------------------------------- */

  const nextStatus =
    getNextHabitLifecycleStatus(
      habit.status,
      action
    );

  /* -------------------------------------------------------
     Protect pending revisions
  ------------------------------------------------------- */

  const pendingRevision =
    getPendingHabitRevision(
      input.revisions,
      today
    );

  if (pendingRevision !== null) {
    throw new HabitPendingRevisionError(
      pendingRevision.effectiveFrom
    );
  }

  /* -------------------------------------------------------
     Preserve the existing configuration
  ------------------------------------------------------- */

  const configuration =
    extractHabitConfiguration(habit);

  const changes =
    getHabitConfigurationChanges(
      habit,
      configuration,
      habit.status,
      nextStatus
    );

  /* -------------------------------------------------------
     Resolve effective date
  ------------------------------------------------------- */

  const effectiveFrom =
    getHabitLifecycleEffectiveDate(
      habit,
      today
    );

  if (
    effectiveFrom <
    latestRevision.effectiveFrom
  ) {
    throw new HabitLifecycleIntegrityError(
      "A lifecycle revision cannot become effective before the latest saved revision."
    );
  }

  /* -------------------------------------------------------
     Protect revision identifiers
  ------------------------------------------------------- */

  if (
    input.revisions.some(
      (revision) =>
        revision.id === revisionId
    )
  ) {
    throw new HabitLifecycleIntegrityError(
      "The new lifecycle revision identifier already exists."
    );
  }

  /* -------------------------------------------------------
     Resolve version and revision number
  ------------------------------------------------------- */

  const nextVersion =
    habitExpectedVersionSchema.parse(
      habit.version + 1
    );

  const revisionNumber =
    getNextHabitRevisionNumber(
      input.revisions
    );

  /* -------------------------------------------------------
     Construct immutable lifecycle revision
  ------------------------------------------------------- */

  const revision =
    createHabitRevisionSnapshot({
      id: revisionId,

      habit,

      configuration,

      status: nextStatus,

      effectiveFrom,

      revisionNumber,

      createdAt: input.timestamp,
    });

  /* -------------------------------------------------------
     Construct updated habit
  ------------------------------------------------------- */

  const updatedHabit =
    habitSchema.parse({
      ...habit,

      status: nextStatus,

      currentRevisionId: revision.id,

      version: nextVersion,

      updatedAt: input.timestamp,
    });

  /* -------------------------------------------------------
     Validate resulting revision history
  ------------------------------------------------------- */

  requireLatestLifecycleRevision(
    updatedHabit,
    [
      ...input.revisions,
      revision,
    ]
  );

  /* -------------------------------------------------------
     Return lifecycle transition plan
  ------------------------------------------------------- */

  return {
    changed: true,

    action,

    previousStatus: habit.status,

    nextStatus,

    habit: updatedHabit,

    revision,

    effectiveFrom,

    changes,
  };
}