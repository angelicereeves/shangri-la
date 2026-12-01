import { z } from "zod";

import {
  scheduleDateKeySchema,
  scheduleEntityIdSchema,
  scheduleActivitySchema,
  createScheduleActivitySchema,
  updateScheduleActivitySchema,
  scheduleOverrideSchema,
  resolvedDailyScheduleSchema,
  reconciliationReasonSchema,
} from "@/lib/validation/schedule";

import {
  scheduleRevisionSnapshotSchema,
  scheduleRevisionNumberSchema,
} from "@/lib/validation/scheduleRevision";

import {
  SCHEDULE_EDITING_LIMITS,
} from "@/config/scheduleEditing";

import {
  SCHEDULE_LIMITS,
} from "@/config/schedule";

/* =========================================================
   Shared editing validation
========================================================= */

const editingTimestampSchema = z
  .string()
  .datetime();

const editingTimezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine(
    (timezone) => {
      try {
        new Intl.DateTimeFormat("en-US", {
          timeZone: timezone,
        });

        return true;
      } catch {
        return false;
      }
    },
    {
      message: "The timezone is invalid.",
    }
  );

export const dateSpecificScheduleEditScopeSchema =
  z.literal("this-day");

/* =========================================================
   Add activity operation
========================================================= */

export const addScheduleActivityOperationSchema =
  z
    .object({
      type: z.literal("add-activity"),

      activity: createScheduleActivitySchema,
    })
    .strict();

/* =========================================================
   Update activity operation
========================================================= */

export const updateScheduleActivityOperationSchema =
  z
    .object({
      type: z.literal("update-activity"),

      occurrenceId: scheduleEntityIdSchema,

      changes: updateScheduleActivitySchema,
    })
    .strict();

/* =========================================================
   Remove activity operation
========================================================= */

export const removeScheduleActivityOperationSchema =
  z
    .object({
      type: z.literal("remove-activity"),

      occurrenceId: scheduleEntityIdSchema,
    })
    .strict();

/* =========================================================
   Restore activity operation
========================================================= */

export const restoreScheduleActivityOperationSchema =
  z
    .object({
      type: z.literal("restore-activity"),

      activityId: scheduleEntityIdSchema,
    })
    .strict();

/* =========================================================
   Replace template operation
========================================================= */

export const replaceScheduleTemplateOperationSchema =
  z
    .object({
      type: z.literal("replace-template"),

      templateId: scheduleEntityIdSchema,
    })
    .strict();

/* =========================================================
   Custom schedule operation
========================================================= */

export const customScheduleOperationSchema =
  z
    .object({
      type: z.literal("custom-schedule"),

      activities: z
        .array(scheduleActivitySchema)
        .max(SCHEDULE_LIMITS.activitiesPerDay)
        .refine(
          (activities) =>
            new Set(
              activities.map(
                (activity) => activity.id
              )
            ).size === activities.length,
          {
            message:
              "The custom schedule contains duplicate activity identifiers.",
          }
        ),
    })
    .strict();

/* =========================================================
   Clear schedule operation
========================================================= */

export const clearScheduleOperationSchema =
  z
    .object({
      type: z.literal("clear-schedule"),
    })
    .strict();

/* =========================================================
   Restore schedule operation
========================================================= */

export const restoreScheduleOperationSchema =
  z
    .object({
      type: z.literal("restore-schedule"),
    })
    .strict();

/* =========================================================
   Schedule editing operation union
========================================================= */

export const scheduleEditOperationSchema =
  z.discriminatedUnion("type", [
    addScheduleActivityOperationSchema,

    updateScheduleActivityOperationSchema,

    removeScheduleActivityOperationSchema,

    restoreScheduleActivityOperationSchema,

    replaceScheduleTemplateOperationSchema,

    customScheduleOperationSchema,

    clearScheduleOperationSchema,

    restoreScheduleOperationSchema,
  ]);

/* =========================================================
   Date-specific editing request
========================================================= */

export const dateSpecificScheduleEditRequestSchema =
  z
    .object({
      dateKey: scheduleDateKeySchema,

      timezone: editingTimezoneSchema,

      scope: dateSpecificScheduleEditScopeSchema,

      operation: scheduleEditOperationSchema,

      reason: reconciliationReasonSchema.optional(),
    })
    .strict();

/* =========================================================
   Daily record timestamp precision
========================================================= */

const firestoreTimestampSecondsSchema = z
  .number()
  .int()
  .min(-62135596800)
  .max(253402300799);

const firestoreTimestampNanosecondsSchema = z
  .number()
  .int()
  .min(0)
  .max(999999999);

/* =========================================================
   Daily record version snapshot
========================================================= */

const missingDailyRecordVersionSchema =
  z
    .object({
      exists: z.literal(false),
    })
    .strict();

const existingDailyRecordVersionSchema =
  z
    .object({
      exists: z.literal(true),

      updatedAt: editingTimestampSchema,

      updatedAtSeconds:
        firestoreTimestampSecondsSchema,

      updatedAtNanoseconds:
        firestoreTimestampNanosecondsSchema,

      reconciliationRevision:
        scheduleRevisionNumberSchema,
    })
    .strict();

export const dailyRecordVersionSnapshotSchema =
  z
    .discriminatedUnion("exists", [
      missingDailyRecordVersionSchema,

      existingDailyRecordVersionSchema,
    ])
    .superRefine((snapshot, context) => {
      if (!snapshot.exists) {
        return;
      }

      const expectedMilliseconds =
        snapshot.updatedAtSeconds * 1000 +
        Math.floor(
          snapshot.updatedAtNanoseconds /
            1000000
        );

      const actualMilliseconds =
        Date.parse(snapshot.updatedAt);

      if (
        expectedMilliseconds !==
        actualMilliseconds
      ) {
        context.addIssue({
          code: "custom",

          path: ["updatedAt"],

          message:
            "The timestamp does not match its stored precision.",
        });
      }
    });

/* =========================================================
   Proposed override actions
========================================================= */

const saveProposedOverrideSchema =
  z
    .object({
      type: z.literal("save"),

      override: scheduleOverrideSchema,
    })
    .strict();

const deleteProposedOverrideSchema =
  z
    .object({
      type: z.literal("delete"),
    })
    .strict();

const noProposedOverrideSchema =
  z
    .object({
      type: z.literal("none"),
    })
    .strict();

export const proposedScheduleOverrideActionSchema =
  z.discriminatedUnion("type", [
    saveProposedOverrideSchema,

    deleteProposedOverrideSchema,

    noProposedOverrideSchema,
  ]);

/* =========================================================
   Proposed schedule edit
========================================================= */

export const proposedScheduleEditSchema =
  z
    .object({
      request:
        dateSpecificScheduleEditRequestSchema,

      overrideAction:
        proposedScheduleOverrideActionSchema,

      schedule:
        resolvedDailyScheduleSchema,

      hasStructuralChanges: z.boolean(),
    })
    .strict()
    .superRefine((proposal, context) => {
      /* ---------------------------------------------------
         Validate the proposed schedule date
      --------------------------------------------------- */

      if (
        proposal.schedule.dateKey !==
        proposal.request.dateKey
      ) {
        context.addIssue({
          code: "custom",

          path: ["schedule", "dateKey"],

          message:
            "The proposed schedule date does not match the editing request.",
        });
      }

      /* ---------------------------------------------------
         Validate the proposed schedule timezone
      --------------------------------------------------- */

      if (
        proposal.schedule.timezone !==
        proposal.request.timezone
      ) {
        context.addIssue({
          code: "custom",

          path: ["schedule", "timezone"],

          message:
            "The proposed schedule timezone does not match the editing request.",
        });
      }

      /* ---------------------------------------------------
         Validate a proposed override
      --------------------------------------------------- */

      if (
        proposal.overrideAction.type ===
        "save"
      ) {
        const override =
          proposal.overrideAction.override;

        if (
          override.dateKey !==
          proposal.request.dateKey
        ) {
          context.addIssue({
            code: "custom",

            path: [
              "overrideAction",
              "override",
              "dateKey",
            ],

            message:
              "The proposed override date does not match the editing request.",
          });
        }
      }

      /* ---------------------------------------------------
         Validate structural change consistency
      --------------------------------------------------- */

      const hasOverrideMutation =
        proposal.overrideAction.type !==
        "none";

      if (
        proposal.hasStructuralChanges !==
        hasOverrideMutation
      ) {
        context.addIssue({
          code: "custom",

          path: ["hasStructuralChanges"],

          message:
            "The structural change indicator does not match the proposed override action.",
        });
      }
    });

/* =========================================================
   Editing preview version
========================================================= */

export const scheduleEditPreviewVersionSchema =
  z
    .object({
      schedule:
        scheduleRevisionSnapshotSchema,

      record:
        dailyRecordVersionSnapshotSchema,
    })
    .strict();

/* =========================================================
   Confirmed removal identifiers
========================================================= */

export const confirmedRemovalIdsSchema =
  z
    .array(scheduleEntityIdSchema)
    .max(
      SCHEDULE_EDITING_LIMITS
        .maximumConfirmationIds
    )
    .refine(
      (identifiers) =>
        new Set(identifiers).size ===
        identifiers.length,
      {
        message:
          "Removal confirmations contain duplicate identifiers.",
      }
    );

/* =========================================================
   Proposal fingerprint
========================================================= */

export const proposalFingerprintSchema =
  z
    .string()
    .min(1)
    .max(
      SCHEDULE_EDITING_LIMITS
        .maximumFingerprintLength
    );

/* =========================================================
   Preview lifetime validation
========================================================= */

export const scheduleEditPreviewLifetimeSchema =
  z
    .object({
      generatedAt:
        editingTimestampSchema,

      expiresAt:
        editingTimestampSchema,
    })
    .strict()
    .superRefine((lifetime, context) => {
      const generatedAt =
        Date.parse(lifetime.generatedAt);

      const expiresAt =
        Date.parse(lifetime.expiresAt);

      if (expiresAt <= generatedAt) {
        context.addIssue({
          code: "custom",

          path: ["expiresAt"],

          message:
            "The preview must expire after it is generated.",
        });

        return;
      }

      if (
        expiresAt - generatedAt >
        SCHEDULE_EDITING_LIMITS
          .previewLifetimeMs
      ) {
        context.addIssue({
          code: "custom",

          path: ["expiresAt"],

          message:
            "The preview lifetime exceeds the allowed duration.",
        });
      }
    });