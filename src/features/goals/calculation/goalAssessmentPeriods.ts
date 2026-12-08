import type { DateKey } from "@/types/common";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalMeasurementConfig,
} from "@/types/goals";

import {
  goalDateKeySchema,
} from "@/lib/validation/goalPrimitives";

import {
  maintainRangeMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  shiftGoalAssessmentSlot,
  type GoalAssessmentPeriod,
} from "./goalAssessmentSlots";

/* =========================================================
   Historical assessment contracts
   ========================================================= */

export type GoalMaintainRangeConfiguration = Extract<
  GoalMeasurementConfig,
  {
    type: "numerical";
    mode: "maintain_range";
  }
>;

export interface GoalHistoricalAssessmentPeriod {
  readonly measurementRevision: number;

  readonly startDateKey: DateKey;
  readonly endDateKey: DateKey;

  readonly configuration:
    Readonly<GoalMaintainRangeConfiguration>;
}

export type GoalAssessmentBoundaryPolicy =
  | "latest_revision"
  | "inclusive_transition";

export type GoalAssessmentPeriodResolutionResult =
  | {
      status: "success";
      periods: GoalHistoricalAssessmentPeriod[];
    }
  | {
      status: "error";
      errorCode:
        | "invalid_period"
        | "invalid_revision_history"
        | "incomplete_revision_history"
        | "invalid_configuration";
    };

/* =========================================================
   Historical period resolution
   ========================================================= */

/**
 * Resolves date-based assessment periods from a complete,
 * previously validated measurement revision history.
 *
 * Revision numbers establish ordering between revisions
 * sharing the same effective date.
 *
 * Observation interpretation remains associated with the
 * observation's explicitly referenced measurement revision.
 *
 * This utility does not validate revision transitions,
 * historical record completeness, or persistence identity.
 */
export function resolveGoalAssessmentPeriods(
  period: Readonly<GoalAssessmentPeriod>,
  revisions: readonly Readonly<GoalMeasurementRevision>[],
  boundaryPolicy: GoalAssessmentBoundaryPolicy =
    "latest_revision",
): GoalAssessmentPeriodResolutionResult {
  const start = goalDateKeySchema.safeParse(
    period.startDateKey,
  );

  const end = goalDateKeySchema.safeParse(
    period.endDateKey,
  );

  const asOf = goalDateKeySchema.safeParse(
    period.asOfDateKey,
  );

  if (
    !start.success ||
    !end.success ||
    !asOf.success ||
    end.data < start.data ||
    (
      boundaryPolicy !== "latest_revision" &&
      boundaryPolicy !== "inclusive_transition"
    )
  ) {
    return {
      status: "error",
      errorCode: "invalid_period",
    };
  }

  const effectiveEnd =
    end.data < asOf.data
      ? end.data
      : asOf.data;

  if (effectiveEnd < start.data) {
    return {
      status: "success",
      periods: [],
    };
  }

  if (revisions.length === 0) {
    return {
      status: "error",
      errorCode: "incomplete_revision_history",
    };
  }

  /* ---------------------------------------------------------
     Validate revision ordering and continuity
     --------------------------------------------------------- */

  const ordered = [...revisions].sort(
    (first, second) =>
      first.revision - second.revision,
  );

  const firstRevision = ordered[0];

  for (
    let index = 0;
    index < ordered.length;
    index++
  ) {
    const current = ordered[index];
    const previous = ordered[index - 1];

    if (
      current.type !== "measurement" ||
      !Number.isSafeInteger(current.revision) ||
      current.revision < 1 ||
      !goalDateKeySchema.safeParse(
        current.effectiveDateKey,
      ).success ||
      current.userId !== firstRevision.userId ||
      current.goalId !== firstRevision.goalId
    ) {
      return {
        status: "error",
        errorCode: "invalid_revision_history",
      };
    }

    if (
      previous &&
      (
        current.revision <= previous.revision ||
        current.effectiveDateKey <
          previous.effectiveDateKey
      )
    ) {
      return {
        status: "error",
        errorCode: "invalid_revision_history",
      };
    }

    if (
      current.revision !== index + 1
    ) {
      return {
        status: "error",
        errorCode: "incomplete_revision_history",
      };
    }

    if (
      current.previousRevision !==
        (previous ? previous.revision : null)
    ) {
      return {
        status: "error",
        errorCode: "invalid_revision_history",
      };
    }
  }

  /* ---------------------------------------------------------
     Resolve date-based revision intervals
     --------------------------------------------------------- */

  const periods: GoalHistoricalAssessmentPeriod[] = [];

  for (
    let index = 0;
    index < ordered.length;
    index++
  ) {
    const revision = ordered[index];
    const next = ordered[index + 1];

    if (
      revision.effectiveDateKey > effectiveEnd
    ) {
      break;
    }

    // Under latest-revision precedence, earlier revisions
    // sharing a date have no distinct assessment interval.
    if (
      boundaryPolicy === "latest_revision" &&
      next &&
      next.effectiveDateKey ===
        revision.effectiveDateKey
    ) {
      continue;
    }

    const intervalStart =
      revision.effectiveDateKey > start.data
        ? revision.effectiveDateKey
        : start.data;

    let intervalEnd = effectiveEnd;

    if (
      next &&
      next.effectiveDateKey <= effectiveEnd
    ) {
      intervalEnd =
        boundaryPolicy === "inclusive_transition"
          ? next.effectiveDateKey
          : shiftGoalAssessmentSlot(
              next.effectiveDateKey,
              "daily",
              -1,
            );
    }

    if (intervalEnd < intervalStart) {
      continue;
    }

    const configuration = revision.configuration;

    if (
      configuration.type !== "numerical" ||
      configuration.mode !== "maintain_range"
    ) {
      continue;
    }

    const validated =
      maintainRangeMeasurementConfigSchema.safeParse(
        configuration,
      );

    if (!validated.success) {
      return {
        status: "error",
        errorCode: "invalid_configuration",
      };
    }

    periods.push({
      measurementRevision: revision.revision,

      startDateKey: intervalStart,
      endDateKey: intervalEnd,

      configuration: {
        ...validated.data,
      },
    });
  }

  return {
    status: "success",
    periods,
  };
}
