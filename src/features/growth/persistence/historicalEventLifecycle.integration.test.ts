import {
  describe,
  expect,
  it,
} from "vitest";

import { z } from "zod";

import {
  growthEntityShape,
} from "@/lib/validation/growth/common";

import {
  growthHistoricalEventShape,
} from "@/lib/validation/growth/history";

import {
  growthEntityMutationResultSchema,
} from "@/lib/validation/growth/operations";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthEntityMetadata,
  resolveGrowthEntityUpdateMetadata,
} from "./entityMetadata";

import {
  prepareGrowthEntityDocument,
} from "./immutableMetadata";

import {
  createGrowthHistoricalEventMetadata,
} from "./historicalMetadata";

import {
  prepareGrowthHistoricalEventDocument,
} from "./historicalDocumentPreparation";

import {
  createGrowthRequestFingerprint,
} from "./requestFingerprint";

import {
  createGrowthOperationReceipt,
  resolveGrowthStoredOperationReceipt,
  assertNoGrowthOperationReceiptConflict,
} from "./operationReceipts";

const identity = {
  documentId: "skill-1",
  userId: "user-1",
};

const createdAt =
  "2026-12-11T10:00:00.000Z";

const recordedAt =
  "2026-12-11T12:00:00.000Z";

const occurredAt =
  "2026-12-10T09:00:00.000Z";

const entitySchema = z.strictObject({
  ...growthEntityShape,
  title: z.string().min(1),
  proficiency: z.number().int().min(1).max(5),
});

const eventSchema = z.strictObject({
  ...growthHistoricalEventShape,
  eventType: z.literal("assessment-recorded"),
  previousProficiency: z.number().int().min(1).max(5),
  proficiency: z.number().int().min(1).max(5),
});

function createEntity() {
  const metadata =
    createGrowthEntityMetadata({
      ...identity,
      timestamp: createdAt,
    });

  return prepareGrowthEntityDocument(
    {
      ...metadata,
      title: "Guitar",
      proficiency: 1,
    },
    entitySchema,
    metadata,
  );
}

interface AssessmentInput {
  readonly stored: unknown;
  readonly operationId: string;
  readonly eventId: string;
  readonly expectedVersion: number;
  readonly proficiency: number;
  readonly previousSequence: number | undefined;
  readonly occurredAt: string;
  readonly recordedAt: string;
}

function prepareAssessment(input: AssessmentInput) {
  const payload = {
    entityId: identity.documentId,
    expectedVersion: input.expectedVersion,
    proficiency: input.proficiency,
    occurredAt: input.occurredAt,
  };

  const lookup = {
    userId: identity.userId,
    operationId: input.operationId,
    operationType: "skill.update" as const,
    requestFingerprint:
      createGrowthRequestFingerprint(
        "skill.update",
        payload,
      ),
  };

  const previous =
    entitySchema.parse(input.stored);

  const changed =
    previous.proficiency !== input.proficiency;

  const metadata =
    resolveGrowthEntityUpdateMetadata({
      ...identity,
      stored: previous,
      expectedVersion: input.expectedVersion,
      changed,
      timestamp: input.recordedAt,
    });

  const entity =
    prepareGrowthEntityDocument(
      {
        ...previous,
        ...metadata,
        proficiency: input.proficiency,
      },
      entitySchema,
      metadata,
    );

  const eventMetadata =
    createGrowthHistoricalEventMetadata({
      documentId: input.eventId,
      userId: identity.userId,
      entityId: identity.documentId,
      operationId: input.operationId,
      occurredAt: input.occurredAt,
      recordedAt: input.recordedAt,
      previousSequence: input.previousSequence,
    });

  const event =
    prepareGrowthHistoricalEventDocument(
      {
        ...eventMetadata,
        eventType: "assessment-recorded",
        previousProficiency: previous.proficiency,
        proficiency: input.proficiency,
      },
      eventSchema,
      eventMetadata,
    );

  const result = {
    entityId: metadata.id,
    version: metadata.version,
    changed,
  };

  const receipt =
    createGrowthOperationReceipt(
      {
        ...lookup,
        result,
        completedAt: input.recordedAt,
      },
      growthEntityMutationResultSchema,
    );

  return {
    entity,
    event,
    receipt,
    result,
    lookup,
  };
}

function createInput(
  overrides: Partial<AssessmentInput> = {},
): AssessmentInput {
  return {
    stored: createEntity(),
    operationId: "operation-1",
    eventId: "event-1",
    expectedVersion: 1,
    proficiency: 3,
    previousSequence: undefined,
    occurredAt,
    recordedAt,
    ...overrides,
  };
}

function findResultSchema(operationType: string) {
  return operationType === "skill.update"
    ? growthEntityMutationResultSchema
    : undefined;
}

function expectDomainError(
  action: () => unknown,
  code: GrowthDomainError["code"],
): void {
  expect(action).toThrow(GrowthDomainError);

  expect(action).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Complete historical event preparation
========================================================= */

describe("Growth historical event mutation lifecycle", () => {
  it("prepares an entity, historical event and receipt", () => {
    const mutation =
      prepareAssessment(createInput());

    expect(mutation.entity.version).toBe(2);
    expect(mutation.entity.proficiency).toBe(3);

    expect(mutation.event.sequence).toBe(1);
    expect(mutation.event.previousProficiency).toBe(1);
    expect(mutation.event.proficiency).toBe(3);

    expect(mutation.receipt.result).toEqual({
      entityId: identity.documentId,
      version: 2,
      changed: true,
    });
  });

  it("preserves ownership across all prepared documents", () => {
    const mutation =
      prepareAssessment(createInput());

    expect(mutation.entity.userId)
      .toBe(identity.userId);

    expect(mutation.event.userId)
      .toBe(mutation.entity.userId);

    expect(mutation.receipt.userId)
      .toBe(mutation.entity.userId);
  });

  it("associates the historical event with its entity", () => {
    const mutation =
      prepareAssessment(createInput());

    expect(mutation.event.entityId)
      .toBe(mutation.entity.id);

    expect(mutation.receipt.result.entityId)
      .toBe(mutation.entity.id);
  });

  it("associates the event with its operation receipt", () => {
    const mutation =
      prepareAssessment(createInput());

    expect(mutation.event.operationId)
      .toBe(mutation.receipt.id);

    expect(mutation.receipt.requestFingerprint)
      .toBe(mutation.lookup.requestFingerprint);
  });

  it("uses a consistent authoritative recording timestamp", () => {
    const mutation =
      prepareAssessment(createInput());

    expect(mutation.entity.updatedAt)
      .toBe(recordedAt);

    expect(mutation.event.recordedAt)
      .toBe(recordedAt);

    expect(mutation.receipt.completedAt)
      .toBe(recordedAt);
  });

  it("preserves retrospective occurrence time", () => {
    const mutation =
      prepareAssessment(createInput());

    expect(mutation.event.occurredAt)
      .toBe(occurredAt);

    expect(mutation.event.recordedAt)
      .toBe(recordedAt);
  });

  it("preserves original entity metadata", () => {
    const input = createInput();

    const original =
      structuredClone(input.stored);

    const mutation =
      prepareAssessment(input);

    expect(input.stored).toEqual(original);

    expect(mutation.entity.createdAt)
      .toBe(createdAt);
  });
});

/* =========================================================
   Sequential historical mutations
========================================================= */

describe("Growth consecutive historical event lifecycle", () => {
  it("advances event sequence and entity version independently", () => {
    const first =
      prepareAssessment(createInput());

    const second =
      prepareAssessment(createInput({
        stored: first.entity,
        operationId: "operation-2",
        eventId: "event-2",
        expectedVersion: 2,
        previousSequence: 1,
        proficiency: 4,
      }));

    expect(first.event.sequence).toBe(1);
    expect(second.event.sequence).toBe(2);

    expect(first.entity.version).toBe(2);
    expect(second.entity.version).toBe(3);

    expect(second.event.previousProficiency)
      .toBe(3);

    expect(second.event.proficiency).toBe(4);
  });

  it("allocates sequence by recording order rather than occurrence time", () => {
    const first =
      prepareAssessment(createInput());

    const second =
      prepareAssessment(createInput({
        stored: first.entity,
        operationId: "operation-2",
        eventId: "event-2",
        expectedVersion: 2,
        previousSequence: 1,
        proficiency: 4,
        occurredAt: "2026-12-01T10:00:00.000Z",
      }));

    expect(second.event.sequence).toBe(2);

    expect(String(second.event.occurredAt) <
      String(first.event.occurredAt)).toBe(true);
  });

  it("supports historical recording without entity version advancement", () => {
    const first =
      prepareAssessment(createInput());

    const second =
      prepareAssessment(createInput({
        stored: first.entity,
        operationId: "operation-2",
        eventId: "event-2",
        expectedVersion: 2,
        previousSequence: 1,
        proficiency: 3,
      }));

    expect(second.entity).toEqual(first.entity);

    expect(second.event.sequence).toBe(2);

    expect(second.receipt.result).toEqual({
      entityId: identity.documentId,
      version: 2,
      changed: false,
    });
  });

  it("supports 100 consecutive historical mutations", () => {
    let stored = createEntity();

    let previousSequence: number | undefined;

    for (let index = 1; index <= 100; index++) {
      const timestamp = new Date(
        Date.parse(createdAt) + index * 1000,
      ).toISOString();

      const mutation =
        prepareAssessment(createInput({
          stored,
          operationId: `operation-${index}`,
          eventId: `event-${index}`,
          expectedVersion: index,
          previousSequence,
          proficiency: index % 2 === 0 ? 1 : 2,
          recordedAt: timestamp,
        }));

      expect(mutation.event.sequence).toBe(index);

      expect(mutation.entity.version)
        .toBe(index + 1);

      expect(mutation.receipt.result.version)
        .toBe(index + 1);

      stored = mutation.entity;
      previousSequence = index;
    }

    expect(stored.version).toBe(101);
    expect(previousSequence).toBe(100);
  });

  it("preserves previously prepared historical documents", () => {
    const first =
      prepareAssessment(createInput());

    const original =
      structuredClone(first.event);

    prepareAssessment(createInput({
      stored: first.entity,
      operationId: "operation-2",
      eventId: "event-2",
      expectedVersion: 2,
      previousSequence: 1,
      proficiency: 5,
    }));

    expect(first.event).toEqual(original);
  });
});

/* =========================================================
   Historical mutation replay
========================================================= */

describe("Growth historical mutation receipt replay", () => {
  it("replays the original historical mutation result", () => {
    const mutation =
      prepareAssessment(createInput());

    expect(
      resolveGrowthStoredOperationReceipt(
        mutation.receipt,
        mutation.lookup,
        findResultSchema,
      ),
    ).toEqual({
      state: "replay",
      result: mutation.result,
    });
  });

  it("replays the original result after subsequent events", () => {
    const first =
      prepareAssessment(createInput());

    const second =
      prepareAssessment(createInput({
        stored: first.entity,
        operationId: "operation-2",
        eventId: "event-2",
        expectedVersion: 2,
        previousSequence: 1,
        proficiency: 4,
      }));

    expect(second.entity.version).toBe(3);

    expect(
      resolveGrowthStoredOperationReceipt(
        first.receipt,
        first.lookup,
        findResultSchema,
      ),
    ).toEqual({
      state: "replay",
      result: first.result,
    });
  });

  it("detects changed historical occurrence time", () => {
    const mutation =
      prepareAssessment(createInput());

    const fingerprint =
      createGrowthRequestFingerprint(
        "skill.update",
        {
          entityId: identity.documentId,
          expectedVersion: 1,
          proficiency: 3,
          occurredAt: createdAt,
        },
      );

    const resolution =
      resolveGrowthStoredOperationReceipt(
        mutation.receipt,
        {
          ...mutation.lookup,
          requestFingerprint: fingerprint,
        },
        findResultSchema,
      );

    expectDomainError(
      () =>
        assertNoGrowthOperationReceiptConflict(
          resolution,
        ),
      "OPERATION_ID_CONFLICT",
    );
  });

  it("detects changed assessment values", () => {
    const mutation =
      prepareAssessment(createInput());

    const fingerprint =
      createGrowthRequestFingerprint(
        "skill.update",
        {
          entityId: identity.documentId,
          expectedVersion: 1,
          proficiency: 5,
          occurredAt,
        },
      );

    const resolution =
      resolveGrowthStoredOperationReceipt(
        mutation.receipt,
        {
          ...mutation.lookup,
          requestFingerprint: fingerprint,
        },
        findResultSchema,
      );

    expectDomainError(
      () =>
        assertNoGrowthOperationReceiptConflict(
          resolution,
        ),
      "OPERATION_ID_CONFLICT",
    );
  });

  it("short-circuits representative mutation preparation on replay", () => {
    const mutation =
      prepareAssessment(createInput());

    let preparationCount = 0;

    function retry() {
      const resolution =
        resolveGrowthStoredOperationReceipt(
          mutation.receipt,
          mutation.lookup,
          findResultSchema,
        );

      assertNoGrowthOperationReceiptConflict(
        resolution,
      );

      if (resolution.state === "replay") {
        return resolution.result;
      }

      preparationCount++;

      return prepareAssessment(
        createInput(),
      ).result;
    }

    for (let index = 0; index < 100; index++) {
      expect(retry()).toEqual(mutation.result);
    }

    expect(preparationCount).toBe(0);
  });
});

/* =========================================================
   Historical mutation failure propagation
========================================================= */

describe("Growth historical mutation integrity failures", () => {
  it("rejects stale entity versions", () => {
    expectDomainError(
      () =>
        prepareAssessment(createInput({
          expectedVersion: 2,
        })),
      "VERSION_CONFLICT",
    );
  });

  it("rejects invalid historical sequence state", () => {
    expectDomainError(
      () =>
        prepareAssessment(createInput({
          previousSequence: 0,
        })),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects sequence overflow", () => {
    expectDomainError(
      () =>
        prepareAssessment(createInput({
          previousSequence:
            GROWTH_VALIDATION_LIMITS.maximumSequence,
        })),
      "LIMIT_EXCEEDED",
    );
  });

  it("rejects noncanonical occurrence timestamps", () => {
    expectDomainError(
      () =>
        prepareAssessment(createInput({
          occurredAt: "2026-12-10T09:00:00+00:00",
        })),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects invalid event identity", () => {
    expectDomainError(
      () =>
        prepareAssessment(createInput({
          eventId: "",
        })),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects invalid domain values", () => {
    expectDomainError(
      () =>
        prepareAssessment(createInput({
          proficiency: 6,
        })),
      "INTEGRITY_ERROR",
    );
  });

  it("preserves authoritative input when historical preparation fails", () => {
    const stored = createEntity();

    const original =
      structuredClone(stored);

    expectDomainError(
      () =>
        prepareAssessment(createInput({
          stored,
          previousSequence: 0,
        })),
      "INTEGRITY_ERROR",
    );

    expect(stored).toEqual(original);
    expect(stored.version).toBe(1);
    expect(stored.proficiency).toBe(1);
  });

  it("does not produce a successful mutation bundle on failure", () => {
    let completed = false;

    expectDomainError(
      () => {
        prepareAssessment(createInput({
          eventId: "",
        }));

        completed = true;
      },
      "INTEGRITY_ERROR",
    );

    expect(completed).toBe(false);
  });
});

/* =========================================================
   Immutability and determinism
========================================================= */

describe("Growth historical mutation immutability", () => {
  it("supports frozen authoritative documents", () => {
    const stored =
      Object.freeze(createEntity());

    const input =
      Object.freeze(createInput({ stored }));

    const mutation =
      prepareAssessment(input);

    expect(stored.version).toBe(1);
    expect(mutation.entity.version).toBe(2);
  });

  it("produces deterministic mutation bundles", () => {
    const input = createInput();

    const first =
      prepareAssessment(input);

    const second =
      prepareAssessment(input);

    expect(first).toEqual(second);

    expect(first.entity).not.toBe(second.entity);
    expect(first.event).not.toBe(second.event);
    expect(first.receipt).not.toBe(second.receipt);
  });
});
