import {
  createScheduleAssignmentSchema,
  scheduleAssignmentSchema,
  scheduleDateKeySchema,
} from "@/lib/validation/schedule";

import {
  addCalendarDays,
} from "@/features/schedule/utils/recurrence";

import {
  areScheduleEditValuesEqual,
} from "@/features/schedule/utils/scheduleEditFingerprint";

import {
  getAssignmentEditingPolicy,
  assertAssignmentEffectiveDate,
} from "@/features/schedule/utils/assignmentEditingPolicy";

import type {
  ScheduleAssignment,
  CreateScheduleAssignmentInput,
} from "@/types/schedule";

import type {
  ScheduleAssignmentEditRequest,
  ScheduleAssignmentEditProposal,
} from "@/types/scheduleAssignmentEditing";

/* =========================================================
   Extract editable assignment configuration
========================================================= */

export function getEditableAssignmentInput(
  assignment: ScheduleAssignment
): CreateScheduleAssignmentInput {
  return createScheduleAssignmentSchema.parse({
    templateId: assignment.templateId,

    recurrence: assignment.recurrence,

    enabled: assignment.enabled,

    priority: assignment.priority,

    label: assignment.label ?? "",
  });
}

/* =========================================================
   Verify the original assignment snapshot

   Compare the complete assignment rather than relying
   exclusively on its updatedAt timestamp.
========================================================= */

export function assertAssignmentSnapshotMatches(
  originalAssignment: ScheduleAssignment,
  currentAssignment: ScheduleAssignment
): void {
  const original =
    scheduleAssignmentSchema.parse(
      originalAssignment
    );

  const current =
    scheduleAssignmentSchema.parse(
      currentAssignment
    );

  if (
    !areScheduleEditValuesEqual(
      original,
      current
    )
  ) {
    throw new Error(
      "This assignment has changed since you opened " +
        "the editor. Your changes have not been saved. " +
        "Reopen the assignment using its latest version."
    );
  }
}

/* =========================================================
   Normalize editable configuration for comparison

   Weekday order does not change recurrence behavior.

   Missing and empty labels are treated equivalently.
========================================================= */

function normalizeAssignmentInput(
  input: CreateScheduleAssignmentInput
) {
  const validated =
    createScheduleAssignmentSchema.parse(
      input
    );

  const {
    daysOfWeek,
    ...recurrence
  } = validated.recurrence;

  return {
    ...validated,

    label: validated.label?.trim() ?? "",

    recurrence: {
      ...recurrence,

      ...(recurrence.type === "weekly"
        ? {
            daysOfWeek: [
              ...(daysOfWeek ?? []),
            ].sort(),
          }
        : {}),
    },
  };
}

/* =========================================================
   Determine whether the draft contains changes
========================================================= */

export function hasAssignmentDraftChanges(
  assignment: ScheduleAssignment,
  input: CreateScheduleAssignmentInput
): boolean {
  return !areScheduleEditValuesEqual(
    normalizeAssignmentInput(
      getEditableAssignmentInput(
        assignment
      )
    ),

    normalizeAssignmentInput(input)
  );
}

/* =========================================================
   Build an assignment editing proposal

   This is a pure operation.

   No Firestore reads or writes occur here.
========================================================= */

export function buildAssignmentEditProposal(
  request: ScheduleAssignmentEditRequest
): ScheduleAssignmentEditProposal {
  const originalAssignment =
    scheduleAssignmentSchema.parse(
      structuredClone(
        request.originalAssignment
      )
    );

  const input =
    createScheduleAssignmentSchema.parse(
      structuredClone(request.input)
    );

  const referenceDate =
    scheduleDateKeySchema.parse(
      request.referenceDate
    );

  const effectiveDate =
    scheduleDateKeySchema.parse(
      request.effectiveDate
    );

  /* -------------------------------------------------------
     Determine the editing policy
  ------------------------------------------------------- */

  const policy =
    getAssignmentEditingPolicy(
      originalAssignment,
      referenceDate
    );

  assertAssignmentEffectiveDate(
    policy,
    effectiveDate
  );

  /* -------------------------------------------------------
     Keep lifecycle actions separate

     Editing an assignment must not silently enable
     or disable the original recurring rule.
  ------------------------------------------------------- */

  if (
    input.enabled !==
    originalAssignment.enabled
  ) {
    throw new Error(
      "Use the assignment management actions to " +
        "enable or disable this assignment."
    );
  }

  /* -------------------------------------------------------
     Validate the proposed start date
  ------------------------------------------------------- */

  if (
    input.recurrence.startDate !==
    effectiveDate
  ) {
    throw new Error(
      "The replacement routine must begin on " +
        "the selected effective date."
    );
  }

  /* -------------------------------------------------------
     Direct editing

     Upcoming assignments may be updated in place.
  ------------------------------------------------------- */

  if (policy.mode === "direct") {
    if (
      !hasAssignmentDraftChanges(
        originalAssignment,
        input
      )
    ) {
      throw new Error(
        "No assignment changes were detected."
      );
    }

    return {
      mode: "direct",

      originalAssignment,

      replacementInput: input,

      effectiveDate,
    };
  }

  /* -------------------------------------------------------
     Future-facing editing

     Preserve the original assignment before the
     replacement's effective date.
  ------------------------------------------------------- */

  if (policy.mode === "split") {
    const previousEndDate =
      addCalendarDays(
        effectiveDate,
        -1
      );

    if (
      previousEndDate <
      originalAssignment.recurrence.startDate
    ) {
      throw new Error(
        "The original assignment cannot end " +
          "before its start date."
      );
    }

    /* -----------------------------------------------------
       Compare configuration without treating the
       effective-date shift itself as a meaningful change.
    ----------------------------------------------------- */

    const comparableOriginal =
      getEditableAssignmentInput(
        originalAssignment
      );

    const comparableReplacement = {
      ...input,

      recurrence: {
        ...input.recurrence,

        startDate:
          originalAssignment.recurrence.startDate,
      },
    };

    if (
      areScheduleEditValuesEqual(
        normalizeAssignmentInput(
          comparableOriginal
        ),

        normalizeAssignmentInput(
          comparableReplacement
        )
      )
    ) {
      throw new Error(
        "No routine or recurrence changes were detected."
      );
    }

    return {
      mode: "split",

      originalAssignment,

      previousEndDate,

      replacementInput: input,

      effectiveDate,
    };
  }

  throw new Error(
    "The assignment editing mode is unavailable."
  );
}