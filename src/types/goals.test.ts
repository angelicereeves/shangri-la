import { describe, expectTypeOf, it } from "vitest";

import type {
  DateKey,
  EntityId,
  UserId,
  Goal,
  GoalStatus,
  GoalMilestone,
  MilestoneStatus,
  GoalAction,
  GoalActionStatus,
  GoalMeasurementConfig,
  NumericalMeasurementConfig,
  HybridMeasurementConfig,
  GoalPlanningConfig,
  GoalMeasurementProjection,
  GoalMeasurementState,
  GoalProgressResult,
  GoalProgressOperation,
  GoalProgressRecord,
  GoalProgressRecordRevision,
  GoalMeasurementRevision,
  GoalMeasurementTransition,
  GoalHistoryEvent,
  GoalHistoryEventType,
  CreateGoalInput,
  CreateGoalMilestoneInput,
  CreateGoalActionInput,
  CreateGoalProgressInput,
  CorrectGoalProgressInput,
  VoidGoalProgressInput,
  RestoreGoalProgressInput,
  BasisPoints,
  ScaledMeasurementValue,
} from "./index";

/* =========================================================
   Compile-time testing helpers
   ========================================================= */

type IsAssignable<Source, Target> =
  [Source] extends [Target] ? true : false;

type HasKey<T, Key extends PropertyKey> =
  Key extends keyof T ? true : false;

/* =========================================================
   Entity contracts
   ========================================================= */

describe("Goal entity contracts", () => {
  it("uses shared entity and ownership identifiers", () => {
    expectTypeOf<Goal["id"]>().toEqualTypeOf<EntityId>();
    expectTypeOf<Goal["userId"]>().toEqualTypeOf<UserId>();
  });

  it("requires an entity version", () => {
    expectTypeOf<Goal["version"]>().toEqualTypeOf<number>();
  });

  it("requires independent revision counters", () => {
    expectTypeOf<
      Goal["configurationRevision"]
    >().toEqualTypeOf<number>();

    expectTypeOf<
      Goal["measurementRevision"]
    >().toEqualTypeOf<number>();

    expectTypeOf<
      Goal["planningRevision"]
    >().toEqualTypeOf<number>();

    expectTypeOf<
      Goal["structuralVersion"]
    >().toEqualTypeOf<number>();

    expectTypeOf<
      Goal["historyVersion"]
    >().toEqualTypeOf<number>();
  });

  it("keeps measurement configuration separate from projection", () => {
    expectTypeOf<
      Goal["measurement"]
    >().toEqualTypeOf<GoalMeasurementConfig>();

    expectTypeOf<
      Goal["measurementProjection"]
    >().toEqualTypeOf<GoalMeasurementProjection>();
  });

  it("requires milestone ownership and parent identity", () => {
    expectTypeOf<
      GoalMilestone["userId"]
    >().toEqualTypeOf<UserId>();

    expectTypeOf<
      GoalMilestone["goalId"]
    >().toEqualTypeOf<EntityId>();
  });

  it("supports actions directly under a goal", () => {
    expectTypeOf<
      GoalAction["milestoneId"]
    >().toEqualTypeOf<EntityId | undefined>();
  });

  it("requires an action to belong to a goal", () => {
    expectTypeOf<
      GoalAction["goalId"]
    >().toEqualTypeOf<EntityId>();
  });

  it("supports independent archival", () => {
    expectTypeOf<
      Goal["archivedAt"]
    >().toEqualTypeOf<string | undefined>();

    expectTypeOf<
      GoalMilestone["archivedAt"]
    >().toEqualTypeOf<string | undefined>();

    expectTypeOf<
      GoalAction["archivedAt"]
    >().toEqualTypeOf<string | undefined>();
  });
});

/* =========================================================
   Lifecycle contracts
   ========================================================= */

describe("Goal lifecycle contracts", () => {
  it("supports exactly five goal statuses", () => {
    expectTypeOf<GoalStatus>().toEqualTypeOf<
      | "not_started"
      | "active"
      | "paused"
      | "completed"
      | "abandoned"
    >();
  });

  it("does not treat archival as a lifecycle status", () => {
    expectTypeOf<
      IsAssignable<"archived", GoalStatus>
    >().toEqualTypeOf<false>();
  });

  it("rejects unsupported goal statuses", () => {
    expectTypeOf<
      IsAssignable<"failed", GoalStatus>
    >().toEqualTypeOf<false>();
  });

  it("supports exactly five milestone statuses", () => {
    expectTypeOf<MilestoneStatus>().toEqualTypeOf<
      | "not_started"
      | "in_progress"
      | "completed"
      | "skipped"
      | "cancelled"
    >();
  });

  it("supports exactly five action statuses", () => {
    expectTypeOf<GoalActionStatus>().toEqualTypeOf<
      | "pending"
      | "in_progress"
      | "completed"
      | "skipped"
      | "cancelled"
    >();
  });
});

/* =========================================================
   Measurement configuration contracts
   ========================================================= */

describe("Goal measurement configuration contracts", () => {
  it("supports exactly six measurement types", () => {
    expectTypeOf<
      GoalMeasurementConfig["type"]
    >().toEqualTypeOf<
      | "completion"
      | "numerical"
      | "percentage"
      | "milestone"
      | "qualitative"
      | "hybrid"
    >();
  });

  it("supports exactly four numerical modes", () => {
    expectTypeOf<
      NumericalMeasurementConfig["mode"]
    >().toEqualTypeOf<
      | "increase"
      | "decrease"
      | "accumulate"
      | "maintain_range"
    >();
  });

  it("supports a minimal completion configuration", () => {
    expectTypeOf<
      IsAssignable<
        { type: "completion" },
        GoalMeasurementConfig
      >
    >().toEqualTypeOf<true>();
  });

  it("requires numerical increase targets", () => {
    type IncompleteIncrease = {
      type: "numerical";
      mode: "increase";
      unit: string;
      decimalPlaces: number;
      baseline: number;
    };

    expectTypeOf<
      IsAssignable<
        IncompleteIncrease,
        NumericalMeasurementConfig
      >
    >().toEqualTypeOf<false>();
  });

  it("requires numerical decrease baselines", () => {
    type IncompleteDecrease = {
      type: "numerical";
      mode: "decrease";
      unit: string;
      decimalPlaces: number;
      target: number;
    };

    expectTypeOf<
      IsAssignable<
        IncompleteDecrease,
        NumericalMeasurementConfig
      >
    >().toEqualTypeOf<false>();
  });

  it("requires starting values for accumulative goals", () => {
    type Accumulation = Extract<
      NumericalMeasurementConfig,
      { mode: "accumulate" }
    >;

    expectTypeOf<
      Accumulation["startingValue"]
    >().toEqualTypeOf<ScaledMeasurementValue>();
  });

  it("requires minimum and maximum range boundaries", () => {
    type Range = Extract<
      NumericalMeasurementConfig,
      { mode: "maintain_range" }
    >;

    expectTypeOf<
      Range["minimum"]
    >().toEqualTypeOf<ScaledMeasurementValue>();

    expectTypeOf<
      Range["maximum"]
    >().toEqualTypeOf<ScaledMeasurementValue>();
  });

  it("supports equal and custom milestone weighting", () => {
    type Milestone = Extract<
      GoalMeasurementConfig,
      { type: "milestone" }
    >;

    expectTypeOf<
      Milestone["weightingMode"]
    >().toEqualTypeOf<"equal" | "custom">();
  });

  it("supports numerical and percentage hybrid components", () => {
    expectTypeOf<
      HybridMeasurementConfig["secondaryComponent"]["type"]
    >().toEqualTypeOf<"numerical" | "percentage">();
  });

  it("rejects maintain-range hybrid components", () => {
    type Range = Extract<
      NumericalMeasurementConfig,
      { mode: "maintain_range" }
    >;

    expectTypeOf<
      IsAssignable<
        Range,
        HybridMeasurementConfig["secondaryComponent"]
      >
    >().toEqualTypeOf<false>();
  });

  it("rejects qualitative hybrid components", () => {
    type Qualitative = Extract<
      GoalMeasurementConfig,
      { type: "qualitative" }
    >;

    expectTypeOf<
      IsAssignable<
        Qualitative,
        HybridMeasurementConfig["secondaryComponent"]
      >
    >().toEqualTypeOf<false>();
  });

  it("rejects nested hybrid components", () => {
    expectTypeOf<
      IsAssignable<
        HybridMeasurementConfig,
        HybridMeasurementConfig["secondaryComponent"]
      >
    >().toEqualTypeOf<false>();
  });

  it("requires both hybrid component weights", () => {
    expectTypeOf<
      HybridMeasurementConfig["milestoneWeight"]
    >().toEqualTypeOf<BasisPoints>();

    expectTypeOf<
      HybridMeasurementConfig["secondaryWeight"]
    >().toEqualTypeOf<BasisPoints>();
  });
});

/* =========================================================
   Planning contracts
   ========================================================= */

describe("Goal planning contracts", () => {
  it("supports exactly eight planning types", () => {
    expectTypeOf<
      GoalPlanningConfig["type"]
    >().toEqualTypeOf<
      | "daily"
      | "weekly"
      | "monthly"
      | "quarterly"
      | "annual"
      | "multi_year"
      | "custom"
      | "open_ended"
    >();
  });

  it("allows open-ended goals without deadlines", () => {
    expectTypeOf<
      IsAssignable<
        {
          type: "open_ended";
          linearPacingEnabled: false;
        },
        GoalPlanningConfig
      >
    >().toEqualTypeOf<true>();
  });

  it("requires weekly period boundaries", () => {
    type Weekly = Extract<
      GoalPlanningConfig,
      { type: "weekly" }
    >;

    expectTypeOf<
      Weekly["periodStartDate"]
    >().toEqualTypeOf<DateKey>();

    expectTypeOf<
      Weekly["periodEndDate"]
    >().toEqualTypeOf<DateKey>();
  });

  it("requires weekly planning to preserve its week start", () => {
    expectTypeOf<
      IsAssignable<
        {
          type: "weekly";
          periodStartDate: DateKey;
          periodEndDate: DateKey;
          linearPacingEnabled: false;
        },
        GoalPlanningConfig
      >
    >().toEqualTypeOf<false>();
  });
});

/* =========================================================
   Measurement projection contracts
   ========================================================= */

describe("Goal measurement projection contracts", () => {
  it("requires measurement state in ready projections", () => {
    type Ready = Extract<
      GoalMeasurementProjection,
      { status: "ready" }
    >;

    expectTypeOf<
      Ready["state"]
    >().toEqualTypeOf<GoalMeasurementState>();
  });

  it("requires pending projections to identify an operation", () => {
    type Pending = Extract<
      GoalMeasurementProjection,
      { status: "pending" | "recalculating" | "interrupted" }
    >;

    expectTypeOf<
      Pending["operationId"]
    >().toEqualTypeOf<EntityId>();
  });

  it("does not require an authoritative state in invalid projections", () => {
    type Invalid = Extract<
      GoalMeasurementProjection,
      { status: "integrity_error" }
    >;

    expectTypeOf<
      HasKey<Invalid, "state">
    >().toEqualTypeOf<false>();
  });

  it("represents unavailable progress without fabricated percentages", () => {
    type Unavailable = Extract<
      GoalProgressResult,
      { status: "unavailable" }
    >;

    expectTypeOf<
      Unavailable["rawPercentage"]
    >().toEqualTypeOf<null>();

    expectTypeOf<
      Unavailable["displayPercentage"]
    >().toEqualTypeOf<null>();
  });
});

/* =========================================================
   Progress operation contracts
   ========================================================= */

describe("Goal progress operation contracts", () => {
  it("supports exactly six measurement operations", () => {
    expectTypeOf<
      GoalProgressOperation["type"]
    >().toEqualTypeOf<
      | "set_value"
      | "add_contribution"
      | "subtract_contribution"
      | "set_percentage"
      | "record_assessment"
      | "record_observation"
    >();
  });

  it("requires an amount for additive contributions", () => {
    expectTypeOf<
      IsAssignable<
        { type: "add_contribution" },
        GoalProgressOperation
      >
    >().toEqualTypeOf<false>();
  });

  it("requires an amount for subtractive contributions", () => {
    expectTypeOf<
      IsAssignable<
        { type: "subtract_contribution" },
        GoalProgressOperation
      >
    >().toEqualTypeOf<false>();
  });

  it("rejects qualitative ratings outside the supported union", () => {
    expectTypeOf<
      IsAssignable<
        {
          type: "record_assessment";
          assessment: 6;
        },
        GoalProgressOperation
      >
    >().toEqualTypeOf<false>();
  });

  it("requires an assessment slot for range observations", () => {
    expectTypeOf<
      IsAssignable<
        {
          type: "record_observation";
          value: number;
        },
        GoalProgressOperation
      >
    >().toEqualTypeOf<false>();
  });

  it("distinguishes effective and voided records", () => {
    expectTypeOf<
      GoalProgressRecord["status"]
    >().toEqualTypeOf<"effective" | "voided">();
  });

  it("preserves original and corrected record revisions", () => {
    expectTypeOf<
      GoalProgressRecordRevision["revisionType"]
    >().toEqualTypeOf<
      | "original"
      | "correction"
      | "void"
      | "restore"
    >();
  });
});

/* =========================================================
   Revision contracts
   ========================================================= */

describe("Goal revision contracts", () => {
  it("supports exactly five measurement transition types", () => {
    expectTypeOf<
      GoalMeasurementTransition["type"]
    >().toEqualTypeOf<
      | "initial"
      | "inherited"
      | "converted"
      | "explicit_reset"
      | "derived"
    >();
  });

  it("requires a source revision for inherited measurements", () => {
    expectTypeOf<
      IsAssignable<
        { type: "inherited" },
        GoalMeasurementTransition
      >
    >().toEqualTypeOf<false>();
  });

  it("requires an initial state for explicit resets", () => {
    expectTypeOf<
      IsAssignable<
        { type: "explicit_reset" },
        GoalMeasurementTransition
      >
    >().toEqualTypeOf<false>();
  });

  it("requires conversion factors for converted measurements", () => {
    type Converted = Extract<
      GoalMeasurementTransition,
      { type: "converted" }
    >;

    expectTypeOf<
      Converted["numerator"]
    >().toEqualTypeOf<number>();

    expectTypeOf<
      Converted["denominator"]
    >().toEqualTypeOf<number>();
  });

  it("requires a measurement configuration in revisions", () => {
    expectTypeOf<
      GoalMeasurementRevision["configuration"]
    >().toEqualTypeOf<GoalMeasurementConfig>();
  });
});

/* =========================================================
   Historical event contracts
   ========================================================= */

describe("Goal historical event contracts", () => {
  it("exports the historical event discriminator", () => {
    expectTypeOf<
      GoalHistoryEvent["type"]
    >().toEqualTypeOf<GoalHistoryEventType>();
  });

  it("requires completion override information", () => {
    type Completed = Extract<
      GoalHistoryEvent,
      { type: "goal_completed" }
    >;

    expectTypeOf<
      Completed["completionOverrideUsed"]
    >().toEqualTypeOf<boolean>();
  });

  it("preserves previous and resulting milestone parents", () => {
    type Moved = Extract<
      GoalHistoryEvent,
      { type: "action_moved" }
    >;

    expectTypeOf<
      Moved["previousMilestoneId"]
    >().toEqualTypeOf<EntityId | null>();

    expectTypeOf<
      Moved["resultingMilestoneId"]
    >().toEqualTypeOf<EntityId | null>();
  });

  it("references reflections without embedding their content", () => {
    type Reflection = Extract<
      GoalHistoryEvent,
      { type: "reflection_recorded" }
    >;

    expectTypeOf<
      Reflection["reflectionId"]
    >().toEqualTypeOf<EntityId>();

    expectTypeOf<
      HasKey<Reflection, "content">
    >().toEqualTypeOf<false>();
  });

  it("preserves recurring definition provenance", () => {
    type Occurrence = Extract<
      GoalHistoryEvent,
      { type: "occurrence_generated" }
    >;

    expectTypeOf<
      Occurrence["definitionId"]
    >().toEqualTypeOf<EntityId>();

    expectTypeOf<
      Occurrence["definitionRevision"]
    >().toEqualTypeOf<number>();
  });
});

/* =========================================================
   Mutation input contracts
   ========================================================= */

describe("Goal mutation input contracts", () => {
  it("supports minimal goal creation", () => {
    expectTypeOf<
      IsAssignable<
        { title: string },
        CreateGoalInput
      >
    >().toEqualTypeOf<true>();
  });

  it("requires a title for goal creation", () => {
    expectTypeOf<
      IsAssignable<Record<string, never>, CreateGoalInput>
    >().toEqualTypeOf<false>();
  });

  it("does not declare authoritative ownership in creation inputs", () => {
    expectTypeOf<
      HasKey<CreateGoalInput, "userId">
    >().toEqualTypeOf<false>();

    expectTypeOf<
      HasKey<CreateGoalMilestoneInput, "userId">
    >().toEqualTypeOf<false>();

    expectTypeOf<
      HasKey<CreateGoalActionInput, "userId">
    >().toEqualTypeOf<false>();
  });

  it("does not declare authoritative timestamps in creation inputs", () => {
    expectTypeOf<
      HasKey<CreateGoalInput, "createdAt">
    >().toEqualTypeOf<false>();

    expectTypeOf<
      HasKey<CreateGoalInput, "updatedAt">
    >().toEqualTypeOf<false>();
  });

  it("does not declare authoritative versions in creation inputs", () => {
    expectTypeOf<
      HasKey<CreateGoalInput, "version">
    >().toEqualTypeOf<false>();
  });

  it("does not accept an independently supplied measurement projection", () => {
    expectTypeOf<
      HasKey<CreateGoalInput, "measurementProjection">
    >().toEqualTypeOf<false>();
  });

  it("requires progress operation identities", () => {
    expectTypeOf<
      CreateGoalProgressInput["operationId"]
    >().toEqualTypeOf<EntityId>();
  });

  it("requires measurement and history expectations", () => {
    expectTypeOf<
      CreateGoalProgressInput["expectation"]["measurementRevision"]
    >().toEqualTypeOf<number>();

    expectTypeOf<
      CreateGoalProgressInput["expectation"]["historyVersion"]
    >().toEqualTypeOf<number>();
  });

  it("requires record versions for corrections", () => {
    expectTypeOf<
      CorrectGoalProgressInput["expectation"]["recordVersion"]
    >().toEqualTypeOf<number>();
  });

  it("requires record versions for voiding", () => {
    expectTypeOf<
      VoidGoalProgressInput["expectation"]["recordVersion"]
    >().toEqualTypeOf<number>();
  });

  it("requires record versions for restoration", () => {
    expectTypeOf<
      RestoreGoalProgressInput["expectation"]["recordVersion"]
    >().toEqualTypeOf<number>();
  });
});