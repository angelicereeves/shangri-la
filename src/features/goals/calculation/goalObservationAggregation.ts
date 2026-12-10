import type {
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalProgressReplayRecord,
} from "@/types/goalProgress";

import {
  resolveGoalAssessmentPeriods,
  type GoalAssessmentPeriodResolutionResult,
} from "./goalAssessmentPeriods";

import {
  countGoalExpectedObservations,
  type GoalExpectedObservationInterval,
  type GoalExpectedObservationResult,
} from "./goalExpectedObservations";

import {
  resolveGoalObservations,
  type GoalResolvedObservation,
  type GoalObservationResolutionErrorCode,
} from "./goalObservationResolution";

import type {
  GoalAssessmentPeriod,
  GoalAssessmentFrequency,
} from "./goalAssessmentSlots";

import {
  validateGoalAssessmentHistoryCompleteness,
  type GoalAssessmentHistoryExpectation,
  type GoalAssessmentHistoryCompletenessErrorCode,
} from "./goalAssessmentHistoryCompleteness";

/* =========================================================
   Observation classification contracts
   ========================================================= */

export type GoalObservationClassification =
  | "within_range"
  | "below_range"
  | "above_range";

export interface GoalClassifiedObservation
  extends GoalResolvedObservation {
  readonly classification:
    GoalObservationClassification;
}

/* =========================================================
   Aggregation contracts
   ========================================================= */

export interface GoalObservationCounts {
  readonly expectedObservationCount: number;
  readonly validObservationCount: number;
  readonly missingObservationCount: number;

  readonly withinRangeCount: number;
  readonly belowRangeCount: number;
  readonly aboveRangeCount: number;
}

type PeriodResolutionErrorCode = Extract<
  GoalAssessmentPeriodResolutionResult,
  { status: "error" }
>["errorCode"];

type ExpectedObservationErrorCode = Extract<
  GoalExpectedObservationResult,
  { status: "error" }
>["errorCode"];

export type GoalObservationAggregationErrorCode =
  | PeriodResolutionErrorCode
  | ExpectedObservationErrorCode
  | GoalObservationResolutionErrorCode
  | GoalAssessmentHistoryCompletenessErrorCode
  | "duplicate_assessment_slot"
  | "unexpected_assessment_slot"
  | "inconsistent_observation_counts";

export type GoalObservationAggregationResult =
  | {
      status: "success";
      counts: GoalObservationCounts;

      observations: GoalClassifiedObservation[];

      expectedIntervals:
        GoalExpectedObservationInterval[];

      excludedRecordCount: number;
    }
  | {
      status: "error";
      errorCode:
        GoalObservationAggregationErrorCode;

      recordId?: EntityId;
    };

/* =========================================================
   Error construction
   ========================================================= */

function createAggregationError(
  errorCode: GoalObservationAggregationErrorCode,
  recordId?: EntityId,
): GoalObservationAggregationResult {
  return {
    status: "error",
    errorCode,
    ...(recordId !== undefined
      ? { recordId }
      : {}),
  };
}

/* =========================================================
   Observation classification
   ========================================================= */

/**
 * Classifies an already validated historical observation
 * against its explicitly referenced measurement range.
 *
 * Both range boundaries are inclusive.
 */
export function classifyGoalObservation(
  observation: Readonly<GoalResolvedObservation>,
): GoalObservationClassification {
  if (
    observation.value <
      observation.configuration.minimum
  ) {
    return "below_range";
  }

  if (
    observation.value >
      observation.configuration.maximum
  ) {
    return "above_range";
  }

  return "within_range";
}

/* =========================================================
   Expected interval indexing
   ========================================================= */

type ExpectedIntervalIndex = Map<
  GoalAssessmentFrequency,
  GoalExpectedObservationInterval[]
>;

function createExpectedIntervalIndex(
  intervals:
    readonly Readonly<GoalExpectedObservationInterval>[],
): ExpectedIntervalIndex {
  const index: ExpectedIntervalIndex =
    new Map();

  for (const interval of intervals) {
    const existing = index.get(
      interval.frequency,
    );

    if (existing) {
      existing.push({ ...interval });
    } else {
      index.set(
        interval.frequency,
        [{ ...interval }],
      );
    }
  }

  for (const intervals of index.values()) {
    intervals.sort((first, second) => {
      if (
        first.firstSlotKey <
          second.firstSlotKey
      ) {
        return -1;
      }

      if (
        first.firstSlotKey >
          second.firstSlotKey
      ) {
        return 1;
      }

      return 0;
    });
  }

  return index;
}

/* =========================================================
   Expected slot membership
   ========================================================= */

/**
 * Searches sorted, nonoverlapping canonical slot intervals.
 *
 * Complexity: O(log n), where n is the number of intervals
 * for the requested assessment frequency.
 */
function containsExpectedSlot(
  index: ExpectedIntervalIndex,
  frequency: GoalAssessmentFrequency,
  slotKey: DateKey,
): boolean {
  const intervals = index.get(frequency);

  if (!intervals || intervals.length === 0) {
    return false;
  }

  let lower = 0;
  let upper = intervals.length - 1;

  while (lower <= upper) {
    const middle =
      lower + Math.floor((upper - lower) / 2);

    const interval = intervals[middle];

    if (slotKey < interval.firstSlotKey) {
      upper = middle - 1;
      continue;
    }

    if (slotKey > interval.lastSlotKey) {
      lower = middle + 1;
      continue;
    }

    return true;
  }

  return false;
}

/* =========================================================
   Observation count integrity
   ========================================================= */

function hasValidObservationCounts(
  counts: Readonly<GoalObservationCounts>,
): boolean {
  const values = [
    counts.expectedObservationCount,
    counts.validObservationCount,
    counts.missingObservationCount,
    counts.withinRangeCount,
    counts.belowRangeCount,
    counts.aboveRangeCount,
  ];

  if (
    values.some(
      (value) =>
        !Number.isSafeInteger(value) ||
        value < 0,
    )
  ) {
    return false;
  }

  if (
    counts.validObservationCount >
      counts.expectedObservationCount
  ) {
    return false;
  }

  if (
    counts.missingObservationCount >
      counts.expectedObservationCount
  ) {
    return false;
  }

  if (
    counts.validObservationCount +
      counts.missingObservationCount !==
        counts.expectedObservationCount
  ) {
    return false;
  }

  if (
    counts.withinRangeCount +
      counts.belowRangeCount +
      counts.aboveRangeCount !==
        counts.validObservationCount
  ) {
    return false;
  }

  return true;
}

/* =========================================================
   Historical observation aggregation
   ========================================================= */

/**
 * Aggregates effective historical observations across
 * resolved maintain-range assessment periods.
 *
 * Inputs must originate from previously validated historical
 * collections and an independently established authoritative
 * history expectation.
 *
 * Collection completeness is checked before assessment
 * resolution, including when the requested period is future.
 *
 * Expected slots are counted without calendar enumeration.
 * Observations retain their explicitly referenced historical
 * measurement configuration.
 *
 * Duplicate effective assessment slots and observations
 * outside expected slot intervals produce integrity errors.
 */
export function aggregateGoalObservations(
  period: Readonly<GoalAssessmentPeriod>,

  revisions:
    readonly Readonly<GoalMeasurementRevision>[],

  records:
    readonly Readonly<GoalProgressReplayRecord>[],

  expectation:
    Readonly<GoalAssessmentHistoryExpectation>,
): GoalObservationAggregationResult {
  /* ---------------------------------------------------------
     Validate authoritative history completeness
     --------------------------------------------------------- */

  const completeness =
    validateGoalAssessmentHistoryCompleteness(
      expectation,
      revisions,
      records,
    );

  if (completeness.status === "error") {
    return createAggregationError(
      completeness.errorCode,
    );
  }

  /* ---------------------------------------------------------
     Resolve historical assessment periods
     --------------------------------------------------------- */

  const periodResolution =
    resolveGoalAssessmentPeriods(
      period,
      revisions,
      "inclusive_transition",
    );

  if (periodResolution.status === "error") {
    return createAggregationError(
      periodResolution.errorCode,
    );
  }

  /* ---------------------------------------------------------
     Count expected observations
     --------------------------------------------------------- */

  const expected =
    countGoalExpectedObservations(
      periodResolution.periods,
    );

  if (expected.status === "error") {
    return createAggregationError(
      expected.errorCode,
    );
  }

  /* ---------------------------------------------------------
     Resolve historical observation records
     --------------------------------------------------------- */

  const resolved = resolveGoalObservations(
    period,
    revisions,
    records,
  );

  if (resolved.status === "error") {
    return createAggregationError(
      resolved.errorCode,
      resolved.recordId,
    );
  }

  /* ---------------------------------------------------------
     Index expected assessment slots
     --------------------------------------------------------- */

  const expectedIntervalIndex =
    createExpectedIntervalIndex(
      expected.intervals,
    );

  /* ---------------------------------------------------------
     Classify eligible observations
     --------------------------------------------------------- */

  const occupiedSlots = new Set<string>();

  const observations:
    GoalClassifiedObservation[] = [];

  let withinRangeCount = 0;
  let belowRangeCount = 0;
  let aboveRangeCount = 0;

  for (const observation of resolved.observations) {
    if (
      !containsExpectedSlot(
        expectedIntervalIndex,
        observation.frequency,
        observation.assessmentSlotKey,
      )
    ) {
      return createAggregationError(
        "unexpected_assessment_slot",
        observation.recordId,
      );
    }

    const slotIdentity =
      observation.frequency +
      ":" +
      observation.assessmentSlotKey;

    if (occupiedSlots.has(slotIdentity)) {
      return createAggregationError(
        "duplicate_assessment_slot",
        observation.recordId,
      );
    }

    occupiedSlots.add(slotIdentity);

    const classification =
      classifyGoalObservation(observation);

    switch (classification) {
      case "within_range":
        withinRangeCount++;
        break;

      case "below_range":
        belowRangeCount++;
        break;

      case "above_range":
        aboveRangeCount++;
        break;
    }

    observations.push({
      ...observation,
      configuration: {
        ...observation.configuration,
      },
      classification,
    });
  }

  /* ---------------------------------------------------------
     Construct aggregate counts
     --------------------------------------------------------- */

  const expectedObservationCount =
    expected.expectedObservationCount;

  const validObservationCount =
    observations.length;

  const missingObservationCount =
    expectedObservationCount -
    validObservationCount;

  const counts: GoalObservationCounts = {
    expectedObservationCount,
    validObservationCount,
    missingObservationCount,

    withinRangeCount,
    belowRangeCount,
    aboveRangeCount,
  };

  /* ---------------------------------------------------------
     Verify aggregate count invariants
     --------------------------------------------------------- */

  if (!hasValidObservationCounts(counts)) {
    return createAggregationError(
      "inconsistent_observation_counts",
    );
  }

  /* ---------------------------------------------------------
     Return the historical aggregation
     --------------------------------------------------------- */

  return {
    status: "success",
    counts,
    observations,

    expectedIntervals:
      expected.intervals.map(
        (interval) => ({ ...interval }),
      ),

    excludedRecordCount:
      resolved.excludedRecordCount,
  };
}
