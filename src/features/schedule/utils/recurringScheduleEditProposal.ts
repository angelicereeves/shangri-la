import {
  scheduleActivitySchema,
  scheduleTemplateSchema,
  scheduleAssignmentSchema,
  scheduleEntityIdSchema,
} from "@/lib/validation/schedule";

import {
  recurringScheduleEditRequestSchema,
  recurringScheduleEditProposalSchema,
} from "@/lib/validation/recurringScheduleEditing";

import {
  SCHEDULE_EDITING_LIMITS,
} from "@/config/scheduleEditing";

import {
  assertDocumentSize,
} from "@/lib/firebase/serialization";

import {
  createScheduleEntityId,
  createScheduleActivity,
  updateScheduleActivity,
  normalizeActivityTiming,
  normalizeActivityOrder,
} from "./activities";

import {
  indexResolvedActivities,
} from "./activityMatching";

import {
  areScheduleEditValuesEqual,
} from "./scheduleEditFingerprint";

import {
  addCalendarDays,
  getWinningScheduleAssignment,
} from "./recurrence";

import {
  resolveDailySchedule,
  createOccurrenceId,
} from "./scheduleResolver";

import {
  assertScheduleScopeAllowed,
} from "./scheduleEditingPolicy";

import {
  buildRecurringActivityIdentities,
} from "./recurringActivityIdentity";

import {
  ScheduleReconciliationError,
} from "./reconciliationErrors";

import type {
  EntityId,
} from "@/types/common";

import type {
  ScheduleActivity,
  ScheduleAssignment,
  ScheduleTemplate,
} from "@/types/schedule";

import type {
  ScheduleEditingContext,
} from "@/types/scheduleEditing";

import type {
  RecurringScheduleEditRequest,
  RecurringScheduleEditProposal,
  RecurringAssignmentTransition,
} from "@/types/recurringScheduleEditing";

/* =========================================================
   Proposal construction options

   Generated identities can be reused when reconstructing
   a previously generated editing preview.
========================================================= */

export interface RecurringScheduleEditProposalOptions {
  now?: Date;

  revisedTemplateId?: EntityId;

  futureAssignmentId?: EntityId;

  generatedActivity?: ScheduleActivity;
}

/* =========================================================
   Internal activity editing result
========================================================= */

interface RecurringActivityEditResult {
  activities: ScheduleActivity[];

  generatedActivity?: ScheduleActivity;

  changed: boolean;
}

/* =========================================================
   Invalid recurring proposal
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
   Compare stored schedule activities

   Stored template activities do not contain occurrence
   identifiers or resolved override metadata.

   Ignore timestamps when determining whether an activity
   has meaningfully changed.
========================================================= */

function areStoredActivitiesEqual(
  first: ScheduleActivity,
  second: ScheduleActivity
): boolean {
  return areScheduleEditValuesEqual(
    {
      ...first,

      createdAt: undefined,

      updatedAt: undefined,
    },
    {
      ...second,

      createdAt: undefined,

      updatedAt: undefined,
    }
  );
}

/* =========================================================
   Validate recurring editing context
========================================================= */

function validateContext(
  context: ScheduleEditingContext,
  request: RecurringScheduleEditRequest,
  now: Date
): void {
  if (
    context.dateKey !== request.dateKey ||

    context.currentSchedule.dateKey !==
      request.dateKey
  ) {
    throw new ScheduleReconciliationError(
      "date-mismatch",
      "The recurring edit does not match the selected date."
    );
  }

  if (
    context.timezone !== request.timezone ||

    context.currentSchedule.timezone !==
      request.timezone
  ) {
    throw new ScheduleReconciliationError(
      "timezone-mismatch",
      "The recurring edit does not match the schedule timezone."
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

  /* -------------------------------------------------------
     A replacement, custom or cleared day does not directly
     represent the underlying recurring assignment.
  ------------------------------------------------------- */

  if (
    context.override &&
    context.override.mode !== "modify"
  ) {
    invalidProposal(
      "Recurring edits are unavailable on replacement, custom or cleared schedule days. Edit the recurring template separately."
    );
  }
}

/* =========================================================
   Resolve the original recurring assignment and template
========================================================= */

function getOriginalRecurringSchedule(
  context: ScheduleEditingContext
): {
  assignment: ScheduleAssignment;

  template: ScheduleTemplate;
} {
  const assignment =
    getWinningScheduleAssignment(
      context.assignments,

      context.templates,

      context.dateKey
    );

  if (!assignment) {
    invalidProposal(
      "There is no active recurring schedule for the selected date."
    );
  }

  const template =
    context.templates.find(
      (item) =>
        item.id === assignment.templateId &&
        !item.archived
    );

  if (!template) {
    invalidProposal(
      "The recurring schedule template is unavailable."
    );
  }

  if (
    assignment.userId !== context.userId ||

    template.userId !== context.userId
  ) {
    invalidProposal(
      "The recurring schedule ownership is invalid."
    );
  }

  if (
    context.record &&
    (
      context.record.templateId !==
        template.id ||

      context.record.assignmentId !==
        assignment.id ||

      context.record.templateVersion !==
        template.version
    )
  ) {
    invalidProposal(
      "The recorded schedule no longer matches its recurring template. Review the current schedule before applying a recurring edit."
    );
  }

  return {
    assignment,

    template,
  };
}

/* =========================================================
   Find the underlying recurring activity
========================================================= */

function getOriginalActivity(
  context: ScheduleEditingContext,
  template: ScheduleTemplate,
  occurrenceId: EntityId
): ScheduleActivity {
  const resolved =
    context.currentSchedule.activities.find(
      (activity) =>
        activity.occurrenceId ===
        occurrenceId
    );

  if (!resolved) {
    invalidProposal(
      "The selected recurring activity is unavailable."
    );
  }

  if (
    resolved.sourceTemplateId !==
      template.id ||

    !resolved.sourceActivityId
  ) {
    invalidProposal(
      "A date-specific activity cannot be edited as a recurring activity."
    );
  }

  const original =
    template.activities.find(
      (activity) =>
        activity.id ===
        resolved.sourceActivityId
    );

  if (!original) {
    invalidProposal(
      "The original recurring activity is unavailable."
    );
  }

  const expectedOccurrenceId =
    createOccurrenceId(
      context.dateKey,

      original.id,

      template.id
    );

  if (
    expectedOccurrenceId !==
    occurrenceId
  ) {
    invalidProposal(
      "The recurring activity occurrence identity is invalid."
    );
  }

  return original;
}

/* =========================================================
   Validate or create a new recurring activity
========================================================= */

function getGeneratedActivity(
  request: RecurringScheduleEditRequest,
  options: RecurringScheduleEditProposalOptions,
  timestamp: string
): ScheduleActivity {
  if (
    request.operation.type !==
    "add-activity"
  ) {
    invalidProposal(
      "The recurring activity operation is invalid."
    );
  }

  if (!options.generatedActivity) {
    const created =
      createScheduleActivity(
        request.operation.activity
      );

    return scheduleActivitySchema.parse({
      ...created,

      createdAt: timestamp,

      updatedAt: timestamp,
    });
  }

  const generated =
    scheduleActivitySchema.parse(
      options.generatedActivity
    );

  const expected =
    scheduleActivitySchema.parse({
      ...request.operation.activity,

      id: generated.id,

      timing: normalizeActivityTiming(
        request.operation.activity.timing
      ),

      createdAt: timestamp,

      updatedAt: timestamp,
    });

  if (
    !areScheduleEditValuesEqual(
      generated,
      expected
    )
  ) {
    invalidProposal(
      "The generated recurring activity does not match the original request."
    );
  }

  return generated;
}

/* =========================================================
   Apply the recurring activity operation

   Existing activity identifiers are preserved.
========================================================= */

function editRecurringActivities(
  context: ScheduleEditingContext,
  template: ScheduleTemplate,
  request: RecurringScheduleEditRequest,
  options: RecurringScheduleEditProposalOptions,
  timestamp: string
): RecurringActivityEditResult {
  const operation = request.operation;

  const activities =
    structuredClone(template.activities);

  switch (operation.type) {
    /* -----------------------------------------------------
       Add a recurring activity
    ----------------------------------------------------- */

    case "add-activity": {
      const activity =
        getGeneratedActivity(
          request,
          options,
          timestamp
        );

      if (
        activities.some(
          (item) => item.id === activity.id
        )
      ) {
        invalidProposal(
          "The generated recurring activity identifier is already in use."
        );
      }

      return {
        activities:
          normalizeActivityOrder([
            ...activities,
            activity,
          ]),

        generatedActivity: activity,

        changed: true,
      };
    }

    /* -----------------------------------------------------
       Update a recurring activity
    ----------------------------------------------------- */

    case "update-activity": {
      const original =
        getOriginalActivity(
          context,

          template,

          operation.occurrenceId
        );

      const updated =
        scheduleActivitySchema.parse({
          ...updateScheduleActivity(
            original,

            operation.changes
          ),

          id: original.id,

          createdAt: original.createdAt,

          updatedAt: timestamp,
        });

      if (
        areStoredActivitiesEqual(
          original,
          updated
        )
      ) {
        return {
          activities,

          changed: false,
        };
      }

      return {
        activities:
          normalizeActivityOrder(
            activities.map((activity) =>
              activity.id === original.id
                ? updated
                : activity
            )
          ),

        changed: true,
      };
    }

    /* -----------------------------------------------------
       Remove a recurring activity
    ----------------------------------------------------- */

    case "remove-activity": {
      const original =
        getOriginalActivity(
          context,

          template,

          operation.occurrenceId
        );

      return {
        activities:
          normalizeActivityOrder(
            activities.filter(
              (activity) =>
                activity.id !== original.id
            )
          ),

        changed: true,
      };
    }
  }
}

/* =========================================================
   Determine assignment transition
========================================================= */

function getAssignmentTransition(
  assignment: ScheduleAssignment,
  effectiveDate: string
): RecurringAssignmentTransition {
  if (
    effectiveDate <
    assignment.recurrence.startDate
  ) {
    invalidProposal(
      "The effective date precedes the recurring assignment."
    );
  }

  return (
    effectiveDate ===
    assignment.recurrence.startDate
  )
    ? "replace"
    : "split";
}

/* =========================================================
   Construct a revised template name
========================================================= */

function getRevisedTemplateName(
  template: ScheduleTemplate,
  effectiveDate: string
): string {
  const suffix = ` (${effectiveDate})`;

  const maximumBaseLength =
    100 - suffix.length;

  return (
    template.name
      .slice(0, maximumBaseLength)
      .trimEnd() + suffix
  );
}

/* =========================================================
   Construct the revised template
========================================================= */

function buildRevisedTemplate(
  context: ScheduleEditingContext,
  original: ScheduleTemplate,
  activities: ScheduleActivity[],
  options: RecurringScheduleEditProposalOptions,
  timestamp: string
): ScheduleTemplate {
  const id = scheduleEntityIdSchema.parse(
    options.revisedTemplateId ??
      createScheduleEntityId()
  );

  if (
    id === original.id ||

    context.templates.some(
      (template) => template.id === id
    )
  ) {
    invalidProposal(
      "The revised template identifier is already in use."
    );
  }

  const revised =
    scheduleTemplateSchema.parse({
      ...structuredClone(original),

      id,

      name: getRevisedTemplateName(
        original,
        context.dateKey
      ),

      activities: activities.map((activity) => {
        if (activity.link?.feature !== "library") return activity;
        const copy = { ...activity };
        delete copy.link;
        return copy;
      }),

      sourceTemplateId: original.id,

      archived: false,

      version: 1,

      createdAt: timestamp,

      updatedAt: timestamp,
    });

  assertDocumentSize(revised);

  return revised;
}

/* =========================================================
   Construct the previous assignment
========================================================= */

function buildPreviousAssignment(
  original: ScheduleAssignment,
  transition: RecurringAssignmentTransition,
  effectiveDate: string,
  timestamp: string
): ScheduleAssignment {
  if (transition === "replace") {
    return scheduleAssignmentSchema.parse({
      ...structuredClone(original),

      enabled: false,

      updatedAt: timestamp,
    });
  }

  return scheduleAssignmentSchema.parse({
    ...structuredClone(original),

    recurrence: {
      ...original.recurrence,

      endDate: addCalendarDays(
        effectiveDate,
        -1
      ),
    },

    updatedAt: timestamp,
  });
}

/* =========================================================
   Construct the future assignment
========================================================= */

function buildFutureAssignment(
  context: ScheduleEditingContext,
  original: ScheduleAssignment,
  revisedTemplate: ScheduleTemplate,
  options: RecurringScheduleEditProposalOptions,
  timestamp: string
): ScheduleAssignment {
  const id = scheduleEntityIdSchema.parse(
    options.futureAssignmentId ??
      createScheduleEntityId()
  );

  if (
    id === original.id ||

    context.assignments.some(
      (assignment) => assignment.id === id
    )
  ) {
    invalidProposal(
      "The future assignment identifier is already in use."
    );
  }

  return scheduleAssignmentSchema.parse({
    ...structuredClone(original),

    id,

    templateId: revisedTemplate.id,

    recurrence: {
      ...original.recurrence,

      startDate: context.dateKey,
    },

    enabled: true,

    createdAt: timestamp,

    updatedAt: timestamp,
  });
}

/* =========================================================
   Construct a recurring editing proposal

   This function performs no Firestore reads or writes.
========================================================= */

export function buildRecurringScheduleEditProposal(
  context: ScheduleEditingContext,
  request: RecurringScheduleEditRequest,
  options: RecurringScheduleEditProposalOptions = {}
): RecurringScheduleEditProposal {
  const validatedRequest =
    recurringScheduleEditRequestSchema.parse(
      request
    );

  const now = options.now ?? new Date();

  const timestamp = now.toISOString();

  validateContext(
    context,

    validatedRequest,

    now
  );

  if (
    validatedRequest.operation.type !==
      "add-activity" &&

    options.generatedActivity
  ) {
    invalidProposal(
      "This recurring operation cannot generate a new activity."
    );
  }

  const {
    assignment: originalAssignment,

    template: originalTemplate,
  } = getOriginalRecurringSchedule(
    context
  );

  const transition =
    getAssignmentTransition(
      originalAssignment,

      validatedRequest.dateKey
    );

  const activityEdit =
    editRecurringActivities(
      context,

      originalTemplate,

      validatedRequest,

      options,

      timestamp
    );

  /* -------------------------------------------------------
     No meaningful changes
  ------------------------------------------------------- */

  if (!activityEdit.changed) {
    return recurringScheduleEditProposalSchema.parse({
      request: validatedRequest,

      transition,

      originalTemplate,

      originalAssignment,

      revisedTemplate:
        originalTemplate,

      previousAssignment:
        originalAssignment,

      futureAssignment:
        originalAssignment,

      schedule:
        structuredClone(
          context.currentSchedule
        ),

      activityIdentities: [],

      hasChanges: false,
    });
  }

  /* -------------------------------------------------------
     Protect active collection limits
  ------------------------------------------------------- */

  if (
    context.templates.length >=
    SCHEDULE_EDITING_LIMITS.maximumTemplates
  ) {
    invalidProposal(
      "The active schedule template limit has been reached."
    );
  }

  if (
    transition === "split" &&

    context.assignments.length >=
      SCHEDULE_EDITING_LIMITS.maximumAssignments
  ) {
    invalidProposal(
      "The enabled schedule assignment limit has been reached."
    );
  }

  /* -------------------------------------------------------
     Construct the revised recurring documents
  ------------------------------------------------------- */

  const revisedTemplate =
    buildRevisedTemplate(
      context,

      originalTemplate,

      activityEdit.activities,

      options,

      timestamp
    );

  const previousAssignment =
    buildPreviousAssignment(
      originalAssignment,

      transition,

      context.dateKey,

      timestamp
    );

  const futureAssignment =
    buildFutureAssignment(
      context,

      originalAssignment,

      revisedTemplate,

      options,

      timestamp
    );

  const templates = [
    ...context.templates,

    revisedTemplate,
  ];

  const assignments = [
    ...context.assignments.filter(
      (assignment) =>
        assignment.id !==
        originalAssignment.id
    ),

    previousAssignment,

    futureAssignment,
  ];

  /* -------------------------------------------------------
     Confirm the revised assignment wins on the effective
     date under the existing assignment precedence rules.
  ------------------------------------------------------- */

  const winningAssignment =
    getWinningScheduleAssignment(
      assignments,

      templates,

      context.dateKey
    );

  if (
    winningAssignment?.id !==
    futureAssignment.id
  ) {
    invalidProposal(
      "Another recurring assignment takes precedence over the proposed schedule."
    );
  }

  /* -------------------------------------------------------
     Resolve the revised schedule

     Existing date-specific modifications remain intact.
  ------------------------------------------------------- */

  const schedule =
    resolveDailySchedule({
      dateKey: context.dateKey,

      timezone: context.timezone,

      templates,

      assignments,

      override: context.override,

      record: null,
    });

  indexResolvedActivities(schedule);

  /* -------------------------------------------------------
     Construct stable activity identity mappings
  ------------------------------------------------------- */

  const activityIdentities =
    buildRecurringActivityIdentities(
      context.dateKey,

      originalTemplate,

      revisedTemplate
    );

  /* -------------------------------------------------------
     Validate the complete recurring proposal
  ------------------------------------------------------- */

  return recurringScheduleEditProposalSchema.parse({
    request: validatedRequest,

    transition,

    originalTemplate,

    originalAssignment,

    revisedTemplate,

    previousAssignment,

    futureAssignment,

    schedule,

    activityIdentities,

    generatedActivity:
      activityEdit.generatedActivity,

    hasChanges: true,
  });
}