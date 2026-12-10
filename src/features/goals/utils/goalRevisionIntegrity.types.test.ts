import type { Goal } from "@/types/goals";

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
  GoalRevision,
  GoalConfigurationRevision,
  GoalMeasurementRevision,
  GoalPlanningRevision,
  GoalStructuralRevision,
} from "@/types/goalRevision";

import {
  resolveGoalRevision,
  getGoalRevisionReferenceNumber,
  validateGoalRevisionIdentity,
  validateGoalRevisionHistory,
  validateGoalDocumentRevisionConsistency,
  validateGoalHistoricalRevisionReferences,
  validateGoalHistoricalRevisionCollectionReferences,
} from "./goalRevisionIntegrity";

import type {
  GoalRevisionType,
  GoalRevisionTypeMap,
  GoalRevisionReference,
  GoalRevisionIntegrityContext,
  GoalRevisionIntegrityIssue,
  GoalRevisionResolutionResult,
  GoalRevisionIntegrityIssueCode,
  GoalRevisionIntegrityResult,
  GoalRevisionHistoryIssueCode,
  GoalRevisionHistoryIssue,
  GoalRevisionHistoryIntegrityResult,
  GoalDocumentIntegrityIssueCode,
  GoalDocumentIntegrityIssue,
  GoalDocumentIntegrityResult,
  GoalHistoricalReferenceField,
  GoalHistoricalReferenceIssue,
  GoalHistoricalReferenceIntegrityResult,
} from "./goalRevisionIntegrity";

/* =========================================================
   A — Revision discriminator and mapping contracts
   ========================================================= */

describe("revision type mapping contracts", () => {
  it("supports exactly the four historical revision types", () => {
    expectTypeOf<GoalRevisionType>().toEqualTypeOf<
      | "configuration"
      | "measurement"
      | "planning"
      | "structure"
    >();
  });

  it("preserves the domain revision discriminator union", () => {
    expectTypeOf<GoalRevisionType>()
      .toEqualTypeOf<GoalRevision["type"]>();
  });

  it("maps every discriminator to its corresponding domain type", () => {
    expectTypeOf<GoalRevisionTypeMap>()
      .toEqualTypeOf<{
        configuration: GoalConfigurationRevision;
        measurement: GoalMeasurementRevision;
        planning: GoalPlanningRevision;
        structure: GoalStructuralRevision;
      }>();
  });

  it("covers every supported revision discriminator", () => {
    expectTypeOf<keyof GoalRevisionTypeMap>()
      .toEqualTypeOf<GoalRevisionType>();
  });

  it("preserves the complete domain revision union", () => {
    expectTypeOf<
      GoalRevisionTypeMap[GoalRevisionType]
    >().toEqualTypeOf<GoalRevision>();
  });
});

/* =========================================================
   B — Trusted context and reference contracts
   ========================================================= */

describe("revision context and reference contracts", () => {
  it("requires independently established ownership context", () => {
    expectTypeOf<GoalRevisionIntegrityContext>()
      .toEqualTypeOf<{
        userId: UserId;
        goalId: EntityId;
      }>();
  });

  it("requires an explicit revision discriminator and number", () => {
    expectTypeOf<GoalRevisionReference>()
      .toEqualTypeOf<{
        type: GoalRevisionType;
        revision: number;
      }>();
  });

  it("preserves specialized reference discriminators", () => {
    expectTypeOf<
      GoalRevisionReference<"configuration">
    >().toEqualTypeOf<{
      type: "configuration";
      revision: number;
    }>();

    expectTypeOf<
      GoalRevisionReference<"measurement">
    >().toEqualTypeOf<{
      type: "measurement";
      revision: number;
    }>();

    expectTypeOf<
      GoalRevisionReference<"planning">
    >().toEqualTypeOf<{
      type: "planning";
      revision: number;
    }>();

    expectTypeOf<
      GoalRevisionReference<"structure">
    >().toEqualTypeOf<{
      type: "structure";
      revision: number;
    }>();
  });
});

/* =========================================================
   C — Specialized resolution contracts
   ========================================================= */

type ResolvedRevision<T extends GoalRevisionType> =
  Extract<
    GoalRevisionResolutionResult<T>,
    { resolved: true }
  >;

type UnresolvedRevision<T extends GoalRevisionType> =
  Extract<
    GoalRevisionResolutionResult<T>,
    { resolved: false }
  >;

describe("specialized revision resolution contracts", () => {
  it("returns a readonly configuration revision", () => {
    expectTypeOf<
      ResolvedRevision<"configuration">["revision"]
    >().toEqualTypeOf<
      Readonly<GoalConfigurationRevision>
    >();
  });

  it("returns a readonly measurement revision", () => {
    expectTypeOf<
      ResolvedRevision<"measurement">["revision"]
    >().toEqualTypeOf<
      Readonly<GoalMeasurementRevision>
    >();
  });

  it("returns a readonly planning revision", () => {
    expectTypeOf<
      ResolvedRevision<"planning">["revision"]
    >().toEqualTypeOf<
      Readonly<GoalPlanningRevision>
    >();
  });

  it("returns a readonly structural revision", () => {
    expectTypeOf<
      ResolvedRevision<"structure">["revision"]
    >().toEqualTypeOf<
      Readonly<GoalStructuralRevision>
    >();
  });

  it("preserves the revision union for unspecialized references", () => {
    expectTypeOf<
      ResolvedRevision<GoalRevisionType>["revision"]
    >().toEqualTypeOf<
      Readonly<GoalRevision>
    >();
  });

  it("requires empty diagnostics after successful resolution", () => {
    expectTypeOf<
      ResolvedRevision<GoalRevisionType>["issues"]
    >().toEqualTypeOf<[]>();
  });

  it("requires nonempty diagnostics after failed resolution", () => {
    expectTypeOf<
      UnresolvedRevision<GoalRevisionType>
    >().toEqualTypeOf<{
      resolved: false;
      issues: [
        GoalRevisionIntegrityIssue,
        ...GoalRevisionIntegrityIssue[],
      ];
    }>();
  });

  it("does not expose a revision document after failure", () => {
    expectTypeOf<
      keyof UnresolvedRevision<GoalRevisionType>
    >().toEqualTypeOf<
      "resolved" | "issues"
    >();
  });
});

/* =========================================================
   D — Generic resolver function contracts
   ========================================================= */

describe("generic revision resolver contracts", () => {
  it("preserves configuration resolution specialization", () => {
    expectTypeOf(
      resolveGoalRevision<"configuration">,
    ).returns.toEqualTypeOf<
      GoalRevisionResolutionResult<"configuration">
    >();
  });

  it("preserves measurement resolution specialization", () => {
    expectTypeOf(
      resolveGoalRevision<"measurement">,
    ).returns.toEqualTypeOf<
      GoalRevisionResolutionResult<"measurement">
    >();
  });

  it("preserves planning resolution specialization", () => {
    expectTypeOf(
      resolveGoalRevision<"planning">,
    ).returns.toEqualTypeOf<
      GoalRevisionResolutionResult<"planning">
    >();
  });

  it("preserves structural resolution specialization", () => {
    expectTypeOf(
      resolveGoalRevision<"structure">,
    ).returns.toEqualTypeOf<
      GoalRevisionResolutionResult<"structure">
    >();
  });

  it("accepts readonly references, collections, and context", () => {
    expectTypeOf(
      resolveGoalRevision<"measurement">,
    ).parameters.toEqualTypeOf<[
      Readonly<GoalRevisionReference<"measurement">>,
      readonly Readonly<GoalRevision>[],
      Readonly<GoalRevisionIntegrityContext>,
    ]>();
  });

  it("infers specialized result types from reference discriminators", () => {
    const resolveConfiguration = () =>
      resolveGoalRevision(
        { type: "configuration", revision: 1 },
        [],
        { userId: "user-1", goalId: "goal-1" },
      );

    const resolveMeasurement = () =>
      resolveGoalRevision(
        { type: "measurement", revision: 1 },
        [],
        { userId: "user-1", goalId: "goal-1" },
      );

    const resolvePlanning = () =>
      resolveGoalRevision(
        { type: "planning", revision: 1 },
        [],
        { userId: "user-1", goalId: "goal-1" },
      );

    const resolveStructure = () =>
      resolveGoalRevision(
        { type: "structure", revision: 1 },
        [],
        { userId: "user-1", goalId: "goal-1" },
      );

    expectTypeOf(resolveConfiguration)
      .returns.toEqualTypeOf<
        GoalRevisionResolutionResult<"configuration">
      >();

    expectTypeOf(resolveMeasurement)
      .returns.toEqualTypeOf<
        GoalRevisionResolutionResult<"measurement">
      >();

    expectTypeOf(resolvePlanning)
      .returns.toEqualTypeOf<
        GoalRevisionResolutionResult<"planning">
      >();

    expectTypeOf(resolveStructure)
      .returns.toEqualTypeOf<
        GoalRevisionResolutionResult<"structure">
      >();
  });
});

/* =========================================================
   E — Shared discriminated result contracts
   ========================================================= */

type SuccessfulResult = {
  valid: true;
  issues: [];
};

type FailedResult<Issue> = {
  valid: false;
  issues: [Issue, ...Issue[]];
};

describe("discriminated integrity result contracts", () => {
  it("preserves revision identity result discrimination", () => {
    expectTypeOf<
      GoalRevisionIntegrityResult
    >().toEqualTypeOf<
      | SuccessfulResult
      | FailedResult<GoalRevisionIntegrityIssue>
    >();
  });

  it("preserves revision history result discrimination", () => {
    expectTypeOf<
      GoalRevisionHistoryIntegrityResult
    >().toEqualTypeOf<
      | SuccessfulResult
      | FailedResult<GoalRevisionHistoryIssue>
    >();
  });

  it("preserves authoritative document result discrimination", () => {
    expectTypeOf<
      GoalDocumentIntegrityResult
    >().toEqualTypeOf<
      | SuccessfulResult
      | FailedResult<GoalDocumentIntegrityIssue>
    >();
  });

  it("preserves historical reference result discrimination", () => {
    expectTypeOf<
      GoalHistoricalReferenceIntegrityResult
    >().toEqualTypeOf<
      | SuccessfulResult
      | FailedResult<GoalHistoricalReferenceIssue>
    >();
  });
});

/* =========================================================
   F — Diagnostic code contracts
   ========================================================= */

describe("integrity diagnostic code contracts", () => {
  it("preserves supported revision identity diagnostics", () => {
    expectTypeOf<
      GoalRevisionIntegrityIssueCode
    >().toEqualTypeOf<
      | "revision_ownership_mismatch"
      | "revision_goal_mismatch"
      | "revision_type_mismatch"
      | "revision_number_mismatch"
      | "missing_revision"
      | "ambiguous_revision"
    >();
  });

  it("preserves supported historical continuity diagnostics", () => {
    expectTypeOf<
      GoalRevisionHistoryIssueCode
    >().toEqualTypeOf<
      | GoalRevisionIntegrityIssueCode
      | "empty_revision_history"
      | "duplicate_revision_id"
      | "duplicate_revision_number"
      | "duplicate_structural_version"
      | "missing_initial_revision"
      | "missing_revision_range"
      | "invalid_predecessor"
      | "revision_timestamp_regression"
    >();
  });

  it("preserves supported authoritative document diagnostics", () => {
    expectTypeOf<
      GoalDocumentIntegrityIssueCode
    >().toEqualTypeOf<
      | GoalRevisionIntegrityIssueCode
      | "goal_identity_mismatch"
      | "goal_ownership_mismatch"
      | "goal_title_mismatch"
      | "goal_associations_mismatch"
      | "goal_measurement_configuration_mismatch"
      | "goal_planning_configuration_mismatch"
    >();
  });

  it("preserves supported historical reference fields", () => {
    expectTypeOf<
      GoalHistoricalReferenceField
    >().toEqualTypeOf<
      | "measurementRevision"
      | "planningRevision"
      | "structuralVersion"
      | "transition.sourceRevision"
      | "transition.structuralVersion"
    >();
  });
});

/* =========================================================
   G — Diagnostic payload contracts
   ========================================================= */

describe("integrity diagnostic payload contracts", () => {
  it("preserves revision identity diagnostic fields", () => {
    expectTypeOf<
      GoalRevisionIntegrityIssue
    >().toEqualTypeOf<{
      code: GoalRevisionIntegrityIssueCode;
      revisionType: GoalRevisionType;
      expectedRevision: number;
      revisionId?: EntityId;
      actualRevision?: number;
      actualRevisionType?: GoalRevisionType;
    }>();
  });

  it("preserves historical continuity diagnostic fields", () => {
    expectTypeOf<
      GoalRevisionHistoryIssue
    >().toEqualTypeOf<{
      code: GoalRevisionHistoryIssueCode;
      revisionType: GoalRevisionType;
      expectedRevision: number;
      revisionId?: EntityId;
      actualRevision?: number;
      actualRevisionType?: GoalRevisionType;
      previousRevisionId?: EntityId;
      previousRevision?: number;
      missingFromRevision?: number;
      missingThroughRevision?: number;
    }>();
  });

  it("requires authoritative goal identity in document diagnostics", () => {
    expectTypeOf<
      GoalDocumentIntegrityIssue
    >().toEqualTypeOf<{
      code: GoalDocumentIntegrityIssueCode;
      revisionType: GoalRevisionType;
      expectedRevision: number;
      revisionId?: EntityId;
      actualRevision?: number;
      actualRevisionType?: GoalRevisionType;
      goalId: EntityId;
    }>();
  });

  it("requires historical source identity in reference diagnostics", () => {
    expectTypeOf<
      GoalHistoricalReferenceIssue
    >().toEqualTypeOf<{
      code: GoalRevisionIntegrityIssueCode;
      revisionType: GoalRevisionType;
      expectedRevision: number;
      revisionId?: EntityId;
      actualRevision?: number;
      actualRevisionType?: GoalRevisionType;
      sourceRevisionId: EntityId;
      sourceRevisionType: GoalRevisionType;
      sourceRevisionNumber: number;
      referenceField?: GoalHistoricalReferenceField;
    }>();
  });
});

/* =========================================================
   H — Consumer-side result narrowing
   ========================================================= */

describe("consumer-side integrity result narrowing", () => {
  it("narrows revision identity results correctly", () => {
    const verify = (
      result: GoalRevisionIntegrityResult,
    ) => {
      if (result.valid) {
        expectTypeOf(result.issues)
          .toEqualTypeOf<[]>();
      } else {
        expectTypeOf(result.issues[0])
          .toEqualTypeOf<GoalRevisionIntegrityIssue>();
      }
    };

    verify({ valid: true, issues: [] });
  });

  it("narrows revision history results correctly", () => {
    const verify = (
      result: GoalRevisionHistoryIntegrityResult,
    ) => {
      if (result.valid) {
        expectTypeOf(result.issues)
          .toEqualTypeOf<[]>();
      } else {
        expectTypeOf(result.issues[0])
          .toEqualTypeOf<GoalRevisionHistoryIssue>();
      }
    };

    verify({ valid: true, issues: [] });
  });

  it("narrows authoritative document results correctly", () => {
    const verify = (
      result: GoalDocumentIntegrityResult,
    ) => {
      if (result.valid) {
        expectTypeOf(result.issues)
          .toEqualTypeOf<[]>();
      } else {
        expectTypeOf(result.issues[0])
          .toEqualTypeOf<GoalDocumentIntegrityIssue>();
      }
    };

    verify({ valid: true, issues: [] });
  });

  it("narrows historical reference results correctly", () => {
    const verify = (
      result: GoalHistoricalReferenceIntegrityResult,
    ) => {
      if (result.valid) {
        expectTypeOf(result.issues)
          .toEqualTypeOf<[]>();
      } else {
        expectTypeOf(result.issues[0])
          .toEqualTypeOf<GoalHistoricalReferenceIssue>();
      }
    };

    verify({ valid: true, issues: [] });
  });

  it("narrows specialized revision resolution results correctly", () => {
    const verify = (
      result: GoalRevisionResolutionResult<"measurement">,
    ) => {
      if (result.resolved) {
        expectTypeOf(result.revision)
          .toEqualTypeOf<
            Readonly<GoalMeasurementRevision>
          >();

        expectTypeOf(result.issues)
          .toEqualTypeOf<[]>();
      } else {
        expectTypeOf(result.issues[0])
          .toEqualTypeOf<GoalRevisionIntegrityIssue>();

        expectTypeOf<keyof typeof result>()
          .toEqualTypeOf<"resolved" | "issues">();
      }
    };

    verify(
      resolveGoalRevision(
        {
          type: "measurement",
          revision: 1,
        },
        [],
        {
          userId: "user-1",
          goalId: "goal-1",
        },
      ),
    );
  });
});

/* =========================================================
   I — Public function signature contracts
   ========================================================= */

type ReadonlyRevision = Readonly<GoalRevision>;

type ReadonlyRevisionCollection =
  readonly ReadonlyRevision[];

type ReadonlyIntegrityContext =
  Readonly<GoalRevisionIntegrityContext>;

describe("revision reference function contracts", () => {
  it("preserves the revision reference number signature", () => {
    expectTypeOf(
      getGoalRevisionReferenceNumber,
    ).toEqualTypeOf<
      (
        revision: ReadonlyRevision,
      ) => number
    >();
  });
});

describe("revision identity function contracts", () => {
  it("preserves the complete identity validator signature", () => {
    expectTypeOf(
      validateGoalRevisionIdentity,
    ).toEqualTypeOf<
      (
        reference: Readonly<GoalRevisionReference>,
        revision: ReadonlyRevision,
        context: ReadonlyIntegrityContext,
      ) => GoalRevisionIntegrityResult
    >();
  });
});

describe("revision history function contracts", () => {
  it("preserves the complete history validator signature", () => {
    expectTypeOf(
      validateGoalRevisionHistory,
    ).toEqualTypeOf<
      (
        revisionType: GoalRevisionType,
        revisions: ReadonlyRevisionCollection,
        context: ReadonlyIntegrityContext,
      ) => GoalRevisionHistoryIntegrityResult
    >();
  });
});

describe("authoritative document function contracts", () => {
  it("preserves the complete document validator signature", () => {
    expectTypeOf(
      validateGoalDocumentRevisionConsistency,
    ).toEqualTypeOf<
      (
        goal: Readonly<Goal>,
        revisions: ReadonlyRevisionCollection,
        context: ReadonlyIntegrityContext,
      ) => GoalDocumentIntegrityResult
    >();
  });
});

describe("historical reference function contracts", () => {
  it("preserves the single-revision validator signature", () => {
    expectTypeOf(
      validateGoalHistoricalRevisionReferences,
    ).toEqualTypeOf<
      (
        revision: ReadonlyRevision,
        revisions: ReadonlyRevisionCollection,
        context: ReadonlyIntegrityContext,
      ) => GoalHistoricalReferenceIntegrityResult
    >();
  });

  it("preserves the collection validator signature", () => {
    expectTypeOf(
      validateGoalHistoricalRevisionCollectionReferences,
    ).toEqualTypeOf<
      (
        revisions: ReadonlyRevisionCollection,
        context: ReadonlyIntegrityContext,
      ) => GoalHistoricalReferenceIntegrityResult
    >();
  });
});

/* =========================================================
   J — Specialized revision consumer contracts
   ========================================================= */

describe("specialized revision consumer contracts", () => {
  it("accepts every revision variant for reference extraction", () => {
    expectTypeOf(
      getGoalRevisionReferenceNumber,
    ).toBeCallableWith(
      {} as Readonly<GoalConfigurationRevision>,
    );

    expectTypeOf(
      getGoalRevisionReferenceNumber,
    ).toBeCallableWith(
      {} as Readonly<GoalMeasurementRevision>,
    );

    expectTypeOf(
      getGoalRevisionReferenceNumber,
    ).toBeCallableWith(
      {} as Readonly<GoalPlanningRevision>,
    );

    expectTypeOf(
      getGoalRevisionReferenceNumber,
    ).toBeCallableWith(
      {} as Readonly<GoalStructuralRevision>,
    );
  });

  it("accepts specialized readonly revision collections", () => {
    expectTypeOf(
      validateGoalRevisionHistory,
    ).toBeCallableWith(
      "measurement",
      [] as readonly Readonly<GoalMeasurementRevision>[],
      {} as ReadonlyIntegrityContext,
    );

    expectTypeOf(
      validateGoalRevisionHistory,
    ).toBeCallableWith(
      "structure",
      [] as readonly Readonly<GoalStructuralRevision>[],
      {} as ReadonlyIntegrityContext,
    );
  });

  it("accepts heterogeneous historical revision collections", () => {
    expectTypeOf(
      validateGoalHistoricalRevisionCollectionReferences,
    ).toBeCallableWith(
      [] as ReadonlyRevisionCollection,
      {} as ReadonlyIntegrityContext,
    );
  });

  it("accepts specialized historical source revisions", () => {
    expectTypeOf(
      validateGoalHistoricalRevisionReferences,
    ).toBeCallableWith(
      {} as Readonly<GoalConfigurationRevision>,
      [] as ReadonlyRevisionCollection,
      {} as ReadonlyIntegrityContext,
    );

    expectTypeOf(
      validateGoalHistoricalRevisionReferences,
    ).toBeCallableWith(
      {} as Readonly<GoalMeasurementRevision>,
      [] as ReadonlyRevisionCollection,
      {} as ReadonlyIntegrityContext,
    );
  });
});

/* =========================================================
   K — Invalid context and reference contracts
   ========================================================= */

describe("invalid context and reference contracts", () => {
  it("rejects ownership contexts with missing identities", () => {
    expectTypeOf<{
      goalId: EntityId;
    }>().not.toExtend<GoalRevisionIntegrityContext>();

    expectTypeOf<{
      userId: UserId;
    }>().not.toExtend<GoalRevisionIntegrityContext>();
  });

  it("rejects references with missing required fields", () => {
    expectTypeOf<{
      type: "measurement";
    }>().not.toExtend<GoalRevisionReference>();

    expectTypeOf<{
      revision: number;
    }>().not.toExtend<GoalRevisionReference>();
  });

  it("rejects unsupported revision discriminators", () => {
    expectTypeOf<{
      type: "progress";
      revision: number;
    }>().not.toExtend<GoalRevisionReference>();
  });

  it("rejects nonnumeric revision references", () => {
    expectTypeOf<{
      type: "measurement";
      revision: string;
    }>().not.toExtend<GoalRevisionReference>();

    expectTypeOf<{
      type: "measurement";
      revision: null;
    }>().not.toExtend<GoalRevisionReference>();
  });

  it("rejects incompatible specialized references", () => {
    expectTypeOf<
      GoalRevisionReference<"planning">
    >().not.toExtend<
      GoalRevisionReference<"measurement">
    >();
  });
});

/* =========================================================
   L — Invalid integrity result contracts
   ========================================================= */

describe("invalid integrity result contracts", () => {
  it("rejects failed results without diagnostics", () => {
    type EmptyFailure = {
      valid: false;
      issues: [];
    };

    expectTypeOf<EmptyFailure>()
      .not.toExtend<GoalRevisionIntegrityResult>();

    expectTypeOf<EmptyFailure>()
      .not.toExtend<GoalRevisionHistoryIntegrityResult>();

    expectTypeOf<EmptyFailure>()
      .not.toExtend<GoalDocumentIntegrityResult>();

    expectTypeOf<EmptyFailure>()
      .not.toExtend<GoalHistoricalReferenceIntegrityResult>();
  });

  it("rejects successful results containing diagnostics", () => {
    expectTypeOf<{
      valid: true;
      issues: [GoalRevisionIntegrityIssue];
    }>().not.toExtend<GoalRevisionIntegrityResult>();

    expectTypeOf<{
      valid: true;
      issues: [GoalRevisionHistoryIssue];
    }>().not.toExtend<GoalRevisionHistoryIntegrityResult>();

    expectTypeOf<{
      valid: true;
      issues: [GoalDocumentIntegrityIssue];
    }>().not.toExtend<GoalDocumentIntegrityResult>();

    expectTypeOf<{
      valid: true;
      issues: [GoalHistoricalReferenceIssue];
    }>().not.toExtend<GoalHistoricalReferenceIntegrityResult>();
  });

  it("rejects diagnostics from incompatible validation domains", () => {
    expectTypeOf<
      GoalRevisionHistoryIssue
    >().not.toExtend<GoalDocumentIntegrityIssue>();

    expectTypeOf<
      GoalRevisionIntegrityIssue
    >().not.toExtend<GoalHistoricalReferenceIssue>();

    expectTypeOf<
      GoalRevisionIntegrityIssue
    >().not.toExtend<GoalDocumentIntegrityIssue>();
  });
});

/* =========================================================
   M — Invalid revision resolution contracts
   ========================================================= */

describe("invalid revision resolution contracts", () => {
  it("rejects successful resolution without a revision", () => {
    expectTypeOf<{
      resolved: true;
      issues: [];
    }>().not.toExtend<
      GoalRevisionResolutionResult<"measurement">
    >();
  });

  it("rejects failed resolution without diagnostics", () => {
    expectTypeOf<{
      resolved: false;
      issues: [];
    }>().not.toExtend<
      GoalRevisionResolutionResult<"measurement">
    >();
  });

  it("rejects successful resolution containing diagnostics", () => {
    expectTypeOf<{
      resolved: true;
      revision: Readonly<GoalMeasurementRevision>;
      issues: [GoalRevisionIntegrityIssue];
    }>().not.toExtend<
      GoalRevisionResolutionResult<"measurement">
    >();
  });

  it("rejects incorrectly specialized revision documents", () => {
    expectTypeOf<{
      resolved: true;
      revision: Readonly<GoalPlanningRevision>;
      issues: [];
    }>().not.toExtend<
      GoalRevisionResolutionResult<"measurement">
    >();

    expectTypeOf<{
      resolved: true;
      revision: Readonly<GoalConfigurationRevision>;
      issues: [];
    }>().not.toExtend<
      GoalRevisionResolutionResult<"structure">
    >();
  });
});

/* =========================================================
   N — Invalid diagnostic contracts
   ========================================================= */

describe("invalid diagnostic contracts", () => {
  it("rejects unsupported diagnostic codes", () => {
    expectTypeOf<"unknown_integrity_failure">()
      .not.toExtend<GoalRevisionIntegrityIssueCode>();

    expectTypeOf<"unknown_integrity_failure">()
      .not.toExtend<GoalRevisionHistoryIssueCode>();

    expectTypeOf<"unknown_integrity_failure">()
      .not.toExtend<GoalDocumentIntegrityIssueCode>();
  });

  it("rejects unsupported historical reference fields", () => {
    expectTypeOf<"historyVersion">()
      .not.toExtend<GoalHistoricalReferenceField>();

    expectTypeOf<"transition.unknownRevision">()
      .not.toExtend<GoalHistoricalReferenceField>();
  });

  it("requires the expected revision number", () => {
    expectTypeOf<
      Omit<GoalRevisionIntegrityIssue, "expectedRevision">
    >().not.toExtend<GoalRevisionIntegrityIssue>();
  });

  it("requires authoritative goal identity", () => {
    expectTypeOf<
      Omit<GoalDocumentIntegrityIssue, "goalId">
    >().not.toExtend<GoalDocumentIntegrityIssue>();
  });

  it("requires complete historical source identity", () => {
    expectTypeOf<
      Omit<GoalHistoricalReferenceIssue, "sourceRevisionId">
    >().not.toExtend<GoalHistoricalReferenceIssue>();

    expectTypeOf<
      Omit<GoalHistoricalReferenceIssue, "sourceRevisionType">
    >().not.toExtend<GoalHistoricalReferenceIssue>();

    expectTypeOf<
      Omit<GoalHistoricalReferenceIssue, "sourceRevisionNumber">
    >().not.toExtend<GoalHistoricalReferenceIssue>();
  });
});