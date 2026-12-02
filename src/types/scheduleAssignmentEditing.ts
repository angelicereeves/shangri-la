import type {
  DateKey,
} from "@/types/common";

import type {
  ScheduleAssignment,
  CreateScheduleAssignmentInput,
} from "@/types/schedule";

/* =========================================================
   Assignment editing mode
========================================================= */

export type ScheduleAssignmentEditMode =
  | "direct"
  | "split";

/* =========================================================
   Assignment editing availability
========================================================= */

export type ScheduleAssignmentEditAvailability =
  | "available"
  | "expired"
  | "disabled";

/* =========================================================
   Assignment editing policy
========================================================= */

export interface ScheduleAssignmentEditingPolicy {
  availability: ScheduleAssignmentEditAvailability;

  canEdit: boolean;

  mode: ScheduleAssignmentEditMode | null;

  minimumEffectiveDate: DateKey;

  maximumEffectiveDate?: DateKey;

  reason?: string;
}

/* =========================================================
   Assignment editing request

   The original assignment represents the complete
   snapshot captured when the editor was opened.
========================================================= */

export interface ScheduleAssignmentEditRequest {
  originalAssignment: ScheduleAssignment;

  input: CreateScheduleAssignmentInput;

  referenceDate: DateKey;

  effectiveDate: DateKey;
}

/* =========================================================
   Assignment editing proposal
========================================================= */

export type ScheduleAssignmentEditProposal =
  | {
      mode: "direct";

      originalAssignment: ScheduleAssignment;

      replacementInput: CreateScheduleAssignmentInput;

      effectiveDate: DateKey;
    }
  | {
      mode: "split";

      originalAssignment: ScheduleAssignment;

      previousEndDate: DateKey;

      replacementInput: CreateScheduleAssignmentInput;

      effectiveDate: DateKey;
    };

/* =========================================================
   Assignment editing result
========================================================= */

export type ScheduleAssignmentEditResult =
  | {
      mode: "direct";

      assignment: ScheduleAssignment;
    }
  | {
      mode: "split";

      previousAssignment: ScheduleAssignment;

      futureAssignment: ScheduleAssignment;
    };