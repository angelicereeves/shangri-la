import type {
  GoalProgressMeasurementCompatibilityContext,
  GoalProgressMeasurementReference,
} from "../utils/goalProgressMeasurementCompatibility";

import type {
  GoalProgressOperation,
  GoalProgressRecord,
  GoalProgressRecordRevision,
} from "@/types/goalProgress";

import type {
  CompletionMeasurementConfig,
  IncreaseMeasurementConfig,
  DecreaseMeasurementConfig,
  AccumulateMeasurementConfig,
  MaintainRangeMeasurementConfig,
  PercentageMeasurementConfig,
  MilestoneMeasurementConfig,
  QualitativeMeasurementConfig,
  HybridMeasurementConfig,
  DirectionalNumericalMeasurementConfig,
  GoalMeasurementConfig,
} from "@/types/goals";

import type {
  GoalMeasurementRevision,
  GoalMeasurementTransition,
  MilestoneAllocationSnapshot,
} from "@/types/goalRevision";

import type {
  GoalMeasurementState,
  MilestoneMeasurementState,
  DirectionalNumericalMeasurementState,
  PercentageMeasurementState,
} from "@/types/goalMeasurement";

/* =========================================================
   Shared fixture constants
   ========================================================= */

export const FIXTURE_USER_ID = "user-1";
export const FIXTURE_GOAL_ID = "goal-1";

export const FIXTURE_MEASUREMENT_REVISION = 1;

export const FIXTURE_DATE_KEY = "2026-12-07";
export const FIXTURE_TIMESTAMP = "2026-12-07T10:00:00Z";

/* =========================================================
   Trusted context factory
   ========================================================= */

/**
 * Creates an independent trusted compatibility context.
 *
 * Overrides allow tests to exercise ownership and
 * goal isolation without modifying shared fixtures.
 */
export function createCompatibilityContext(
  overrides: Partial<GoalProgressMeasurementCompatibilityContext> = {},
): GoalProgressMeasurementCompatibilityContext {
  return {
    userId: FIXTURE_USER_ID,
    goalId: FIXTURE_GOAL_ID,
    ...overrides,
  };
}

/* =========================================================
   Historical measurement reference factory
   ========================================================= */

/**
 * Creates an independent historical measurement reference.
 *
 * The default reference belongs to the default trusted
 * context and identifies measurement revision one.
 */
export function createMeasurementReference(
  overrides: Partial<GoalProgressMeasurementReference> = {},
): GoalProgressMeasurementReference {
  return {
    userId: FIXTURE_USER_ID,
    goalId: FIXTURE_GOAL_ID,
    measurementRevision: FIXTURE_MEASUREMENT_REVISION,
    ...overrides,
  };
}

/* =========================================================
   Standard measurement configuration factories
   ========================================================= */

export function createCompletionConfiguration(
  overrides: Partial<CompletionMeasurementConfig> = {},
): CompletionMeasurementConfig {
  return {
    type: "completion",
    ...overrides,
  };
}

export function createIncreaseConfiguration(
  overrides: Partial<IncreaseMeasurementConfig> = {},
): IncreaseMeasurementConfig {
  return {
    type: "numerical",

    mode: "increase",

    unit: "units",

    decimalPlaces: 0,

    baseline: 0,

    target: 100,

    ...overrides,
  };
}

export function createDecreaseConfiguration(
  overrides: Partial<DecreaseMeasurementConfig> = {},
): DecreaseMeasurementConfig {
  return {
    type: "numerical",

    mode: "decrease",

    unit: "units",

    decimalPlaces: 0,

    baseline: 100,

    target: 0,

    ...overrides,
  };
}

export function createAccumulationConfiguration(
  overrides: Partial<AccumulateMeasurementConfig> = {},
): AccumulateMeasurementConfig {
  return {
    type: "numerical",

    mode: "accumulate",

    unit: "units",

    decimalPlaces: 0,

    startingValue: 0,

    target: 100,

    ...overrides,
  };
}

export function createMaintainRangeConfiguration(
  overrides: Partial<MaintainRangeMeasurementConfig> = {},
): MaintainRangeMeasurementConfig {
  return {
    type: "numerical",

    mode: "maintain_range",

    unit: "units",

    decimalPlaces: 0,

    minimum: 10,

    maximum: 20,

    assessmentFrequency: "daily",

    ...overrides,
  };
}

export function createPercentageConfiguration(
  overrides: Partial<PercentageMeasurementConfig> = {},
): PercentageMeasurementConfig {
  return {
    type: "percentage",

    startingPercentage: 0,

    ...overrides,
  };
}

export function createEqualMilestoneConfiguration(
  overrides: Partial<MilestoneMeasurementConfig> = {},
): MilestoneMeasurementConfig {
  return {
    type: "milestone",

    weightingMode: "equal",

    ...overrides,
  };
}

export function createCustomMilestoneConfiguration(
  overrides: Partial<MilestoneMeasurementConfig> = {},
): MilestoneMeasurementConfig {
  return {
    type: "milestone",

    weightingMode: "custom",

    ...overrides,
  };
}

export function createQualitativeConfiguration(
  overrides: Partial<QualitativeMeasurementConfig> = {},
): QualitativeMeasurementConfig {
  return {
    type: "qualitative",

    ...overrides,
  };
}

/* =========================================================
   Hybrid configuration fixture contracts
   ========================================================= */

type HybridSecondaryConfiguration =
  | DirectionalNumericalMeasurementConfig
  | PercentageMeasurementConfig;

export type HybridConfigurationFixture<
  T extends HybridSecondaryConfiguration,
> = Omit<
  HybridMeasurementConfig,
  "secondaryComponent"
> & {
  secondaryComponent: T;
};

export type HybridConfigurationOverrides<
  T extends HybridSecondaryConfiguration,
> = Partial<
  Omit<
    HybridMeasurementConfig,
    | "milestoneComponent"
    | "secondaryComponent"
  >
> & {
  milestoneComponent?: Partial<MilestoneMeasurementConfig>;

  secondaryComponent?: Partial<T>;
};

/* =========================================================
   Shared hybrid configuration factory
   ========================================================= */

/**
 * Constructs a hybrid configuration with independent
 * milestone and secondary component objects.
 *
 * Overrides are merged into their respective components
 * without mutating caller-supplied objects.
 *
 * Runtime validity remains the responsibility of the
 * applicable measurement configuration schema.
 */
function createHybridConfiguration<
  T extends HybridSecondaryConfiguration,
>(
  secondaryComponent: T,
  overrides: HybridConfigurationOverrides<T> = {},
): HybridConfigurationFixture<T> {
  const {
    milestoneComponent: milestoneOverrides,

    secondaryComponent: secondaryOverrides,

    ...rootOverrides
  } = overrides;

  return {
    type: "hybrid",

    milestoneWeight: 5000,

    secondaryWeight: 5000,

    ...rootOverrides,

    milestoneComponent: {
      ...createEqualMilestoneConfiguration(),

      ...milestoneOverrides,
    },

    secondaryComponent: {
      ...secondaryComponent,

      ...secondaryOverrides,
    },
  };
}

/* =========================================================
   Hybrid measurement configuration factories
   ========================================================= */

export function createHybridIncreaseConfiguration(
  overrides: HybridConfigurationOverrides<IncreaseMeasurementConfig> = {},
): HybridConfigurationFixture<IncreaseMeasurementConfig> {
  return createHybridConfiguration(
    createIncreaseConfiguration(),

    overrides,
  );
}

export function createHybridDecreaseConfiguration(
  overrides: HybridConfigurationOverrides<DecreaseMeasurementConfig> = {},
): HybridConfigurationFixture<DecreaseMeasurementConfig> {
  return createHybridConfiguration(
    createDecreaseConfiguration(),

    overrides,
  );
}

export function createHybridAccumulationConfiguration(
  overrides: HybridConfigurationOverrides<AccumulateMeasurementConfig> = {},
): HybridConfigurationFixture<AccumulateMeasurementConfig> {
  return createHybridConfiguration(
    createAccumulationConfiguration(),

    overrides,
  );
}

export function createHybridPercentageConfiguration(
  overrides: HybridConfigurationOverrides<PercentageMeasurementConfig> = {},
): HybridConfigurationFixture<PercentageMeasurementConfig> {
  return createHybridConfiguration(
    createPercentageConfiguration(),

    overrides,
  );
}

/* =========================================================
   Measurement allocation factories
   ========================================================= */

/**
 * Creates a fresh allocation snapshot when the configuration
 * contains a milestone measurement component.
 *
 * Non-milestone configurations do not require allocations.
 */
export function createMeasurementAllocation(
  configuration: GoalMeasurementConfig,
): MilestoneAllocationSnapshot | undefined {
  const milestoneConfiguration =
    configuration.type === "milestone"
      ? configuration
      : configuration.type === "hybrid"
        ? configuration.milestoneComponent
        : undefined;

  if (milestoneConfiguration === undefined) {
    return undefined;
  }

  if (milestoneConfiguration.weightingMode === "equal") {
    return {
      type: "equal",

      applicableMilestoneIds: [
        "milestone-1",
        "milestone-2",
      ],
    };
  }

  return {
    type: "custom",

    weights: [
      {
        milestoneId: "milestone-1",

        weight: 6000,
      },
      {
        milestoneId: "milestone-2",

        weight: 4000,
      },
    ],
  };
}

/* =========================================================
   Initial milestone state factory
   ========================================================= */

/**
 * Creates an initial milestone state consistent with
 * the supplied allocation snapshot.
 *
 * No milestones are completed initially.
 */
export function createInitialMilestoneState(
  configuration: MilestoneMeasurementConfig,
  allocation: MilestoneAllocationSnapshot,
): MilestoneMeasurementState {
  const applicableMilestoneCount =
    allocation.type === "equal"
      ? allocation.applicableMilestoneIds.length
      : allocation.weights.length;

  return {
    type: "milestone",

    applicableMilestoneCount,

    completedMilestoneCount: 0,

    completedWeight:
      configuration.weightingMode === "custom" &&
      applicableMilestoneCount > 0
        ? 0
        : null,
  };
}

/* =========================================================
   Initial secondary measurement state factory
   ========================================================= */

function createInitialSecondaryMeasurementState(
  configuration: HybridSecondaryConfiguration,
):
  | DirectionalNumericalMeasurementState
  | PercentageMeasurementState {
  if (configuration.type === "percentage") {
    return {
      type: "percentage",

      currentPercentage:
        configuration.startingPercentage,
    };
  }

  return {
    type: "numerical",

    mode: configuration.mode,

    currentValue:
      configuration.mode === "accumulate"
        ? configuration.startingValue
        : configuration.baseline,
  };
}

/* =========================================================
   Initial measurement state factory
   ========================================================= */

/**
 * Constructs a fresh initial measurement state matching
 * the supplied measurement configuration.
 *
 * This is testing infrastructure, not a production
 * measurement initialization or replay engine.
 */
export function createInitialMeasurementState(
  configuration: GoalMeasurementConfig,
  allocation: MilestoneAllocationSnapshot | undefined =
    createMeasurementAllocation(configuration),
): GoalMeasurementState {
  switch (configuration.type) {
    case "completion":
      return {
        type: "completion",

        isComplete: false,
      };

    case "numerical":
      if (configuration.mode === "maintain_range") {
        return {
          type: "numerical",

          mode: "maintain_range",

          latestObservation: null,

          latestObservationDateKey: null,
        };
      }

      return createInitialSecondaryMeasurementState(
        configuration,
      );

    case "percentage":
      return createInitialSecondaryMeasurementState(
        configuration,
      );

    case "qualitative":
      return {
        type: "qualitative",

        currentAssessment:
          configuration.initialAssessment ?? null,

        latestAssessmentDateKey: null,
      };

    case "milestone":
      if (allocation === undefined) {
        throw new Error(
          "Milestone state fixtures require an allocation.",
        );
      }

      return createInitialMilestoneState(
        configuration,

        allocation,
      );

    case "hybrid":
      if (allocation === undefined) {
        throw new Error(
          "Hybrid state fixtures require a milestone allocation.",
        );
      }

      return {
        type: "hybrid",

        milestoneComponent:
          createInitialMilestoneState(
            configuration.milestoneComponent,

            allocation,
          ),

        secondaryComponent:
          createInitialSecondaryMeasurementState(
            configuration.secondaryComponent,
          ),
      };
  }
}

/* =========================================================
   Measurement revision factory
   ========================================================= */

/**
 * Creates an independent historical measurement revision.
 *
 * Defaults are derived from the supplied configuration
 * and revision number.
 *
 * Explicit overrides permit targeted negative testing.
 * The factory does not perform runtime validation.
 */
export function createMeasurementRevision(
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  const revision = overrides.revision ?? 1;

  const configuration = structuredClone(
    overrides.configuration ??
      createIncreaseConfiguration(),
  );

  const milestoneAllocation =
    Object.prototype.hasOwnProperty.call(
      overrides,
      "milestoneAllocation",
    )
      ? structuredClone(overrides.milestoneAllocation)
      : createMeasurementAllocation(configuration);

  const transition: GoalMeasurementTransition =
    overrides.transition !== undefined
      ? structuredClone(overrides.transition)
      : revision === 1
        ? {
            type: "initial",

            initialState:
              createInitialMeasurementState(
                configuration,

                milestoneAllocation,
              ),
          }
        : {
            type: "explicit_reset",

            initialState:
              createInitialMeasurementState(
                configuration,

                milestoneAllocation,
              ),
          };

  return {
    id: `measurement-revision-${revision}`,

    userId: FIXTURE_USER_ID,

    goalId: FIXTURE_GOAL_ID,

    revision,

    previousRevision:
      revision === 1
        ? null
        : revision - 1,

    operationId:
      `measurement-operation-${revision}`,

    effectiveDateKey: FIXTURE_DATE_KEY,

    createdAt: FIXTURE_TIMESTAMP,

    type: "measurement",

    structuralVersion: 1,

    historyVersion: revision,

    ...structuredClone(overrides),

    configuration,

    transition,

    ...(milestoneAllocation !== undefined
      ? { milestoneAllocation }
      : {}),
  };
}

/* =========================================================
   Specialized measurement revision factories
   ========================================================= */

export function createInitialMeasurementRevision(
  configuration: GoalMeasurementConfig =
    createIncreaseConfiguration(),

  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createMeasurementRevision({
    revision: 1,

    configuration,

    ...overrides,
  });
}

export function createSubsequentMeasurementRevision(
  configuration: GoalMeasurementConfig =
    createIncreaseConfiguration(),

  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision {
  return createMeasurementRevision({
    revision: 2,

    configuration,

    ...overrides,
  });
}

/* =========================================================
   Progress operation fixture contracts
   ========================================================= */

type SetValueOperation = Extract<
  GoalProgressOperation,
  { type: "set_value" }
>;

type AddContributionOperation = Extract<
  GoalProgressOperation,
  { type: "add_contribution" }
>;

type SubtractContributionOperation = Extract<
  GoalProgressOperation,
  { type: "subtract_contribution" }
>;

type SetPercentageOperation = Extract<
  GoalProgressOperation,
  { type: "set_percentage" }
>;

type RecordAssessmentOperation = Extract<
  GoalProgressOperation,
  { type: "record_assessment" }
>;

type RecordObservationOperation = Extract<
  GoalProgressOperation,
  { type: "record_observation" }
>;

/* =========================================================
   Progress operation factories
   ========================================================= */

export function createSetValueOperation(
  overrides: Partial<SetValueOperation> = {},
): SetValueOperation {
  return {
    type: "set_value",

    value: 50,

    ...overrides,
  };
}

export function createAddContributionOperation(
  overrides: Partial<AddContributionOperation> = {},
): AddContributionOperation {
  return {
    type: "add_contribution",

    amount: 25,

    ...overrides,
  };
}

export function createSubtractContributionOperation(
  overrides: Partial<SubtractContributionOperation> = {},
): SubtractContributionOperation {
  return {
    type: "subtract_contribution",

    amount: 10,

    ...overrides,
  };
}

export function createSetPercentageOperation(
  overrides: Partial<SetPercentageOperation> = {},
): SetPercentageOperation {
  return {
    type: "set_percentage",

    percentage: 5000,

    ...overrides,
  };
}

export function createRecordAssessmentOperation(
  overrides: Partial<RecordAssessmentOperation> = {},
): RecordAssessmentOperation {
  return {
    type: "record_assessment",

    assessment: 3,

    ...overrides,
  };
}

export function createRecordObservationOperation(
  overrides: Partial<RecordObservationOperation> = {},
): RecordObservationOperation {
  return {
    type: "record_observation",

    value: 15,

    assessmentSlotKey: FIXTURE_DATE_KEY,

    ...overrides,
  };
}

/* =========================================================
   Progress operation collection factory
   ========================================================= */

/**
 * Creates a fresh collection containing every supported
 * progress operation type exactly once.
 *
 * The collection and its individual operations are
 * independently constructed on every invocation.
 */
export function createAllProgressOperations():
  GoalProgressOperation[] {
  return [
    createSetValueOperation(),

    createAddContributionOperation(),

    createSubtractContributionOperation(),

    createSetPercentageOperation(),

    createRecordAssessmentOperation(),

    createRecordObservationOperation(),
  ];
}

/* =========================================================
   Persisted progress record factory
   ========================================================= */

/**
 * Creates an independent persisted progress record.
 *
 * Defaults describe an effective record belonging to
 * the default trusted context and measurement revision.
 *
 * Explicit overrides support historical references,
 * lifecycle variations, and targeted negative testing.
 *
 * This factory does not perform runtime validation.
 */
export function createProgressRecord(
  overrides: Partial<GoalProgressRecord> = {},
): GoalProgressRecord {
  const sequence = overrides.sequence ?? 1;

  return {
    id: `record-${sequence}`,

    userId: FIXTURE_USER_ID,

    goalId: FIXTURE_GOAL_ID,

    operationId: `progress-operation-${sequence}`,

    sequence,

    version: 1,

    measurementRevision:
      FIXTURE_MEASUREMENT_REVISION,

    effectiveDateKey: FIXTURE_DATE_KEY,

    recordedAt: FIXTURE_TIMESTAMP,

    createdAt: FIXTURE_TIMESTAMP,

    updatedAt: FIXTURE_TIMESTAMP,

    operation: createSetValueOperation(),

    status: "effective",

    currentRevision: 1,

    ...structuredClone(overrides),
  };
}

/* =========================================================
   Effective progress record factory
   ========================================================= */

export function createEffectiveProgressRecord(
  overrides: Partial<GoalProgressRecord> = {},
): GoalProgressRecord {
  return createProgressRecord({
    status: "effective",

    ...overrides,
  });
}

/* =========================================================
   Voided progress record factory
   ========================================================= */

/**
 * Creates a voided progress record with consistent
 * default lifecycle metadata.
 *
 * Voided records retain their historical operation
 * and measurement revision references.
 */
export function createVoidedProgressRecord(
  overrides: Partial<GoalProgressRecord> = {},
): GoalProgressRecord {
  const voidedAt =
    overrides.voidedAt ??
    "2026-12-07T11:00:00Z";

  return createProgressRecord({
    status: "voided",

    version: 2,

    currentRevision: 2,

    voidedAt,

    updatedAt: voidedAt,

    ...overrides,
  });
}

/* =========================================================
   Progress record collection factory
   ========================================================= */

/**
 * Creates independent progress records with consecutive
 * sequence numbers and deterministic identifiers.
 *
 * The supplied overrides are applied to each record.
 * Explicit overrides may intentionally replace generated
 * identities or sequence numbers for negative testing.
 */
export function createProgressRecordCollection(
  count: number,

  overrides: Partial<GoalProgressRecord> = {},
): GoalProgressRecord[] {
  if (
    !Number.isSafeInteger(count) ||
    count < 0
  ) {
    throw new RangeError(
      "Progress record fixture count must be a non-negative safe integer.",
    );
  }

  return Array.from(
    { length: count },

    (_, index) =>
      createProgressRecord({
        sequence: index + 1,

        ...overrides,
      }),
  );
}

/* =========================================================
   Historical progress revision factory
   ========================================================= */

/**
 * Creates an independent historical progress revision.
 *
 * Default lifecycle metadata is derived from the
 * supplied revision number and revision type.
 *
 * Explicit overrides permit targeted negative testing.
 * This factory does not perform runtime validation.
 */
export function createProgressRevision(
  overrides: Partial<GoalProgressRecordRevision> = {},
): GoalProgressRecordRevision {
  const revisionType =
    overrides.revisionType ??
    (
      overrides.revision !== undefined &&
      overrides.revision > 1
        ? "correction"
        : "original"
    );

  const revision =
    overrides.revision ??
    (
      revisionType === "original"
        ? 1
        : revisionType === "restore"
          ? 3
          : 2
    );

  const recordId =
    overrides.recordId ?? "record-1";

  return {
    id: `${recordId}-revision-${revision}`,

    userId: FIXTURE_USER_ID,

    goalId: FIXTURE_GOAL_ID,

    recordId,

    operationId:
      `${recordId}-revision-operation-${revision}`,

    revision,

    revisionType,

    measurementRevision:
      FIXTURE_MEASUREMENT_REVISION,

    effectiveDateKey: FIXTURE_DATE_KEY,

    operation: createSetValueOperation(),

    status:
      revisionType === "void"
        ? "voided"
        : "effective",

    createdAt: FIXTURE_TIMESTAMP,

    ...structuredClone(overrides),
  };
}

/* =========================================================
   Original progress revision factory
   ========================================================= */

export function createOriginalProgressRevision(
  overrides: Partial<GoalProgressRecordRevision> = {},
): GoalProgressRecordRevision {
  return createProgressRevision({
    revision: 1,

    revisionType: "original",

    status: "effective",

    createdAt: FIXTURE_TIMESTAMP,

    ...overrides,
  });
}

/* =========================================================
   Correction progress revision factory
   ========================================================= */

export function createCorrectionProgressRevision(
  overrides: Partial<GoalProgressRecordRevision> = {},
): GoalProgressRecordRevision {
  return createProgressRevision({
    revision: 2,

    revisionType: "correction",

    status: "effective",

    createdAt: "2026-12-07T11:00:00Z",

    ...overrides,
  });
}

/* =========================================================
   Void progress revision factory
   ========================================================= */

export function createVoidProgressRevision(
  overrides: Partial<GoalProgressRecordRevision> = {},
): GoalProgressRecordRevision {
  return createProgressRevision({
    revision: 2,

    revisionType: "void",

    status: "voided",

    createdAt: "2026-12-07T11:00:00Z",

    ...overrides,
  });
}

/* =========================================================
   Restore progress revision factory
   ========================================================= */

export function createRestoreProgressRevision(
  overrides: Partial<GoalProgressRecordRevision> = {},
): GoalProgressRecordRevision {
  return createProgressRevision({
    revision: 3,

    revisionType: "restore",

    status: "effective",

    createdAt: "2026-12-07T12:00:00Z",

    ...overrides,
  });
}

/* =========================================================
   Historical progress revision variant collection
   ========================================================= */

/**
 * Creates independent examples of every historical
 * progress revision type.
 *
 * This collection represents lifecycle variants,
 * not a continuous revision history for one record.
 */
export function createAllProgressRevisionVariants(
  overrides: Partial<GoalProgressRecordRevision> = {},
): GoalProgressRecordRevision[] {
  return [
    createOriginalProgressRevision({
      recordId: "original-record",

      ...overrides,
    }),

    createCorrectionProgressRevision({
      recordId: "corrected-record",

      ...overrides,
    }),

    createVoidProgressRevision({
      recordId: "voided-record",

      ...overrides,
    }),

    createRestoreProgressRevision({
      recordId: "restored-record",

      ...overrides,
    }),
  ];
}

/* =========================================================
   Measurement configuration collection
   ========================================================= */

/**
 * Creates independent examples of every supported
 * measurement configuration variant.
 */
export function createAllMeasurementConfigurations():
  GoalMeasurementConfig[] {
  return [
    createCompletionConfiguration(),

    createIncreaseConfiguration(),

    createDecreaseConfiguration(),

    createAccumulationConfiguration(),

    createMaintainRangeConfiguration(),

    createPercentageConfiguration(),

    createEqualMilestoneConfiguration(),

    createCustomMilestoneConfiguration(),

    createQualitativeConfiguration(),

    createHybridIncreaseConfiguration(),

    createHybridDecreaseConfiguration(),

    createHybridAccumulationConfiguration(),

    createHybridPercentageConfiguration(),
  ];
}

/* =========================================================
   Historical measurement revision collection
   ========================================================= */

/**
 * Creates consecutive historical measurement revisions
 * from the supplied configuration collection.
 *
 * Each revision receives independent configuration,
 * transition, and allocation objects.
 *
 * Subsequent revisions default to explicit resets.
 */
export function createMeasurementRevisionCollection(
  configurations: readonly GoalMeasurementConfig[],

  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision[] {
  return configurations.map(
    (configuration, index) =>
      createMeasurementRevision({
        revision: index + 1,

        configuration,

        ...overrides,
      }),
  );
}

/* =========================================================
   Complete measurement revision collection
   ========================================================= */

/**
 * Creates a historical measurement revision collection
 * containing every supported configuration variant.
 */
export function createAllMeasurementRevisions(
  overrides: Partial<GoalMeasurementRevision> = {},
): GoalMeasurementRevision[] {
  return createMeasurementRevisionCollection(
    createAllMeasurementConfigurations(),

    overrides,
  );
}

/* =========================================================
   Continuous progress history fixture contracts
   ========================================================= */

export type ProgressHistoryMutation =
  | {
      type: "correction";

      operation?: GoalProgressOperation;

      effectiveDateKey?:
        GoalProgressRecordRevision["effectiveDateKey"];

      notesId?:
        GoalProgressRecordRevision["notesId"];

      reasonId?:
        GoalProgressRecordRevision["reasonId"];
    }
  | {
      type: "void";

      reasonId?:
        GoalProgressRecordRevision["reasonId"];
    }
  | {
      type: "restore";

      reasonId?:
        GoalProgressRecordRevision["reasonId"];
    };

    /* =========================================================
   Historical fixture timestamp generation
   ========================================================= */

export function createHistoryTimestamp(
  revision: number,

  initialTimestamp: string = FIXTURE_TIMESTAMP,
): string {
  if (
    !Number.isSafeInteger(revision) ||
    revision < 1
  ) {
    throw new RangeError(
      "Historical fixture revision must be a positive safe integer.",
    );
  }

  const initialTime =
    Date.parse(initialTimestamp);

  if (!Number.isFinite(initialTime)) {
    throw new RangeError(
      "Historical fixture timestamp must be valid.",
    );
  }

  return new Date(
    initialTime + (revision - 1) * 1000,
  ).toISOString();
}

/* =========================================================
   Continuous historical progress revision factory
   ========================================================= */

/**
 * Constructs a continuous progress revision history.
 *
 * Corrections may replace operation payloads,
 * effective dates, and notes.
 *
 * Void and restore mutations preserve the previous
 * revision's historical payload.
 *
 * Invalid lifecycle transitions are rejected.
 */
export function createProgressRevisionHistory(
  mutations: readonly ProgressHistoryMutation[] = [],

  originalOverrides:
    Partial<GoalProgressRecordRevision> = {},
): GoalProgressRecordRevision[] {
  const original =
    createOriginalProgressRevision(
      originalOverrides,
    );

  if (
    original.revision !== 1 ||
    original.revisionType !== "original" ||
    original.status !== "effective"
  ) {
    throw new Error(
      "Progress history fixtures require an effective original revision.",
    );
  }

  const history: GoalProgressRecordRevision[] = [
    original,
  ];

  let previous = original;

  for (const mutation of mutations) {
    if (
      previous.status === "voided" &&
      mutation.type !== "restore"
    ) {
      throw new Error(
        "A voided progress revision must be restored before further mutations.",
      );
    }

    if (
      previous.status === "effective" &&
      mutation.type === "restore"
    ) {
      throw new Error(
        "An effective progress revision cannot be restored.",
      );
    }

    const revision = previous.revision + 1;

    const operation =
      mutation.type === "correction"
        ? mutation.operation ?? previous.operation
        : previous.operation;

    const effectiveDateKey =
      mutation.type === "correction"
        ? mutation.effectiveDateKey ??
          previous.effectiveDateKey
        : previous.effectiveDateKey;

    const notesId =
      mutation.type === "correction" &&
      Object.prototype.hasOwnProperty.call(
        mutation,
        "notesId",
      )
        ? mutation.notesId
        : previous.notesId;

    const next = createProgressRevision({
      userId: original.userId,

      goalId: original.goalId,

      recordId: original.recordId,

      revision,

      revisionType: mutation.type,

      measurementRevision:
        original.measurementRevision,

      operation,

      effectiveDateKey,

      createdAt: createHistoryTimestamp(
        revision,

        original.createdAt,
      ),

      ...(notesId !== undefined
        ? { notesId }
        : {}),

      ...(mutation.reasonId !== undefined
        ? { reasonId: mutation.reasonId }
        : {}),
    });

    history.push(next);

    previous = next;
  }

  return history;
}

/* =========================================================
   Authoritative historical progress record factory
   ========================================================= */

/**
 * Constructs an authoritative progress record from
 * a non-empty, chronologically ordered revision history.
 *
 * The current payload reflects the latest revision.
 * Original creation metadata is preserved.
 *
 * Full historical integrity validation remains the
 * responsibility of the existing integrity validator.
 */
export function createProgressRecordFromHistory(
  history: readonly GoalProgressRecordRevision[],

  overrides: Partial<GoalProgressRecord> = {},
): GoalProgressRecord {
  const original = history[0];

  const latest = history[history.length - 1];

  if (
    original === undefined ||
    latest === undefined
  ) {
    throw new Error(
      "Cannot construct a progress record from an empty history.",
    );
  }

  return createProgressRecord({
    id: original.recordId,

    userId: original.userId,

    goalId: original.goalId,

    operationId: original.operationId,

    version: latest.revision,

    currentRevision: latest.revision,

    measurementRevision:
      latest.measurementRevision,

    effectiveDateKey:
      latest.effectiveDateKey,

    operation: latest.operation,

    status: latest.status,

    createdAt: original.createdAt,

    recordedAt: original.createdAt,

    updatedAt: latest.createdAt,

    ...(latest.notesId !== undefined
      ? { notesId: latest.notesId }
      : {}),

    ...(latest.status === "voided"
      ? { voidedAt: latest.createdAt }
      : {}),

    ...overrides,
  });
}

/* =========================================================
   Combined progress history fixture
   ========================================================= */

export interface ProgressHistoryFixture {
  record: GoalProgressRecord;

  revisions: GoalProgressRecordRevision[];
}

/**
 * Constructs a complete progress history fixture
 * containing its authoritative record and historical
 * revisions.
 */
export function createProgressHistoryFixture(
  mutations: readonly ProgressHistoryMutation[] = [],

  originalOverrides:
    Partial<GoalProgressRecordRevision> = {},

  recordOverrides:
    Partial<GoalProgressRecord> = {},
): ProgressHistoryFixture {
  const revisions =
    createProgressRevisionHistory(
      mutations,

      originalOverrides,
    );

  return {
    record: createProgressRecordFromHistory(
      revisions,

      recordOverrides,
    ),

    revisions,
  };
}