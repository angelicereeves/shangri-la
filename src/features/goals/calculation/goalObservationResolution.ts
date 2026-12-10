import type {
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  ScaledMeasurementValue,
} from "@/types/goalMeasurement";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalProgressReplayRecord,
} from "@/types/goalProgress";

import {
  goalDateKeySchema,
  goalScaledValueSchema,
} from "@/lib/validation/goalPrimitives";

import {
  maintainRangeMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import type {
  GoalMaintainRangeConfiguration,
} from "./goalAssessmentPeriods";

import {
  getGoalAssessmentSlotKey,
  type GoalAssessmentPeriod,
  type GoalAssessmentFrequency,
} from "./goalAssessmentSlots";

/* =========================================================
   Historical observation contracts
   ========================================================= */

export interface GoalResolvedObservation {
  readonly recordId: EntityId;

  readonly sequence: number;
  readonly measurementRevision: number;

  readonly effectiveDateKey: DateKey;
  readonly assessmentSlotKey: DateKey;

  readonly frequency: GoalAssessmentFrequency;

  readonly value: ScaledMeasurementValue;

  readonly configuration:
    Readonly<GoalMaintainRangeConfiguration>;
}

export type GoalObservationResolutionErrorCode =
  | "invalid_period"
  | "invalid_record"
  | "duplicate_record"
  | "duplicate_sequence"
  | "invalid_revision_history"
  | "missing_measurement_revision"
  | "incompatible_measurement_revision"
  | "invalid_configuration"
  | "invalid_observation_value"
  | "invalid_assessment_slot"
  | "invalid_observation_date";

export type GoalObservationResolutionResult =
  | {
      status: "success";
      observations: GoalResolvedObservation[];
      excludedRecordCount: number;
    }
  | {
      status: "error";
      errorCode: GoalObservationResolutionErrorCode;
      recordId?: EntityId;
    };

/* =========================================================
   Error construction
   ========================================================= */

function createResolutionError(
  errorCode: GoalObservationResolutionErrorCode,
  recordId?: EntityId,
): GoalObservationResolutionResult {
  return {
    status: "error",
    errorCode,
    ...(recordId !== undefined
      ? { recordId }
      : {}),
  };
}

/* =========================================================
   Historical observation resolution
   ========================================================= */

/**
 * Resolves effective observation records against their
 * explicitly referenced measurement configurations.
 *
 * Inputs must originate from previously validated
 * historical revision and progress record collections.
 *
 * This function does not reconstruct correction history,
 * verify persistence ownership, or establish completeness
 * of the supplied historical collections.
 */
export function resolveGoalObservations(
  period: Readonly<GoalAssessmentPeriod>,

  revisions:
    readonly Readonly<GoalMeasurementRevision>[],

  records:
    readonly Readonly<GoalProgressReplayRecord>[],
): GoalObservationResolutionResult {
  /* ---------------------------------------------------------
     Validate the requested assessment period
     --------------------------------------------------------- */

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
    end.data < start.data
  ) {
    return createResolutionError(
      "invalid_period",
    );
  }

  const effectiveEnd =
    end.data < asOf.data
      ? end.data
      : asOf.data;

  /* ---------------------------------------------------------
     Build a measurement revision index
     --------------------------------------------------------- */

  const revisionIndex = new Map<
    number,
    Readonly<GoalMeasurementRevision>
  >();

  const firstRevision = revisions[0];

  for (const revision of revisions) {
    if (
      revision.type !== "measurement" ||
      !Number.isSafeInteger(revision.revision) ||
      revision.revision < 1 ||
      !goalDateKeySchema.safeParse(
        revision.effectiveDateKey,
      ).success ||
      revisionIndex.has(revision.revision) ||
      revision.userId !== firstRevision.userId ||
      revision.goalId !== firstRevision.goalId
    ) {
      return createResolutionError(
        "invalid_revision_history",
      );
    }

    revisionIndex.set(
      revision.revision,
      revision,
    );
  }

  /* ---------------------------------------------------------
     Resolve revision-specific observation date boundaries
     --------------------------------------------------------- */

  const orderedRevisions = [...revisionIndex.values()].sort(
    (first, second) =>
      first.revision - second.revision,
  );

  const revisionEndDateIndex = new Map<number, DateKey>();

  for (
    let index = 0;
    index < orderedRevisions.length - 1;
    index++
  ) {
    const current = orderedRevisions[index];
    const next = orderedRevisions[index + 1];

    if (
      next.effectiveDateKey <
        current.effectiveDateKey
    ) {
      return createResolutionError(
        "invalid_revision_history",
      );
    }

    // Both revisions may legitimately receive observations
    // on their shared transition date.
    revisionEndDateIndex.set(
      current.revision,
      next.effectiveDateKey,
    );
  }

  /* ---------------------------------------------------------
     Cache validated measurement configurations
     --------------------------------------------------------- */

  const configurationCache = new Map<
    number,
    Readonly<GoalMaintainRangeConfiguration>
  >();

  /* ---------------------------------------------------------
     Resolve effective observation records
     --------------------------------------------------------- */

  const observations: GoalResolvedObservation[] = [];

  const recordIds = new Set<EntityId>();
  const sequences = new Set<number>();

  let excludedRecordCount = 0;

  for (const record of records) {
    if (
      typeof record.id !== "string" ||
      record.id.trim().length === 0 ||
      !Number.isSafeInteger(record.sequence) ||
      record.sequence < 1 ||
      !Number.isSafeInteger(
        record.measurementRevision,
      ) ||
      record.measurementRevision < 1 ||
      !goalDateKeySchema.safeParse(
        record.effectiveDateKey,
      ).success ||
      (
        record.status !== "effective" &&
        record.status !== "voided"
      ) ||
      !record.operation ||
      typeof record.operation !== "object"
    ) {
      return createResolutionError(
        "invalid_record",
        record.id,
      );
    }

    if (recordIds.has(record.id)) {
      return createResolutionError(
        "duplicate_record",
        record.id,
      );
    }

    if (sequences.has(record.sequence)) {
      return createResolutionError(
        "duplicate_sequence",
        record.id,
      );
    }

    recordIds.add(record.id);
    sequences.add(record.sequence);

    /* -------------------------------------------------------
       Exclude records outside the assessment scope
       ------------------------------------------------------- */

    if (
      record.status === "voided" ||
      record.effectiveDateKey < start.data ||
      record.effectiveDateKey > effectiveEnd ||
      record.operation.type !== "record_observation"
    ) {
      excludedRecordCount++;
      continue;
    }

    /* -------------------------------------------------------
       Resolve the explicitly referenced revision
       ------------------------------------------------------- */

    const revision = revisionIndex.get(
      record.measurementRevision,
    );

    if (!revision) {
      return createResolutionError(
        "missing_measurement_revision",
        record.id,
      );
    }

    const revisionEndDateKey =
      revisionEndDateIndex.get(revision.revision);

    if (
      record.effectiveDateKey <
        revision.effectiveDateKey ||
      (
        revisionEndDateKey !== undefined &&
        record.effectiveDateKey > revisionEndDateKey
      )
    ) {
      return createResolutionError(
        "invalid_observation_date",
        record.id,
      );
    }

    /* -------------------------------------------------------
       Resolve and validate historical configuration
       ------------------------------------------------------- */

    let configuration = configurationCache.get(
      revision.revision,
    );

    if (!configuration) {
      const historicalConfiguration =
        revision.configuration;

      if (
        historicalConfiguration.type !== "numerical" ||
        historicalConfiguration.mode !== "maintain_range"
      ) {
        return createResolutionError(
          "incompatible_measurement_revision",
          record.id,
        );
      }

      const validated =
        maintainRangeMeasurementConfigSchema.safeParse(
          historicalConfiguration,
        );

      if (!validated.success) {
        return createResolutionError(
          "invalid_configuration",
          record.id,
        );
      }

      configuration = {
        ...validated.data,
      };

      configurationCache.set(
        revision.revision,
        configuration,
      );
    }

    /* -------------------------------------------------------
       Validate the scaled observation value
       ------------------------------------------------------- */

    const value = goalScaledValueSchema.safeParse(
      record.operation.value,
    );

    if (!value.success) {
      return createResolutionError(
        "invalid_observation_value",
        record.id,
      );
    }

    /* -------------------------------------------------------
       Validate canonical assessment slot identity
       ------------------------------------------------------- */

    const expectedSlotKey =
      getGoalAssessmentSlotKey(
        record.effectiveDateKey,
        configuration.assessmentFrequency,
      );

    if (
      record.operation.assessmentSlotKey !==
        expectedSlotKey
    ) {
      return createResolutionError(
        "invalid_assessment_slot",
        record.id,
      );
    }

    /* -------------------------------------------------------
       Preserve the historical observation
       ------------------------------------------------------- */

    observations.push({
      recordId: record.id,

      sequence: record.sequence,

      measurementRevision:
        record.measurementRevision,

      effectiveDateKey:
        record.effectiveDateKey,

      assessmentSlotKey:
        expectedSlotKey,

      frequency:
        configuration.assessmentFrequency,

      value:
        value.data === 0 ? 0 : value.data,

      configuration: {
        ...configuration,
      },
    });
  }

  /* ---------------------------------------------------------
     Establish deterministic output ordering
     --------------------------------------------------------- */

  observations.sort((first, second) => {
    if (
      first.effectiveDateKey <
        second.effectiveDateKey
    ) {
      return -1;
    }

    if (
      first.effectiveDateKey >
        second.effectiveDateKey
    ) {
      return 1;
    }

    return first.sequence - second.sequence;
  });

  return {
    status: "success",
    observations,
    excludedRecordCount,
  };
}
