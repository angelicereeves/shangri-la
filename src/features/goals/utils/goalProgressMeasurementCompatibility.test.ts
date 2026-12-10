import { describe, expect, it } from "vitest";

import {
  createCompatibilityContext,
  createMeasurementReference,
  createMeasurementRevision,
  createIncreaseConfiguration,
  createPercentageConfiguration,
  createCompletionConfiguration,
createDecreaseConfiguration,
createAccumulationConfiguration,
createMaintainRangeConfiguration,
createEqualMilestoneConfiguration,
createCustomMilestoneConfiguration,
createQualitativeConfiguration,
createHybridIncreaseConfiguration,
createHybridDecreaseConfiguration,
createHybridAccumulationConfiguration,
createHybridPercentageConfiguration,
createAllProgressOperations,
createSetValueOperation,
createAddContributionOperation,
createSubtractContributionOperation,
createSetPercentageOperation,
} from "../testing/measurementCompatibilityFixtures";

import {
  validateGoalProgressMeasurementReferenceIdentity,
  validateGoalProgressMeasurementRevisionIdentity,
  resolveGoalProgressMeasurementRevision,
  validateGoalProgressOperationAgainstMeasurementRevision,
  validateGoalProgressOperationMeasurementCompatibility,
} from "./goalProgressMeasurementCompatibility";

import type {
  GoalMeasurementConfig,
} from "@/types/goals";

import type {
  GoalProgressOperation,
} from "@/types/goalProgress";

import type {
  GoalProgressCompatibilityError,
} from "./goalProgressCompatibility";

import {
  GOAL_VALIDATION_LIMITS,
} from "@/lib/validation/goalPrimitives";

/* =========================================================
   2E.3A.2 — Progress reference identity
   ========================================================= */

describe("validateGoalProgressMeasurementReferenceIdentity", () => {
  it("accepts a reference belonging to the trusted context", () => {
    expect(
      validateGoalProgressMeasurementReferenceIdentity(
        createMeasurementReference(),
        createCompatibilityContext(),
      ),
    ).toEqual({
      compatible: true,
      issues: [],
    });
  });

  it.each([
    {
      overrides: { userId: "another-user" },
      expected: ["progress_ownership_mismatch"],
    },
    {
      overrides: { goalId: "another-goal" },
      expected: ["progress_goal_mismatch"],
    },
    {
      overrides: {
        userId: "another-user",
        goalId: "another-goal",
      },
      expected: [
        "progress_ownership_mismatch",
        "progress_goal_mismatch",
      ],
    },
  ])(
    "rejects mismatched reference identity: $expected",
    ({ overrides, expected }) => {
      const result =
        validateGoalProgressMeasurementReferenceIdentity(
          createMeasurementReference(overrides),
          createCompatibilityContext(),
        );

      expect(result.compatible).toBe(false);

      expect(
        result.issues.map((issue) => issue.code),
      ).toEqual(expected);
    },
  );

  it("uses the supplied trusted context rather than fixture defaults", () => {
    const identity = {
      userId: "custom-user",
      goalId: "custom-goal",
    };

    expect(
      validateGoalProgressMeasurementReferenceIdentity(
        createMeasurementReference(identity),
        createCompatibilityContext(identity),
      ),
    ).toEqual({
      compatible: true,
      issues: [],
    });
  });

  it("retains the requested measurement revision in diagnostics", () => {
    const result =
      validateGoalProgressMeasurementReferenceIdentity(
        createMeasurementReference({
          userId: "another-user",
          measurementRevision: 42,
        }),
        createCompatibilityContext(),
      );

    expect(result).toEqual({
      compatible: false,
      issues: [
        {
          code: "progress_ownership_mismatch",
          measurementRevision: 42,
        },
      ],
    });
  });

  it("does not mutate frozen references or contexts", () => {
    const reference = Object.freeze(
      createMeasurementReference(),
    );

    const context = Object.freeze(
      createCompatibilityContext(),
    );

    const originalReference = structuredClone(reference);
    const originalContext = structuredClone(context);

    validateGoalProgressMeasurementReferenceIdentity(
      reference,
      context,
    );

    expect(reference).toEqual(originalReference);
    expect(context).toEqual(originalContext);
  });
});

/* =========================================================
   2E.3A.3 — Measurement revision identity
   ========================================================= */

describe("validateGoalProgressMeasurementRevisionIdentity", () => {
  it("accepts an exact historical measurement revision", () => {
    expect(
      validateGoalProgressMeasurementRevisionIdentity(
        createMeasurementReference(),
        createMeasurementRevision(),
        createCompatibilityContext(),
      ),
    ).toEqual({
      compatible: true,
      issues: [],
    });
  });

  it.each([
    {
      overrides: { userId: "another-user" },
      expected: ["measurement_revision_ownership_mismatch"],
    },
    {
      overrides: { goalId: "another-goal" },
      expected: ["measurement_revision_goal_mismatch"],
    },
    {
      overrides: { revision: 2 },
      expected: ["measurement_revision_number_mismatch"],
    },
    {
      overrides: {
        userId: "another-user",
        goalId: "another-goal",
        revision: 2,
      },
      expected: [
        "measurement_revision_ownership_mismatch",
        "measurement_revision_goal_mismatch",
        "measurement_revision_number_mismatch",
      ],
    },
  ])(
    "rejects mismatched measurement identity: $expected",
    ({ overrides, expected }) => {
      const result =
        validateGoalProgressMeasurementRevisionIdentity(
          createMeasurementReference(),
          createMeasurementRevision(overrides),
          createCompatibilityContext(),
        );

      expect(result.compatible).toBe(false);

      expect(
        result.issues.map((issue) => issue.code),
      ).toEqual(expected);
    },
  );

  it("collects all five independent identity violations", () => {
    const result =
      validateGoalProgressMeasurementRevisionIdentity(
        createMeasurementReference({
          userId: "reference-user",
          goalId: "reference-goal",
        }),
        createMeasurementRevision({
          userId: "measurement-user",
          goalId: "measurement-goal",
          revision: 2,
        }),
        createCompatibilityContext(),
      );

    expect(result.compatible).toBe(false);

    expect(
      result.issues.map((issue) => issue.code),
    ).toEqual([
      "progress_ownership_mismatch",
      "progress_goal_mismatch",
      "measurement_revision_ownership_mismatch",
      "measurement_revision_goal_mismatch",
      "measurement_revision_number_mismatch",
    ]);
  });

  it("rejects matching documents that both belong to an unauthorized context", () => {
    const identity = {
      userId: "another-user",
      goalId: "another-goal",
    };

    const result =
      validateGoalProgressMeasurementRevisionIdentity(
        createMeasurementReference(identity),
        createMeasurementRevision(identity),
        createCompatibilityContext(),
      );

    expect(result.compatible).toBe(false);

    expect(
      result.issues.map((issue) => issue.code),
    ).toEqual([
      "progress_ownership_mismatch",
      "progress_goal_mismatch",
      "measurement_revision_ownership_mismatch",
      "measurement_revision_goal_mismatch",
    ]);
  });

  it("reports both requested and actual revision numbers", () => {
    const measurementRevision =
      createMeasurementRevision({
        revision: 7,
      });

    expect(
      validateGoalProgressMeasurementRevisionIdentity(
        createMeasurementReference({
          measurementRevision: 3,
        }),
        measurementRevision,
        createCompatibilityContext(),
      ),
    ).toEqual({
      compatible: false,
      issues: [
        {
          code: "measurement_revision_number_mismatch",
          measurementRevision: 3,
          actualMeasurementRevision: 7,
          measurementRevisionId: measurementRevision.id,
        },
      ],
    });
  });

  it.each([1, 2, 10, 100, 1000])(
    "accepts matching historical revision number %s",
    (revision) => {
      expect(
        validateGoalProgressMeasurementRevisionIdentity(
          createMeasurementReference({
            measurementRevision: revision,
          }),
          createMeasurementRevision({ revision }),
          createCompatibilityContext(),
        ),
      ).toEqual({
        compatible: true,
        issues: [],
      });
    },
  );

  it("does not mutate the supplied measurement document", () => {
    const measurementRevision = Object.freeze(
      createMeasurementRevision(),
    );

    const original = structuredClone(measurementRevision);

    validateGoalProgressMeasurementRevisionIdentity(
      createMeasurementReference(),
      measurementRevision,
      createCompatibilityContext(),
    );

    expect(measurementRevision).toEqual(original);
  });
});

/* =========================================================
   2E.3A.4 — Historical measurement revision resolution
   ========================================================= */

describe("resolveGoalProgressMeasurementRevision", () => {
  it("resolves a unique exact historical revision", () => {
    const measurementRevision =
      createMeasurementRevision();

    const result =
      resolveGoalProgressMeasurementRevision(
        createMeasurementReference(),
        [measurementRevision],
        createCompatibilityContext(),
      );

    expect(result).toEqual({
      resolved: true,
      measurementRevision,
      issues: [],
    });

    if (result.resolved) {
      expect(result.measurementRevision).toBe(
        measurementRevision,
      );
    }
  });

  it("resolves the requested revision rather than the newest revision", () => {
    const historical = createMeasurementRevision({
      revision: 1,
      configuration: createIncreaseConfiguration(),
    });

    const current = createMeasurementRevision({
      revision: 2,
      configuration: createPercentageConfiguration(),
    });

    const result =
      resolveGoalProgressMeasurementRevision(
        createMeasurementReference({
          measurementRevision: 1,
        }),
        [current, historical],
        createCompatibilityContext(),
      );

    expect(result).toEqual({
      resolved: true,
      measurementRevision: historical,
      issues: [],
    });
  });

  it("does not depend on collection ordering", () => {
    const revisions = [
      createMeasurementRevision({ revision: 1 }),
      createMeasurementRevision({ revision: 2 }),
      createMeasurementRevision({ revision: 3 }),
    ];

    const reference = createMeasurementReference({
      measurementRevision: 2,
    });

    const context = createCompatibilityContext();

    expect(
      resolveGoalProgressMeasurementRevision(
        reference,
        revisions,
        context,
      ),
    ).toEqual(
      resolveGoalProgressMeasurementRevision(
        reference,
        [...revisions].reverse(),
        context,
      ),
    );
  });

  it.each([
    [],
    [createMeasurementRevision({ revision: 2 })],
    [
      createMeasurementRevision({ revision: 2 }),
      createMeasurementRevision({ revision: 3 }),
    ],
    [
      createMeasurementRevision({
        userId: "another-user",
      }),
    ],
    [
      createMeasurementRevision({
        goalId: "another-goal",
      }),
    ],
  ])(
    "rejects collections without an exact scoped match",
    (...revisions) => {
      expect(
        resolveGoalProgressMeasurementRevision(
          createMeasurementReference(),
          revisions,
          createCompatibilityContext(),
        ),
      ).toEqual({
        resolved: false,
        issues: [
          {
            code: "missing_measurement_revision",
            measurementRevision: 1,
          },
        ],
      });
    },
  );

  it("ignores matching revision numbers belonging to unrelated users or goals", () => {
    const expected = createMeasurementRevision();

    const revisions = [
      createMeasurementRevision({
        userId: "another-user",
      }),
      createMeasurementRevision({
        goalId: "another-goal",
      }),
      expected,
    ];

    expect(
      resolveGoalProgressMeasurementRevision(
        createMeasurementReference(),
        revisions,
        createCompatibilityContext(),
      ),
    ).toEqual({
      resolved: true,
      measurementRevision: expected,
      issues: [],
    });
  });

  it("rejects multiple documents with the same scoped revision number", () => {
    const revisions = [
      createMeasurementRevision({
        id: "measurement-a",
      }),
      createMeasurementRevision({
        id: "measurement-b",
      }),
    ];

    expect(
      resolveGoalProgressMeasurementRevision(
        createMeasurementReference(),
        revisions,
        createCompatibilityContext(),
      ),
    ).toEqual({
      resolved: false,
      issues: [
        {
          code: "ambiguous_measurement_revision",
          measurementRevision: 1,
        },
      ],
    });
  });

  it("rejects conflicting configurations for the same historical revision", () => {
    const revisions = [
      createMeasurementRevision({
        configuration: createIncreaseConfiguration(),
      }),
      createMeasurementRevision({
        configuration: createPercentageConfiguration(),
      }),
    ];

    expect(
      resolveGoalProgressMeasurementRevision(
        createMeasurementReference(),
        revisions,
        createCompatibilityContext(),
      ),
    ).toEqual({
      resolved: false,
      issues: [
        {
          code: "ambiguous_measurement_revision",
          measurementRevision: 1,
        },
      ],
    });
  });

  it("rejects repeated references to the same measurement document", () => {
    const revision = createMeasurementRevision();

    expect(
      resolveGoalProgressMeasurementRevision(
        createMeasurementReference(),
        [revision, revision],
        createCompatibilityContext(),
      ),
    ).toEqual({
      resolved: false,
      issues: [
        {
          code: "ambiguous_measurement_revision",
          measurementRevision: 1,
        },
      ],
    });
  });

  it("rejects an invalid progress identity before resolving candidates", () => {
    const result =
      resolveGoalProgressMeasurementRevision(
        createMeasurementReference({
          userId: "another-user",
          goalId: "another-goal",
        }),
        [],
        createCompatibilityContext(),
      );

    expect(result).toEqual({
      resolved: false,
      issues: [
        {
          code: "progress_ownership_mismatch",
          measurementRevision: 1,
        },
        {
          code: "progress_goal_mismatch",
          measurementRevision: 1,
        },
      ],
    });
  });

  it("does not fall back to the nearest available revision", () => {
    expect(
      resolveGoalProgressMeasurementRevision(
        createMeasurementReference({
          measurementRevision: 2,
        }),
        [
          createMeasurementRevision({ revision: 1 }),
          createMeasurementRevision({ revision: 3 }),
        ],
        createCompatibilityContext(),
      ),
    ).toEqual({
      resolved: false,
      issues: [
        {
          code: "missing_measurement_revision",
          measurementRevision: 2,
        },
      ],
    });
  });

  it("does not mutate or reorder the supplied collection", () => {
    const revisions = Object.freeze([
      Object.freeze(
        createMeasurementRevision({ revision: 3 }),
      ),
      Object.freeze(
        createMeasurementRevision({ revision: 1 }),
      ),
      Object.freeze(
        createMeasurementRevision({ revision: 2 }),
      ),
    ]);

    const original = structuredClone(revisions);

    resolveGoalProgressMeasurementRevision(
      createMeasurementReference({
        measurementRevision: 2,
      }),
      revisions,
      createCompatibilityContext(),
    );

    expect(revisions).toEqual(original);
  });

  it("resolves an exact revision from a large collection", () => {
    const revisions = Array.from(
      { length: 1000 },
      (_, index) =>
        createMeasurementRevision({
          revision: index + 1,
        }),
    );

    const result =
      resolveGoalProgressMeasurementRevision(
        createMeasurementReference({
          measurementRevision: 537,
        }),
        revisions,
        createCompatibilityContext(),
      );

    expect(result).toEqual({
      resolved: true,
      measurementRevision: revisions[536],
      issues: [],
    });
  });

  it("detects an ambiguous revision within a large collection", () => {
    const revisions = Array.from(
      { length: 1000 },
      (_, index) =>
        createMeasurementRevision({
          revision: index + 1,
        }),
    );

    revisions.push(
      createMeasurementRevision({
        revision: 537,
        id: "duplicate-measurement",
      }),
    );

    expect(
      resolveGoalProgressMeasurementRevision(
        createMeasurementReference({
          measurementRevision: 537,
        }),
        revisions,
        createCompatibilityContext(),
      ),
    ).toEqual({
      resolved: false,
      issues: [
        {
          code: "ambiguous_measurement_revision",
          measurementRevision: 537,
        },
      ],
    });
  });
});

/* =========================================================
   2E.3A.5 — Operation compatibility matrix
   ========================================================= */

interface MeasurementCompatibilityCase {
  name: string;
  createConfiguration: () => GoalMeasurementConfig;
  supportedOperations: GoalProgressOperation["type"][];
  unsupportedReason: GoalProgressCompatibilityError;
}

const measurementCompatibilityCases:
  MeasurementCompatibilityCase[] = [
    {
      name: "completion",
      createConfiguration: createCompletionConfiguration,
      supportedOperations: [],
      unsupportedReason:
        "measurement_requires_lifecycle_operation",
    },
    {
      name: "numerical increase",
      createConfiguration: createIncreaseConfiguration,
      supportedOperations: ["set_value"],
      unsupportedReason: "incompatible_progress_operation",
    },
    {
      name: "numerical decrease",
      createConfiguration: createDecreaseConfiguration,
      supportedOperations: ["set_value"],
      unsupportedReason: "incompatible_progress_operation",
    },
    {
      name: "numerical accumulation",
      createConfiguration: createAccumulationConfiguration,
      supportedOperations: [
        "set_value",
        "add_contribution",
        "subtract_contribution",
      ],
      unsupportedReason: "incompatible_progress_operation",
    },
    {
      name: "maintain range",
      createConfiguration: createMaintainRangeConfiguration,
      supportedOperations: ["record_observation"],
      unsupportedReason: "incompatible_progress_operation",
    },
    {
      name: "percentage",
      createConfiguration: createPercentageConfiguration,
      supportedOperations: ["set_percentage"],
      unsupportedReason: "incompatible_progress_operation",
    },
    {
      name: "equal milestone",
      createConfiguration: createEqualMilestoneConfiguration,
      supportedOperations: [],
      unsupportedReason:
        "measurement_requires_milestone_operation",
    },
    {
      name: "custom milestone",
      createConfiguration: createCustomMilestoneConfiguration,
      supportedOperations: [],
      unsupportedReason:
        "measurement_requires_milestone_operation",
    },
    {
      name: "qualitative",
      createConfiguration: createQualitativeConfiguration,
      supportedOperations: ["record_assessment"],
      unsupportedReason: "incompatible_progress_operation",
    },
    {
      name: "hybrid increase",
      createConfiguration: createHybridIncreaseConfiguration,
      supportedOperations: ["set_value"],
      unsupportedReason: "incompatible_progress_operation",
    },
    {
      name: "hybrid decrease",
      createConfiguration: createHybridDecreaseConfiguration,
      supportedOperations: ["set_value"],
      unsupportedReason: "incompatible_progress_operation",
    },
    {
      name: "hybrid accumulation",
      createConfiguration: createHybridAccumulationConfiguration,
      supportedOperations: [
        "set_value",
        "add_contribution",
        "subtract_contribution",
      ],
      unsupportedReason: "incompatible_progress_operation",
    },
    {
      name: "hybrid percentage",
      createConfiguration: createHybridPercentageConfiguration,
      supportedOperations: ["set_percentage"],
      unsupportedReason: "incompatible_progress_operation",
    },
  ];

const operationCompatibilityCases =
  measurementCompatibilityCases.flatMap(
    (measurementCase) =>
      createAllProgressOperations().map(
        (operation) => ({
          ...measurementCase,
          operation,
          operationName: operation.type,
          expectedCompatibility:
            measurementCase.supportedOperations.includes(
              operation.type,
            ),
        }),
      ),
  );

  /* =========================================================
   Direct historical operation compatibility
   ========================================================= */

describe.each(operationCompatibilityCases)(
  "$name / $operationName direct compatibility",
  ({
    createConfiguration,
    operation,
    expectedCompatibility,
    unsupportedReason,
  }) => {
    it("evaluates compatibility against the supplied historical configuration", () => {
      const measurementRevision =
        createMeasurementRevision({
          configuration: createConfiguration(),
        });

      const result =
        validateGoalProgressOperationAgainstMeasurementRevision(
          createMeasurementReference(),
          operation,
          measurementRevision,
          createCompatibilityContext(),
        );

      if (expectedCompatibility) {
        expect(result).toEqual({
          compatible: true,
          issues: [],
        });
      } else {
        expect(result).toEqual({
          compatible: false,
          issues: [
            {
              code: unsupportedReason,
              measurementRevision: 1,
              measurementRevisionId:
                measurementRevision.id,
            },
          ],
        });
      }
    });
  },
);

/* =========================================================
   Direct compatibility failure precedence
   ========================================================= */

describe("direct operation compatibility failure precedence", () => {
  it.each([
    {
      overrides: { userId: "another-user" },
      expectedCode:
        "measurement_revision_ownership_mismatch",
    },
    {
      overrides: { goalId: "another-goal" },
      expectedCode:
        "measurement_revision_goal_mismatch",
    },
    {
      overrides: { revision: 2 },
      expectedCode:
        "measurement_revision_number_mismatch",
    },
  ])(
    "rejects $expectedCode before evaluating operations",
    ({ overrides, expectedCode }) => {
      const result =
        validateGoalProgressOperationAgainstMeasurementRevision(
          createMeasurementReference(),
          createSetPercentageOperation(),
          createMeasurementRevision(overrides),
          createCompatibilityContext(),
        );

      expect(result.compatible).toBe(false);

      expect(
        result.issues.map((issue) => issue.code),
      ).toEqual([expectedCode]);
    },
  );

  it("reports all identity failures without adding operation failures", () => {
    const result =
      validateGoalProgressOperationAgainstMeasurementRevision(
        createMeasurementReference({
          userId: "reference-user",
          goalId: "reference-goal",
        }),
        createSetPercentageOperation(),
        createMeasurementRevision({
          userId: "measurement-user",
          goalId: "measurement-goal",
          revision: 2,
        }),
        createCompatibilityContext(),
      );

    expect(result.compatible).toBe(false);

    expect(
      result.issues.map((issue) => issue.code),
    ).toEqual([
      "progress_ownership_mismatch",
      "progress_goal_mismatch",
      "measurement_revision_ownership_mismatch",
      "measurement_revision_goal_mismatch",
      "measurement_revision_number_mismatch",
    ]);
  });

  it("accepts compatible operations under a custom trusted context", () => {
    const identity = {
      userId: "custom-user",
      goalId: "custom-goal",
    };

    expect(
      validateGoalProgressOperationAgainstMeasurementRevision(
        createMeasurementReference({
          ...identity,
          measurementRevision: 7,
        }),
        createSetValueOperation(),
        createMeasurementRevision({
          ...identity,
          revision: 7,
        }),
        createCompatibilityContext(identity),
      ),
    ).toEqual({
      compatible: true,
      issues: [],
    });
  });
});

/* =========================================================
   2E.3A.6 — Resolved historical operation compatibility
   ========================================================= */

describe.each(operationCompatibilityCases)(
  "$name / $operationName resolved compatibility",
  ({
    createConfiguration,
    operation,
    expectedCompatibility,
    unsupportedReason,
  }) => {
    it("resolves and evaluates the exact historical configuration", () => {
      const historical =
        createMeasurementRevision({
          revision: 2,
          configuration: createConfiguration(),
        });

      const revisions = [
        createMeasurementRevision({
          revision: 3,
          configuration: createCompletionConfiguration(),
        }),
        createMeasurementRevision({
          revision: 1,
        }),
        historical,
      ];

      const result =
        validateGoalProgressOperationMeasurementCompatibility(
          createMeasurementReference({
            measurementRevision: 2,
          }),
          operation,
          revisions,
          createCompatibilityContext(),
        );

      if (expectedCompatibility) {
        expect(result).toEqual({
          compatible: true,
          issues: [],
        });
      } else {
        expect(result).toEqual({
          compatible: false,
          issues: [
            {
              code: unsupportedReason,
              measurementRevision: 2,
              measurementRevisionId: historical.id,
            },
          ],
        });
      }
    });

    it("produces the same result as direct validation", () => {
      const revision = createMeasurementRevision({
        configuration: createConfiguration(),
      });

      const reference = createMeasurementReference();
      const context = createCompatibilityContext();

      expect(
        validateGoalProgressOperationMeasurementCompatibility(
          reference,
          operation,
          [revision],
          context,
        ),
      ).toEqual(
        validateGoalProgressOperationAgainstMeasurementRevision(
          reference,
          operation,
          revision,
          context,
        ),
      );
    });
  },
);

/* =========================================================
   Resolved compatibility failure propagation
   ========================================================= */

describe("resolved operation compatibility failure propagation", () => {
  it("rejects missing historical measurement revisions", () => {
    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        createMeasurementReference(),
        createSetValueOperation(),
        [],
        createCompatibilityContext(),
      ),
    ).toEqual({
      compatible: false,
      issues: [
        {
          code: "missing_measurement_revision",
          measurementRevision: 1,
        },
      ],
    });
  });

  it("rejects ambiguous historical measurement revisions", () => {
    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        createMeasurementReference(),
        createSetValueOperation(),
        [
          createMeasurementRevision({
            id: "measurement-a",
          }),
          createMeasurementRevision({
            id: "measurement-b",
          }),
        ],
        createCompatibilityContext(),
      ),
    ).toEqual({
      compatible: false,
      issues: [
        {
          code: "ambiguous_measurement_revision",
          measurementRevision: 1,
        },
      ],
    });
  });

  it("rejects ambiguity even when only one candidate supports the operation", () => {
    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        createMeasurementReference(),
        createSetValueOperation(),
        [
          createMeasurementRevision({
            configuration: createIncreaseConfiguration(),
          }),
          createMeasurementRevision({
            configuration: createPercentageConfiguration(),
          }),
        ],
        createCompatibilityContext(),
      ),
    ).toEqual({
      compatible: false,
      issues: [
        {
          code: "ambiguous_measurement_revision",
          measurementRevision: 1,
        },
      ],
    });
  });

  it("does not resolve another user's compatible measurement revision", () => {
    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        createMeasurementReference(),
        createSetValueOperation(),
        [
          createMeasurementRevision({
            userId: "another-user",
          }),
        ],
        createCompatibilityContext(),
      ),
    ).toEqual({
      compatible: false,
      issues: [
        {
          code: "missing_measurement_revision",
          measurementRevision: 1,
        },
      ],
    });
  });

  it("does not resolve another goal's compatible measurement revision", () => {
    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        createMeasurementReference(),
        createSetValueOperation(),
        [
          createMeasurementRevision({
            goalId: "another-goal",
          }),
        ],
        createCompatibilityContext(),
      ),
    ).toEqual({
      compatible: false,
      issues: [
        {
          code: "missing_measurement_revision",
          measurementRevision: 1,
        },
      ],
    });
  });

  it("propagates reference identity failures before resolution failures", () => {
    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        createMeasurementReference({
          userId: "another-user",
          goalId: "another-goal",
        }),
        createSetValueOperation(),
        [],
        createCompatibilityContext(),
      ),
    ).toEqual({
      compatible: false,
      issues: [
        {
          code: "progress_ownership_mismatch",
          measurementRevision: 1,
        },
        {
          code: "progress_goal_mismatch",
          measurementRevision: 1,
        },
      ],
    });
  });

  it("does not substitute a newer compatible configuration", () => {
    const historical = createMeasurementRevision({
      revision: 1,
      configuration: createPercentageConfiguration(),
    });

    const current = createMeasurementRevision({
      revision: 2,
      configuration: createIncreaseConfiguration(),
    });

    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        createMeasurementReference(),
        createSetValueOperation(),
        [historical, current],
        createCompatibilityContext(),
      ),
    ).toEqual({
      compatible: false,
      issues: [
        {
          code: "incompatible_progress_operation",
          measurementRevision: 1,
          measurementRevisionId: historical.id,
        },
      ],
    });
  });
});

/* =========================================================
   Numerical compatibility boundaries
   ========================================================= */

describe("historical numerical compatibility boundaries", () => {
  const maximum =
    GOAL_VALIDATION_LIMITS.maximumScaledValue;

  const accumulationCases = [
    {
      name: "standalone accumulation",
      createConfiguration: createAccumulationConfiguration,
    },
    {
      name: "hybrid accumulation",
      createConfiguration: createHybridAccumulationConfiguration,
    },
  ];

  describe.each(accumulationCases)(
    "$name",
    ({ createConfiguration }) => {
      it.each([-1, -maximum])(
        "rejects negative absolute value %s",
        (value) => {
          const revision =
            createMeasurementRevision({
              configuration: createConfiguration(),
            });

          const reference = createMeasurementReference();
          const operation = createSetValueOperation({
            value,
          });
          const context = createCompatibilityContext();

          const expected = {
            compatible: false,
            issues: [
              {
                code: "negative_accumulation_value",
                measurementRevision: 1,
                measurementRevisionId: revision.id,
              },
            ],
          };

          expect(
            validateGoalProgressOperationAgainstMeasurementRevision(
              reference,
              operation,
              revision,
              context,
            ),
          ).toEqual(expected);

          expect(
            validateGoalProgressOperationMeasurementCompatibility(
              reference,
              operation,
              [revision],
              context,
            ),
          ).toEqual(expected);
        },
      );

      it.each([0, 1, maximum])(
        "accepts nonnegative absolute value %s",
        (value) => {
          expect(
            validateGoalProgressOperationMeasurementCompatibility(
              createMeasurementReference(),
              createSetValueOperation({ value }),
              [
                createMeasurementRevision({
                  configuration: createConfiguration(),
                }),
              ],
              createCompatibilityContext(),
            ),
          ).toEqual({
            compatible: true,
            issues: [],
          });
        },
      );

      it("accepts contribution operations without calculating resulting totals", () => {
        const revision =
          createMeasurementRevision({
            configuration: createConfiguration(),
          });

        const operations = [
          createAddContributionOperation({
            amount: maximum,
          }),
          createSubtractContributionOperation({
            amount: maximum,
          }),
        ];

        for (const operation of operations) {
          expect(
            validateGoalProgressOperationMeasurementCompatibility(
              createMeasurementReference(),
              operation,
              [revision],
              createCompatibilityContext(),
            ),
          ).toEqual({
            compatible: true,
            issues: [],
          });
        }
      });
    },
  );

  const directionalCases = [
    {
      name: "increase",
      createConfiguration: createIncreaseConfiguration,
    },
    {
      name: "decrease",
      createConfiguration: createDecreaseConfiguration,
    },
    {
      name: "hybrid increase",
      createConfiguration: createHybridIncreaseConfiguration,
    },
    {
      name: "hybrid decrease",
      createConfiguration: createHybridDecreaseConfiguration,
    },
  ];

  describe.each(directionalCases)(
    "$name",
    ({ createConfiguration }) => {
      it.each([-maximum, -1, 0, 1, maximum])(
        "accepts directional absolute value %s",
        (value) => {
          expect(
            validateGoalProgressOperationMeasurementCompatibility(
              createMeasurementReference(),
              createSetValueOperation({ value }),
              [
                createMeasurementRevision({
                  configuration: createConfiguration(),
                }),
              ],
              createCompatibilityContext(),
            ),
          ).toEqual({
            compatible: true,
            issues: [],
          });
        },
      );
    },
  );
});