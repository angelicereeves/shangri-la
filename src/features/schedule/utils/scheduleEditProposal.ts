import {
  scheduleActivitySchema,
  scheduleOverrideSchema,
  resolvedDailyScheduleSchema,
} from "@/lib/validation/schedule";

import {
  dateSpecificScheduleEditRequestSchema,
  proposedScheduleEditSchema,
} from "@/lib/validation/scheduleEditing";

import {
  assertDocumentSize,
  prepareFirestoreData,
} from "@/lib/firebase/serialization";

import {
  createScheduleActivity,
  updateScheduleActivity,
  sortScheduleActivities,
  normalizeActivityOrder,
} from "./activities";

import {
  resolveDailySchedule,
  createOccurrenceId,
} from "./scheduleResolver";

import {
  areScheduleActivitiesEqual,
  indexResolvedActivities,
} from "./activityMatching";

import {
  assertScheduleScopeAllowed,
} from "./scheduleEditingPolicy";

import {
  ScheduleReconciliationError,
} from "./reconciliationErrors";

import type {
  EntityId,
} from "@/types/common";

import type {
  ScheduleActivity,
  ScheduleActivityOverride,
  ScheduleOverride,
  ResolvedScheduleActivity,
  ResolvedDailySchedule,
  CreateScheduleOverrideInput,
} from "@/types/schedule";

import type {
  ScheduleEditingContext,
  DateSpecificScheduleEditRequest,
  ProposedScheduleEdit,
  ProposedScheduleOverrideAction,
} from "@/types/scheduleEditing";

/* =========================================================
   Proposal construction options
========================================================= */

export interface ScheduleEditProposalOptions {
  now?: Date;

  generatedActivity?: ScheduleActivity;
}

/* =========================================================
   Invalid proposal helper
========================================================= */

function invalidProposal(
  message: string
): never {
  throw new ScheduleReconciliationError(
    "invalid-schedule",
    message
  );
}

/* =========================================================
   Convert a resolved activity into a stored activity
========================================================= */

function toStoredActivity(
  activity: ResolvedScheduleActivity
): ScheduleActivity {
  return scheduleActivitySchema.parse({
    id: activity.id,

    title: activity.title,

    description: activity.description,

    category: activity.category,

    color: activity.color,

    icon: activity.icon,

    timing: activity.timing,

    priority: activity.priority,

    optional: activity.optional,

    notes: activity.notes,

    sortOrder: activity.sortOrder,

    link: activity.link,

    reminder: activity.reminder,

    createdAt: activity.createdAt,

    updatedAt: activity.updatedAt,
  });
}

/* =========================================================
   Convert a stored override into mutation input
========================================================= */

function toOverrideInput(
  override: ScheduleOverride
): CreateScheduleOverrideInput {
  return {
    dateKey: override.dateKey,

    mode: override.mode,

    replacementTemplateId:
      override.replacementTemplateId,

    activityOverrides:
      structuredClone(
        override.activityOverrides
      ),

    addedActivities:
      structuredClone(
        override.addedActivities
      ),

    customActivities:
      override.customActivities
        ? structuredClone(
            override.customActivities
          )
        : undefined,

    reason: override.reason,
  };
}

/* =========================================================
   Validate editing context identity
========================================================= */

function validateContext(
  context: ScheduleEditingContext,
  request: DateSpecificScheduleEditRequest,
  now: Date
): void {
  if (
    context.dateKey !== request.dateKey ||
    context.currentSchedule.dateKey !==
      request.dateKey
  ) {
    throw new ScheduleReconciliationError(
      "date-mismatch",

      "The editing request does not match the selected schedule date."
    );
  }

  if (
    context.timezone !== request.timezone ||
    context.currentSchedule.timezone !==
      request.timezone
  ) {
    throw new ScheduleReconciliationError(
      "timezone-mismatch",

      "The editing request does not match the schedule timezone."
    );
  }

  if (
    context.record &&
    context.record.userId !== context.userId
  ) {
    invalidProposal(
      "The daily record ownership is invalid."
    );
  }

  if (
    context.override &&
    context.override.userId !== context.userId
  ) {
    invalidProposal(
      "The schedule override ownership is invalid."
    );
  }

  assertScheduleScopeAllowed(
    {
      dateKey: request.dateKey,

      timezone: request.timezone,

      record: context.record,

      now,
    },
    request.scope
  );

  indexResolvedActivities(
    context.currentSchedule
  );
}

/* =========================================================
   Construct a proposed override
========================================================= */

function buildOverride(
  context: ScheduleEditingContext,
  input: CreateScheduleOverrideInput,
  now: string
): ScheduleOverride {
  const override =
    scheduleOverrideSchema.parse({
      ...input,

      id: context.dateKey,

      userId: context.userId,

      dateKey: context.dateKey,

      createdAt:
        context.override?.createdAt ?? now,

      updatedAt: now,
    });

  assertDocumentSize(override);

  return prepareFirestoreData(
    override
  );
}

/* =========================================================
   Resolve a proposed override without a daily record

   This intentionally bypasses existing recorded schedule
   precedence when constructing a replacement schedule.
========================================================= */

function resolveProposedOverride(
  context: ScheduleEditingContext,
  override: ScheduleOverride | null
): ResolvedDailySchedule {
  return resolveDailySchedule({
    dateKey: context.dateKey,

    timezone: context.timezone,

    templates: context.templates,

    assignments: context.assignments,

    override,

    record: null,
  });
}

/* =========================================================
   Retrieve an existing resolved activity
========================================================= */

function getCurrentActivity(
  context: ScheduleEditingContext,
  occurrenceId: EntityId
): ResolvedScheduleActivity {
  const activity =
    context.currentSchedule.activities.find(
      (item) =>
        item.occurrenceId === occurrenceId
    );

  if (!activity) {
    invalidProposal(
      "The requested activity could not be found in the current schedule."
    );
  }

  return activity;
}

/* =========================================================
   Resolve an independent activity
========================================================= */

function resolveIndependentActivity(
  context: ScheduleEditingContext,
  activity: ScheduleActivity
): ResolvedScheduleActivity {
  return {
    ...structuredClone(activity),

    occurrenceId: createOccurrenceId(
      context.dateKey,
      activity.id
    ),

    isOverride: true,
  };
}

/* =========================================================
   Update an existing resolved activity

   Preserve its occurrence and source identities.
========================================================= */

function updateResolvedActivity(
  activity: ResolvedScheduleActivity,
  changes: Parameters<
    typeof updateScheduleActivity
  >[1],
  now: string
): ResolvedScheduleActivity {
  const updated =
    updateScheduleActivity(
      toStoredActivity(activity),
      changes
    );

  return {
    ...updated,

    occurrenceId:
      activity.occurrenceId,

    sourceActivityId:
      activity.sourceActivityId,

    sourceTemplateId:
      activity.sourceTemplateId,

    isOverride: true,

    updatedAt: now,
  };
}

/* =========================================================
   Construct a modifiable override input
========================================================= */

function getModifiableOverride(
  context: ScheduleEditingContext
): CreateScheduleOverrideInput {
  if (!context.override) {
    return {
      dateKey: context.dateKey,

      mode: "modify",

      activityOverrides: [],

      addedActivities: [],
    };
  }

  if (
    context.override.mode !== "modify"
  ) {
    invalidProposal(
      "The selected day does not use a modifiable recurring schedule."
    );
  }

  return toOverrideInput(
    context.override
  );
}

/* =========================================================
   Determine whether a resolved activity belongs to the
   currently applicable recurring template
========================================================= */

function assertTemplateActivityAvailable(
  context: ScheduleEditingContext,
  activity: ResolvedScheduleActivity
): void {
  const underlyingSchedule =
    resolveProposedOverride(
      context,
      null
    );

  const underlyingActivity =
    underlyingSchedule.activities.find(
      (item) =>
        item.occurrenceId ===
        activity.occurrenceId
    );

  if (!underlyingActivity) {
    invalidProposal(
      "The underlying recurring activity has changed or is no longer available. Replace or restore the day's schedule before editing this activity."
    );
  }
}

/* =========================================================
   Apply a reason to an override
========================================================= */

function applyOverrideReason(
  input: CreateScheduleOverrideInput,
  request: DateSpecificScheduleEditRequest
): CreateScheduleOverrideInput {
  return {
    ...input,

    reason:
      request.reason ?? input.reason,
  };
}

/* =========================================================
   Construct a schedule from current recorded activities

   Individual activity edits must not introduce unrelated
   changes from the latest recurring template.
========================================================= */

function buildActivityEditedSchedule(
  context: ScheduleEditingContext,
  override: ScheduleOverride,
  activities: ResolvedScheduleActivity[]
): ResolvedDailySchedule {
  if (!context.record) {
    return resolveProposedOverride(
      context,
      override
    );
  }

  const schedule =
    resolvedDailyScheduleSchema.parse({
      ...context.currentSchedule,

      source:
        override.mode === "custom"
          ? "custom"
          : "override",

      overrideId: override.id,

      activities:
        sortScheduleActivities(
          activities
        ),
    });

  indexResolvedActivities(schedule);

  return schedule;
}

/* =========================================================
   Construct a saved override proposal
========================================================= */

function createSaveProposal(
  context: ScheduleEditingContext,
  request: DateSpecificScheduleEditRequest,
  input: CreateScheduleOverrideInput,
  now: string,
  editedActivities?: ResolvedScheduleActivity[]
): ProposedScheduleEdit {
  const override = buildOverride(
    context,

    applyOverrideReason(
      input,
      request
    ),

    now
  );

  const schedule =
    editedActivities !== undefined
      ? buildActivityEditedSchedule(
          context,
          override,
          editedActivities
        )
      : resolveProposedOverride(
          context,
          override
        );

  return {
    request,

    overrideAction: {
      type: "save",

      override,
    },

    schedule,

    hasStructuralChanges: true,
  };
}

/* =========================================================
   Construct a no-operation proposal
========================================================= */

function createNoChangeProposal(
  context: ScheduleEditingContext,
  request: DateSpecificScheduleEditRequest
): ProposedScheduleEdit {
  return {
    request,

    overrideAction: {
      type: "none",
    },

    schedule:
      structuredClone(
        context.currentSchedule
      ),

    hasStructuralChanges: false,
  };
}

/* =========================================================
   Add an activity
========================================================= */

function proposeAddActivity(
  context: ScheduleEditingContext,
  request: DateSpecificScheduleEditRequest,
  now: string,
  generatedActivity?: ScheduleActivity
): ProposedScheduleEdit {
  const operation = request.operation;

  if (operation.type !== "add-activity") {
    invalidProposal(
      "The editing operation is invalid."
    );
  }

  const activity =
    generatedActivity
      ? scheduleActivitySchema.parse(
          generatedActivity
        )
      : createScheduleActivity(
          operation.activity
        );

  const resolvedActivity =
    resolveIndependentActivity(
      context,
      activity
    );

  if (
    context.currentSchedule.activities.some(
      (item) =>
        item.id === activity.id ||
        item.occurrenceId ===
          resolvedActivity.occurrenceId
    )
  ) {
    throw new ScheduleReconciliationError(
      "duplicate-occurrence",

      "The generated activity identifier is already in use."
    );
  }

  const activities = [
    ...context.currentSchedule.activities,

    resolvedActivity,
  ];

  if (
    context.override?.mode ===
    "replace-template"
  ) {
    invalidProposal(
      "Individual activity edits are not yet supported on replacement-template days."
    );
  }

  if (
    context.override?.mode === "custom"
  ) {
    const input =
      toOverrideInput(
        context.override
      );

    return createSaveProposal(
      context,
      request,
      {
        ...input,

        customActivities: [
          ...(input.customActivities ?? []),

          activity,
        ],
      },
      now,
      activities
    );
  }

  if (
    context.override?.mode === "clear"
  ) {
    return createSaveProposal(
      context,
      request,
      {
        dateKey: context.dateKey,

        mode: "custom",

        activityOverrides: [],

        addedActivities: [],

        customActivities: [
          activity,
        ],

        reason:
          context.override.reason,
      },
      now,
      activities
    );
  }

  const input =
    getModifiableOverride(context);

  return createSaveProposal(
    context,
    request,
    {
      ...input,

      addedActivities: [
        ...input.addedActivities,

        activity,
      ],
    },
    now,
    activities
  );
}

/* =========================================================
   Update an activity
========================================================= */

function proposeUpdateActivity(
  context: ScheduleEditingContext,
  request: DateSpecificScheduleEditRequest,
  now: string
): ProposedScheduleEdit {
  const operation = request.operation;

  if (
    operation.type !== "update-activity"
  ) {
    invalidProposal(
      "The editing operation is invalid."
    );
  }

  const current = getCurrentActivity(
    context,
    operation.occurrenceId
  );

  const updated =
    updateResolvedActivity(
      current,
      operation.changes,
      now
    );

  if (
    areScheduleActivitiesEqual(
      current,
      {
        ...updated,

        isOverride:
          current.isOverride,
      }
    )
  ) {
    return createNoChangeProposal(
      context,
      request
    );
  }

  const activities =
    context.currentSchedule.activities.map(
      (activity) =>
        activity.occurrenceId ===
        current.occurrenceId
          ? updated
          : activity
    );

  if (
    context.override?.mode ===
    "replace-template"
  ) {
    invalidProposal(
      "Individual activity edits are not yet supported on replacement-template days."
    );
  }

  if (
    context.override?.mode === "custom"
  ) {
    const input =
      toOverrideInput(
        context.override
      );

    if (
      !input.customActivities?.some(
        (activity) =>
          activity.id === current.id
      )
    ) {
      invalidProposal(
        "The custom activity is no longer available."
      );
    }

    return createSaveProposal(
      context,
      request,
      {
        ...input,

        customActivities:
          input.customActivities.map(
            (activity) =>
              activity.id === current.id
                ? toStoredActivity(updated)
                : activity
          ),
      },
      now,
      activities
    );
  }

  const input =
    getModifiableOverride(context);

  const isAddedActivity =
    input.addedActivities.some(
      (activity) =>
        activity.id === current.id
    );

  if (isAddedActivity) {
    return createSaveProposal(
      context,
      request,
      {
        ...input,

        addedActivities:
          input.addedActivities.map(
            (activity) =>
              activity.id === current.id
                ? toStoredActivity(updated)
                : activity
          ),
      },
      now,
      activities
    );
  }

  assertTemplateActivityAvailable(
    context,
    current
  );

  const previousOverride =
    input.activityOverrides.find(
      (item) =>
        item.activityId === current.id
    );

  if (
    previousOverride?.action === "remove"
  ) {
    invalidProposal(
      "Restore this activity before editing it."
    );
  }

  const activityOverride:
    ScheduleActivityOverride = {
      activityId: current.id,

      action: "update",

      changes: {
        ...previousOverride?.changes,

        ...operation.changes,
      },
    };

  return createSaveProposal(
    context,
    request,
    {
      ...input,

      activityOverrides: [
        ...input.activityOverrides.filter(
          (item) =>
            item.activityId !== current.id
        ),

        activityOverride,
      ],
    },
    now,
    activities
  );
}

/* =========================================================
   Remove an activity
========================================================= */

function proposeRemoveActivity(
  context: ScheduleEditingContext,
  request: DateSpecificScheduleEditRequest,
  now: string
): ProposedScheduleEdit {
  const operation = request.operation;

  if (
    operation.type !== "remove-activity"
  ) {
    invalidProposal(
      "The editing operation is invalid."
    );
  }

  const current = getCurrentActivity(
    context,
    operation.occurrenceId
  );

  const activities =
    context.currentSchedule.activities.filter(
      (activity) =>
        activity.occurrenceId !==
        current.occurrenceId
    );

  if (
    context.override?.mode ===
    "replace-template"
  ) {
    invalidProposal(
      "Individual activity edits are not yet supported on replacement-template days."
    );
  }

  if (
    context.override?.mode === "custom"
  ) {
    const input =
      toOverrideInput(
        context.override
      );

    if (
      !input.customActivities?.some(
        (activity) =>
          activity.id === current.id
      )
    ) {
      invalidProposal(
        "The custom activity is no longer available."
      );
    }

    return createSaveProposal(
      context,
      request,
      {
        ...input,

        customActivities:
          input.customActivities.filter(
            (activity) =>
              activity.id !== current.id
          ),
      },
      now,
      activities
    );
  }

  const input =
    getModifiableOverride(context);

  if (
    input.addedActivities.some(
      (activity) =>
        activity.id === current.id
    )
  ) {
    return createSaveProposal(
      context,
      request,
      {
        ...input,

        addedActivities:
          input.addedActivities.filter(
            (activity) =>
              activity.id !== current.id
          ),
      },
      now,
      activities
    );
  }

  assertTemplateActivityAvailable(
    context,
    current
  );

  const removal:
    ScheduleActivityOverride = {
      activityId: current.id,

      action: "remove",
    };

  return createSaveProposal(
    context,
    request,
    {
      ...input,

      activityOverrides: [
        ...input.activityOverrides.filter(
          (item) =>
            item.activityId !== current.id
        ),

        removal,
      ],
    },
    now,
    activities
  );
}

/* =========================================================
   Restore an overridden activity
========================================================= */

function proposeRestoreActivity(
  context: ScheduleEditingContext,
  request: DateSpecificScheduleEditRequest,
  now: string
): ProposedScheduleEdit {
  const operation = request.operation;

  if (
    operation.type !== "restore-activity"
  ) {
    invalidProposal(
      "The editing operation is invalid."
    );
  }

  if (
    !context.override ||
    context.override.mode !== "modify"
  ) {
    invalidProposal(
      "There is no activity override to restore."
    );
  }

  const input =
    toOverrideInput(
      context.override
    );

  const existingOverride =
    input.activityOverrides.find(
      (item) =>
        item.activityId ===
        operation.activityId
    );

  if (!existingOverride) {
    return createNoChangeProposal(
      context,
      request
    );
  }

  const underlyingSchedule =
    resolveProposedOverride(
      context,
      null
    );

  const restoredActivity =
    underlyingSchedule.activities.find(
      (activity) =>
        activity.id ===
        operation.activityId
    );

  if (!restoredActivity) {
    invalidProposal(
      "The original recurring activity is no longer available."
    );
  }

  const activities = [
    ...context.currentSchedule.activities.filter(
      (activity) =>
        activity.occurrenceId !==
        restoredActivity.occurrenceId
    ),

    restoredActivity,
  ];

  return createSaveProposal(
    context,
    request,
    {
      ...input,

      activityOverrides:
        input.activityOverrides.filter(
          (item) =>
            item.activityId !==
            operation.activityId
        ),
    },
    now,
    activities
  );
}

/* =========================================================
   Replace the day's template
========================================================= */

function proposeReplaceTemplate(
  context: ScheduleEditingContext,
  request: DateSpecificScheduleEditRequest,
  now: string
): ProposedScheduleEdit {
  const operation = request.operation;

  if (
    operation.type !== "replace-template"
  ) {
    invalidProposal(
      "The editing operation is invalid."
    );
  }

  const template =
    context.templates.find(
      (item) =>
        item.id === operation.templateId &&
        !item.archived &&
        item.userId === context.userId
    );

  if (!template) {
    invalidProposal(
      "The replacement template is unavailable."
    );
  }

  return createSaveProposal(
    context,
    request,
    {
      dateKey: context.dateKey,

      mode: "replace-template",

      replacementTemplateId:
        template.id,

      activityOverrides: [],

      addedActivities: [],
    },
    now
  );
}

/* =========================================================
   Replace the day with a custom schedule
========================================================= */

function proposeCustomSchedule(
  context: ScheduleEditingContext,
  request: DateSpecificScheduleEditRequest,
  now: string
): ProposedScheduleEdit {
  const operation = request.operation;

  if (
    operation.type !== "custom-schedule"
  ) {
    invalidProposal(
      "The editing operation is invalid."
    );
  }

  const activities =
    normalizeActivityOrder(
      operation.activities.map(
        (activity) =>
          scheduleActivitySchema.parse(
            activity
          )
      )
    );

  return createSaveProposal(
    context,
    request,
    {
      dateKey: context.dateKey,

      mode: "custom",

      activityOverrides: [],

      addedActivities: [],

      customActivities:
        activities,
    },
    now
  );
}

/* =========================================================
   Clear the selected schedule
========================================================= */

function proposeClearSchedule(
  context: ScheduleEditingContext,
  request: DateSpecificScheduleEditRequest,
  now: string
): ProposedScheduleEdit {
  if (
    context.override?.mode === "clear" &&
    context.currentSchedule.activities
      .length === 0
  ) {
    return createNoChangeProposal(
      context,
      request
    );
  }

  return createSaveProposal(
    context,
    request,
    {
      dateKey: context.dateKey,

      mode: "clear",

      activityOverrides: [],

      addedActivities: [],
    },
    now
  );
}

/* =========================================================
   Restore the recurring schedule
========================================================= */

function proposeRestoreSchedule(
  context: ScheduleEditingContext,
  request: DateSpecificScheduleEditRequest
): ProposedScheduleEdit {
  const schedule =
    resolveProposedOverride(
      context,
      null
    );

  const overrideAction:
    ProposedScheduleOverrideAction =
      context.override
        ? {
            type: "delete",
          }
        : {
            type: "none",
          };

  return {
    request,

    overrideAction,

    schedule,

    hasStructuralChanges:
      overrideAction.type === "delete",
  };
}

/* =========================================================
   Construct a date-specific editing proposal

   This function performs no Firestore reads or writes.
========================================================= */

export function buildScheduleEditProposal(
  context: ScheduleEditingContext,
  request: DateSpecificScheduleEditRequest,
  options: ScheduleEditProposalOptions = {}
): ProposedScheduleEdit {
  const validatedRequest =
    dateSpecificScheduleEditRequestSchema.parse(
      request
    );

  const now = options.now ?? new Date();

  const timestamp = now.toISOString();

  validateContext(
    context,
    validatedRequest,
    now
  );

  let proposal: ProposedScheduleEdit;

  switch (
    validatedRequest.operation.type
  ) {
    case "add-activity":
      proposal = proposeAddActivity(
        context,
        validatedRequest,
        timestamp,
        options.generatedActivity
      );

      break;

    case "update-activity":
      proposal = proposeUpdateActivity(
        context,
        validatedRequest,
        timestamp
      );

      break;

    case "remove-activity":
      proposal = proposeRemoveActivity(
        context,
        validatedRequest,
        timestamp
      );

      break;

    case "restore-activity":
      proposal = proposeRestoreActivity(
        context,
        validatedRequest,
        timestamp
      );

      break;

    case "replace-template":
      proposal = proposeReplaceTemplate(
        context,
        validatedRequest,
        timestamp
      );

      break;

    case "custom-schedule":
      proposal = proposeCustomSchedule(
        context,
        validatedRequest,
        timestamp
      );

      break;

    case "clear-schedule":
      proposal = proposeClearSchedule(
        context,
        validatedRequest,
        timestamp
      );

      break;

    case "restore-schedule":
      proposal = proposeRestoreSchedule(
        context,
        validatedRequest
      );

      break;

    default:
      return invalidProposal(
        "The requested schedule editing operation is unsupported."
      );
  }

  const validatedProposal =
    proposedScheduleEditSchema.parse(
      proposal
    );

  indexResolvedActivities(
    validatedProposal.schedule
  );

  return validatedProposal;
}