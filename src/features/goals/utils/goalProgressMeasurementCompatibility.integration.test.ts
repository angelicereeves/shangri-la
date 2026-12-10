import { describe, expect, it } from "vitest";

import {
  goalMeasurementRevisionSchema,
} from "@/lib/validation/goalMeasurementRevision";

import {
  goalProgressRecordSchema,
} from "@/lib/validation/goalProgressRecord";

import {
  goalProgressRecordRevisionSchema,
} from "@/lib/validation/goalProgressRevision";

import {
  goalProgressOperationSchema,
} from "@/lib/validation/goalProgressOperation";

import {
  createCompatibilityContext,
  createMeasurementReference,
  createMeasurementRevision,
  createAllMeasurementConfigurations,
  createAllProgressOperations,
  createEffectiveProgressRecord,
  createVoidedProgressRecord,
  createAllProgressRevisionVariants,
  createProgressHistoryFixture,
  createIncreaseConfiguration,
  createPercentageConfiguration,
  createSetValueOperation,
  createSetPercentageOperation,
} from "../testing/measurementCompatibilityFixtures";

import {
  validateGoalProgressOperationAgainstMeasurementRevision,
  validateGoalProgressOperationMeasurementCompatibility,
  validateGoalProgressRecordMeasurementCompatibility,
  validateGoalProgressRevisionMeasurementCompatibility,
  validateGoalProgressRevisionCollectionMeasurementCompatibility,
} from "./goalProgressMeasurementCompatibility";

const context = createCompatibilityContext();

const compatibleResult = {
  compatible: true,
  issues: [],
};

/* =========================================================
   A — Measurement revision schema integration
   ========================================================= */

describe("measurement revision schema integration", () => {
  const configurations =
    createAllMeasurementConfigurations();

  it.each(
    configurations.map((configuration, index) => ({
      configuration,
      index,
    })),
  )(
    "preserves compatibility after parsing configuration $index",
    ({ configuration }) => {
      const measurement =
        createMeasurementRevision({
          configuration,
        });

      const parsedMeasurement =
        goalMeasurementRevisionSchema.parse(
          structuredClone(measurement),
        );

      const reference =
        createMeasurementReference();

      for (const operation of createAllProgressOperations()) {
        const parsedOperation =
          goalProgressOperationSchema.parse(
            structuredClone(operation),
          );

        expect(
          validateGoalProgressOperationAgainstMeasurementRevision(
            reference,
            parsedOperation,
            parsedMeasurement,
            context,
          ),
        ).toEqual(
          validateGoalProgressOperationAgainstMeasurementRevision(
            reference,
            operation,
            measurement,
            context,
          ),
        );
      }
    },
  );
});

/* =========================================================
   B — Progress operation schema integration
   ========================================================= */

describe("progress operation schema integration", () => {
  it.each(createAllProgressOperations())(
    "preserves the $type operation after parsing",
    (operation) => {
      const parsedOperation =
        goalProgressOperationSchema.parse(
          structuredClone(operation),
        );

      expect(parsedOperation).toEqual(operation);

      const measurement =
        goalMeasurementRevisionSchema.parse(
          createMeasurementRevision(),
        );

      expect(
        validateGoalProgressOperationMeasurementCompatibility(
          createMeasurementReference(),
          parsedOperation,
          [measurement],
          context,
        ),
      ).toEqual(
        validateGoalProgressOperationMeasurementCompatibility(
          createMeasurementReference(),
          operation,
          [measurement],
          context,
        ),
      );
    },
  );
});

/* =========================================================
   C — Authoritative progress record integration
   ========================================================= */

describe("persisted progress record schema integration", () => {
  const records = [
    createEffectiveProgressRecord(),
    createVoidedProgressRecord(),
  ];

  it.each(records)(
    "accepts a parsed $status progress record",
    (record) => {
      const parsedRecord =
        goalProgressRecordSchema.parse(
          structuredClone(record),
        );

      const measurement =
        goalMeasurementRevisionSchema.parse(
          createMeasurementRevision(),
        );

      expect(
        validateGoalProgressRecordMeasurementCompatibility(
          parsedRecord,
          [measurement],
          context,
        ),
      ).toEqual(compatibleResult);
    },
  );

  it("distinguishes schema validity from measurement compatibility", () => {
    const record =
      goalProgressRecordSchema.parse(
        createEffectiveProgressRecord({
          operation: createSetPercentageOperation(),
        }),
      );

    const measurement =
      goalMeasurementRevisionSchema.parse(
        createMeasurementRevision({
          configuration: createIncreaseConfiguration(),
        }),
      );

    expect(
      validateGoalProgressRecordMeasurementCompatibility(
        record,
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
          recordId: record.id,
        },
      ],
    });
  });
});

/* =========================================================
   D — Historical progress revision integration
   ========================================================= */

describe("historical progress revision schema integration", () => {
  it.each(createAllProgressRevisionVariants())(
    "accepts a parsed $revisionType revision",
    (revision) => {
      const parsedRevision =
        goalProgressRecordRevisionSchema.parse(
          structuredClone(revision),
        );

      const measurement =
        goalMeasurementRevisionSchema.parse(
          createMeasurementRevision(),
        );

      expect(
        validateGoalProgressRevisionMeasurementCompatibility(
          parsedRevision,
          [measurement],
          context,
        ),
      ).toEqual(compatibleResult);
    },
  );

  it("rejects a schema-valid revision with an incompatible operation", () => {
    const revision =
      goalProgressRecordRevisionSchema.parse(
        createAllProgressRevisionVariants({
          operation: createSetPercentageOperation(),
        })[0],
      );

    const measurement =
      goalMeasurementRevisionSchema.parse(
        createMeasurementRevision(),
      );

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
          code: "incompatible_progress_operation",
          measurementRevision: 1,
          measurementRevisionId: measurement.id,
          recordId: revision.recordId,
          progressRevisionId: revision.id,
          progressRevision: revision.revision,
        },
      ],
    });
  });
});

/* =========================================================
   E — Complete historical collection integration
   ========================================================= */

describe("historical collection schema integration", () => {
  it("validates a fully parsed original-correction-void-restore history", () => {
    const fixture =
      createProgressHistoryFixture([
        {
          type: "correction",
          operation: createSetValueOperation({
            value: 75,
          }),
        },
        { type: "void" },
        { type: "restore" },
      ]);

    const record =
      goalProgressRecordSchema.parse(
        fixture.record,
      );

    const revisions =
      fixture.revisions.map((revision) =>
        goalProgressRecordRevisionSchema.parse(
          revision,
        ),
      );

    const measurements = [
      goalMeasurementRevisionSchema.parse(
        createMeasurementRevision(),
      ),
    ];

    expect(
      validateGoalProgressRecordMeasurementCompatibility(
        record,
        measurements,
        context,
      ),
    ).toEqual(compatibleResult);

    expect(
      validateGoalProgressRevisionCollectionMeasurementCompatibility(
        revisions,
        measurements,
        context,
      ),
    ).toEqual(compatibleResult);
  });

  it("preserves historical compatibility across parsed measurement configurations", () => {
    const measurements = [
      goalMeasurementRevisionSchema.parse(
        createMeasurementRevision({
          revision: 1,
          configuration:
            createIncreaseConfiguration(),
        }),
      ),
      goalMeasurementRevisionSchema.parse(
        createMeasurementRevision({
          revision: 2,
          configuration:
            createPercentageConfiguration(),
        }),
      ),
    ];

    const historicalRecord =
      goalProgressRecordSchema.parse(
        createEffectiveProgressRecord({
          measurementRevision: 1,
          operation: createSetValueOperation(),
        }),
      );

    const currentRecord =
      goalProgressRecordSchema.parse(
        createEffectiveProgressRecord({
          measurementRevision: 2,
          operation: createSetPercentageOperation(),
        }),
      );

    for (const record of [
      historicalRecord,
      currentRecord,
    ]) {
      expect(
        validateGoalProgressRecordMeasurementCompatibility(
          record,
          measurements,
          context,
        ),
      ).toEqual(compatibleResult);
    }
  });

  it("rejects missing references even when every supplied document is schema-valid", () => {
    const record =
      goalProgressRecordSchema.parse(
        createEffectiveProgressRecord({
          measurementRevision: 7,
        }),
      );

    const measurement =
      goalMeasurementRevisionSchema.parse(
        createMeasurementRevision(),
      );

    expect(
      validateGoalProgressRecordMeasurementCompatibility(
        record,
        [measurement],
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

  it("rejects ambiguous references even when both measurement documents are schema-valid", () => {
    const record =
      goalProgressRecordSchema.parse(
        createEffectiveProgressRecord(),
      );

    const measurements = [
      goalMeasurementRevisionSchema.parse(
        createMeasurementRevision({
          id: "measurement-a",
        }),
      ),
      goalMeasurementRevisionSchema.parse(
        createMeasurementRevision({
          id: "measurement-b",
        }),
      ),
    ];

    expect(
      validateGoalProgressRecordMeasurementCompatibility(
        record,
        measurements,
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
});

/* =========================================================
   F — Invalid runtime document boundaries
   ========================================================= */

describe("invalid runtime document boundaries", () => {
  it("rejects unsupported operation discriminators", () => {
    const result =
      goalProgressOperationSchema.safeParse({
        type: "unknown_operation",
        value: 50,
      });

    expect(result.success).toBe(false);
  });

  it("rejects malformed operation values", () => {
    const result =
      goalProgressOperationSchema.safeParse({
        type: "set_value",
        value: "50",
      });

    expect(result.success).toBe(false);
  });

  it("rejects invalid historical measurement references", () => {
    const result =
      goalProgressRecordSchema.safeParse({
        ...createEffectiveProgressRecord(),
        measurementRevision: 0,
      });

    expect(result.success).toBe(false);
  });

  it("rejects records without required ownership metadata", () => {
    const result =
      goalProgressRecordSchema.safeParse({
        ...createEffectiveProgressRecord(),
        userId: undefined,
      });

    expect(result.success).toBe(false);
  });

  it("rejects malformed measurement configurations", () => {
    const result =
      goalMeasurementRevisionSchema.safeParse({
        ...createMeasurementRevision(),
        configuration: {
          type: "unknown_measurement",
        },
      });

    expect(result.success).toBe(false);
  });

  it("rejects historical revisions with inconsistent lifecycle status", () => {
    const revision =
      createAllProgressRevisionVariants()[0];

    const result =
      goalProgressRecordRevisionSchema.safeParse({
        ...revision,
        revisionType: "original",
        status: "voided",
      });

    expect(result.success).toBe(false);
  });

  it("rejects malformed nested progress operations", () => {
    const result =
      goalProgressRecordSchema.safeParse({
        ...createEffectiveProgressRecord(),
        operation: {
          type: "set_percentage",
          percentage: 10001,
        },
      });

    expect(result.success).toBe(false);
  });
});