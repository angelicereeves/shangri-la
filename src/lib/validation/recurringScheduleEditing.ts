import { z } from "zod";

import {
  scheduleDateKeySchema,
  scheduleEntityIdSchema,
  scheduleActivitySchema,
  scheduleTemplateSchema,
  scheduleAssignmentSchema,
  resolvedDailyScheduleSchema,
  createScheduleActivitySchema,
  updateScheduleActivitySchema,
  reconciliationReasonSchema,
} from "@/lib/validation/schedule";

import {
  RECURRING_SCHEDULE_EDITING_LIMITS,
} from "@/config/recurringScheduleEditing";

/* =========================================================
   Timezone validation
========================================================= */

const recurringTimezoneSchema = z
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
      message: "The schedule timezone is invalid.",
    }
  );

/* =========================================================
   Recurring editing scope
========================================================= */

export const recurringScheduleEditScopeSchema =
  z.literal("this-and-future");

/* =========================================================
   Add activity operation
========================================================= */

export const recurringAddActivitySchema =
  z.strictObject({
    type: z.literal("add-activity"),

    activity: createScheduleActivitySchema,
  });

/* =========================================================
   Update activity operation
========================================================= */

export const recurringUpdateActivitySchema =
  z.strictObject({
    type: z.literal("update-activity"),

    occurrenceId: scheduleEntityIdSchema,

    changes: updateScheduleActivitySchema,
  });

/* =========================================================
   Remove activity operation
========================================================= */

export const recurringRemoveActivitySchema =
  z.strictObject({
    type: z.literal("remove-activity"),

    occurrenceId: scheduleEntityIdSchema,
  });

/* =========================================================
   Recurring editing operation
========================================================= */

export const recurringScheduleEditOperationSchema =
  z.discriminatedUnion("type", [
    recurringAddActivitySchema,

    recurringUpdateActivitySchema,

    recurringRemoveActivitySchema,
  ]);

/* =========================================================
   Recurring editing request
========================================================= */

export const recurringScheduleEditRequestSchema =
  z.strictObject({
    dateKey: scheduleDateKeySchema,

    timezone: recurringTimezoneSchema,

    scope: recurringScheduleEditScopeSchema,

    operation:
      recurringScheduleEditOperationSchema,

    reason:
      reconciliationReasonSchema.optional(),
  });

/* =========================================================
   Assignment transition
========================================================= */

export const recurringAssignmentTransitionSchema =
  z.enum([
    "split",
    "replace",
  ]);

/* =========================================================
   Activity identity
========================================================= */

export const recurringActivityIdentitySchema =
  z.strictObject({
    activityId: scheduleEntityIdSchema,

    previousOccurrenceId:
      scheduleEntityIdSchema,

    nextOccurrenceId:
      scheduleEntityIdSchema,
  });

/* =========================================================
   Activity identity collection
========================================================= */

export const recurringActivityIdentitiesSchema =
  z
    .array(recurringActivityIdentitySchema)
    .max(
      RECURRING_SCHEDULE_EDITING_LIMITS
        .maximumActivityIdentities
    )
    .superRefine((identities, context) => {
      const activityIds = new Set<string>();

      const previousIds = new Set<string>();

      const nextIds = new Set<string>();

      identities.forEach((identity, index) => {
        if (
          activityIds.has(identity.activityId) ||
          previousIds.has(
            identity.previousOccurrenceId
          ) ||
          nextIds.has(
            identity.nextOccurrenceId
          )
        ) {
          context.addIssue({
            code: "custom",

            path: [index],

            message:
              "Activity identity mappings must be unique.",
          });
        }

        activityIds.add(identity.activityId);

        previousIds.add(
          identity.previousOccurrenceId
        );

        nextIds.add(
          identity.nextOccurrenceId
        );
      });
    });

/* =========================================================
   Recurring editing proposal
========================================================= */

export const recurringScheduleEditProposalSchema =
  z
    .strictObject({
      request:
        recurringScheduleEditRequestSchema,

      transition:
        recurringAssignmentTransitionSchema,

      originalTemplate:
        scheduleTemplateSchema,

      originalAssignment:
        scheduleAssignmentSchema,

      revisedTemplate:
        scheduleTemplateSchema,

      previousAssignment:
        scheduleAssignmentSchema,

      futureAssignment:
        scheduleAssignmentSchema,

      schedule:
        resolvedDailyScheduleSchema,

      activityIdentities:
        recurringActivityIdentitiesSchema,

      generatedActivity:
        scheduleActivitySchema.optional(),

      hasChanges: z.boolean(),
    })
    .superRefine((proposal, context) => {
      const addIssue = (
        path: string[],
        message: string
      ) => {
        context.addIssue({
          code: "custom",

          path,

          message,
        });
      };

      const uid =
        proposal.originalTemplate.userId;

      /* ---------------------------------------------------
         Ownership
      --------------------------------------------------- */

      if (
        proposal.originalAssignment.userId !== uid ||
        proposal.revisedTemplate.userId !== uid ||
        proposal.previousAssignment.userId !== uid ||
        proposal.futureAssignment.userId !== uid
      ) {
        addIssue(
          ["originalAssignment"],
          "All recurring schedule documents must belong to the same user."
        );
      }

      /* ---------------------------------------------------
         Schedule identity
      --------------------------------------------------- */

      if (
        proposal.schedule.dateKey !==
        proposal.request.dateKey
      ) {
        addIssue(
          ["schedule", "dateKey"],
          "The proposed schedule date is invalid."
        );
      }

      if (
        proposal.schedule.timezone !==
        proposal.request.timezone
      ) {
        addIssue(
          ["schedule", "timezone"],
          "The proposed schedule timezone is invalid."
        );
      }

      /* ---------------------------------------------------
         Original assignment identity
      --------------------------------------------------- */

      if (
        proposal.originalAssignment.templateId !==
        proposal.originalTemplate.id
      ) {
        addIssue(
          ["originalAssignment", "templateId"],
          "The original assignment does not reference the original template."
        );
      }

      /* ---------------------------------------------------
         No-operation proposals
      --------------------------------------------------- */

      if (!proposal.hasChanges) {
        return;
      }

      /* ---------------------------------------------------
         Copy-on-write template identity
      --------------------------------------------------- */

      if (
        proposal.revisedTemplate.id ===
        proposal.originalTemplate.id
      ) {
        addIssue(
          ["revisedTemplate", "id"],
          "Recurring edits must create a separate template."
        );
      }

      if (
        proposal.revisedTemplate.sourceTemplateId !==
        proposal.originalTemplate.id
      ) {
        addIssue(
          ["revisedTemplate", "sourceTemplateId"],
          "The revised template must reference its source template."
        );
      }

      if (
        proposal.revisedTemplate.version !== 1 ||
        proposal.revisedTemplate.archived
      ) {
        addIssue(
          ["revisedTemplate"],
          "The revised template must be active and begin at version one."
        );
      }

      /* ---------------------------------------------------
         Future assignment
      --------------------------------------------------- */

      if (
        proposal.futureAssignment.templateId !==
        proposal.revisedTemplate.id
      ) {
        addIssue(
          ["futureAssignment", "templateId"],
          "The future assignment must reference the revised template."
        );
      }

      if (
        proposal.futureAssignment.recurrence.startDate !==
        proposal.request.dateKey
      ) {
        addIssue(
          ["futureAssignment", "recurrence", "startDate"],
          "The future assignment must begin on the effective date."
        );
      }

      if (!proposal.futureAssignment.enabled) {
        addIssue(
          ["futureAssignment", "enabled"],
          "The future assignment must be enabled."
        );
      }

      if (
        proposal.futureAssignment.recurrence.endDate !==
        proposal.originalAssignment.recurrence.endDate
      ) {
        addIssue(
          ["futureAssignment", "recurrence", "endDate"],
          "The original recurrence end date must be preserved."
        );
      }

      /* ---------------------------------------------------
         Previous assignment
      --------------------------------------------------- */

      if (
        proposal.previousAssignment.id !==
        proposal.originalAssignment.id
      ) {
        addIssue(
          ["previousAssignment", "id"],
          "The original assignment identifier must be preserved."
        );
      }

      if (
        proposal.previousAssignment.templateId !==
        proposal.originalTemplate.id
      ) {
        addIssue(
          ["previousAssignment", "templateId"],
          "The previous assignment must retain its original template."
        );
      }

      if (
        proposal.futureAssignment.id ===
        proposal.previousAssignment.id
      ) {
        addIssue(
          ["futureAssignment", "id"],
          "The future assignment requires a separate identifier."
        );
      }

      /* ---------------------------------------------------
         Assignment splitting
      --------------------------------------------------- */

      if (proposal.transition === "split") {
        if (
          !proposal.previousAssignment.enabled ||
          !proposal.previousAssignment.recurrence.endDate ||
          proposal.previousAssignment.recurrence.endDate >=
            proposal.request.dateKey
        ) {
          addIssue(
            ["previousAssignment"],
            "The previous assignment must end before the effective date."
          );
        }
      }

      /* ---------------------------------------------------
         Assignment replacement
      --------------------------------------------------- */

      if (proposal.transition === "replace") {
        if (proposal.previousAssignment.enabled) {
          addIssue(
            ["previousAssignment", "enabled"],
            "The replaced assignment must be disabled."
          );
        }

        if (
          proposal.request.dateKey !==
          proposal.originalAssignment.recurrence.startDate
        ) {
          addIssue(
            ["transition"],
            "Replacement is only available on the original assignment start date."
          );
        }
      }

      /* ---------------------------------------------------
         Generated activity
      --------------------------------------------------- */

      if (
        proposal.request.operation.type ===
          "add-activity" &&
        !proposal.generatedActivity
      ) {
        addIssue(
          ["generatedActivity"],
          "Adding an activity requires a generated activity."
        );
      }

      if (
        proposal.request.operation.type !==
          "add-activity" &&
        proposal.generatedActivity
      ) {
        addIssue(
          ["generatedActivity"],
          "This operation cannot generate a new activity."
        );
      }
    });

/* =========================================================
   Template dependency
========================================================= */

export const scheduleTemplateDependencySchema =
  z.strictObject({
    type: z.enum([
      "assignment",
      "replacement-override",
    ]),

    entityId: scheduleEntityIdSchema,

    templateId: scheduleEntityIdSchema,

    label: z.string().max(150).optional(),

    dateKey: scheduleDateKeySchema.optional(),
  });