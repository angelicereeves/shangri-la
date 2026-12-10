import { describe, expect, it } from "vitest";

import {
  createCompatibilityContext,
  createMeasurementRevision,
  createIncreaseConfiguration,
  createAccumulationConfiguration,
  createPercentageConfiguration,
  createSetValueOperation,
  createSetPercentageOperation,
  createEffectiveProgressRecord,
  createVoidedProgressRecord,
  createOriginalProgressRevision,
  createCorrectionProgressRevision,
  createVoidProgressRevision,
  createRestoreProgressRevision,
  createAllProgressRevisionVariants,
  createProgressHistoryFixture,
  createHybridIncreaseConfiguration,
createHybridAccumulationConfiguration,
createHybridPercentageConfiguration,
createAddContributionOperation,
createSubtractContributionOperation,
createMeasurementReference,
} from "../testing/measurementCompatibilityFixtures";

import {
  validateGoalProgressRecordAgainstMeasurementRevision,
  validateGoalProgressRecordMeasurementCompatibility,
  validateGoalProgressRevisionAgainstMeasurementRevision,
  validateGoalProgressRevisionMeasurementCompatibility,
  validateGoalProgressRevisionCollectionMeasurementCompatibility,
  validateGoalProgressOperationAgainstMeasurementRevision,
validateGoalProgressOperationMeasurementCompatibility,
} from "./goalProgressMeasurementCompatibility";

import type {
  GoalProgressRecord,
  GoalProgressRecordRevision,
} from "@/types/goalProgress";

const context = createCompatibilityContext();

const compatibleResult = {
  compatible: true,
  issues: [],
};

const recordFactories = [
  {
    name: "effective",
    create: createEffectiveProgressRecord,
  },
  {
    name: "voided",
    create: createVoidedProgressRecord,
  },
];

const revisionFactories = [
  {
    name: "original",
    create: createOriginalProgressRevision,
  },
  {
    name: "correction",
    create: createCorrectionProgressRevision,
  },
  {
    name: "void",
    create: createVoidProgressRevision,
  },
  {
    name: "restore",
    create: createRestoreProgressRevision,
  },
];

/* =========================================================
   2E.3A.7 — Persisted progress record compatibility
   ========================================================= */

describe.each(recordFactories)(
  "$name progress record compatibility",
  ({ create }) => {
    it("accepts a compatible record through both validation paths", () => {
      const record = create();
      const measurement = createMeasurementRevision();

      expect(
        validateGoalProgressRecordAgainstMeasurementRevision(
          record,
          measurement,
          context,
        ),
      ).toEqual(compatibleResult);

      expect(
        validateGoalProgressRecordMeasurementCompatibility(
          record,
          [measurement],
          context,
        ),
      ).toEqual(compatibleResult);
    });

    it("includes the record identity in incompatible operation diagnostics", () => {
      const record = create({
        id: "incompatible-record",
        operation: createSetPercentageOperation(),
      });

      const measurement = createMeasurementRevision();

      const expected = {
        compatible: false,
        issues: [
          {
            code: "incompatible_progress_operation",
            measurementRevision: 1,
            measurementRevisionId: measurement.id,
            recordId: record.id,
          },
        ],
      };

      expect(
        validateGoalProgressRecordAgainstMeasurementRevision(
          record,
          measurement,
          context,
        ),
      ).toEqual(expected);

      expect(
        validateGoalProgressRecordMeasurementCompatibility(
          record,
          [measurement],
          context,
        ),
      ).toEqual(expected);
    });

    it("rejects negative accumulation values", () => {
      const record = create({
        operation: createSetValueOperation({
          value: -1,
        }),
      });

      const measurement = createMeasurementRevision({
        configuration: createAccumulationConfiguration(),
      });

      const expected = {
        compatible: false,
        issues: [
          {
            code: "negative_accumulation_value",
            measurementRevision: 1,
            measurementRevisionId: measurement.id,
            recordId: record.id,
          },
        ],
      };

      expect(
        validateGoalProgressRecordAgainstMeasurementRevision(
          record,
          measurement,
          context,
        ),
      ).toEqual(expected);

      expect(
        validateGoalProgressRecordMeasurementCompatibility(
          record,
          [measurement],
          context,
        ),
      ).toEqual(expected);
    });

    it("uses the record's historical measurement reference", () => {
      const record = create({
        measurementRevision: 2,
        operation: createSetPercentageOperation(),
      });

      const measurements = [
        createMeasurementRevision({
          revision: 1,
        }),
        createMeasurementRevision({
          revision: 2,
          configuration: createPercentageConfiguration(),
        }),
        createMeasurementRevision({
          revision: 3,
        }),
      ];

      expect(
        validateGoalProgressRecordMeasurementCompatibility(
          record,
          measurements,
          context,
        ),
      ).toEqual(compatibleResult);
    });

    it("rejects missing historical measurements", () => {
      const record = create({
        measurementRevision: 7,
      });

      expect(
        validateGoalProgressRecordMeasurementCompatibility(
          record,
          [createMeasurementRevision()],
          context,
        ),
      ).toEqual({
        compatible: false,
        issues: [
          {
            code: "missing_measurement_revision",
            measurementRevision: 7,
            recordId: record.id,
          },
        ],
      });
    });

    it("rejects ambiguous historical measurements", () => {
      const record = create();

      expect(
        validateGoalProgressRecordMeasurementCompatibility(
          record,
          [
            createMeasurementRevision({
              id: "measurement-a",
            }),
            createMeasurementRevision({
              id: "measurement-b",
            }),
          ],
          context,
        ),
      ).toEqual({
        compatible: false,
        issues: [
          {
            code: "ambiguous_measurement_revision",
            measurementRevision: 1,
            recordId: record.id,
          },
        ],
      });
    });
  },
);

describe("persisted record identity isolation", () => {
  const identityCases: {
    overrides: Partial<GoalProgressRecord>;
    expectedCodes: string[];
  }[] = [
    {
      overrides: {
        userId: "another-user",
      },
      expectedCodes: [
        "progress_ownership_mismatch",
      ],
    },
    {
      overrides: {
        goalId: "another-goal",
      },
      expectedCodes: [
        "progress_goal_mismatch",
      ],
    },
    {
      overrides: {
        userId: "another-user",
        goalId: "another-goal",
      },
      expectedCodes: [
        "progress_ownership_mismatch",
        "progress_goal_mismatch",
      ],
    },
  ];

  it.each(identityCases)(
    "rejects record identity violations: $expectedCodes",
    ({ overrides, expectedCodes }) => {
      const record = createEffectiveProgressRecord(
        overrides,
      );

      const measurement = createMeasurementRevision();

      const results = [
        validateGoalProgressRecordAgainstMeasurementRevision(
          record,
          measurement,
          context,
        ),
        validateGoalProgressRecordMeasurementCompatibility(
          record,
          [measurement],
          context,
        ),
      ];

      for (const result of results) {
        expect(result.compatible).toBe(false);

        expect(
          result.issues.map((issue) => issue.code),
        ).toEqual(expectedCodes);

        for (const issue of result.issues) {
          expect(issue.recordId).toBe(record.id);
        }
      }
    },
  );

  it("enriches direct measurement identity failures", () => {
    const record = createEffectiveProgressRecord();

    const measurement = createMeasurementRevision({
      userId: "another-user",
      goalId: "another-goal",
      revision: 2,
    });

    const result =
      validateGoalProgressRecordAgainstMeasurementRevision(
        record,
        measurement,
        context,
      );

    expect(result.compatible).toBe(false);

    expect(
      result.issues.map((issue) => issue.code),
    ).toEqual([
      "measurement_revision_ownership_mismatch",
      "measurement_revision_goal_mismatch",
      "measurement_revision_number_mismatch",
    ]);

    for (const issue of result.issues) {
      expect(issue.recordId).toBe(record.id);

      expect(issue.measurementRevisionId).toBe(
        measurement.id,
      );

      expect(issue.measurementRevision).toBe(1);
    }
  });

  it("accepts a record under a nondefault trusted context", () => {
    const identity = {
      userId: "custom-user",
      goalId: "custom-goal",
    };

    const record = createEffectiveProgressRecord({
      ...identity,
      measurementRevision: 8,
    });

    const measurement = createMeasurementRevision({
      ...identity,
      revision: 8,
    });

    expect(
      validateGoalProgressRecordMeasurementCompatibility(
        record,
        [measurement],
        createCompatibilityContext(identity),
      ),
    ).toEqual(compatibleResult);
  });
});

/* =========================================================
   2E.3A.8 — Historical progress revision compatibility
   ========================================================= */

describe.each(revisionFactories)(
  "$name historical progress revision compatibility",
  ({ create }) => {
    it("accepts compatible operations through both validation paths", () => {
      const revision = create();
      const measurement = createMeasurementRevision();

      expect(
        validateGoalProgressRevisionAgainstMeasurementRevision(
          revision,
          measurement,
          context,
        ),
      ).toEqual(compatibleResult);

      expect(
        validateGoalProgressRevisionMeasurementCompatibility(
          revision,
          [measurement],
          context,
        ),
      ).toEqual(compatibleResult);
    });

    it("includes complete historical identity in operation diagnostics", () => {
      const revision = create({
        recordId: "historical-record",
        operation: createSetPercentageOperation(),
      });

      const measurement = createMeasurementRevision();

      const expected = {
        compatible: false,
        issues: [
          {
            code: "incompatible_progress_operation",
            measurementRevision: 1,
            measurementRevisionId: measurement.id,
            recordId: revision.recordId,
            progressRevisionId: revision.id,
            progressRevision: revision.revision,
          },
        ],
      };

      expect(
        validateGoalProgressRevisionAgainstMeasurementRevision(
          revision,
          measurement,
          context,
        ),
      ).toEqual(expected);

      expect(
        validateGoalProgressRevisionMeasurementCompatibility(
          revision,
          [measurement],
          context,
        ),
      ).toEqual(expected);
    });

    it("rejects missing historical measurement references", () => {
      const revision = create({
        measurementRevision: 12,
      });

      expect(
        validateGoalProgressRevisionMeasurementCompatibility(
          revision,
          [createMeasurementRevision()],
          context,
        ),
      ).toEqual({
        compatible: false,
        issues: [
          {
            code: "missing_measurement_revision",
            measurementRevision: 12,
            recordId: revision.recordId,
            progressRevisionId: revision.id,
            progressRevision: revision.revision,
          },
        ],
      });
    });

    it("rejects ambiguous historical measurement references", () => {
      const revision = create();

      expect(
        validateGoalProgressRevisionMeasurementCompatibility(
          revision,
          [
            createMeasurementRevision({
              id: "measurement-a",
            }),
            createMeasurementRevision({
              id: "measurement-b",
            }),
          ],
          context,
        ),
      ).toEqual({
        compatible: false,
        issues: [
          {
            code: "ambiguous_measurement_revision",
            measurementRevision: 1,
            recordId: revision.recordId,
            progressRevisionId: revision.id,
            progressRevision: revision.revision,
          },
        ],
      });
    });

    it("uses the exact referenced measurement revision", () => {
      const revision = create({
        measurementRevision: 2,
        operation: createSetPercentageOperation(),
      });

      const measurements = [
        createMeasurementRevision({
          revision: 1,
        }),
        createMeasurementRevision({
          revision: 2,
          configuration: createPercentageConfiguration(),
        }),
        createMeasurementRevision({
          revision: 3,
        }),
      ];

      expect(
        validateGoalProgressRevisionMeasurementCompatibility(
          revision,
          measurements,
          context,
        ),
      ).toEqual(compatibleResult);
    });

    it("rejects negative accumulation values regardless of lifecycle type", () => {
      const revision = create({
        operation: createSetValueOperation({
          value: -1,
        }),
      });

      const measurement = createMeasurementRevision({
        configuration: createAccumulationConfiguration(),
      });

      expect(
        validateGoalProgressRevisionMeasurementCompatibility(
          revision,
          [measurement],
          context,
        ),
      ).toEqual({
        compatible: false,
        issues: [
          {
            code: "negative_accumulation_value",
            measurementRevision: 1,
            measurementRevisionId: measurement.id,
            recordId: revision.recordId,
            progressRevisionId: revision.id,
            progressRevision: revision.revision,
          },
        ],
      });
    });
  },
);

describe("historical progress revision identity isolation", () => {
  const identityCases: {
    overrides: Partial<GoalProgressRecordRevision>;
    expectedCodes: string[];
  }[] = [
    {
      overrides: {
        userId: "another-user",
      },
      expectedCodes: [
        "progress_ownership_mismatch",
      ],
    },
    {
      overrides: {
        goalId: "another-goal",
      },
      expectedCodes: [
        "progress_goal_mismatch",
      ],
    },
    {
      overrides: {
        userId: "another-user",
        goalId: "another-goal",
      },
      expectedCodes: [
        "progress_ownership_mismatch",
        "progress_goal_mismatch",
      ],
    },
  ];

  it.each(identityCases)(
    "rejects historical identity violations: $expectedCodes",
    ({ overrides, expectedCodes }) => {
      const revision =
        createCorrectionProgressRevision(overrides);

      const measurement = createMeasurementRevision();

      const results = [
        validateGoalProgressRevisionAgainstMeasurementRevision(
          revision,
          measurement,
          context,
        ),
        validateGoalProgressRevisionMeasurementCompatibility(
          revision,
          [measurement],
          context,
        ),
      ];

      for (const result of results) {
        expect(result.compatible).toBe(false);

        expect(
          result.issues.map((issue) => issue.code),
        ).toEqual(expectedCodes);

        for (const issue of result.issues) {
          expect(issue.recordId).toBe(
            revision.recordId,
          );

          expect(issue.progressRevisionId).toBe(
            revision.id,
          );

          expect(issue.progressRevision).toBe(
            revision.revision,
          );
        }
      }
    },
  );

  it("enriches every direct measurement identity failure", () => {
    const revision = createRestoreProgressRevision();

    const measurement = createMeasurementRevision({
      userId: "another-user",
      goalId: "another-goal",
      revision: 2,
    });

    const result =
      validateGoalProgressRevisionAgainstMeasurementRevision(
        revision,
        measurement,
        context,
      );

    expect(result.compatible).toBe(false);

    expect(
      result.issues.map((issue) => issue.code),
    ).toEqual([
      "measurement_revision_ownership_mismatch",
      "measurement_revision_goal_mismatch",
      "measurement_revision_number_mismatch",
    ]);

    for (const issue of result.issues) {
      expect(issue.recordId).toBe(revision.recordId);

      expect(issue.progressRevisionId).toBe(
        revision.id,
      );

      expect(issue.progressRevision).toBe(
        revision.revision,
      );

      expect(issue.measurementRevisionId).toBe(
        measurement.id,
      );
    }
  });
});

/* =========================================================
   2E.3A.9 — Historical revision collection compatibility
   ========================================================= */

describe("historical revision collection compatibility", () => {
  it("accepts an empty progress revision collection", () => {
    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        [],
        [],
        context,
      ),
    ).toEqual(compatibleResult);
  });

  it("accepts all four compatible lifecycle variants", () => {
    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        createAllProgressRevisionVariants(),
        [createMeasurementRevision()],
        context,
      ),
    ).toEqual(compatibleResult);
  });

  it("accepts a complete compatible progress history", () => {
    const { revisions } = createProgressHistoryFixture([
      {
        type: "correction",
        operation: createSetValueOperation({
          value: 75,
        }),
      },
      { type: "void" },
      { type: "restore" },
    ]);

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        [createMeasurementRevision()],
        context,
      ),
    ).toEqual(compatibleResult);
  });

  it("resolves different historical configurations across records", () => {
    const revisions = [
      createOriginalProgressRevision({
        recordId: "numerical-record",
        measurementRevision: 1,
        operation: createSetValueOperation(),
      }),
      createOriginalProgressRevision({
        recordId: "percentage-record",
        measurementRevision: 2,
        operation: createSetPercentageOperation(),
      }),
    ];

    const measurements = [
      createMeasurementRevision({
        revision: 2,
        configuration: createPercentageConfiguration(),
      }),
      createMeasurementRevision({
        revision: 1,
        configuration: createIncreaseConfiguration(),
      }),
    ];

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        measurements,
        context,
      ),
    ).toEqual(compatibleResult);
  });

  it("reports missing measurement references for every affected revision", () => {
    const revisions =
      createAllProgressRevisionVariants({
        measurementRevision: 5,
      });

    const result =
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        [],
        context,
      );

    expect(result).toEqual({
      compatible: false,
      issues: revisions.map((revision) => ({
        code: "missing_measurement_revision",
        measurementRevision: 5,
        recordId: revision.recordId,
        progressRevisionId: revision.id,
        progressRevision: revision.revision,
      })),
    });
  });

  it("reports ambiguity for every affected historical revision", () => {
    const revisions =
      createAllProgressRevisionVariants();

    const measurements = [
      createMeasurementRevision({
        id: "measurement-a",
      }),
      createMeasurementRevision({
        id: "measurement-b",
      }),
    ];

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        measurements,
        context,
      ),
    ).toEqual({
      compatible: false,
      issues: revisions.map((revision) => ({
        code: "ambiguous_measurement_revision",
        measurementRevision: 1,
        recordId: revision.recordId,
        progressRevisionId: revision.id,
        progressRevision: revision.revision,
      })),
    });
  });

  it("ignores unrelated measurement documents when resolving candidates", () => {
    const measurements = [
      createMeasurementRevision({
        userId: "another-user",
      }),
      createMeasurementRevision({
        goalId: "another-goal",
      }),
      createMeasurementRevision(),
    ];

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        createAllProgressRevisionVariants(),
        measurements,
        context,
      ),
    ).toEqual(compatibleResult);
  });

  it("does not allow unrelated documents to satisfy missing references", () => {
    const revision = createOriginalProgressRevision();

    const result =
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        [revision],
        [
          createMeasurementRevision({
            userId: "another-user",
          }),
          createMeasurementRevision({
            goalId: "another-goal",
          }),
        ],
        context,
      );

    expect(result).toEqual({
      compatible: false,
      issues: [
        {
          code: "missing_measurement_revision",
          measurementRevision: 1,
          recordId: revision.recordId,
          progressRevisionId: revision.id,
          progressRevision: revision.revision,
        },
      ],
    });
  });

  it("rejects invalid progress ownership even when a compatible measurement exists", () => {
    const revision = createOriginalProgressRevision({
      userId: "another-user",
    });

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        [revision],
        [createMeasurementRevision()],
        context,
      ),
    ).toEqual({
      compatible: false,
      issues: [
        {
          code: "progress_ownership_mismatch",
          measurementRevision: 1,
          recordId: revision.recordId,
          progressRevisionId: revision.id,
          progressRevision: revision.revision,
        },
      ],
    });
  });
});

describe("collection compatibility failure aggregation", () => {
  it("collects different failure categories without stopping at the first error", () => {
    const revisions = [
      createOriginalProgressRevision({
        recordId: "valid-record",
      }),
      createOriginalProgressRevision({
        recordId: "incompatible-record",
        operation: createSetPercentageOperation(),
      }),
      createOriginalProgressRevision({
        recordId: "missing-record",
        measurementRevision: 7,
      }),
      createOriginalProgressRevision({
        recordId: "ambiguous-record",
        measurementRevision: 2,
      }),
      createOriginalProgressRevision({
        recordId: "unauthorized-record",
        userId: "another-user",
        goalId: "another-goal",
      }),
    ];

    const measurements = [
      createMeasurementRevision(),
      createMeasurementRevision({
        revision: 2,
        id: "measurement-a",
      }),
      createMeasurementRevision({
        revision: 2,
        id: "measurement-b",
      }),
    ];

    const result =
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        measurements,
        context,
      );

    expect(result.compatible).toBe(false);

    expect(
      result.issues.map((issue) => ({
        code: issue.code,
        recordId: issue.recordId,
      })),
    ).toEqual([
      {
        code: "incompatible_progress_operation",
        recordId: "incompatible-record",
      },
      {
        code: "missing_measurement_revision",
        recordId: "missing-record",
      },
      {
        code: "ambiguous_measurement_revision",
        recordId: "ambiguous-record",
      },
      {
        code: "progress_ownership_mismatch",
        recordId: "unauthorized-record",
      },
      {
        code: "progress_goal_mismatch",
        recordId: "unauthorized-record",
      },
    ]);
  });

  it("matches independently evaluated revision diagnostics", () => {
    const revisions = [
      createOriginalProgressRevision({
        recordId: "record-a",
      }),
      createCorrectionProgressRevision({
        recordId: "record-b",
        operation: createSetPercentageOperation(),
      }),
      createVoidProgressRevision({
        recordId: "record-c",
        measurementRevision: 7,
      }),
      createRestoreProgressRevision({
        recordId: "record-d",
        goalId: "another-goal",
      }),
    ];

    const measurements = [
      createMeasurementRevision(),
    ];

    const expectedIssues = revisions.flatMap(
      (revision) =>
        validateGoalProgressRevisionMeasurementCompatibility(
          revision,
          measurements,
          context,
        ).issues,
    );

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        measurements,
        context,
      ),
    ).toEqual({
      compatible: false,
      issues: expectedIssues,
    });
  });

  it("preserves supplied progress revision order in diagnostics", () => {
    const revisions = [
      createOriginalProgressRevision({
        recordId: "record-a",
        measurementRevision: 10,
      }),
      createOriginalProgressRevision({
        recordId: "record-b",
        measurementRevision: 20,
      }),
      createOriginalProgressRevision({
        recordId: "record-c",
        measurementRevision: 30,
      }),
    ];

    const result =
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        [...revisions].reverse(),
        [],
        context,
      );

    expect(
      result.issues.map((issue) => issue.recordId),
    ).toEqual([
      "record-c",
      "record-b",
      "record-a",
    ]);
  });

  it("does not change results when measurement documents are reordered", () => {
    const revisions = [
      createOriginalProgressRevision(),
      createOriginalProgressRevision({
        recordId: "missing-record",
        measurementRevision: 3,
      }),
      createOriginalProgressRevision({
        recordId: "ambiguous-record",
        measurementRevision: 2,
      }),
    ];

    const measurements = [
      createMeasurementRevision(),
      createMeasurementRevision({
        revision: 2,
        id: "measurement-a",
      }),
      createMeasurementRevision({
        revision: 2,
        id: "measurement-b",
      }),
    ];

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        measurements,
        context,
      ),
    ).toEqual(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        [...measurements].reverse(),
        context,
      ),
    );
  });

  it("retains failures in older revisions even when the latest revision is compatible", () => {
    const { revisions } = createProgressHistoryFixture(
      [
        {
          type: "correction",
          operation: createSetValueOperation(),
        },
      ],
      {
        operation: createSetPercentageOperation(),
      },
    );

    const measurement = createMeasurementRevision();

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        [measurement],
        context,
      ),
    ).toEqual({
      compatible: false,
      issues: [
        {
          code: "incompatible_progress_operation",
          measurementRevision: 1,
          measurementRevisionId: measurement.id,
          recordId: revisions[0].recordId,
          progressRevisionId: revisions[0].id,
          progressRevision: revisions[0].revision,
        },
      ],
    });
  });
});

/* =========================================================
   2E.3A.10 — Hybrid weighting independence
   ========================================================= */

describe("hybrid measurement weighting independence", () => {
  const weightingModes = [
    "equal",
    "custom",
  ] as const;

  const weightCases = [
    {
      milestoneWeight: 1,
      secondaryWeight: 9999,
    },
    {
      milestoneWeight: 2500,
      secondaryWeight: 7500,
    },
    {
      milestoneWeight: 5000,
      secondaryWeight: 5000,
    },
    {
      milestoneWeight: 7500,
      secondaryWeight: 2500,
    },
    {
      milestoneWeight: 9999,
      secondaryWeight: 1,
    },
  ];

  describe.each(weightingModes)(
    "%s milestone weighting",
    (weightingMode) => {
      it.each(weightCases)(
        "preserves numerical compatibility with weights $milestoneWeight/$secondaryWeight",
        (weights) => {
          const measurement =
            createMeasurementRevision({
              configuration:
                createHybridIncreaseConfiguration({
                  ...weights,
                  milestoneComponent: {
                    weightingMode,
                  },
                }),
            });

          const reference =
            createMeasurementReference();

          expect(
            validateGoalProgressOperationAgainstMeasurementRevision(
              reference,
              createSetValueOperation(),
              measurement,
              context,
            ),
          ).toEqual(compatibleResult);

          expect(
            validateGoalProgressOperationAgainstMeasurementRevision(
              reference,
              createSetPercentageOperation(),
              measurement,
              context,
            ),
          ).toEqual({
            compatible: false,
            issues: [
              {
                code: "incompatible_progress_operation",
                measurementRevision: 1,
                measurementRevisionId: measurement.id,
              },
            ],
          });
        },
      );

      it.each(weightCases)(
        "preserves percentage compatibility with weights $milestoneWeight/$secondaryWeight",
        (weights) => {
          const measurement =
            createMeasurementRevision({
              configuration:
                createHybridPercentageConfiguration({
                  ...weights,
                  milestoneComponent: {
                    weightingMode,
                  },
                }),
            });

          expect(
            validateGoalProgressOperationMeasurementCompatibility(
              createMeasurementReference(),
              createSetPercentageOperation(),
              [measurement],
              context,
            ),
          ).toEqual(compatibleResult);

          expect(
            validateGoalProgressOperationMeasurementCompatibility(
              createMeasurementReference(),
              createSetValueOperation(),
              [measurement],
              context,
            ).compatible,
          ).toBe(false);
        },
      );

      it("preserves accumulation operation compatibility", () => {
        const measurement =
          createMeasurementRevision({
            configuration:
              createHybridAccumulationConfiguration({
                milestoneComponent: {
                  weightingMode,
                },
              }),
          });

        const operations = [
          createSetValueOperation({ value: 0 }),
          createAddContributionOperation(),
          createSubtractContributionOperation(),
        ];

        for (const operation of operations) {
          expect(
            validateGoalProgressOperationMeasurementCompatibility(
              createMeasurementReference(),
              operation,
              [measurement],
              context,
            ),
          ).toEqual(compatibleResult);
        }
      });
    },
  );
});

/* =========================================================
   2E.3A.11 — Historical configuration isolation
   ========================================================= */

describe("historical measurement configuration isolation", () => {
  it("preserves historical accumulation restrictions after changing to directional measurement", () => {
    const historical =
      createMeasurementRevision({
        revision: 1,
        configuration:
          createAccumulationConfiguration(),
      });

    const current =
      createMeasurementRevision({
        revision: 2,
        configuration:
          createIncreaseConfiguration(),
      });

    const operation =
      createSetValueOperation({
        value: -50,
      });

    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        createMeasurementReference({
          measurementRevision: 1,
        }),
        operation,
        [current, historical],
        context,
      ),
    ).toEqual({
      compatible: false,
      issues: [
        {
          code: "negative_accumulation_value",
          measurementRevision: 1,
          measurementRevisionId: historical.id,
        },
      ],
    });

    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        createMeasurementReference({
          measurementRevision: 2,
        }),
        operation,
        [current, historical],
        context,
      ),
    ).toEqual(compatibleResult);
  });

  it("preserves directional compatibility after changing to accumulation", () => {
    const measurements = [
      createMeasurementRevision({
        revision: 1,
        configuration:
          createIncreaseConfiguration(),
      }),
      createMeasurementRevision({
        revision: 2,
        configuration:
          createAccumulationConfiguration(),
      }),
    ];

    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        createMeasurementReference({
          measurementRevision: 1,
        }),
        createSetValueOperation({
          value: -50,
        }),
        measurements,
        context,
      ),
    ).toEqual(compatibleResult);
  });

  it("preserves historical hybrid secondary measurement behavior", () => {
    const historical =
      createMeasurementRevision({
        revision: 1,
        configuration:
          createHybridPercentageConfiguration(),
      });

    const current =
      createMeasurementRevision({
        revision: 2,
        configuration:
          createHybridIncreaseConfiguration(),
      });

    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        createMeasurementReference(),
        createSetPercentageOperation(),
        [current, historical],
        context,
      ),
    ).toEqual(compatibleResult);

    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        createMeasurementReference(),
        createSetValueOperation(),
        [current, historical],
        context,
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

  it("does not convert historical operation values when units and precision change", () => {
    const historical =
      createMeasurementRevision({
        revision: 1,
        configuration:
          createIncreaseConfiguration({
            unit: "kg",
            decimalPlaces: 2,
            baseline: 0,
            target: 10000,
          }),
      });

    const current =
      createMeasurementRevision({
        revision: 2,
        configuration:
          createIncreaseConfiguration({
            unit: "g",
            decimalPlaces: 0,
            baseline: 0,
            target: 100000,
          }),
      });

    const operation =
      createSetValueOperation({
        value: 1250,
      });

    const original =
      structuredClone(operation);

    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        createMeasurementReference(),
        operation,
        [current, historical],
        context,
      ),
    ).toEqual(compatibleResult);

    expect(operation).toEqual(original);

    expect(operation.value).toBe(1250);
  });

  it("does not cache a previous resolution across independent calls", () => {
    const reference =
      createMeasurementReference();

    const operation =
      createSetValueOperation();

    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        reference,
        operation,
        [createMeasurementRevision()],
        context,
      ),
    ).toEqual(compatibleResult);

    expect(
      validateGoalProgressOperationMeasurementCompatibility(
        reference,
        operation,
        [],
        context,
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
});

/* =========================================================
   2E.3A.12 — Diagnostic independence
   ========================================================= */

describe("measurement compatibility diagnostic independence", () => {
  it("returns independent successful results", () => {
    const record =
      createEffectiveProgressRecord();

    const measurements = [
      createMeasurementRevision(),
    ];

    const first =
      validateGoalProgressRecordMeasurementCompatibility(
        record,
        measurements,
        context,
      );

    const second =
      validateGoalProgressRecordMeasurementCompatibility(
        record,
        measurements,
        context,
      );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.issues).not.toBe(second.issues);
  });

  it("returns independent failure diagnostics", () => {
    const revision =
      createOriginalProgressRevision();

    const first =
      validateGoalProgressRevisionMeasurementCompatibility(
        revision,
        [],
        context,
      );

    const second =
      validateGoalProgressRevisionMeasurementCompatibility(
        revision,
        [],
        context,
      );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.issues).not.toBe(second.issues);

    expect(first.issues[0]).not.toBe(
      second.issues[0],
    );
  });

  it("isolates diagnostic mutations between calls", () => {
    const revision =
      createOriginalProgressRevision();

    const first =
      validateGoalProgressRevisionMeasurementCompatibility(
        revision,
        [],
        context,
      );

    if (first.compatible) {
      throw new Error(
        "Expected compatibility failure.",
      );
    }

    first.issues[0].recordId =
      "modified-record";

    const second =
      validateGoalProgressRevisionMeasurementCompatibility(
        revision,
        [],
        context,
      );

    expect(second.issues[0]?.recordId).toBe(
      revision.recordId,
    );
  });

  it("does not reuse diagnostics between distinct historical revisions", () => {
    const revisions = [
      createOriginalProgressRevision({
        recordId: "record-a",
      }),
      createOriginalProgressRevision({
        recordId: "record-b",
      }),
    ];

    const result =
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        [],
        context,
      );

    expect(result.issues).toHaveLength(2);

    expect(result.issues[0]).not.toBe(
      result.issues[1],
    );

    expect(result.issues[0]?.recordId).toBe(
      "record-a",
    );

    expect(result.issues[1]?.recordId).toBe(
      "record-b",
    );
  });
});

/* =========================================================
   2E.3A.13 — Deep input immutability
   ========================================================= */

function freezeCompatibilityInput<T>(
  value: T,
): T {
  if (
    value !== null &&
    typeof value === "object"
  ) {
    for (const child of Object.values(value)) {
      freezeCompatibilityInput(child);
    }

    Object.freeze(value);
  }

  return value;
}

describe("measurement compatibility input immutability", () => {
  it("accepts deeply frozen hybrid measurement revisions", () => {
    const measurement =
      freezeCompatibilityInput(
        createMeasurementRevision({
          configuration:
            createHybridAccumulationConfiguration({
              milestoneComponent: {
                weightingMode: "custom",
              },
            }),
        }),
      );

    const reference =
      freezeCompatibilityInput(
        createMeasurementReference(),
      );

    const operation =
      freezeCompatibilityInput(
        createAddContributionOperation(),
      );

    const trustedContext =
      freezeCompatibilityInput(
        createCompatibilityContext(),
      );

    const original =
      structuredClone(measurement);

    expect(
      validateGoalProgressOperationAgainstMeasurementRevision(
        reference,
        operation,
        measurement,
        trustedContext,
      ),
    ).toEqual(compatibleResult);

    expect(measurement).toEqual(original);
  });

  it.each(recordFactories)(
    "preserves deeply frozen $name records",
    ({ create }) => {
      const record =
        freezeCompatibilityInput(create());

      const measurements =
        freezeCompatibilityInput([
          createMeasurementRevision(),
        ]);

      const original =
        structuredClone(record);

      expect(
        validateGoalProgressRecordMeasurementCompatibility(
          record,
          measurements,
          context,
        ),
      ).toEqual(compatibleResult);

      expect(record).toEqual(original);
    },
  );

  it.each(revisionFactories)(
    "preserves deeply frozen $name revisions",
    ({ create }) => {
      const revision =
        freezeCompatibilityInput(create());

      const measurements =
        freezeCompatibilityInput([
          createMeasurementRevision(),
        ]);

      const original =
        structuredClone(revision);

      expect(
        validateGoalProgressRevisionMeasurementCompatibility(
          revision,
          measurements,
          context,
        ),
      ).toEqual(compatibleResult);

      expect(revision).toEqual(original);
    },
  );

  it("preserves complete frozen histories and measurement collections", () => {
    const fixture =
      freezeCompatibilityInput(
        createProgressHistoryFixture([
          { type: "correction" },
          { type: "void" },
          { type: "restore" },
        ]),
      );

    const measurements =
      freezeCompatibilityInput([
        createMeasurementRevision({
          revision: 3,
        }),
        createMeasurementRevision({
          revision: 1,
        }),
        createMeasurementRevision({
          revision: 2,
        }),
      ]);

    const originalFixture =
      structuredClone(fixture);

    const originalMeasurements =
      structuredClone(measurements);

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        fixture.revisions,
        measurements,
        context,
      ),
    ).toEqual(compatibleResult);

    expect(fixture).toEqual(originalFixture);

    expect(measurements).toEqual(
      originalMeasurements,
    );
  });

  it("preserves frozen inputs when compatibility validation fails", () => {
    const revisions =
      freezeCompatibilityInput([
        createOriginalProgressRevision({
          operation:
            createSetPercentageOperation(),
        }),
        createOriginalProgressRevision({
          recordId: "missing-record",
          measurementRevision: 99,
        }),
      ]);

    const measurements =
      freezeCompatibilityInput([
        createMeasurementRevision(),
      ]);

    const originalRevisions =
      structuredClone(revisions);

    const originalMeasurements =
      structuredClone(measurements);

    const result =
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        measurements,
        context,
      );

    expect(result.compatible).toBe(false);
    expect(result.issues).toHaveLength(2);

    expect(revisions).toEqual(
      originalRevisions,
    );

    expect(measurements).toEqual(
      originalMeasurements,
    );
  });
});

/* =========================================================
   2E.3A.14 — Collection and revision boundaries
   ========================================================= */

describe("measurement compatibility collection boundaries", () => {
  it.each([100, 1000, 5000])(
    "validates %s progress revisions referencing one measurement",
    (count) => {
      const revisions = Array.from(
        { length: count },
        (_, index) =>
          createOriginalProgressRevision({
            recordId: `record-${index + 1}`,
          }),
      );

      expect(
        validateGoalProgressRevisionCollectionMeasurementCompatibility(
          revisions,
          [createMeasurementRevision()],
          context,
        ),
      ).toEqual(compatibleResult);
    },
  );

  it("validates many independently referenced measurement revisions", () => {
    const count = 1000;

    const measurements = Array.from(
      { length: count },
      (_, index) =>
        createMeasurementRevision({
          revision: index + 1,
        }),
    );

    const revisions = Array.from(
      { length: count },
      (_, index) =>
        createOriginalProgressRevision({
          recordId: `record-${index + 1}`,
          measurementRevision: index + 1,
        }),
    );

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        [...measurements].reverse(),
        context,
      ),
    ).toEqual(compatibleResult);
  });

  it("detects isolated incompatibilities within a large collection", () => {
    const count = 2000;

    const revisions = Array.from(
      { length: count },
      (_, index) =>
        createOriginalProgressRevision({
          recordId: `record-${index + 1}`,
          operation:
            index === 999
              ? createSetPercentageOperation()
              : createSetValueOperation(),
        }),
    );

    const measurement =
      createMeasurementRevision();

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        [measurement],
        context,
      ),
    ).toEqual({
      compatible: false,
      issues: [
        {
          code: "incompatible_progress_operation",
          measurementRevision: 1,
          measurementRevisionId: measurement.id,
          recordId: revisions[999].recordId,
          progressRevisionId: revisions[999].id,
          progressRevision: 1,
        },
      ],
    });
  });

  it("retains all missing-reference diagnostics in a large collection", () => {
    const revisions = Array.from(
      { length: 1000 },
      (_, index) =>
        createOriginalProgressRevision({
          recordId: `record-${index + 1}`,
          measurementRevision: index + 1,
        }),
    );

    const result =
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        [],
        context,
      );

    expect(result.compatible).toBe(false);

    expect(result.issues).toHaveLength(1000);

    expect(
      result.issues.map(
        (issue) => issue.measurementRevision,
      ),
    ).toEqual(
      revisions.map(
        (revision) => revision.measurementRevision,
      ),
    );
  });

  it("supports sparse historical measurement revision numbers", () => {
    const revisionNumbers = [
      1,
      100,
      10000,
      1000000,
    ];

    const measurements =
      revisionNumbers.map((revision) =>
        createMeasurementRevision({
          revision,
        }),
      );

    const revisions =
      revisionNumbers.map(
        (measurementRevision) =>
          createOriginalProgressRevision({
            recordId:
              `record-${measurementRevision}`,
            measurementRevision,
          }),
      );

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        measurements,
        context,
      ),
    ).toEqual(compatibleResult);
  });

  it("distinguishes adjacent maximum safe integer references", () => {
    const maximum =
      Number.MAX_SAFE_INTEGER;

    const measurements = [
      createMeasurementRevision({
        revision: maximum - 1,
        configuration:
          createIncreaseConfiguration(),
      }),
      createMeasurementRevision({
        revision: maximum,
        configuration:
          createPercentageConfiguration(),
      }),
    ];

    const revisions = [
      createOriginalProgressRevision({
        recordId: "numerical-record",
        measurementRevision: maximum - 1,
        operation: createSetValueOperation(),
      }),
      createOriginalProgressRevision({
        recordId: "percentage-record",
        measurementRevision: maximum,
        operation:
          createSetPercentageOperation(),
      }),
    ];

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        measurements,
        context,
      ),
    ).toEqual(compatibleResult);
  });

  it("detects ambiguous references without affecting other revision numbers", () => {
    const measurements = [
      createMeasurementRevision({
        revision: 1,
      }),
      createMeasurementRevision({
        revision: 2,
        id: "measurement-a",
      }),
      createMeasurementRevision({
        revision: 2,
        id: "measurement-b",
      }),
      createMeasurementRevision({
        revision: 3,
      }),
    ];

    const revisions = [1, 2, 3].map(
      (measurementRevision) =>
        createOriginalProgressRevision({
          recordId:
            `record-${measurementRevision}`,
          measurementRevision,
        }),
    );

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        measurements,
        context,
      ),
    ).toEqual({
      compatible: false,
      issues: [
        {
          code: "ambiguous_measurement_revision",
          measurementRevision: 2,
          recordId: revisions[1].recordId,
          progressRevisionId: revisions[1].id,
          progressRevision: 1,
        },
      ],
    });
  });
});

/* =========================================================
   2E.4A.3 — Bounded measurement index regression
   ========================================================= */

describe("bounded measurement revision indexing", () => {
  it("preserves ambiguity detection across large duplicate groups", () => {
    const measurements = Array.from(
      { length: 5000 },
      (_, index) =>
        createMeasurementRevision({
          id: `measurement-${index + 1}`,
        }),
    );

    const revisions = Array.from(
      { length: 2000 },
      (_, index) =>
        createOriginalProgressRevision({
          recordId: `record-${index + 1}`,
        }),
    );

    const result =
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        measurements,
        context,
      );

    expect(result).toEqual({
      compatible: false,
      issues: revisions.map((revision) => ({
        code: "ambiguous_measurement_revision",
        measurementRevision: 1,
        recordId: revision.recordId,
        progressRevisionId: revision.id,
        progressRevision: revision.revision,
      })),
    });
  });

  it("treats repeated references to the same document as ambiguous", () => {
    const measurement =
      createMeasurementRevision();

    const measurements = Array.from(
      { length: 1000 },
      () => measurement,
    );

    const revision =
      createOriginalProgressRevision();

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        [revision],
        measurements,
        context,
      ),
    ).toEqual({
      compatible: false,
      issues: [
        {
          code: "ambiguous_measurement_revision",
          measurementRevision: 1,
          recordId: revision.recordId,
          progressRevisionId: revision.id,
          progressRevision: revision.revision,
        },
      ],
    });
  });

  it("excludes unrelated documents before establishing ambiguity", () => {
    const unrelatedMeasurements = Array.from(
      { length: 1000 },
      (_, index) =>
        createMeasurementRevision({
          id: `unrelated-${index + 1}`,
          userId:
            index % 2 === 0
              ? "another-user"
              : context.userId,
          goalId:
            index % 2 === 0
              ? context.goalId
              : "another-goal",
        }),
    );

    const measurement =
      createMeasurementRevision();

    const revisions = [
      createOriginalProgressRevision(),
    ];

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        [
          ...unrelatedMeasurements,
          measurement,
        ],
        context,
      ),
    ).toEqual(compatibleResult);
  });

  it("preserves independent validation behavior across mixed candidate groups", () => {
    const duplicateMeasurements = Array.from(
      { length: 100 },
      (_, index) =>
        createMeasurementRevision({
          revision: 2,
          id: `duplicate-${index + 1}`,
        }),
    );

    const measurements = [
      ...duplicateMeasurements,
      createMeasurementRevision({
        revision: 1,
      }),
      createMeasurementRevision({
        revision: 3,
        configuration:
          createPercentageConfiguration(),
      }),
    ];

    const revisions = [
      createOriginalProgressRevision({
        recordId: "compatible-record",
        measurementRevision: 1,
      }),
      createOriginalProgressRevision({
        recordId: "ambiguous-record",
        measurementRevision: 2,
      }),
      createOriginalProgressRevision({
        recordId: "incompatible-record",
        measurementRevision: 3,
      }),
      createOriginalProgressRevision({
        recordId: "missing-record",
        measurementRevision: 4,
      }),
      createOriginalProgressRevision({
        recordId: "invalid-identity-record",
        measurementRevision: 2,
        userId: "another-user",
        goalId: "another-goal",
      }),
    ];

    const expectedIssues = revisions.flatMap(
      (revision) =>
        validateGoalProgressRevisionMeasurementCompatibility(
          revision,
          measurements,
          context,
        ).issues,
    );

    expect(expectedIssues).toHaveLength(5);

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        measurements,
        context,
      ),
    ).toEqual({
      compatible: false,
      issues: expectedIssues,
    });

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        [...measurements].reverse(),
        context,
      ),
    ).toEqual({
      compatible: false,
      issues: expectedIssues,
    });
  });

  it("bounds repeated candidate inspection in corrupted histories", () => {
    let identityReads = 0;

    const measurementCount = 1000;
    const progressCount = 1000;

    const measurements = Array.from(
      { length: measurementCount },
      (_, index) => {
        const measurement =
          createMeasurementRevision({
            id: `measurement-${index + 1}`,
          });

        return {
          ...measurement,

          get userId() {
            identityReads += 1;
            return measurement.userId;
          },
        };
      },
    );

    const revisions = Array.from(
      { length: progressCount },
      (_, index) =>
        createOriginalProgressRevision({
          recordId: `record-${index + 1}`,
        }),
    );

    const result =
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        measurements,
        context,
      );

    expect(result.compatible).toBe(false);

    expect(result.issues).toHaveLength(
      progressCount,
    );

    expect(
      result.issues.every(
        (issue) =>
          issue.code ===
          "ambiguous_measurement_revision",
      ),
    ).toBe(true);

    expect(identityReads).toBeLessThanOrEqual(
      measurementCount + 2 * progressCount,
    );
  });
});