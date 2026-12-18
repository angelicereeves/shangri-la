import {
  describe,
  expect,
  it,
} from "vitest";

import { z } from "zod";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthHistoricalEventShape,
  growthRevisionMetadataShape,
  growthRevisionChainSchema,
} from "@/lib/validation/growth/history";

import {
  createGrowthHistoricalEventMetadata,
} from "./historicalMetadata";

import {
  createGrowthInitialRevisionMetadata,
  createGrowthSubsequentRevisionMetadata,
  createGrowthRevisionPointer,
} from "./revisionMetadata";

import {
  assertGrowthHistoricalEventMetadata,
  assertGrowthHistoricalRevisionMetadata,
  prepareGrowthHistoricalEventDocument,
  prepareGrowthHistoricalRevisionDocument,
} from "./historicalDocumentPreparation";

/* =========================================================
   Fixtures
========================================================= */

const occurredAt =
  "2026-12-10T10:00:00.000Z";

const recordedAt =
  "2026-12-11T12:00:00.000Z";

const laterTimestamp =
  "2026-12-11T13:00:00.000Z";

const eventInput = {
  documentId: "event-1",
  userId: "user-1",
  entityId: "skill-1",
  operationId: "operation-1",
  occurredAt,
  recordedAt,
  previousSequence: undefined,
};

const eventMetadata =
  createGrowthHistoricalEventMetadata(eventInput);

const event = {
  ...eventMetadata,
  eventType: "assessment-recorded",
  proficiency: 3,
  notes: "Initial assessment",
};

const eventSchema = z.strictObject({
  ...growthHistoricalEventShape,

  eventType: z.literal("assessment-recorded"),

  proficiency: z.number().int().min(1).max(5),

  notes: z.string().optional(),
});

const initialRevisionInput = {
  documentId: "revision-1",
  userId: "user-1",
  entityType: "skill-assessment" as const,
  entityId: "assessment-1",
  operationId: "operation-1",
  recordedAt,
  action: "created" as const,
};

const initialRevisionMetadata =
  createGrowthInitialRevisionMetadata(
    initialRevisionInput,
  );

const successorInput = {
  documentId: "revision-2",
  userId: initialRevisionInput.userId,
  entityType: initialRevisionInput.entityType,
  entityId: initialRevisionInput.entityId,
  operationId: "operation-2",
  recordedAt: laterTimestamp,
  action: "corrected" as const,
  reason: "Corrected assessment",
  previous: initialRevisionMetadata,
  currentPointer:
    createGrowthRevisionPointer(
      initialRevisionMetadata,
    ),
};

const successorMetadata =
  createGrowthSubsequentRevisionMetadata(
    successorInput,
  );

const snapshotSchema = z.strictObject({
  proficiency: z.number().int().min(1).max(5),
  notes: z.string().optional(),
});

const revisionBaseShape = {
  ...growthRevisionMetadataShape,
  snapshot: snapshotSchema,
};

const revisionSchema = z.union([
  z.strictObject({
    ...revisionBaseShape,
    action: z.literal("created"),
    revisionNumber: z.literal(1),
  }),

  z.strictObject({
    ...revisionBaseShape,
    action: z.enum([
      "corrected",
      "voided",
      "restored",
    ]),
    revisionNumber: z.number()
      .int()
      .min(2)
      .max(GROWTH_VALIDATION_LIMITS.maximumVersion),
    previousRevisionId: z.string(),
  }),
]).refine((value) => {
  const chain =
    growthRevisionChainSchema.safeParse({
      action: value.action,
      revisionNumber: value.revisionNumber,

      ...(
        "previousRevisionId" in value
          ? {
              previousRevisionId:
                value.previousRevisionId,
            }
          : {}
      ),
    });

  return chain.success;
});

const initialRevision = {
  ...initialRevisionMetadata,
  snapshot: {
    proficiency: 3,
    notes: "Initial assessment",
  },
};

const successorRevision = {
  ...successorMetadata,
  snapshot: {
    proficiency: 4,
    notes: "Corrected assessment",
  },
};

function expectDomainError(
  action: () => unknown,
  code: GrowthDomainError["code"] = "INTEGRITY_ERROR",
): void {
  expect(action).toThrow(GrowthDomainError);

  expect(action).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Historical event metadata protection
========================================================= */

describe("Growth historical event metadata protection", () => {
  it("accepts trusted event metadata", () => {
    expect(() =>
      assertGrowthHistoricalEventMetadata(
        event,
        eventMetadata,
      ),
    ).not.toThrow();
  });

  it.each([
    { id: "different-event" },
    { userId: "different-user" },
    { schemaVersion: 999 },
    { entityId: "different-skill" },
    { operationId: "different-operation" },
    { occurredAt: recordedAt },
    { recordedAt: laterTimestamp },
    { sequence: 2 },
    { sequence: 100 },
  ])("rejects changed metadata %j", (overrides) => {
    expectDomainError(() =>
      assertGrowthHistoricalEventMetadata(
        {
          ...event,
          ...overrides,
        },
        eventMetadata,
      ),
    );
  });

  it.each([
    "id",
    "userId",
    "schemaVersion",
    "entityId",
    "operationId",
    "occurredAt",
    "recordedAt",
    "sequence",
  ])("rejects missing metadata field %s", (field) => {
    const candidate: Record<string, unknown> = {
      ...event,
    };

    delete candidate[field];

    expectDomainError(() =>
      assertGrowthHistoricalEventMetadata(
        candidate,
        eventMetadata,
      ),
    );
  });

  it("rejects corrupted trusted metadata", () => {
    expectDomainError(() =>
      assertGrowthHistoricalEventMetadata(
        event,
        {
          ...eventMetadata,
          sequence: 0,
        },
      ),
    );
  });

  it("permits domain-specific fields", () => {
    expect(() =>
      assertGrowthHistoricalEventMetadata(
        {
          ...event,
          proficiency: 5,
          notes: "Additional notes",
        },
        eventMetadata,
      ),
    ).not.toThrow();
  });
});

/* =========================================================
   Historical revision metadata protection
========================================================= */

describe("Growth historical revision metadata protection", () => {
  it("accepts initial revision metadata", () => {
    expect(() =>
      assertGrowthHistoricalRevisionMetadata(
        initialRevision,
        initialRevisionMetadata,
      ),
    ).not.toThrow();
  });

  it("accepts successor revision metadata", () => {
    expect(() =>
      assertGrowthHistoricalRevisionMetadata(
        successorRevision,
        successorMetadata,
      ),
    ).not.toThrow();
  });

  it.each([
    { id: "different-revision" },
    { userId: "different-user" },
    { schemaVersion: 999 },
    { entityId: "different-assessment" },
    { entityType: "practice-session" },
    { operationId: "different-operation" },
    { recordedAt },
    { action: "voided" },
    { revisionNumber: 3 },
    { previousRevisionId: "different-predecessor" },
    { reason: "Different reason" },
    { reason: " Corrected assessment " },
  ])("rejects changed metadata %j", (overrides) => {
    expectDomainError(() =>
      assertGrowthHistoricalRevisionMetadata(
        {
          ...successorRevision,
          ...overrides,
        },
        successorMetadata,
      ),
    );
  });

  it.each([
    "id",
    "userId",
    "schemaVersion",
    "entityId",
    "entityType",
    "operationId",
    "recordedAt",
    "action",
    "revisionNumber",
    "previousRevisionId",
    "reason",
  ])("rejects missing protected field %s", (field) => {
    const candidate: Record<string, unknown> = {
      ...successorRevision,
    };

    delete candidate[field];

    expectDomainError(() =>
      assertGrowthHistoricalRevisionMetadata(
        candidate,
        successorMetadata,
      ),
    );
  });

  it("rejects an injected initial revision predecessor", () => {
    expectDomainError(() =>
      assertGrowthHistoricalRevisionMetadata(
        {
          ...initialRevision,
          previousRevisionId: "unexpected",
        },
        initialRevisionMetadata,
      ),
    );
  });

  it("rejects an injected optional reason", () => {
    expectDomainError(() =>
      assertGrowthHistoricalRevisionMetadata(
        {
          ...initialRevision,
          reason: "Unexpected reason",
        },
        initialRevisionMetadata,
      ),
    );
  });

  it("treats undefined optional fields as absent", () => {
    expect(() =>
      assertGrowthHistoricalRevisionMetadata(
        {
          ...initialRevision,
          reason: undefined,
          previousRevisionId: undefined,
        },
        initialRevisionMetadata,
      ),
    ).not.toThrow();
  });

  it("rejects a null optional reason", () => {
    expectDomainError(() =>
      assertGrowthHistoricalRevisionMetadata(
        {
          ...initialRevision,
          reason: null,
        },
        initialRevisionMetadata,
      ),
    );
  });

  it("rejects corrupted trusted revision metadata", () => {
    expectDomainError(() =>
      assertGrowthHistoricalRevisionMetadata(
        initialRevision,
        {
          ...initialRevisionMetadata,
          id: "",
        },
      ),
    );
  });
});

/* =========================================================
   Complete event document preparation
========================================================= */

describe("Growth historical event document preparation", () => {
  it("prepares a complete event", () => {
    expect(
      prepareGrowthHistoricalEventDocument(
        event,
        eventSchema,
        eventMetadata,
      ),
    ).toEqual(event);
  });

  it("preserves retrospective occurrence time", () => {
    const prepared =
      prepareGrowthHistoricalEventDocument(
        event,
        eventSchema,
        eventMetadata,
      );

    expect(prepared.occurredAt).toBe(occurredAt);
    expect(prepared.recordedAt).toBe(recordedAt);
  });

  it.each([
    { proficiency: 0 },
    { proficiency: 6 },
    { proficiency: 1.5 },
    { proficiency: "3" },
    { eventType: "invalid" },
    { notes: 123 },
    { unexpected: true },
  ])("rejects invalid domain fields %j", (overrides) => {
    expectDomainError(() =>
      prepareGrowthHistoricalEventDocument(
        {
          ...event,
          ...overrides,
        },
        eventSchema,
        eventMetadata,
      ),
    );
  });

  it("omits undefined optional domain fields", () => {
    const prepared =
      prepareGrowthHistoricalEventDocument(
        {
          ...event,
          notes: undefined,
        },
        eventSchema,
        eventMetadata,
      );

    expect(
      Object.hasOwn(prepared, "notes"),
    ).toBe(false);
  });

  it.each([
    { id: "different-event" },
    { userId: "different-user" },
    { entityId: "different-skill" },
    { operationId: "different-operation" },
    { sequence: 100 },
    { occurredAt: recordedAt },
    { recordedAt: laterTimestamp },
  ])("rejects schema-transformed metadata %j", (overrides) => {
    const transformedSchema =
      eventSchema.transform((value) => ({
        ...value,
        ...overrides,
      }));

    expectDomainError(() =>
      prepareGrowthHistoricalEventDocument(
        event,
        transformedSchema,
        eventMetadata,
      ),
    );
  });

  it("permits stable domain normalization", () => {
    const normalizedSchema =
      eventSchema.extend({
        notes: z.string().trim().optional(),
      });

    expect(
      prepareGrowthHistoricalEventDocument(
        {
          ...event,
          notes: "  Initial assessment  ",
        },
        normalizedSchema,
        eventMetadata,
      ),
    ).toEqual(event);
  });

  it("rejects metadata before invoking the schema", () => {
    let parsed = false;

    const trackingSchema =
      eventSchema.transform((value) => {
        parsed = true;
        return value;
      });

    expectDomainError(() =>
      prepareGrowthHistoricalEventDocument(
        {
          ...event,
          sequence: 100,
        },
        trackingSchema,
        eventMetadata,
      ),
    );

    expect(parsed).toBe(false);
  });
});

/* =========================================================
   Complete revision document preparation
========================================================= */

describe("Growth historical revision document preparation", () => {
  it("prepares a complete initial revision", () => {
    expect(
      prepareGrowthHistoricalRevisionDocument(
        initialRevision,
        revisionSchema,
        initialRevisionMetadata,
      ),
    ).toEqual(initialRevision);
  });

  it("prepares a complete successor revision", () => {
    expect(
      prepareGrowthHistoricalRevisionDocument(
        successorRevision,
        revisionSchema,
        successorMetadata,
      ),
    ).toEqual(successorRevision);
  });

  it.each(
    [
      null,
      undefined,
      {},
      [],
      "",
      1,
      true,
      { proficiency: 0 },
      { proficiency: 6 },
      { proficiency: 1.5 },
      { proficiency: "3" },
      { proficiency: 3, unexpected: true },
    ].map((snapshot) => ({ snapshot })),
  )("rejects invalid snapshot $snapshot", ({ snapshot }) => {
    expectDomainError(() =>
      prepareGrowthHistoricalRevisionDocument(
        {
          ...initialRevision,
          snapshot,
        },
        revisionSchema,
        initialRevisionMetadata,
      ),
    );
  });

  it("rejects missing snapshots", () => {
    expectDomainError(() =>
      prepareGrowthHistoricalRevisionDocument(
        initialRevisionMetadata,
        revisionSchema,
        initialRevisionMetadata,
      ),
    );
  });

  it("rejects unexpected revision envelope fields", () => {
    expectDomainError(() =>
      prepareGrowthHistoricalRevisionDocument(
        {
          ...initialRevision,
          unexpected: true,
        },
        revisionSchema,
        initialRevisionMetadata,
      ),
    );
  });

  it.each([
    { id: "different-revision" },
    { userId: "different-user" },
    { entityId: "different-assessment" },
    { operationId: "different-operation" },
    { recordedAt },
    { action: "voided" },
    { revisionNumber: 3 },
    { previousRevisionId: "different-predecessor" },
    { reason: "Different reason" },
  ])("rejects schema-transformed revision metadata %j", (overrides) => {
    const transformedSchema =
      revisionSchema.transform((value) => ({
        ...value,
        ...overrides,
      }));

    expectDomainError(() =>
      prepareGrowthHistoricalRevisionDocument(
        successorRevision,
        transformedSchema,
        successorMetadata,
      ),
    );
  });

  it("rejects schema removal of optional protected metadata", () => {
    const transformedSchema =
      revisionSchema.transform(
        (value) => {
          const remaining = { ...value };
          Reflect.deleteProperty(remaining, "reason");
          return remaining;
        },
      );

    expectDomainError(() =>
      prepareGrowthHistoricalRevisionDocument(
        successorRevision,
        transformedSchema,
        successorMetadata,
      ),
    );
  });

  it("rejects schema insertion of optional protected metadata", () => {
    const transformedSchema =
      revisionSchema.transform((value) => ({
        ...value,
        reason: "Injected reason",
      }));

    expectDomainError(() =>
      prepareGrowthHistoricalRevisionDocument(
        initialRevision,
        transformedSchema,
        initialRevisionMetadata,
      ),
    );
  });

  it("omits undefined optional snapshot fields", () => {
    const prepared =
      prepareGrowthHistoricalRevisionDocument(
        {
          ...initialRevision,
          snapshot: {
            proficiency: 3,
            notes: undefined,
          },
        },
        revisionSchema,
        initialRevisionMetadata,
      );

    expect(prepared.snapshot).toEqual({
      proficiency: 3,
    });
  });
});

/* =========================================================
   Structural persistence integrity
========================================================= */

describe("Growth historical structural persistence integrity", () => {
  it.each(
    [
      null,
      undefined,
      [],
      "",
      1,
      true,
      new Date(recordedAt),
      new Map(),
      new Set(),
    ].map((value) => ({ value })),
  )("rejects invalid historical root $value", ({ value }) => {
    expectDomainError(() =>
      prepareGrowthHistoricalEventDocument(
        value,
        eventSchema,
        eventMetadata,
      ),
    );

    expectDomainError(() =>
      prepareGrowthHistoricalRevisionDocument(
        value,
        revisionSchema,
        initialRevisionMetadata,
      ),
    );
  });

  it.each(
    [
      NaN,
      Infinity,
      -Infinity,
      new Date(recordedAt),
      new Map(),
      new Set(),
      Symbol("invalid"),
      BigInt(1),
      () => true,
      [["nested"]],
      [undefined],
    ].map((value) => ({ value })),
  )("rejects unsupported historical data $value", ({ value }) => {
    expectDomainError(() =>
      prepareGrowthHistoricalEventDocument(
        {
          ...event,
          notes: value,
        },
        eventSchema,
        eventMetadata,
      ),
    );

    expectDomainError(() =>
      prepareGrowthHistoricalRevisionDocument(
        {
          ...initialRevision,
          snapshot: {
            proficiency: 3,
            notes: value,
          },
        },
        revisionSchema,
        initialRevisionMetadata,
      ),
    );
  });

  it("rejects circular historical data", () => {
    const circular: Record<string, unknown> = {};

    circular.self = circular;

    expectDomainError(() =>
      prepareGrowthHistoricalRevisionDocument(
        {
          ...initialRevision,
          snapshot: circular,
        },
        revisionSchema,
        initialRevisionMetadata,
      ),
    );
  });

  it("rejects accessors without invoking them", () => {
    let invoked = false;

    const candidate = {
      ...event,

      get notes() {
        invoked = true;
        return "Unexpected";
      },
    };

    expectDomainError(() =>
      prepareGrowthHistoricalEventDocument(
        candidate,
        eventSchema,
        eventMetadata,
      ),
    );

    expect(invoked).toBe(false);
  });

  it("enforces event document size limits", () => {
    expectDomainError(
      () => prepareGrowthHistoricalEventDocument(
        {
          ...event,
          notes: "a".repeat(
            GROWTH_VALIDATION_LIMITS.maximumDocumentBytes,
          ),
        },
        eventSchema,
        eventMetadata,
      ),
      "LIMIT_EXCEEDED",
    );
  });

  it("enforces revision document size limits", () => {
    expectDomainError(
      () => prepareGrowthHistoricalRevisionDocument(
        {
          ...initialRevision,
          snapshot: {
            proficiency: 3,
            notes: "a".repeat(
              GROWTH_VALIDATION_LIMITS.maximumDocumentBytes,
            ),
          },
        },
        revisionSchema,
        initialRevisionMetadata,
      ),
      "LIMIT_EXCEEDED",
    );
  });
});

/* =========================================================
   Historical event lifecycle
========================================================= */

describe("Growth historical event preparation lifecycle", () => {
  it("prepares consecutive historical events", () => {
    let previousSequence: number | undefined;

    for (let index = 1; index <= 100; index++) {
      const metadata =
        createGrowthHistoricalEventMetadata({
          ...eventInput,
          documentId: `event-${index}`,
          operationId: `operation-${index}`,
          previousSequence,
        });

      const prepared =
        prepareGrowthHistoricalEventDocument(
          {
            ...event,
            ...metadata,
          },
          eventSchema,
          metadata,
        );

      expect(prepared.sequence).toBe(index);
      expect(prepared.userId).toBe(eventInput.userId);
      expect(prepared.entityId).toBe(eventInput.entityId);

      previousSequence = metadata.sequence;
    }
  });
});

/* =========================================================
   Historical revision lifecycle
========================================================= */

describe("Growth historical revision preparation lifecycle", () => {
  it("prepares a correction, void and restore chain", () => {
    const original =
      prepareGrowthHistoricalRevisionDocument(
        initialRevision,
        revisionSchema,
        initialRevisionMetadata,
      );

    let current = original;

    const actions = [
      "corrected",
      "voided",
      "restored",
    ] as const;

    for (const [index, action] of actions.entries()) {
      const metadata =
        createGrowthSubsequentRevisionMetadata({
          ...successorInput,
          documentId: `revision-${index + 2}`,
          operationId: `operation-${index + 2}`,
          action,
          previous: current,
          currentPointer:
            createGrowthRevisionPointer(current),
        });

      const prepared =
        prepareGrowthHistoricalRevisionDocument(
          {
            ...metadata,
            snapshot: {
              proficiency: 4,
            },
          },
          revisionSchema,
          metadata,
        );

      expect(prepared.revisionNumber)
        .toBe(index + 2);

      expect(prepared.previousRevisionId)
        .toBe(current.id);

      current = prepared;
    }

    expect(current.action).toBe("restored");
    expect(current.revisionNumber).toBe(4);

    expect(original).toEqual(initialRevision);
    expect(original.revisionNumber).toBe(1);

    expect(
      createGrowthRevisionPointer(current),
    ).toEqual({
      currentRevisionId: "revision-4",
      revisionNumber: 4,
    });
  });

  it("preserves earlier snapshots through later revisions", () => {
    const original =
      prepareGrowthHistoricalRevisionDocument(
        initialRevision,
        revisionSchema,
        initialRevisionMetadata,
      );

    const corrected =
      prepareGrowthHistoricalRevisionDocument(
        successorRevision,
        revisionSchema,
        successorMetadata,
      );

    expect(original.snapshot).toEqual({
      proficiency: 3,
      notes: "Initial assessment",
    });

    expect(corrected.snapshot).toEqual({
      proficiency: 4,
      notes: "Corrected assessment",
    });

    expect(original.snapshot)
      .not.toBe(corrected.snapshot);
  });
});

/* =========================================================
   Immutability and determinism
========================================================= */

describe("Growth historical document immutability", () => {
  it("does not mutate event inputs", () => {
    const frozen =
      Object.freeze({ ...event });

    const trusted =
      Object.freeze({ ...eventMetadata });

    expect(
      prepareGrowthHistoricalEventDocument(
        frozen,
        eventSchema,
        trusted,
      ),
    ).toEqual(event);

    expect(frozen).toEqual(event);
    expect(trusted).toEqual(eventMetadata);
  });

  it("does not mutate revision inputs or snapshots", () => {
    const frozen = Object.freeze({
      ...initialRevision,

      snapshot: Object.freeze({
        ...initialRevision.snapshot,
      }),
    });

    const trusted =
      Object.freeze({
        ...initialRevisionMetadata,
      });

    expect(
      prepareGrowthHistoricalRevisionDocument(
        frozen,
        revisionSchema,
        trusted,
      ),
    ).toEqual(initialRevision);

    expect(frozen).toEqual(initialRevision);
    expect(trusted).toEqual(initialRevisionMetadata);
  });

  it("returns independent prepared snapshots", () => {
    const first =
      prepareGrowthHistoricalRevisionDocument(
        initialRevision,
        revisionSchema,
        initialRevisionMetadata,
      );

    const second =
      prepareGrowthHistoricalRevisionDocument(
        initialRevision,
        revisionSchema,
        initialRevisionMetadata,
      );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    expect(first.snapshot)
      .not.toBe(second.snapshot);
  });

  it("produces deterministic event preparation", () => {
    for (let index = 0; index < 100; index++) {
      expect(
        prepareGrowthHistoricalEventDocument(
          event,
          eventSchema,
          eventMetadata,
        ),
      ).toEqual(event);
    }
  });

  it("produces deterministic revision preparation", () => {
    for (let index = 0; index < 100; index++) {
      expect(
        prepareGrowthHistoricalRevisionDocument(
          successorRevision,
          revisionSchema,
          successorMetadata,
        ),
      ).toEqual(successorRevision);
    }
  });
});
