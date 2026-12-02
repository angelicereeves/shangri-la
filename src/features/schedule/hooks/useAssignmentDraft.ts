"use client";

import { useState } from "react";

import {
  createScheduleAssignmentSchema,
} from "@/lib/validation/schedule";

import {
  getAssignmentEditingPolicy,
} from "@/features/schedule/utils/assignmentEditingPolicy";

import {
  buildAssignmentEditProposal,
  hasAssignmentDraftChanges,
} from "@/features/schedule/utils/assignmentEditProposal";

import {
  areScheduleEditValuesEqual,
} from "@/features/schedule/utils/scheduleEditFingerprint";

import type {
  DateKey,
  DayOfWeek,
} from "@/types/common";

import type {
  CreateScheduleAssignmentInput,
  ScheduleAssignment,
  ScheduleRecurrenceType,
} from "@/types/schedule";

import type {
  ScheduleAssignmentEditRequest,
  ScheduleAssignmentEditProposal,
} from "@/types/scheduleAssignmentEditing";

/* =========================================================
   Assignment draft
========================================================= */

export interface AssignmentDraft {
  templateId: string;

  label: string;

  type: ScheduleRecurrenceType;

  daysOfWeek: DayOfWeek[];

  startDate: DateKey;

  endDate: string;

  priority: string;

  enabled: boolean;
}

/* =========================================================
   Default weekdays
========================================================= */

const DEFAULT_WEEKDAYS: DayOfWeek[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
];

/* =========================================================
   Create an empty assignment draft
========================================================= */

function createEmptyAssignmentDraft(
  today: DateKey
): AssignmentDraft {
  return {
    templateId: "",

    label: "",

    type: "weekly",

    daysOfWeek: [...DEFAULT_WEEKDAYS],

    startDate: today,

    endDate: "",

    priority: "0",

    enabled: true,
  };
}

/* =========================================================
   Initialize a draft from an existing assignment
========================================================= */

function createExistingAssignmentDraft(
  assignment: ScheduleAssignment,
  today: DateKey
): AssignmentDraft {
  const policy =
    getAssignmentEditingPolicy(
      assignment,
      today
    );

  const startDate =
    policy.mode === "split"
      ? policy.minimumEffectiveDate
      : assignment.recurrence.startDate;

  return {
    templateId:
      assignment.templateId,

    label:
      assignment.label ?? "",

    type:
      assignment.recurrence.type,

    daysOfWeek: [
      ...(
        assignment.recurrence.daysOfWeek ??
        DEFAULT_WEEKDAYS
      ),
    ],

    startDate,

    endDate:
      assignment.recurrence.endDate ?? "",

    priority:
      String(assignment.priority),

    enabled:
      assignment.enabled,
  };
}

/* =========================================================
   Validate assignment draft
========================================================= */

export function validateAssignmentDraft(
  draft: AssignmentDraft,
  today: DateKey,
  originalAssignment?: ScheduleAssignment
) {
  const policy = originalAssignment
    ? getAssignmentEditingPolicy(
        originalAssignment,
        today
      )
    : null;

  const minimumDate =
    policy?.minimumEffectiveDate ?? today;

  return createScheduleAssignmentSchema
    .superRefine((input, context) => {
      /* ---------------------------------------------------
         Validate the minimum effective date
      --------------------------------------------------- */

      if (
        input.recurrence.startDate <
        minimumDate
      ) {
        context.addIssue({
          code: "custom",

          path: [
            "recurrence",
            "startDate",
          ],

          message:
            `Choose a start date on or after ` +
            `${minimumDate}.`,
        });
      }

      /* ---------------------------------------------------
         Validate the maximum effective date
      --------------------------------------------------- */

      if (
        policy?.maximumEffectiveDate &&
        input.recurrence.startDate >
          policy.maximumEffectiveDate
      ) {
        context.addIssue({
          code: "custom",

          path: [
            "recurrence",
            "startDate",
          ],

          message:
            `Choose an effective date on or before ` +
            `${policy.maximumEffectiveDate}.`,
        });
      }

      /* ---------------------------------------------------
         Validate assignment editing availability
      --------------------------------------------------- */

      if (
        policy &&
        !policy.canEdit
      ) {
        context.addIssue({
          code: "custom",

          message:
            policy.reason ??
            "This assignment cannot be edited.",
        });
      }

      /* ---------------------------------------------------
         Keep lifecycle actions separate
      --------------------------------------------------- */

      if (
        originalAssignment &&
        input.enabled !==
          originalAssignment.enabled
      ) {
        context.addIssue({
          code: "custom",

          path: ["enabled"],

          message:
            "Use assignment management to enable " +
            "or disable an existing assignment.",
        });
      }
    })
    .safeParse({
      templateId:
        draft.templateId,

      label:
        draft.label.trim(),

      enabled:
        draft.enabled,

      priority:
        draft.priority.trim() === ""
          ? NaN
          : Number(draft.priority),

      recurrence: {
        type:
          draft.type,

        startDate:
          draft.startDate,

        ...(draft.type === "weekly"
          ? {
              daysOfWeek:
                draft.daysOfWeek,
            }
          : {}),

        ...(draft.endDate
          ? {
              endDate:
                draft.endDate,
            }
          : {}),
      },
    });
}

/* =========================================================
   Assignment draft hook
========================================================= */

export function useAssignmentDraft(
  today: DateKey,
  assignment?: ScheduleAssignment
) {
  /* -------------------------------------------------------
     Capture the original editor context.

     This snapshot must remain unchanged throughout
     the editing session.
  ------------------------------------------------------- */

  const [referenceDate] =
    useState<DateKey>(today);

  const [originalAssignment] =
    useState<ScheduleAssignment | undefined>(
      () =>
        assignment
          ? structuredClone(assignment)
          : undefined
    );

  const [initial] =
    useState<AssignmentDraft>(
      () =>
        originalAssignment
          ? createExistingAssignmentDraft(
              originalAssignment,
              referenceDate
            )
          : createEmptyAssignmentDraft(
              referenceDate
            )
    );

  const [draft, setDraft] =
    useState<AssignmentDraft>(
      () => structuredClone(initial)
    );

  /* =======================================================
     Editing policy
  ======================================================= */

  const editing =
    originalAssignment !== undefined;

  const policy =
    originalAssignment
      ? getAssignmentEditingPolicy(
          originalAssignment,
          referenceDate
        )
      : null;

  const referenceDateChanged =
    editing &&
    today !== referenceDate;

  /* =======================================================
     Update draft fields
  ======================================================= */

  function change<K extends keyof AssignmentDraft>(
    key: K,
    value: AssignmentDraft[K]
  ): void {
    if (
      editing &&
      key === "enabled"
    ) {
      return;
    }

    setDraft((previous) => ({
      ...previous,

      [key]: value,
    }));
  }

  /* =======================================================
     Validate the current draft
  ======================================================= */

  const validation =
    validateAssignmentDraft(
      draft,
      editing ? referenceDate : today,
      originalAssignment
    );

  const errors: string[] =
    validation.success
      ? []
      : validation.error.issues.map(
          (issue) => issue.message
        );

  const input:
    CreateScheduleAssignmentInput | null =
      validation.success
        ? validation.data
        : null;

  /* =======================================================
     Detect unsaved changes
  ======================================================= */

  const isDirty =
    !areScheduleEditValuesEqual(
      initial,
      draft
    );

  /* =======================================================
     Build an editing request and proposal
  ======================================================= */

  let editRequest:
    ScheduleAssignmentEditRequest | null =
      null;

  let editProposal:
    ScheduleAssignmentEditProposal | null =
      null;

  let hasMeaningfulChanges = false;

  let proposalError: string | null =
    null;

  if (
    originalAssignment &&
    input &&
    policy?.canEdit
  ) {
    /* -----------------------------------------------------
       Compare meaningful configuration changes.

       For a split, selecting a different effective date
       alone does not constitute a routine change.
    ----------------------------------------------------- */

    const comparableInput =
      policy.mode === "split"
        ? {
            ...input,

            recurrence: {
              ...input.recurrence,

              startDate:
                originalAssignment
                  .recurrence.startDate,
            },
          }
        : input;

    hasMeaningfulChanges =
      hasAssignmentDraftChanges(
        originalAssignment,
        comparableInput
      );

    /* -----------------------------------------------------
       Build the protected editing proposal
    ----------------------------------------------------- */

    if (
      hasMeaningfulChanges &&
      !referenceDateChanged
    ) {
      const request:
        ScheduleAssignmentEditRequest = {
          originalAssignment:
            structuredClone(
              originalAssignment
            ),

          input:
            structuredClone(input),

          referenceDate,

          effectiveDate:
            input.recurrence.startDate,
        };

      try {
        editProposal =
          buildAssignmentEditProposal(
            request
          );

        editRequest = request;
      } catch (error) {
        proposalError =
          error instanceof Error
            ? error.message
            : "Unable to prepare the assignment edit.";
      }
    }
  }

  /* =======================================================
     Additional editing errors
  ======================================================= */

  if (referenceDateChanged) {
    errors.push(
      "The current date has changed. Reopen the " +
        "assignment editor to review the new " +
        "effective-date options."
    );
  }

  if (proposalError) {
    errors.push(proposalError);
  }

  /* =======================================================
     Determine whether saving is available
  ======================================================= */

  const canSave =
    editing
      ? editRequest !== null &&
        editProposal !== null &&
        !referenceDateChanged
      : input !== null;

  /* =======================================================
     Reset draft
  ======================================================= */

  function reset(): void {
    setDraft(
      structuredClone(initial)
    );
  }

  /* =======================================================
     Hook result
  ======================================================= */

  return {
    draft,

    change,

    errors,

    input,

    isDirty,

    reset,

    editing,

    originalAssignment,

    referenceDate,

    referenceDateChanged,

    policy,

    editRequest,

    editProposal,

    hasMeaningfulChanges,

    canSave,
  };
}