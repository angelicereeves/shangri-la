import { isScheduleColor } from "@/lib/validation/scheduleColor";
import type { ScheduleColorId } from "@/types/schedule";
import { z } from "zod";

import { SCHEDULE_LINKED_FEATURE_IDS } from "@/types/features";

import {
  SCHEDULE_CATEGORY_IDS,
  SCHEDULE_ICON_IDS,
  SCHEDULE_TEMPLATE_TYPES,
  SCHEDULE_VIEW_IDS,
} from "@/types/schedule";

import {
  SCHEDULE_LIMITS,
} from "@/config/schedule";

import {
  SCHEDULE_RECONCILIATION_LIMITS,
} from "@/config/scheduleReconciliation";

/* =========================================================
   Shared primitive schemas
========================================================= */

export const scheduleEntityIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(150)
  .refine(
    (value) => !value.includes("/"),
    "Identifiers cannot contain slashes."
  );

export const scheduleDateKeySchema = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}$/,
    "Enter a valid date."
  )
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);

    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, "Enter a valid calendar date.");

export const scheduleTimeSchema = z
  .string()
  .regex(
    /^([01]\d|2[0-3]):[0-5]\d$/,
    "Enter a valid time."
  );

export const scheduleTimestampSchema = z
  .string()
  .datetime();

export const scheduleTimezoneSchema = z
  .string()
  .min(1)
  .max(100)
  .refine((timezone) => {
    try {
      new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
      });

      return true;
    } catch {
      return false;
    }
  }, "Select a valid timezone.");

export const scheduleDayOfWeekSchema = z.enum([
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
]);

export const scheduleCategorySchema = z.enum(
  SCHEDULE_CATEGORY_IDS
);

export const scheduleColorSchema =
  z.custom<ScheduleColorId>(
    isScheduleColor,
    "Invalid schedule color."
  );

export const scheduleIconSchema = z.enum(
  SCHEDULE_ICON_IDS
);

export const schedulePrioritySchema = z.enum([
  "low",
  "medium",
  "high",
]);

export const scheduleStatusSchema = z.enum([
  "pending",
  "in-progress",
  "completed",
  "partially-completed",
  "skipped",
  "cancelled",
]);

export const scheduleTemplateTypeSchema = z.enum(
  SCHEDULE_TEMPLATE_TYPES
);

export const scheduleViewSchema = z.enum(
  SCHEDULE_VIEW_IDS
);

export const scheduleSourceSchema = z.enum([
  "template",
  "override",
  "custom",
  "empty",
]);

const durationSchema = z
  .number()
  .int()
  .min(SCHEDULE_LIMITS.minimumDurationMinutes)
  .max(SCHEDULE_LIMITS.maximumDurationMinutes);

/* =========================================================
   Timing validation
========================================================= */

function timeToMinutes(time: string): number {
  const [hours, minutes] = time
    .split(":")
    .map(Number);

  return hours * 60 + minutes;
}

export const scheduleActivityTimingSchema = z
  .object({
    mode: z.enum([
      "fixed",
      "flexible",
      "all-day",
    ]),

    startTime: scheduleTimeSchema.optional(),

    endTime: scheduleTimeSchema.optional(),

    durationMinutes: durationSchema.optional(),

    endsNextDay: z.boolean().optional(),
  })
  .strict()
  .superRefine((timing, context) => {
    if (timing.mode === "fixed") {
      if (!timing.startTime) {
        context.addIssue({
          code: "custom",
          path: ["startTime"],
          message: "Select a start time.",
        });
      }

      if (!timing.endTime) {
        context.addIssue({
          code: "custom",
          path: ["endTime"],
          message: "Select an end time.",
        });
      }

      if (!timing.startTime || !timing.endTime) {
        return;
      }

      const start = timeToMinutes(timing.startTime);
      const end = timeToMinutes(timing.endTime);

      const duration =
        end -
        start +
        (timing.endsNextDay ? 1440 : 0);

      if (duration <= 0 || duration > 1440) {
        context.addIssue({
          code: "custom",
          path: ["endTime"],
          message:
            "The activity must have a duration between 1 minute and 24 hours.",
        });
      }

      if (
        timing.durationMinutes !== undefined &&
        timing.durationMinutes !== duration
      ) {
        context.addIssue({
          code: "custom",
          path: ["durationMinutes"],
          message:
            "The duration must match the selected start and end times.",
        });
      }
    }

    if (timing.mode === "flexible") {
      if (timing.durationMinutes === undefined) {
        context.addIssue({
          code: "custom",
          path: ["durationMinutes"],
          message: "Enter an estimated duration.",
        });
      }
    }

    if (timing.mode !== "fixed") {
      if (timing.startTime !== undefined) {
        context.addIssue({
          code: "custom",
          path: ["startTime"],
          message:
            "Only fixed-time activities have a start time.",
        });
      }

      if (timing.endTime !== undefined) {
        context.addIssue({
          code: "custom",
          path: ["endTime"],
          message:
            "Only fixed-time activities have an end time.",
        });
      }

      if (timing.endsNextDay === true) {
        context.addIssue({
          code: "custom",
          path: ["endsNextDay"],
          message:
            "Only fixed-time activities can end the following day.",
        });
      }
    }

    if (
      timing.mode === "all-day" &&
      timing.durationMinutes !== undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["durationMinutes"],
        message:
          "All-day activities do not have a fixed duration.",
      });
    }
  });

/* =========================================================
   Linked feature validation
========================================================= */

export const scheduleActivityLinkSchema = z
  .object({
    feature: z.enum(SCHEDULE_LINKED_FEATURE_IDS),

    entityType: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .optional(),

    entityId: scheduleEntityIdSchema.optional(),

    autoComplete: z.boolean(),
  })
  .strict()
  .superRefine((link, context) => {
    if (
      link.entityId !== undefined &&
      link.entityType === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["entityType"],
        message:
          "An entity type is required when linking a specific record.",
      });
    }
  });

/* =========================================================
   Reminder validation
========================================================= */

export const scheduleReminderSchema = z
  .object({
    enabled: z.boolean(),

    minutesBefore: z
      .number()
      .int()
      .min(0)
      .max(SCHEDULE_LIMITS.maximumReminderMinutes),
  })
  .strict();

/* =========================================================
   Activity input validation
========================================================= */

const scheduleActivityInputObject = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Enter an activity name.")
      .max(SCHEDULE_LIMITS.activityTitle),

    description: z
      .string()
      .trim()
      .max(SCHEDULE_LIMITS.activityDescription)
      .optional(),

    category: scheduleCategorySchema,

    color: scheduleColorSchema,

    icon: scheduleIconSchema,

    timing: scheduleActivityTimingSchema,

    priority: schedulePrioritySchema,

    optional: z.boolean(),

    notes: z
      .string()
      .trim()
      .max(SCHEDULE_LIMITS.activityNotes)
      .optional(),

    sortOrder: z
      .number()
      .int()
      .min(0)
      .max(SCHEDULE_LIMITS.maximumSortOrder),

    link: scheduleActivityLinkSchema.optional(),

    reminder: scheduleReminderSchema.optional(),
  })
  .strict();

export const createScheduleActivitySchema =
  scheduleActivityInputObject.extend({
    link: scheduleActivityLinkSchema
      .refine((link) => link.feature !== "library", "Library is no longer available for new links.")
      .optional(),
  }).superRefine(
    (activity, context) => {
      if (
        activity.reminder?.enabled &&
        activity.timing.mode !== "fixed"
      ) {
        context.addIssue({
          code: "custom",
          path: ["reminder", "enabled"],
          message:
            "Time-based reminders require a fixed start time.",
        });
      }
    }
  );

export const updateScheduleActivitySchema =
  scheduleActivityInputObject.partial();

/* =========================================================
   Complete activity validation
========================================================= */

const scheduleActivityObject =
  scheduleActivityInputObject.extend({
    id: scheduleEntityIdSchema,

    createdAt: scheduleTimestampSchema,

    updatedAt: scheduleTimestampSchema,
  });

export const scheduleActivitySchema =
  scheduleActivityObject.superRefine(
    (activity, context) => {
      if (
        activity.reminder?.enabled &&
        activity.timing.mode !== "fixed"
      ) {
        context.addIssue({
          code: "custom",
          path: ["reminder", "enabled"],
          message:
            "Time-based reminders require a fixed start time.",
        });
      }
    }
  );

/* =========================================================
   Activity collection validation
========================================================= */

const templateActivitiesSchema = z
  .array(scheduleActivitySchema)
  .max(SCHEDULE_LIMITS.activitiesPerTemplate)
  .refine(
    (activities) =>
      new Set(
        activities.map((activity) => activity.id)
      ).size === activities.length,
    "Activity identifiers must be unique."
  );

const dailyActivitiesSchema = z
  .array(scheduleActivitySchema)
  .max(SCHEDULE_LIMITS.activitiesPerDay)
  .refine(
    (activities) =>
      new Set(
        activities.map((activity) => activity.id)
      ).size === activities.length,
    "Activity identifiers must be unique."
  );

/* =========================================================
   Template validation
========================================================= */

export const createScheduleTemplateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter a template name.")
      .max(SCHEDULE_LIMITS.templateName),

    description: z
      .string()
      .trim()
      .max(SCHEDULE_LIMITS.templateDescription)
      .optional(),

    type: scheduleTemplateTypeSchema,

    color: scheduleColorSchema,

    icon: scheduleIconSchema,

    activities: templateActivitiesSchema,

    archived: z.boolean(),

    sourceTemplateId:
      scheduleEntityIdSchema.optional(),
  })
  .strict();

export const updateScheduleTemplateSchema =
  createScheduleTemplateSchema.partial();

export const scheduleTemplateSchema =
  createScheduleTemplateSchema.extend({
    id: scheduleEntityIdSchema,

    userId: scheduleEntityIdSchema,

    version: z.number().int().min(1),

    createdAt: scheduleTimestampSchema,

    updatedAt: scheduleTimestampSchema,
  });

/* =========================================================
   Recurrence validation
========================================================= */

export const scheduleRecurrenceSchema = z
  .object({
    type: z.enum([
      "daily",
      "weekly",
      "date-range",
    ]),

    daysOfWeek: z
      .array(scheduleDayOfWeekSchema)
      .max(7)
      .refine(
        (days) =>
          new Set(days).size === days.length,
        "Days must be unique."
      )
      .optional(),

    startDate: scheduleDateKeySchema,

    endDate: scheduleDateKeySchema.optional(),
  })
  .strict()
  .superRefine((recurrence, context) => {
    if (
      recurrence.type === "weekly" &&
      !recurrence.daysOfWeek?.length
    ) {
      context.addIssue({
        code: "custom",
        path: ["daysOfWeek"],
        message:
          "Select at least one recurring day.",
      });
    }

    if (
      recurrence.type !== "weekly" &&
      recurrence.daysOfWeek?.length
    ) {
      context.addIssue({
        code: "custom",
        path: ["daysOfWeek"],
        message:
          "Specific weekdays are only used with weekly recurrence.",
      });
    }

    if (
      recurrence.type === "date-range" &&
      !recurrence.endDate
    ) {
      context.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "Select an end date.",
      });
    }

    if (
      recurrence.endDate &&
      recurrence.endDate < recurrence.startDate
    ) {
      context.addIssue({
        code: "custom",
        path: ["endDate"],
        message:
          "The end date cannot be before the start date.",
      });
    }
  });

/* =========================================================
   Assignment validation
========================================================= */

export const createScheduleAssignmentSchema = z
  .object({
    templateId: scheduleEntityIdSchema,

    recurrence: scheduleRecurrenceSchema,

    enabled: z.boolean(),

    priority: z
      .number()
      .int()
      .min(0)
      .max(
        SCHEDULE_LIMITS.maximumAssignmentPriority
      ),

    label: z
      .string()
      .trim()
      .max(SCHEDULE_LIMITS.assignmentLabel)
      .optional(),
  })
  .strict();

export const updateScheduleAssignmentSchema =
  createScheduleAssignmentSchema.partial();

export const scheduleAssignmentSchema =
  createScheduleAssignmentSchema.extend({
    id: scheduleEntityIdSchema,

    userId: scheduleEntityIdSchema,

    createdAt: scheduleTimestampSchema,

    updatedAt: scheduleTimestampSchema,
  });

/* =========================================================
   Activity override validation
========================================================= */

export const scheduleActivityOverrideSchema = z
  .object({
    activityId: scheduleEntityIdSchema,

    action: z.enum(["update", "remove"]),

    changes:
      updateScheduleActivitySchema.optional(),
  })
  .strict()
  .superRefine((override, context) => {
    if (
      override.action === "update" &&
      (
        !override.changes ||
        Object.keys(override.changes).length === 0
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["changes"],
        message:
          "An update must contain at least one change.",
      });
    }

    if (
      override.action === "remove" &&
      override.changes !== undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["changes"],
        message:
          "Removed activities cannot contain additional changes.",
      });
    }
  });

/* =========================================================
   Daily override validation
========================================================= */

const scheduleOverrideObject = z
  .object({
    dateKey: scheduleDateKeySchema,

    mode: z.enum([
      "modify",
      "replace-template",
      "custom",
      "clear",
    ]),

    replacementTemplateId:
      scheduleEntityIdSchema.optional(),

    activityOverrides: z
      .array(scheduleActivityOverrideSchema)
      .max(SCHEDULE_LIMITS.activitiesPerDay)
      .refine(
        (overrides) =>
          new Set(
            overrides.map(
              (override) => override.activityId
            )
          ).size === overrides.length,
        "Each activity may only have one override."
      ),

    addedActivities: dailyActivitiesSchema,

    customActivities:
      dailyActivitiesSchema.optional(),

    reason: z
      .string()
      .trim()
      .max(SCHEDULE_LIMITS.overrideReason)
      .optional(),
  })
  .strict();

function validateOverrideMode(
  override: z.infer<typeof scheduleOverrideObject>,
  context: z.RefinementCtx
) {
  if (
    override.mode === "replace-template" &&
    !override.replacementTemplateId
  ) {
    context.addIssue({
      code: "custom",
      path: ["replacementTemplateId"],
      message: "Select a replacement template.",
    });
  }

  if (
    override.mode !== "replace-template" &&
    override.replacementTemplateId !== undefined
  ) {
    context.addIssue({
      code: "custom",
      path: ["replacementTemplateId"],
      message:
        "A replacement template is not used in this override mode.",
    });
  }

  if (
    override.mode === "custom" &&
    override.customActivities === undefined
  ) {
    context.addIssue({
      code: "custom",
      path: ["customActivities"],
      message:
        "Provide the activities for this custom day.",
    });
  }

  if (
    override.mode !== "custom" &&
    override.customActivities !== undefined
  ) {
    context.addIssue({
      code: "custom",
      path: ["customActivities"],
      message:
        "Custom activities are only used in custom mode.",
    });
  }

  if (
    override.mode !== "modify" &&
    (
      override.activityOverrides.length > 0 ||
      override.addedActivities.length > 0
    )
  ) {
    context.addIssue({
      code: "custom",
      path: ["activityOverrides"],
      message:
        "Individual activity changes require modify mode.",
    });
  }
}

export const createScheduleOverrideSchema =
  scheduleOverrideObject.superRefine(
    validateOverrideMode
  );

export const updateScheduleOverrideSchema =
  scheduleOverrideObject
    .omit({ dateKey: true })
    .partial();

export const scheduleOverrideSchema =
  scheduleOverrideObject
    .extend({
      id: scheduleEntityIdSchema,

      userId: scheduleEntityIdSchema,

      createdAt: scheduleTimestampSchema,

      updatedAt: scheduleTimestampSchema,
    })
    .superRefine((override, context) => {
      validateOverrideMode(override, context);

      if (override.id !== override.dateKey) {
        context.addIssue({
          code: "custom",
          path: ["id"],
          message:
            "The override identifier must match its date.",
        });
      }
    });

/* =========================================================
   Activity progress validation
========================================================= */

const scheduleActivityProgressObject = z
  .object({
    occurrenceId: scheduleEntityIdSchema,

    status: scheduleStatusSchema,

    startedAt:
      scheduleTimestampSchema.optional(),

    completedAt:
      scheduleTimestampSchema.optional(),

    statusUpdatedAt:
      scheduleTimestampSchema.optional(),

    actualDurationMinutes: z
      .number()
      .int()
      .min(0)
      .max(1440)
      .optional(),

    completionPercentage: z
      .number()
      .min(0)
      .max(100)
      .optional(),

    notes: z
      .string()
      .trim()
      .max(SCHEDULE_LIMITS.progressNotes)
      .optional(),

    linkedRecordId:
      scheduleEntityIdSchema.optional(),
  })
  .strict();

export const scheduleActivityProgressSchema =
  scheduleActivityProgressObject.superRefine(
    (progress, context) => {
      if (
        progress.startedAt &&
        progress.completedAt &&
        Date.parse(progress.completedAt) <
          Date.parse(progress.startedAt)
      ) {
        context.addIssue({
          code: "custom",
          path: ["completedAt"],
          message:
            "Completion cannot occur before the activity starts.",
        });
      }

      if (
        progress.status === "completed" &&
        progress.completionPercentage !== undefined &&
        progress.completionPercentage !== 100
      ) {
        context.addIssue({
          code: "custom",
          path: ["completionPercentage"],
          message:
            "Completed activities must have 100% completion.",
        });
      }

      if (
        progress.status === "partially-completed" &&
        progress.completionPercentage !== undefined &&
        (
          progress.completionPercentage <= 0 ||
          progress.completionPercentage >= 100
        )
      ) {
        context.addIssue({
          code: "custom",
          path: ["completionPercentage"],
          message:
            "Partial completion must be between 0% and 100%.",
        });
      }
    }
  );

export const updateScheduleActivityProgressSchema =
  scheduleActivityProgressObject
    .omit({ occurrenceId: true })
    .partial();

/* =========================================================
   Resolved activity validation
========================================================= */

export const resolvedScheduleActivitySchema =
  scheduleActivityObject
    .extend({
      occurrenceId: scheduleEntityIdSchema,

      sourceActivityId:
        scheduleEntityIdSchema.optional(),

      sourceTemplateId:
        scheduleEntityIdSchema.optional(),

      isOverride: z.boolean(),
    })
    .superRefine((activity, context) => {
      if (
        activity.reminder?.enabled &&
        activity.timing.mode !== "fixed"
      ) {
        context.addIssue({
          code: "custom",
          path: ["reminder", "enabled"],
          message:
            "Time-based reminders require a fixed start time.",
        });
      }
    });

/* =========================================================
   Daily activity record validation
========================================================= */

export const dailyActivityRecordSchema = z
  .object({
    activity: resolvedScheduleActivitySchema,

    progress: scheduleActivityProgressSchema,
  })
  .strict()
  .superRefine((record, context) => {
    if (
      record.activity.occurrenceId !==
      record.progress.occurrenceId
    ) {
      context.addIssue({
        code: "custom",
        path: ["progress", "occurrenceId"],
        message:
          "Activity and progress identifiers must match.",
      });
    }
  });

/* =========================================================
   Resolved schedule validation
========================================================= */

const scheduleSourceFields = {
  dateKey: scheduleDateKeySchema,

  dayOfWeek: scheduleDayOfWeekSchema,

  timezone: scheduleTimezoneSchema,

  source: scheduleSourceSchema,

  templateId:
    scheduleEntityIdSchema.optional(),

  templateName: z
    .string()
    .max(SCHEDULE_LIMITS.templateName)
    .optional(),

  templateVersion: z
    .number()
    .int()
    .min(1)
    .optional(),

  assignmentId:
    scheduleEntityIdSchema.optional(),

  overrideId:
    scheduleEntityIdSchema.optional(),
};

export const resolvedDailyScheduleSchema = z
  .object({
    ...scheduleSourceFields,

    activities: z
      .array(resolvedScheduleActivitySchema)
      .max(SCHEDULE_LIMITS.activitiesPerDay)
      .refine(
        (activities) =>
          new Set(
            activities.map(
              (activity) => activity.occurrenceId
            )
          ).size === activities.length,
        "Activity occurrences must be unique."
      ),
  })
  .strict();

/* =========================================================
   Reconciliation validation
========================================================= */

export const scheduleEditScopeSchema = z.enum([
  "this-day",
  "this-and-future",
  "template",
]);

export const reconciliationReasonSchema = z
  .string()
  .trim()
  .max(
    SCHEDULE_RECONCILIATION_LIMITS.reasonLength
  );

export const removedDailyActivityRecordSchema = z
  .object({
    record: dailyActivityRecordSchema,

    removedAt: scheduleTimestampSchema,

    reason: reconciliationReasonSchema.optional(),
  })
  .strict();

export const removedDailyActivitiesSchema = z
  .array(removedDailyActivityRecordSchema)
  .max(
    SCHEDULE_RECONCILIATION_LIMITS.removedActivitiesPerDay
  )
  .refine(
    (activities) =>
      new Set(
        activities.map(
          (item) =>
            item.record.activity.occurrenceId
        )
      ).size === activities.length,
    "Removed activity occurrences must be unique."
  );

export const scheduleReconciliationMetadataSchema = z
  .object({
    revision: z
      .number()
      .int()
      .min(1)
      .max(
        SCHEDULE_RECONCILIATION_LIMITS.maximumRevision
      ),

    lastReconciledAt: scheduleTimestampSchema,

    lastEditScope: scheduleEditScopeSchema,

    reason: reconciliationReasonSchema.optional(),
  })
  .strict();

/* =========================================================
   Daily schedule record validation
========================================================= */

export const dailyScheduleRecordSchema = z
  .object({
    ...scheduleSourceFields,

    id: scheduleEntityIdSchema,

    userId: scheduleEntityIdSchema,

    activities: z
      .array(dailyActivityRecordSchema)
      .max(SCHEDULE_LIMITS.activitiesPerDay)
      .refine(
        (records) =>
          new Set(
            records.map(
              (record) =>
                record.activity.occurrenceId
            )
          ).size === records.length,
        "Activity occurrences must be unique."
      ),

    removedActivities:
      removedDailyActivitiesSchema.optional(),

    reconciliation:
      scheduleReconciliationMetadataSchema.optional(),

    notes: z
      .string()
      .trim()
      .max(SCHEDULE_LIMITS.dailyNotes)
      .optional(),

    finalizedAt:
      scheduleTimestampSchema.optional(),

    createdAt: scheduleTimestampSchema,

    updatedAt: scheduleTimestampSchema,
  })
  .strict()
  .superRefine((record, context) => {
    if (record.id !== record.dateKey) {
      context.addIssue({
        code: "custom",
        path: ["id"],
        message:
          "The daily record identifier must match its date.",
      });
    }

    const activeOccurrenceIds = new Set(
      record.activities.map(
        (item) => item.activity.occurrenceId
      )
    );

    for (
      const [index, removed] of
      (record.removedActivities ?? []).entries()
    ) {
      if (
        activeOccurrenceIds.has(
          removed.record.activity.occurrenceId
        )
      ) {
        context.addIssue({
          code: "custom",

          path: [
            "removedActivities",
            index,
            "record",
            "activity",
            "occurrenceId",
          ],

          message:
            "An activity cannot exist in both the active schedule and removed activity history.",
        });
      }
    }

    if (
      (record.removedActivities?.length ?? 0) > 0 &&
      !record.reconciliation
    ) {
      context.addIssue({
        code: "custom",

        path: ["reconciliation"],

        message:
          "Removed activity history requires reconciliation metadata.",
      });
    }
  });

/* =========================================================
   Inferred form types
========================================================= */

export type ScheduleActivityFormValues = z.infer<
  typeof createScheduleActivitySchema
>;

export type ScheduleTemplateFormValues = z.infer<
  typeof createScheduleTemplateSchema
>;

export type ScheduleAssignmentFormValues = z.infer<
  typeof createScheduleAssignmentSchema
>;

export type ScheduleOverrideFormValues = z.infer<
  typeof createScheduleOverrideSchema
>;

export type ScheduleActivityProgressValues = z.infer<
  typeof scheduleActivityProgressSchema
>;
