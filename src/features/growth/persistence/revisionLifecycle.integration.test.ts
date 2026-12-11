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
  growthRevisionMetadataShape,
  growthRevisionPointerSchema,
  growthRevisionChainSchema,
} from "@/lib/validation/growth/history";

import {
  growthEntityMutationResultSchema,
} from "@/lib/validation/growth/operations";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthEntityMetadata,
  resolveGrowthEntityUpdateMetadata,
} from "./entityMetadata";

import {
  prepareGrowthEntityDocument,
  assertGrowthImmutableMetadata,
} from "./immutableMetadata";

import {
  createGrowthInitialRevisionMetadata,
  createGrowthSubsequentRevisionMetadata,
  createGrowthRevisionPointer,
} from "./revisionMetadata";

import {
  prepareGrowthHistoricalRevisionDocument,
} from "./historicalDocumentPreparation";

import {
  createGrowthRequestFingerprint,
} from "./requestFingerprint";

import {
  createGrowthOperationReceipt,
  resolveGrowthStoredOperationReceipt,
  assertNoGrowthOperationReceiptConflict,
} from "./operationReceipts";

/* =========================================================
   Fixtures
========================================================= */

const identity = {
  documentId: "assessment-1",
  userId: "user-1",
};

const createdAt =
  "2026-12-11T10:00:00.000Z";

const correctedAt =
  "2026-12-11T11:00:00.000Z";

const voidedAt =
  "2026-12-11T12:00:00.000Z";

const restoredAt =
  "2026-12-11T13:00:00.000Z";

const snapshotSchema = z.strictObject({
  proficiency: z.number().int().min(1).max(5),
  status: z.enum(["active", "voided"]),
});

const entitySchema = z.strictObject({
  ...growthEntityShape,
  ...snapshotSchema.shape,
  ...growthRevisionPointerSchema.shape,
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
    revisionNumber: z.number().int().min(2),
    previousRevisionId: z.string(),
  }),
]).refine((value) =>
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
  }).success,
);

function findResultSchema(operationType: string) {
  return (
    operationType === "skill.create" ||
    operationType === "skill.update"
  )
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
   Initial revision-backed entity
========================================================= */

function prepareCreation() {
  const operationId = "operation-1";

  const snapshot = {
    proficiency: 2,
    status: "active" as const,
  };

  const metadata =
    createGrowthEntityMetadata({
      ...identity,
      timestamp: createdAt,
    });

  const revisionMetadata =
    createGrowthInitialRevisionMetadata({
      documentId: "revision-1",
      userId: identity.userId,
      entityType: "skill-assessment",
      entityId: identity.documentId,
      operationId,
      recordedAt: createdAt,
      action: "created",
    });

  const revision =
    prepareGrowthHistoricalRevisionDocument(
      {
        ...revisionMetadata,
        snapshot,
      },
      revisionSchema,
      revisionMetadata,
    );

  const pointer =
    createGrowthRevisionPointer(revision);

  const entity =
    prepareGrowthEntityDocument(
      {
        ...metadata,
        ...snapshot,
        ...pointer,
      },
      entitySchema,
      metadata,
    );

  const lookup = {
    userId: identity.userId,
    operationId,
    operationType: "skill.create" as const,
    requestFingerprint:
      createGrowthRequestFingerprint(
        "skill.create",
        snapshot,
      ),
  };

  const result = {
    entityId: metadata.id,
    version: metadata.version,
    changed: true,
  };

  const receipt =
    createGrowthOperationReceipt(
      {
        ...lookup,
        result,
        completedAt: createdAt,
      },
      growthEntityMutationResultSchema,
    );

  return {
    entity,
    revision,
    pointer,
    receipt,
    result,
    lookup,
  };
}

/* =========================================================
   Subsequent revision preparation
========================================================= */

interface RevisionMutationInput {
  readonly stored: unknown;
  readonly previous: unknown;
  readonly operationId: string;
  readonly revisionId: string;
  readonly expectedVersion: number;
  readonly action:
    | "corrected"
    | "voided"
    | "restored";
  readonly proficiency: number;
  readonly timestamp: string;
  readonly reason?: string;
}

function prepareRevisionMutation(
  input: RevisionMutationInput,
) {
  const previousEntity =
    entitySchema.parse(input.stored);

  const currentPointer = {
    currentRevisionId:
      previousEntity.currentRevisionId,

    revisionNumber:
      previousEntity.revisionNumber,
  };

  const snapshot = {
    proficiency: input.proficiency,

    status: input.action === "voided"
      ? "voided" as const
      : "active" as const,
  };

  const payload = {
    entityId: identity.documentId,
    expectedVersion: input.expectedVersion,
    action: input.action,
    proficiency: input.proficiency,
    reason: input.reason,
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

  const metadata =
    resolveGrowthEntityUpdateMetadata({
      ...identity,
      stored: previousEntity,
      expectedVersion: input.expectedVersion,
      changed: true,
      timestamp: input.timestamp,
    });

  const revisionMetadata =
    createGrowthSubsequentRevisionMetadata({
      documentId: input.revisionId,
      userId: identity.userId,
      entityType: "skill-assessment",
      entityId: identity.documentId,
      operationId: input.operationId,
      recordedAt: input.timestamp,
      action: input.action,
      reason: input.reason,
      previous: input.previous,
      currentPointer,
    });

  const revision =
    prepareGrowthHistoricalRevisionDocument(
      {
        ...revisionMetadata,
        snapshot,
      },
      revisionSchema,
      revisionMetadata,
    );

  const pointer =
    createGrowthRevisionPointer(revision);

  const entity =
    prepareGrowthEntityDocument(
      {
        ...previousEntity,
        ...metadata,
        ...snapshot,
        ...pointer,
      },
      entitySchema,
      metadata,
    );

  assertGrowthImmutableMetadata(
    previousEntity,
    entity,
    identity.documentId,
    identity.userId,
  );

  const result = {
    entityId: metadata.id,
    version: metadata.version,
    changed: true,
  };

  const receipt =
    createGrowthOperationReceipt(
      {
        ...lookup,
        result,
        completedAt: input.timestamp,
      },
      growthEntityMutationResultSchema,
    );

  return {
    entity,
    revision,
    pointer,
    receipt,
    result,
    lookup,
  };
}

function correctionInput(
  overrides: Partial<RevisionMutationInput> = {},
): RevisionMutationInput {
  const creation = prepareCreation();

  return {
    stored: creation.entity,
    previous: creation.revision,
    operationId: "operation-2",
    revisionId: "revision-2",
    expectedVersion: 1,
    action: "corrected",
    proficiency: 4,
    timestamp: correctedAt,
    reason: "Corrected assessment",
    ...overrides,
  };
}

function prepareLifecycle() {
  const creation = prepareCreation();

  const correction =
    prepareRevisionMutation(
      correctionInput({
        stored: creation.entity,
        previous: creation.revision,
      }),
    );

  const voiding =
    prepareRevisionMutation({
      stored: correction.entity,
      previous: correction.revision,
      operationId: "operation-3",
      revisionId: "revision-3",
      expectedVersion: 2,
      action: "voided",
      proficiency: 4,
      timestamp: voidedAt,
      reason: "Voided assessment",
    });

  const restoration =
    prepareRevisionMutation({
      stored: voiding.entity,
      previous: voiding.revision,
      operationId: "operation-4",
      revisionId: "revision-4",
      expectedVersion: 3,
      action: "restored",
      proficiency: 4,
      timestamp: restoredAt,
      reason: "Restored assessment",
    });

  return {
    creation,
    correction,
    voiding,
    restoration,
  };
}

/* =========================================================
   Initial revision integration
========================================================= */

describe("Growth initial revision integration", () => {
  it("creates an entity and initial revision", () => {
    const creation = prepareCreation();

    expect(creation.entity.version).toBe(1);

    expect(creation.revision.revisionNumber)
      .toBe(1);

    expect(creation.revision.action)
      .toBe("created");

    expect(creation.revision)
      .not.toHaveProperty("previousRevisionId");
  });

  it("assigns the initial revision pointer", () => {
    const creation = prepareCreation();

    expect(creation.pointer).toEqual({
      currentRevisionId: "revision-1",
      revisionNumber: 1,
    });

    expect(creation.entity.currentRevisionId)
      .toBe(creation.revision.id);
  });

  it("preserves consistent ownership and identity", () => {
    const creation = prepareCreation();

    expect(creation.revision.userId)
      .toBe(creation.entity.userId);

    expect(creation.revision.entityId)
      .toBe(creation.entity.id);

    expect(creation.receipt.userId)
      .toBe(creation.entity.userId);
  });

  it("preserves operation identity across revision and receipt", () => {
    const creation = prepareCreation();

    expect(creation.revision.operationId)
      .toBe(creation.receipt.id);

    expect(creation.receipt.result.entityId)
      .toBe(creation.entity.id);
  });

  it("preserves consistent recording timestamps", () => {
    const creation = prepareCreation();

    expect(creation.entity.createdAt)
      .toBe(createdAt);

    expect(creation.revision.recordedAt)
      .toBe(createdAt);

    expect(creation.receipt.completedAt)
      .toBe(createdAt);
  });
});

/* =========================================================
   Complete revision lifecycle
========================================================= */

describe("Growth complete revision lifecycle", () => {
  it("corrects an entity and advances its revision pointer", () => {
    const mutation =
      prepareRevisionMutation(correctionInput());

    expect(mutation.entity.version).toBe(2);

    expect(mutation.entity.proficiency).toBe(4);

    expect(mutation.revision.action)
      .toBe("corrected");

    expect(mutation.revision.previousRevisionId)
      .toBe("revision-1");

    expect(mutation.pointer).toEqual({
      currentRevisionId: "revision-2",
      revisionNumber: 2,
    });
  });

  it("voids an entity through a new revision", () => {
    const { voiding } = prepareLifecycle();

    expect(voiding.entity.version).toBe(3);
    expect(voiding.entity.status).toBe("voided");

    expect(voiding.revision.action)
      .toBe("voided");

    expect(voiding.revision.previousRevisionId)
      .toBe("revision-2");

    expect(voiding.revision.snapshot).toEqual({
      proficiency: 4,
      status: "voided",
    });
  });

  it("restores an entity through a new revision", () => {
    const { restoration } = prepareLifecycle();

    expect(restoration.entity.version).toBe(4);

    expect(restoration.entity.status)
      .toBe("active");

    expect(restoration.revision.action)
      .toBe("restored");

    expect(restoration.pointer).toEqual({
      currentRevisionId: "revision-4",
      revisionNumber: 4,
    });
  });

  it("preserves the complete predecessor chain", () => {
    const lifecycle = prepareLifecycle();

    const revisions = [
      lifecycle.creation.revision,
      lifecycle.correction.revision,
      lifecycle.voiding.revision,
      lifecycle.restoration.revision,
    ];

    revisions.forEach((revision, index) => {
      expect(revision.revisionNumber)
        .toBe(index + 1);

      if (index > 0) {
        expect(revision.previousRevisionId)
          .toBe(revisions[index - 1].id);
      }
    });
  });

  it("preserves historical snapshots", () => {
    const lifecycle = prepareLifecycle();

    expect(lifecycle.creation.revision.snapshot)
      .toEqual({
        proficiency: 2,
        status: "active",
      });

    expect(lifecycle.correction.revision.snapshot)
      .toEqual({
        proficiency: 4,
        status: "active",
      });

    expect(lifecycle.voiding.revision.snapshot)
      .toEqual({
        proficiency: 4,
        status: "voided",
      });

    expect(lifecycle.restoration.revision.snapshot)
      .toEqual({
        proficiency: 4,
        status: "active",
      });
  });

  it("preserves immutable entity metadata throughout the lifecycle", () => {
    const lifecycle = prepareLifecycle();

    for (const mutation of Object.values(lifecycle)) {
      expect(mutation.entity.id)
        .toBe(identity.documentId);

      expect(mutation.entity.userId)
        .toBe(identity.userId);

      expect(mutation.entity.createdAt)
        .toBe(createdAt);

      expect(mutation.entity.schemaVersion)
        .toBe(lifecycle.creation.entity.schemaVersion);
    }
  });

  it("keeps revision pointers consistent with prepared revisions", () => {
    const lifecycle = prepareLifecycle();

    for (const mutation of Object.values(lifecycle)) {
      expect(mutation.entity.currentRevisionId)
        .toBe(mutation.revision.id);

      expect(mutation.entity.revisionNumber)
        .toBe(mutation.revision.revisionNumber);
    }
  });

  it("supports consecutive correction revisions", () => {
    const creation = prepareCreation();

    let entity = creation.entity;
    let revision = creation.revision;

    for (let index = 2; index <= 101; index++) {
      const timestamp = new Date(
        Date.parse(createdAt) + index * 1000,
      ).toISOString();

      const mutation =
        prepareRevisionMutation({
          stored: entity,
          previous: revision,
          operationId: `operation-${index}`,
          revisionId: `revision-${index}`,
          expectedVersion: index - 1,
          action: "corrected",
          proficiency: index % 2 === 0 ? 4 : 3,
          timestamp,
        });

      expect(mutation.entity.version)
        .toBe(index);

      expect(mutation.revision.revisionNumber)
        .toBe(index);

      expect(mutation.revision.previousRevisionId)
        .toBe(revision.id);

      entity = mutation.entity;
      revision = mutation.revision;
    }

    expect(entity.version).toBe(101);
    expect(revision.revisionNumber).toBe(101);
  });
});

/* =========================================================
   Revision receipt replay
========================================================= */

describe("Growth revision mutation replay", () => {
  it("replays every original mutation result", () => {
    const lifecycle = prepareLifecycle();

    for (const mutation of Object.values(lifecycle)) {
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
    }
  });

  it("preserves earlier results after later revisions", () => {
    const lifecycle = prepareLifecycle();

    expect(lifecycle.restoration.entity.version)
      .toBe(4);

    expect(
      resolveGrowthStoredOperationReceipt(
        lifecycle.correction.receipt,
        lifecycle.correction.lookup,
        findResultSchema,
      ),
    ).toEqual({
      state: "replay",
      result: {
        entityId: identity.documentId,
        version: 2,
        changed: true,
      },
    });
  });

  it("short-circuits revision preparation during replay", () => {
    const { correction } = prepareLifecycle();

    let preparationCount = 0;

    function retry() {
      const resolution =
        resolveGrowthStoredOperationReceipt(
          correction.receipt,
          correction.lookup,
          findResultSchema,
        );

      assertNoGrowthOperationReceiptConflict(
        resolution,
      );

      if (resolution.state === "replay") {
        return resolution.result;
      }

      preparationCount++;

      return prepareRevisionMutation(
        correctionInput(),
      ).result;
    }

    for (let index = 0; index < 100; index++) {
      expect(retry()).toEqual(correction.result);
    }

    expect(preparationCount).toBe(0);
  });

  it.each([
    { action: "voided" },
    { proficiency: 5 },
    { expectedVersion: 2 },
    { reason: "Different reason" },
  ])("detects changed revision request %j", (override) => {
    const mutation =
      prepareRevisionMutation(correctionInput());

    const fingerprint =
      createGrowthRequestFingerprint(
        "skill.update",
        {
          entityId: identity.documentId,
          expectedVersion: 1,
          action: "corrected",
          proficiency: 4,
          reason: "Corrected assessment",
          ...override,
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
});

/* =========================================================
   Revision lifecycle integrity failures
========================================================= */

describe("Growth revision lifecycle integrity failures", () => {
  it("rejects stale entity versions", () => {
    expectDomainError(
      () =>
        prepareRevisionMutation(
          correctionInput({
            expectedVersion: 2,
          }),
        ),
      "VERSION_CONFLICT",
    );
  });

  it("rejects a stale revision predecessor", () => {
    const lifecycle = prepareLifecycle();

    expectDomainError(
      () =>
        prepareRevisionMutation(
          correctionInput({
            stored: lifecycle.correction.entity,
            previous: lifecycle.creation.revision,
            expectedVersion: 2,
            revisionId: "revision-3",
          }),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it.each([
    { userId: "user-2" },
    { entityId: "assessment-2" },
    { entityType: "practice-session" },
    { id: "different-revision" },
    { revisionNumber: 2 },
  ])("rejects corrupted predecessor %j", (override) => {
    const creation = prepareCreation();

    expectDomainError(
      () =>
        prepareRevisionMutation(
          correctionInput({
            stored: creation.entity,
            previous: {
              ...creation.revision,
              ...override,
            },
          }),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects revision identifier reuse", () => {
    expectDomainError(
      () =>
        prepareRevisionMutation(
          correctionInput({
            revisionId: "revision-1",
          }),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects backwards recording timestamps", () => {
    expectDomainError(
      () =>
        prepareRevisionMutation(
          correctionInput({
            timestamp: "2026-12-10T10:00:00.000Z",
          }),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects invalid revision snapshots", () => {
    expectDomainError(
      () =>
        prepareRevisionMutation(
          correctionInput({
            proficiency: 6,
          }),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("preserves authoritative inputs when preparation fails", () => {
    const creation = prepareCreation();

    const original =
      structuredClone(creation);

    expectDomainError(
      () =>
        prepareRevisionMutation(
          correctionInput({
            stored: creation.entity,
            previous: creation.revision,
            proficiency: 6,
          }),
        ),
      "INTEGRITY_ERROR",
    );

    expect(creation).toEqual(original);
  });

  it("does not produce a successful mutation bundle on failure", () => {
    let completed = false;

    expectDomainError(
      () => {
        prepareRevisionMutation(
          correctionInput({
            revisionId: "",
          }),
        );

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

describe("Growth revision lifecycle immutability", () => {
  it("supports frozen authoritative documents", () => {
    const creation = prepareCreation();

    Object.freeze(creation.entity);
    Object.freeze(creation.revision.snapshot);
    Object.freeze(creation.revision);

    const mutation =
      prepareRevisionMutation(
        correctionInput({
          stored: creation.entity,
          previous: creation.revision,
        }),
      );

    expect(creation.entity.version).toBe(1);
    expect(mutation.entity.version).toBe(2);
  });

  it("produces deterministic mutation bundles", () => {
    const input = correctionInput();

    const first =
      prepareRevisionMutation(input);

    const second =
      prepareRevisionMutation(input);

    expect(first).toEqual(second);

    expect(first.entity).not.toBe(second.entity);

    expect(first.revision)
      .not.toBe(second.revision);

    expect(first.receipt)
      .not.toBe(second.receipt);
  });

  it("returns independent historical snapshots", () => {
    const lifecycle = prepareLifecycle();

    expect(lifecycle.correction.revision.snapshot)
      .not.toBe(lifecycle.restoration.revision.snapshot);

    expect(lifecycle.correction.revision.snapshot)
      .toEqual(lifecycle.restoration.revision.snapshot);
  });
});
