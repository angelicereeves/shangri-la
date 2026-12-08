import {
  describe,
  expectTypeOf,
  it,
} from "vitest";

import type {
  EntityId,
  UserId,
} from "@/types/common";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalProgressOperation,
  GoalProgressRecord,
  GoalProgressRecordRevision,
} from "@/types/goalProgress";

import type {
  GoalProgressCompatibilityError,
} from "./goalProgressCompatibility";

import {
  validateGoalProgressMeasurementReferenceIdentity,
  validateGoalProgressMeasurementRevisionIdentity,
  resolveGoalProgressMeasurementRevision,
  validateGoalProgressOperationAgainstMeasurementRevision,
  validateGoalProgressOperationMeasurementCompatibility,
  validateGoalProgressRecordAgainstMeasurementRevision,
  validateGoalProgressRecordMeasurementCompatibility,
  validateGoalProgressRevisionAgainstMeasurementRevision,
  validateGoalProgressRevisionMeasurementCompatibility,
  validateGoalProgressRevisionCollectionMeasurementCompatibility,
} from "./goalProgressMeasurementCompatibility";

import type {
  GoalProgressMeasurementCompatibilityContext,
  GoalProgressMeasurementReference,
  GoalProgressMeasurementCompatibilityIssueCode,
  GoalProgressMeasurementCompatibilityIssue,
  GoalProgressMeasurementCompatibilityResult,
  GoalProgressMeasurementResolutionResult,
} from "./goalProgressMeasurementCompatibility";

/* =========================================================
   A — Trusted context and measurement reference contracts
   ========================================================= */

describe("measurement compatibility context contracts", () => {
  it("requires trusted user and goal identities", () => {
    expectTypeOf<
      GoalProgressMeasurementCompatibilityContext
    >().toEqualTypeOf<{
      userId: UserId;
      goalId: EntityId;
    }>();
  });

  it("requires an explicit historical measurement reference", () => {
    expectTypeOf<
      GoalProgressMeasurementReference
    >().toEqualTypeOf<{
      userId: UserId;
      goalId: EntityId;
      measurementRevision: number;
    }>();
  });

  it("accepts authoritative records as measurement references", () => {
    expectTypeOf<GoalProgressRecord>()
      .toExtend<GoalProgressMeasurementReference>();
  });

  it("accepts historical progress revisions as measurement references", () => {
    expectTypeOf<GoalProgressRecordRevision>()
      .toExtend<GoalProgressMeasurementReference>();
  });
});

/* =========================================================
   B — Diagnostic contracts
   ========================================================= */

describe("measurement compatibility diagnostic contracts", () => {
  it("exposes the complete supported diagnostic code union", () => {
    expectTypeOf<
      GoalProgressMeasurementCompatibilityIssueCode
    >().toEqualTypeOf<
      | "progress_ownership_mismatch"
      | "progress_goal_mismatch"
      | "measurement_revision_ownership_mismatch"
      | "measurement_revision_goal_mismatch"
      | "measurement_revision_number_mismatch"
      | "missing_measurement_revision"
      | "ambiguous_measurement_revision"
      | GoalProgressCompatibilityError
    >();
  });

  it("preserves the diagnostic structure", () => {
    expectTypeOf<
      GoalProgressMeasurementCompatibilityIssue
    >().toEqualTypeOf<{
      code: GoalProgressMeasurementCompatibilityIssueCode;
      measurementRevision: number;
      measurementRevisionId?: EntityId;
      actualMeasurementRevision?: number;
      recordId?: EntityId;
      progressRevisionId?: EntityId;
      progressRevision?: number;
    }>();
  });

  it("requires a diagnostic code", () => {
    expectTypeOf<
      GoalProgressMeasurementCompatibilityIssue["code"]
    >().toEqualTypeOf<
      GoalProgressMeasurementCompatibilityIssueCode
    >();
  });

  it("requires the referenced measurement revision", () => {
    expectTypeOf<
      GoalProgressMeasurementCompatibilityIssue["measurementRevision"]
    >().toEqualTypeOf<number>();
  });
});

/* =========================================================
   C — Compatibility result discrimination
   ========================================================= */

type CompatibleResult = Extract<
  GoalProgressMeasurementCompatibilityResult,
  { compatible: true }
>;

type IncompatibleResult = Extract<
  GoalProgressMeasurementCompatibilityResult,
  { compatible: false }
>;

describe("measurement compatibility result contracts", () => {
  it("exposes an explicit boolean discriminator", () => {
    expectTypeOf<
      GoalProgressMeasurementCompatibilityResult["compatible"]
    >().toEqualTypeOf<boolean>();
  });

  it("requires an empty diagnostic tuple for successful results", () => {
    expectTypeOf<
      CompatibleResult
    >().toEqualTypeOf<{
      compatible: true;
      issues: [];
    }>();
  });

  it("requires at least one diagnostic for failed results", () => {
    expectTypeOf<
      IncompatibleResult
    >().toEqualTypeOf<{
      compatible: false;
      issues: [
        GoalProgressMeasurementCompatibilityIssue,
        ...GoalProgressMeasurementCompatibilityIssue[],
      ];
    }>();
  });

  it("guarantees the first diagnostic after failure narrowing", () => {
    expectTypeOf<
      IncompatibleResult["issues"][0]
    >().toEqualTypeOf<
      GoalProgressMeasurementCompatibilityIssue
    >();
  });

  it("does not permit an empty failed result", () => {
    expectTypeOf<{
      compatible: false;
      issues: [];
    }>().not.toExtend<
      GoalProgressMeasurementCompatibilityResult
    >();
  });

  it("does not permit diagnostics in successful results", () => {
    expectTypeOf<{
      compatible: true;
      issues: [
        GoalProgressMeasurementCompatibilityIssue,
      ];
    }>().not.toExtend<
      GoalProgressMeasurementCompatibilityResult
    >();
  });
});

/* =========================================================
   D — Historical resolution result discrimination
   ========================================================= */

type ResolvedMeasurement = Extract<
  GoalProgressMeasurementResolutionResult,
  { resolved: true }
>;

type UnresolvedMeasurement = Extract<
  GoalProgressMeasurementResolutionResult,
  { resolved: false }
>;

describe("historical measurement resolution contracts", () => {
  it("returns a readonly historical measurement on success", () => {
    expectTypeOf<
      ResolvedMeasurement
    >().toEqualTypeOf<{
      resolved: true;
      measurementRevision:
        Readonly<GoalMeasurementRevision>;
      issues: [];
    }>();
  });

  it("requires nonempty diagnostics on resolution failure", () => {
    expectTypeOf<
      UnresolvedMeasurement
    >().toEqualTypeOf<{
      resolved: false;
      issues: [
        GoalProgressMeasurementCompatibilityIssue,
        ...GoalProgressMeasurementCompatibilityIssue[],
      ];
    }>();
  });

  it("does not expose a measurement document on failure", () => {
    expectTypeOf<
      keyof UnresolvedMeasurement
    >().toEqualTypeOf<
      "resolved" | "issues"
    >();
  });

  it("requires a measurement document on success", () => {
    expectTypeOf<{
      resolved: true;
      issues: [];
    }>().not.toExtend<
      GoalProgressMeasurementResolutionResult
    >();
  });
});

/* =========================================================
   E — Identity and resolution function contracts
   ========================================================= */

describe("identity and resolution function contracts", () => {
  it("preserves the reference identity validator signature", () => {
    expectTypeOf(
      validateGoalProgressMeasurementReferenceIdentity,
    ).toEqualTypeOf<
      (
        reference:
          Readonly<GoalProgressMeasurementReference>,
        context:
          Readonly<GoalProgressMeasurementCompatibilityContext>,
      ) => GoalProgressMeasurementCompatibilityResult
    >();
  });

  it("preserves the measurement identity validator signature", () => {
    expectTypeOf(
      validateGoalProgressMeasurementRevisionIdentity,
    ).toEqualTypeOf<
      (
        reference:
          Readonly<GoalProgressMeasurementReference>,
        measurementRevision:
          Readonly<GoalMeasurementRevision>,
        context:
          Readonly<GoalProgressMeasurementCompatibilityContext>,
      ) => GoalProgressMeasurementCompatibilityResult
    >();
  });

  it("accepts readonly historical measurement collections", () => {
    expectTypeOf(
      resolveGoalProgressMeasurementRevision,
    ).toBeCallableWith(
      {} as Readonly<GoalProgressMeasurementReference>,
      [] as readonly Readonly<GoalMeasurementRevision>[],
      {} as Readonly<GoalProgressMeasurementCompatibilityContext>,
    );
  });

  it("returns the historical resolution result contract", () => {
    expectTypeOf(
      resolveGoalProgressMeasurementRevision,
    ).returns.toEqualTypeOf<
      GoalProgressMeasurementResolutionResult
    >();
  });
});

/* =========================================================
   F — Operation validation function contracts
   ========================================================= */

describe("operation compatibility function contracts", () => {
  it("preserves direct operation validation parameters", () => {
    expectTypeOf(
      validateGoalProgressOperationAgainstMeasurementRevision,
    ).parameters.toEqualTypeOf<[
      Readonly<GoalProgressMeasurementReference>,
      Readonly<GoalProgressOperation>,
      Readonly<GoalMeasurementRevision>,
      Readonly<GoalProgressMeasurementCompatibilityContext>,
    ]>();
  });

  it("preserves resolved operation validation parameters", () => {
    expectTypeOf(
      validateGoalProgressOperationMeasurementCompatibility,
    ).parameters.toEqualTypeOf<[
      Readonly<GoalProgressMeasurementReference>,
      Readonly<GoalProgressOperation>,
      readonly Readonly<GoalMeasurementRevision>[],
      Readonly<GoalProgressMeasurementCompatibilityContext>,
    ]>();
  });

  it("returns the shared compatibility result from direct validation", () => {
    expectTypeOf(
      validateGoalProgressOperationAgainstMeasurementRevision,
    ).returns.toEqualTypeOf<
      GoalProgressMeasurementCompatibilityResult
    >();
  });

  it("returns the shared compatibility result from resolved validation", () => {
    expectTypeOf(
      validateGoalProgressOperationMeasurementCompatibility,
    ).returns.toEqualTypeOf<
      GoalProgressMeasurementCompatibilityResult
    >();
  });
});

/* =========================================================
   G — Persisted record validation function contracts
   ========================================================= */

describe("persisted record compatibility function contracts", () => {
  it("preserves direct record validation parameters", () => {
    expectTypeOf(
      validateGoalProgressRecordAgainstMeasurementRevision,
    ).parameters.toEqualTypeOf<[
      Readonly<GoalProgressRecord>,
      Readonly<GoalMeasurementRevision>,
      Readonly<GoalProgressMeasurementCompatibilityContext>,
    ]>();
  });

  it("preserves resolved record validation parameters", () => {
    expectTypeOf(
      validateGoalProgressRecordMeasurementCompatibility,
    ).parameters.toEqualTypeOf<[
      Readonly<GoalProgressRecord>,
      readonly Readonly<GoalMeasurementRevision>[],
      Readonly<GoalProgressMeasurementCompatibilityContext>,
    ]>();
  });

  it("returns the shared compatibility result from direct record validation", () => {
    expectTypeOf(
      validateGoalProgressRecordAgainstMeasurementRevision,
    ).returns.toEqualTypeOf<
      GoalProgressMeasurementCompatibilityResult
    >();
  });

  it("returns the shared compatibility result from resolved record validation", () => {
    expectTypeOf(
      validateGoalProgressRecordMeasurementCompatibility,
    ).returns.toEqualTypeOf<
      GoalProgressMeasurementCompatibilityResult
    >();
  });
});

/* =========================================================
   H — Historical revision validation function contracts
   ========================================================= */

describe("historical revision compatibility function contracts", () => {
  it("preserves direct historical revision parameters", () => {
    expectTypeOf(
      validateGoalProgressRevisionAgainstMeasurementRevision,
    ).parameters.toEqualTypeOf<[
      Readonly<GoalProgressRecordRevision>,
      Readonly<GoalMeasurementRevision>,
      Readonly<GoalProgressMeasurementCompatibilityContext>,
    ]>();
  });

  it("preserves resolved historical revision parameters", () => {
    expectTypeOf(
      validateGoalProgressRevisionMeasurementCompatibility,
    ).parameters.toEqualTypeOf<[
      Readonly<GoalProgressRecordRevision>,
      readonly Readonly<GoalMeasurementRevision>[],
      Readonly<GoalProgressMeasurementCompatibilityContext>,
    ]>();
  });

  it("returns the shared compatibility result from direct revision validation", () => {
    expectTypeOf(
      validateGoalProgressRevisionAgainstMeasurementRevision,
    ).returns.toEqualTypeOf<
      GoalProgressMeasurementCompatibilityResult
    >();
  });

  it("returns the shared compatibility result from resolved revision validation", () => {
    expectTypeOf(
      validateGoalProgressRevisionMeasurementCompatibility,
    ).returns.toEqualTypeOf<
      GoalProgressMeasurementCompatibilityResult
    >();
  });
});

/* =========================================================
   I — Collection validation function contracts
   ========================================================= */

describe("historical collection compatibility function contracts", () => {
  it("accepts readonly progress and measurement collections", () => {
    expectTypeOf(
      validateGoalProgressRevisionCollectionMeasurementCompatibility,
    ).parameters.toEqualTypeOf<[
      readonly Readonly<GoalProgressRecordRevision>[],
      readonly Readonly<GoalMeasurementRevision>[],
      Readonly<GoalProgressMeasurementCompatibilityContext>,
    ]>();
  });

  it("returns the shared compatibility result contract", () => {
    expectTypeOf(
      validateGoalProgressRevisionCollectionMeasurementCompatibility,
    ).returns.toEqualTypeOf<
      GoalProgressMeasurementCompatibilityResult
    >();
  });
});

/* =========================================================
   J — Invalid contract exclusions
   ========================================================= */

describe("invalid measurement compatibility contracts", () => {
  it("rejects contexts without a user identity", () => {
    expectTypeOf<{
      goalId: EntityId;
    }>().not.toExtend<
      GoalProgressMeasurementCompatibilityContext
    >();
  });

  it("rejects contexts without a goal identity", () => {
    expectTypeOf<{
      userId: UserId;
    }>().not.toExtend<
      GoalProgressMeasurementCompatibilityContext
    >();
  });

  it("rejects references without a measurement revision", () => {
    expectTypeOf<{
      userId: UserId;
      goalId: EntityId;
    }>().not.toExtend<
      GoalProgressMeasurementReference
    >();
  });

  it("rejects string measurement revision numbers", () => {
    expectTypeOf<{
      userId: UserId;
      goalId: EntityId;
      measurementRevision: string;
    }>().not.toExtend<
      GoalProgressMeasurementReference
    >();
  });

  it("rejects unsupported diagnostic codes", () => {
    expectTypeOf<
      "unknown_compatibility_failure"
    >().not.toExtend<
      GoalProgressMeasurementCompatibilityIssueCode
    >();
  });
});