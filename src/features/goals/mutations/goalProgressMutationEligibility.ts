import {
  correctGoalProgressInputSchema,
  restoreGoalProgressInputSchema,
  voidGoalProgressInputSchema,
} from "@/lib/validation/goalProgressInput";

import {
  goalEntityIdSchema,
  goalUserIdSchema,
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

import {
  goalProgressRecordSchema,
} from "@/lib/validation/goalProgressRecord";

import type {
  CorrectGoalProgressInput,
  GoalProgressRecord,
  RestoreGoalProgressInput,
  VoidGoalProgressInput,
} from "@/types/goalProgress";

/* =========================================================
   Mutation contracts
   ========================================================= */

export type GoalProgressMutationType =
  | "correct"
  | "void"
  | "restore";

export interface GoalProgressMutationContext {
  readonly userId: string;
  readonly goalId: string;
  readonly measurementRevision: number;
  readonly historyVersion: number;
}

export type GoalProgressMutationRequest =
  | {
      type: "correct";
      input: CorrectGoalProgressInput;
    }
  | {
      type: "void";
      input: VoidGoalProgressInput;
    }
  | {
      type: "restore";
      input: RestoreGoalProgressInput;
    };

export type GoalProgressMutationEligibilityErrorCode =
  | "invalid_context"
  | "invalid_mutation_type"
  | "invalid_mutation_input"
  | "invalid_progress_record"
  | "record_ownership_mismatch"
  | "goal_identity_mismatch"
  | "record_identity_mismatch"
  | "measurement_revision_conflict"
  | "history_version_conflict"
  | "record_version_conflict"
  | "invalid_historical_measurement_revision"
  | "record_not_effective"
  | "record_not_voided"
  | "record_version_overflow"
  | "history_version_overflow";

export type GoalProgressMutationEligibilityResult =
  | {
      status: "success";
      request: GoalProgressMutationRequest;
      record: GoalProgressRecord;
      context: GoalProgressMutationContext;
    }
  | {
      status: "error";
      errorCode: GoalProgressMutationEligibilityErrorCode;
    };

/* =========================================================
   Internal validation helpers
   ========================================================= */

function failure(
  errorCode: GoalProgressMutationEligibilityErrorCode,
): GoalProgressMutationEligibilityResult {
  return {
    status: "error",
    errorCode,
  };
}

function parseMutationRequest(
  type: GoalProgressMutationType,
  input: unknown,
): GoalProgressMutationRequest | null {
  switch (type) {
    case "correct": {
      const result =
        correctGoalProgressInputSchema.safeParse(input);

      return result.success
        ? { type, input: result.data }
        : null;
    }

    case "void": {
      const result =
        voidGoalProgressInputSchema.safeParse(input);

      return result.success
        ? { type, input: result.data }
        : null;
    }

    case "restore": {
      const result =
        restoreGoalProgressInputSchema.safeParse(input);

      return result.success
        ? { type, input: result.data }
        : null;
    }
  }
}

/* =========================================================
   Shared mutation eligibility
   ========================================================= */

/**
 * Validates a progress mutation against the supplied
 * current goal context and authoritative progress record.
 *
 * Historical records retain their original measurement
 * revision even when the goal has subsequently changed.
 *
 * This function does not perform authorization,
 * persistence, operation deduplication, historical
 * compatibility validation, or progress recalculation.
 */
export function validateGoalProgressMutationEligibility(
  type: unknown,
  input: unknown,
  contextInput: unknown,
  recordInput: unknown,
): GoalProgressMutationEligibilityResult {
  if (
    typeof contextInput !== "object" ||
    contextInput === null ||
    Array.isArray(contextInput)
  ) {
    return failure("invalid_context");
  }

  const candidate =
    contextInput as Record<string, unknown>;

  const userId =
    goalUserIdSchema.safeParse(candidate.userId);

  const goalId =
    goalEntityIdSchema.safeParse(candidate.goalId);

  const measurementRevision =
    goalVersionSchema.safeParse(
      candidate.measurementRevision,
    );

  const historyVersion =
    goalVersionSchema.safeParse(
      candidate.historyVersion,
    );

  if (
    !userId.success ||
    !goalId.success ||
    !measurementRevision.success ||
    !historyVersion.success
  ) {
    return failure("invalid_context");
  }

  const context: GoalProgressMutationContext = {
    userId: userId.data,
    goalId: goalId.data,
    measurementRevision: measurementRevision.data,
    historyVersion: historyVersion.data,
  };

  if (
    type !== "correct" &&
    type !== "void" &&
    type !== "restore"
  ) {
    return failure("invalid_mutation_type");
  }

  const request = parseMutationRequest(type, input);

  if (request === null) {
    return failure("invalid_mutation_input");
  }

  const parsedRecord =
    goalProgressRecordSchema.safeParse(recordInput);

  if (!parsedRecord.success) {
    return failure("invalid_progress_record");
  }

  const record = parsedRecord.data;

  if (record.userId !== context.userId) {
    return failure("record_ownership_mismatch");
  }

  if (
    request.input.goalId !== context.goalId ||
    record.goalId !== context.goalId
  ) {
    return failure("goal_identity_mismatch");
  }

  if (request.input.recordId !== record.id) {
    return failure("record_identity_mismatch");
  }

  const expectation = request.input.expectation;

  if (
    expectation.measurementRevision !==
    context.measurementRevision
  ) {
    return failure("measurement_revision_conflict");
  }

  if (
    expectation.historyVersion !==
    context.historyVersion
  ) {
    return failure("history_version_conflict");
  }

  if (expectation.recordVersion !== record.version) {
    return failure("record_version_conflict");
  }

  if (
    record.measurementRevision >
    context.measurementRevision
  ) {
    return failure(
      "invalid_historical_measurement_revision",
    );
  }

  if (request.type === "restore") {
    if (record.status !== "voided") {
      return failure("record_not_voided");
    }
  } else if (record.status !== "effective") {
    return failure("record_not_effective");
  }

  if (
    !goalVersionSchema.safeParse(record.version + 1)
      .success
  ) {
    return failure("record_version_overflow");
  }

  if (
    !goalVersionSchema.safeParse(
      context.historyVersion + 1,
    ).success
  ) {
    return failure("history_version_overflow");
  }

  return {
    status: "success",
    request,
    record,
    context,
  };
}
