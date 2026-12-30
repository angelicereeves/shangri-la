import { z } from "zod";

import { SCHEDULE_LIMITS } from "@/config/schedule";

import {
  createAssignmentStateFingerprint,
} from "@/features/relationship/shared/collaboration/scheduleAssignmentState";

import {
  scheduleEntityIdSchema,
  scheduleTimeSchema,
  scheduleActivityTimingSchema,
  scheduleCategorySchema,
  scheduleColorSchema,
  scheduleIconSchema,
  schedulePrioritySchema,
  scheduleTemplateTypeSchema,
  scheduleDateKeySchema,
  scheduleDayOfWeekSchema,
  scheduleRecurrenceSchema,
  scheduleTimestampSchema,
  scheduleTimezoneSchema,
  scheduleStatusSchema,
  scheduleSourceSchema,
  scheduleActivityProgressSchema,
} from "@/lib/validation/schedule";

import {
  projectionVersionSchema,
  projectionTrimmedStringSchema,
  projectionNullToUndefined,
  hasUniqueProjectionKeys,
  hasAscendingProjectionKeys,
} from "./primitives";

/* =========================================================
   Shared activity timing
========================================================= */

export const sharedScheduleTimingSchema = z
  .object({
    mode: z.enum([
      "fixed",
      "flexible",
      "all-day",
    ]),

    startTime: scheduleTimeSchema.nullable(),

    endTime: scheduleTimeSchema.nullable(),

    durationMinutes: z
      .number()
      .int()
      .min(SCHEDULE_LIMITS.minimumDurationMinutes)
      .max(SCHEDULE_LIMITS.maximumDurationMinutes)
      .nullable(),

    endsNextDay: z.boolean().nullable(),
  })
  .strict()
  .superRefine((timing, context) => {
    const result =
      scheduleActivityTimingSchema.safeParse({
        mode: timing.mode,

        startTime:
          projectionNullToUndefined(timing.startTime),

        endTime:
          projectionNullToUndefined(timing.endTime),

        durationMinutes:
          projectionNullToUndefined(
            timing.durationMinutes,
          ),

        endsNextDay:
          projectionNullToUndefined(
            timing.endsNextDay,
          ),
      });

    if (!result.success) {
      for (const issue of result.error.issues) {
        context.addIssue({
          code: "custom",
          path: issue.path,
          message: issue.message,
        });
      }
    }
  });

/* =========================================================
   Shared activity presentation
========================================================= */

export const sharedScheduleActivitySchema = z
  .object({
    id: z.string()
      .refine(
        (value) => value === value.trim(),
        "Activity identifiers must be canonically trimmed.",
      )
      .pipe(scheduleEntityIdSchema),

    title: projectionTrimmedStringSchema(
      SCHEDULE_LIMITS.activityTitle,
      1,
    ),

    description: projectionTrimmedStringSchema(
      SCHEDULE_LIMITS.activityDescription,
    ).nullable(),

    category: scheduleCategorySchema,

    color: scheduleColorSchema,

    icon: scheduleIconSchema,

    priority: schedulePrioritySchema,

    optional: z.boolean(),

    sortOrder: z
      .number()
      .int()
      .min(0)
      .max(SCHEDULE_LIMITS.maximumSortOrder),

    timing: sharedScheduleTimingSchema,
  })
  .strict();

/* =========================================================
   Shared schedule template
========================================================= */

export const sharedScheduleTemplateCollaborationSchema = z
  .object({
    structuralEditable: z.boolean(),
  })
  .strict();

export const sharedScheduleTemplateActivityCollaborationSchema = z
  .object({
    editable: z.boolean(),
    removable: z.boolean(),
  })
  .strict()
  .refine(
    (eligibility) =>
      !eligibility.removable || eligibility.editable,
    "Removal eligibility requires editing eligibility.",
  );

export const sharedScheduleTemplateActivitySchema =
  sharedScheduleActivitySchema
    .extend({
      collaboration:
        sharedScheduleTemplateActivityCollaborationSchema,
    })
    .strict();

export const sharedScheduleTemplateContentSchema = z
  .object({
    name: projectionTrimmedStringSchema(
      SCHEDULE_LIMITS.templateName,
      1,
    ),

    description: projectionTrimmedStringSchema(
      SCHEDULE_LIMITS.templateDescription,
    ).nullable(),

    type: scheduleTemplateTypeSchema,

    color: scheduleColorSchema,

    icon: scheduleIconSchema,

    version: projectionVersionSchema,

    archived: z.literal(false),

    collaboration:
      sharedScheduleTemplateCollaborationSchema,

    activities: z
      .array(sharedScheduleTemplateActivitySchema)
      .max(SCHEDULE_LIMITS.activitiesPerTemplate)
      .refine(
        (activities) =>
          hasUniqueProjectionKeys(
            activities,
            (activity) => activity.id,
          ),
        "Activity identifiers must be unique.",
      ),
  })
  .strict()
  .superRefine((template, context) => {
    if (
      template.version >= Number.MAX_SAFE_INTEGER &&
      template.collaboration.structuralEditable
    ) {
      context.addIssue({
        code: "custom",
        path: ["collaboration", "structuralEditable"],
        message:
          "Templates at the version limit cannot be structurally edited.",
      });
    }

    if (!template.collaboration.structuralEditable) {
      template.activities.forEach((activity, index) => {
        if (
          activity.collaboration.editable ||
          activity.collaboration.removable
        ) {
          context.addIssue({
            code: "custom",
            path: ["activities", index, "collaboration"],
            message:
              "Activity eligibility requires template structural eligibility.",
          });
        }
      });
    }
  });

/* =========================================================
   Inferred shared content types
========================================================= */

export type SharedScheduleTiming = z.infer<
  typeof sharedScheduleTimingSchema
>;

export type SharedScheduleActivity = z.infer<
  typeof sharedScheduleActivitySchema
>;

export type SharedScheduleTemplateCollaboration = z.infer<
  typeof sharedScheduleTemplateCollaborationSchema
>;

export type SharedScheduleTemplateActivityCollaboration = z.infer<
  typeof sharedScheduleTemplateActivityCollaborationSchema
>;

export type SharedScheduleTemplateActivity = z.infer<
  typeof sharedScheduleTemplateActivitySchema
>;

export type SharedScheduleTemplateContent = z.infer<
  typeof sharedScheduleTemplateContentSchema
>;

/* =========================================================
   Shared schedule assignment recurrence
========================================================= */

export const sharedScheduleRecurrenceSchema = z
  .object({
    type: z.enum([
      "daily",
      "weekly",
      "date-range",
    ]),

    startDate: scheduleDateKeySchema,

    endDate: scheduleDateKeySchema.nullable(),

    daysOfWeek: z
      .array(scheduleDayOfWeekSchema)
      .max(7)
      .refine(
        hasAscendingProjectionKeys,
        "Weekdays must be unique and canonically ordered.",
      ),
  })
  .strict()
  .superRefine((recurrence, context) => {
    const result = scheduleRecurrenceSchema.safeParse({
      type: recurrence.type,

      startDate: recurrence.startDate,

      endDate: projectionNullToUndefined(
        recurrence.endDate,
      ),

      daysOfWeek:
        recurrence.daysOfWeek.length === 0
          ? undefined
          : recurrence.daysOfWeek,
    });

    if (!result.success) {
      for (const issue of result.error.issues) {
        context.addIssue({
          code: "custom",
          path: issue.path,
          message: issue.message,
        });
      }
    }
  });

/* =========================================================
   Shared schedule assignment
========================================================= */

export const sharedScheduleAssignmentStateSchema = z
  .object({
    label: projectionTrimmedStringSchema(
      SCHEDULE_LIMITS.assignmentLabel,
      1,
    ).nullable(),

    enabled: z.boolean(),

    priority: z
      .number()
      .int()
      .min(0)
      .max(SCHEDULE_LIMITS.maximumAssignmentPriority),

    recurrence: sharedScheduleRecurrenceSchema,
  })
  .strict();

export const sharedScheduleAssignmentCollaborationSchema = z
  .object({
    detailsEditable: z.boolean(),
    priorityEditable: z.boolean(),
    recurrenceEditable: z.boolean(),
    referenceDate: scheduleDateKeySchema.nullable(),
  })
  .strict();

export const sharedScheduleAssignmentContentSchema =
  sharedScheduleAssignmentStateSchema
    .extend({
      stateFingerprint: z
        .string()
        .min(1)
        .max(8192),

      collaboration:
        sharedScheduleAssignmentCollaborationSchema.optional(),
    })
    .strict()
    .superRefine((assignment, context) => {
      const collaboration = assignment.collaboration;

      if (collaboration) {
        const referenceDate = collaboration.referenceDate;

        const detailsEditable =
          referenceDate !== null &&
          assignment.enabled &&
          (
            assignment.recurrence.endDate === null ||
            assignment.recurrence.endDate >= referenceDate
          );

        const futureEditable =
          detailsEditable &&
          referenceDate !== null &&
          assignment.recurrence.startDate > referenceDate;

        if (
          collaboration.detailsEditable !== detailsEditable ||
          collaboration.priorityEditable !== futureEditable ||
          collaboration.recurrenceEditable !== futureEditable
        ) {
          context.addIssue({
            code: "custom",
            path: ["collaboration"],
            message:
              "Shared assignment collaboration eligibility does not match its state.",
          });
        }
      }

      const expectedFingerprint =
        createAssignmentStateFingerprint({
          label: assignment.label,
          enabled: assignment.enabled,
          priority: assignment.priority,
          recurrence: assignment.recurrence,
        });

      if (
        assignment.stateFingerprint !==
        expectedFingerprint
      ) {
        context.addIssue({
          code: "custom",
          path: ["stateFingerprint"],
          message:
            "Shared assignment fingerprint does not match its state.",
        });
      }
    });

/* =========================================================
   Inferred assignment content types
========================================================= */

export type SharedScheduleRecurrence = z.infer<
  typeof sharedScheduleRecurrenceSchema
>;

export type SharedScheduleAssignmentState = z.infer<
  typeof sharedScheduleAssignmentStateSchema
>;

export type SharedScheduleAssignmentContent = z.infer<
  typeof sharedScheduleAssignmentContentSchema
>;

/* =========================================================
   Shared daily activity occurrence identifiers
========================================================= */

export const sharedScheduleOccurrenceIdSchema = z
  .string()
  .refine(
    (value) => value === value.trim(),
    "Occurrence identifiers must be canonically trimmed.",
  )
  .pipe(scheduleEntityIdSchema);

/* =========================================================
   Shared activity progress
========================================================= */

export const sharedScheduleActivityProgressSchema = z
  .object({
    status: scheduleStatusSchema,

    startedAt:
      scheduleTimestampSchema.nullable(),

    completedAt:
      scheduleTimestampSchema.nullable(),

    actualDurationMinutes: z
      .number()
      .int()
      .min(0)
      .max(1440)
      .nullable(),

    completionPercentage: z
      .number()
      .min(0)
      .max(100)
      .nullable(),
  })
  .strict()
  .superRefine((progress, context) => {
    const result =
      scheduleActivityProgressSchema.safeParse({
        occurrenceId: "projection-validation",

        status: progress.status,

        startedAt:
          projectionNullToUndefined(
            progress.startedAt,
          ),

        completedAt:
          projectionNullToUndefined(
            progress.completedAt,
          ),

        actualDurationMinutes:
          projectionNullToUndefined(
            progress.actualDurationMinutes,
          ),

        completionPercentage:
          projectionNullToUndefined(
            progress.completionPercentage,
          ),
      });

    if (!result.success) {
      for (const issue of result.error.issues) {
        context.addIssue({
          code: "custom",
          path: issue.path,
          message: issue.message,
        });
      }
    }
  });

/* =========================================================
   Shared daily activity record
========================================================= */

export const sharedDailyActivityCollaborationSchema = z
  .object({
    progressEditable: z.boolean(),
    timingEditable: z.boolean(),
  })
  .strict()
  .refine(
    (eligibility) =>
      !eligibility.timingEditable ||
      eligibility.progressEditable,
    "Timing eligibility requires progress eligibility.",
  );

export const sharedDailyActivityRecordSchema = z
  .object({
    activity: sharedScheduleActivitySchema,

    occurrenceId:
      sharedScheduleOccurrenceIdSchema,

    progress:
      sharedScheduleActivityProgressSchema,

    collaboration:
      sharedDailyActivityCollaborationSchema,
  })
  .strict();

/* =========================================================
   Shared daily schedule record
========================================================= */

export const sharedDailyScheduleRecordContentSchema = z
  .object({
    dateKey: scheduleDateKeySchema,

    dayOfWeek: scheduleDayOfWeekSchema,

    timezone: scheduleTimezoneSchema,

    source: scheduleSourceSchema,

    templateName: z
      .string()
      .max(SCHEDULE_LIMITS.templateName)
      .nullable(),

    finalizedAt:
      scheduleTimestampSchema.nullable(),

    activities: z
      .array(sharedDailyActivityRecordSchema)
      .max(SCHEDULE_LIMITS.activitiesPerDay)
      .refine(
        (activities) =>
          hasUniqueProjectionKeys(
            activities,
            (record) => record.occurrenceId,
          ),
        "Activity occurrences must be unique.",
      ),
  })
  .strict();

/* =========================================================
   Inferred daily record content types
========================================================= */

export type SharedScheduleActivityProgress = z.infer<
  typeof sharedScheduleActivityProgressSchema
>;

export type SharedDailyActivityRecord = z.infer<
  typeof sharedDailyActivityRecordSchema
>;

export type SharedDailyScheduleRecordContent = z.infer<
  typeof sharedDailyScheduleRecordContentSchema
>;
