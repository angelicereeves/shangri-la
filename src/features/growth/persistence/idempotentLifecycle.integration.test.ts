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
} from "./immutableMetadata";

import {
  createGrowthRequestFingerprint,
} from "./requestFingerprint";

import {
  createGrowthOperationReceipt,
  resolveGrowthStoredOperationReceipt,
  assertNoGrowthOperationReceiptConflict,
} from "./operationReceipts";

import type {
  GrowthReceiptResultSchemaLookup,
} from "./operationReceipts";

/* =========================================================
   Fixtures
========================================================= */

const identity = {
  documentId: "skill-1",
  userId: "user-1",
};

const createdAt =
  "2026-12-11T10:00:00.000Z";

const updatedAt =
  "2026-12-11T11:00:00.000Z";

const creationPayload = {
  title: "Guitar",
  favorite: false,
};

const entitySchema = z.strictObject({
  ...growthEntityShape,

  title: z.string().trim().min(1),

  favorite: z.boolean(),
});

const creationFingerprint =
  createGrowthRequestFingerprint(
    "skill.create",
    creationPayload,
  );

const creationLookup = {
  userId: identity.userId,
  operationId: "operation-create-1",
  operationType: "skill.create" as const,
  requestFingerprint: creationFingerprint,
};

const findResultSchema: GrowthReceiptResultSchemaLookup =
  (operationType) => {
    switch (operationType) {
      case "skill.create":
      case "skill.update":
        return growthEntityMutationResultSchema;

      default:
        return undefined;
    }
  };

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
   Representative mutation preparation
========================================================= */

function prepareCreation() {
  const metadata =
    createGrowthEntityMetadata({
      ...identity,
      timestamp: createdAt,
    });

  const entity =
    prepareGrowthEntityDocument(
      {
        ...metadata,
        ...creationPayload,
      },
      entitySchema,
      metadata,
    );

  const result = {
    entityId: metadata.id,
    version: metadata.version,
    changed: true,
  };

  const receipt =
    createGrowthOperationReceipt(
      {
        ...creationLookup,
        result,
        completedAt: createdAt,
      },
      growthEntityMutationResultSchema,
    );

  return {
    entity,
    result,
    receipt,
  };
}

function prepareUpdate(
  stored: unknown,
  changed = true,
) {
  const payload = {
    entityId: identity.documentId,
    expectedVersion: 1,
    favorite: changed,
  };

  const requestFingerprint =
    createGrowthRequestFingerprint(
      "skill.update",
      payload,
    );

  const lookup = {
    userId: identity.userId,
    operationId: "operation-update-1",
    operationType: "skill.update" as const,
    requestFingerprint,
  };

  const metadata =
    resolveGrowthEntityUpdateMetadata({
      ...identity,
      stored,
      expectedVersion: payload.expectedVersion,
      changed,
      timestamp: updatedAt,
    });

  const previous =
    entitySchema.parse(stored);

  const entity =
    prepareGrowthEntityDocument(
      {
        ...previous,
        ...metadata,
        favorite: payload.favorite,
      },
      entitySchema,
      metadata,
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
        completedAt: updatedAt,
      },
      growthEntityMutationResultSchema,
    );

  return {
    entity,
    result,
    receipt,
    lookup,
  };
}

/* =========================================================
   Initial mutation lifecycle
========================================================= */

describe("Growth initial mutation lifecycle", () => {
  it("recognizes an operation without an existing receipt", () => {
    const resolution =
      resolveGrowthStoredOperationReceipt(
        undefined,
        creationLookup,
        findResultSchema,
      );

    expect(resolution).toEqual({
      state: "not-found",
    });

    expect(() =>
      assertNoGrowthOperationReceiptConflict(
        resolution,
      ),
    ).not.toThrow();
  });

  it("prepares a consistent entity and operation receipt", () => {
    const {
      entity,
      receipt,
      result,
    } = prepareCreation();

    expect(entity.id).toBe(result.entityId);
    expect(entity.version).toBe(result.version);

    expect(receipt.result).toEqual(result);

    expect(receipt.userId).toBe(entity.userId);

    expect(receipt.requestFingerprint)
      .toBe(creationFingerprint);

    expect(receipt.completedAt).toBe(createdAt);
  });

  it("replays the original successful creation result", () => {
    const {
      receipt,
      result,
    } = prepareCreation();

    expect(
      resolveGrowthStoredOperationReceipt(
        receipt,
        creationLookup,
        findResultSchema,
      ),
    ).toEqual({
      state: "replay",
      result,
    });
  });

  it("replays requests with reordered properties", () => {
    const {
      receipt,
      result,
    } = prepareCreation();

    const fingerprint =
      createGrowthRequestFingerprint(
        "skill.create",
        {
          favorite: false,
          title: "Guitar",
        },
      );

    expect(fingerprint)
      .toBe(creationFingerprint);

    expect(
      resolveGrowthStoredOperationReceipt(
        receipt,
        {
          ...creationLookup,
          requestFingerprint: fingerprint,
        },
        findResultSchema,
      ),
    ).toEqual({
      state: "replay",
      result,
    });
  });

  it("preserves the original result across repeated retries", () => {
    const {
      receipt,
      result,
    } = prepareCreation();

    for (let index = 0; index < 100; index++) {
      expect(
        resolveGrowthStoredOperationReceipt(
          receipt,
          creationLookup,
          findResultSchema,
        ),
      ).toEqual({
        state: "replay",
        result,
      });
    }
  });
});

/* =========================================================
   Operation conflicts
========================================================= */

describe("Growth mutation operation conflicts", () => {
  it.each([
    {
      title: "Piano",
      favorite: false,
    },
    {
      title: "Guitar",
      favorite: true,
    },
    {
      title: "Piano",
      favorite: true,
    },
  ])("rejects changed request payload %j", (payload) => {
    const { receipt } = prepareCreation();

    const resolution =
      resolveGrowthStoredOperationReceipt(
        receipt,
        {
          ...creationLookup,
          requestFingerprint:
            createGrowthRequestFingerprint(
              "skill.create",
              payload,
            ),
        },
        findResultSchema,
      );

    expect(resolution).toEqual({
      state: "conflict",
    });

    expectDomainError(
      () =>
        assertNoGrowthOperationReceiptConflict(
          resolution,
        ),
      "OPERATION_ID_CONFLICT",
    );
  });

  it("rejects reuse of an operation ID for another operation type", () => {
    const { receipt } = prepareCreation();

    const resolution =
      resolveGrowthStoredOperationReceipt(
        receipt,
        {
          ...creationLookup,
          operationType: "skill.update",
          requestFingerprint:
            createGrowthRequestFingerprint(
              "skill.update",
              creationPayload,
            ),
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

  it("includes the expected version in update fingerprints", () => {
    const { entity } = prepareCreation();

    const update = prepareUpdate(entity);

    const fingerprint =
      createGrowthRequestFingerprint(
        "skill.update",
        {
          entityId: identity.documentId,
          expectedVersion: 2,
          favorite: true,
        },
      );

    expect(fingerprint)
      .not.toBe(update.lookup.requestFingerprint);

    const resolution =
      resolveGrowthStoredOperationReceipt(
        update.receipt,
        {
          ...update.lookup,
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
   Versioned mutation lifecycle
========================================================= */

describe("Growth versioned mutation receipt lifecycle", () => {
  it("records the advanced entity version in the update receipt", () => {
    const creation = prepareCreation();

    const update =
      prepareUpdate(creation.entity);

    expect(creation.entity.version).toBe(1);
    expect(update.entity.version).toBe(2);

    expect(update.receipt.result).toEqual({
      entityId: identity.documentId,
      version: 2,
      changed: true,
    });
  });

  it("preserves the creation result after the entity changes", () => {
    const creation = prepareCreation();

    const update =
      prepareUpdate(creation.entity);

    expect(update.entity.version).toBe(2);

    expect(
      resolveGrowthStoredOperationReceipt(
        creation.receipt,
        creationLookup,
        findResultSchema,
      ),
    ).toEqual({
      state: "replay",
      result: {
        entityId: identity.documentId,
        version: 1,
        changed: true,
      },
    });
  });

  it("replays a successful update despite its now-stale expected version", () => {
    const creation = prepareCreation();

    const update =
      prepareUpdate(creation.entity);

    const resolution =
      resolveGrowthStoredOperationReceipt(
        update.receipt,
        update.lookup,
        findResultSchema,
      );

    expect(resolution).toEqual({
      state: "replay",
      result: update.result,
    });

    expectDomainError(
      () =>
        resolveGrowthEntityUpdateMetadata({
          ...identity,
          stored: update.entity,
          expectedVersion: 1,
          changed: true,
          timestamp: updatedAt,
        }),
      "VERSION_CONFLICT",
    );
  });

  it("records a successful no-op without advancing the version", () => {
    const creation = prepareCreation();

    const update =
      prepareUpdate(creation.entity, false);

    expect(update.entity).toEqual(creation.entity);

    expect(update.receipt.result).toEqual({
      entityId: identity.documentId,
      version: 1,
      changed: false,
    });
  });

  it("replays the original no-op result", () => {
    const creation = prepareCreation();

    const update =
      prepareUpdate(creation.entity, false);

    expect(
      resolveGrowthStoredOperationReceipt(
        update.receipt,
        update.lookup,
        findResultSchema,
      ),
    ).toEqual({
      state: "replay",
      result: {
        entityId: identity.documentId,
        version: 1,
        changed: false,
      },
    });
  });
});

/* =========================================================
   Stored receipt corruption
========================================================= */

describe("Growth mutation receipt integrity failures", () => {
  it.each([
    { id: "different-operation" },
    { userId: "different-user" },
    { schemaVersion: 999 },
    { completedAt: "invalid" },
    { requestFingerprint: "invalid" },
    { result: null },
    { result: {} },
    {
      result: {
        entityId: "skill-1",
        version: 0,
        changed: true,
      },
    },
  ])("rejects corrupted stored receipt %j", (overrides) => {
    const { receipt } = prepareCreation();

    expectDomainError(
      () =>
        resolveGrowthStoredOperationReceipt(
          {
            ...receipt,
            ...overrides,
          },
          creationLookup,
          findResultSchema,
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects cross-user receipt replay", () => {
    const { receipt } = prepareCreation();

    expectDomainError(
      () =>
        resolveGrowthStoredOperationReceipt(
          receipt,
          {
            ...creationLookup,
            userId: "user-2",
          },
          findResultSchema,
        ),
      "INTEGRITY_ERROR",
    );
  });
});

/* =========================================================
   Failed preparation
========================================================= */

describe("Growth failed mutation preparation", () => {
  it("does not reach receipt construction when entity preparation fails", () => {
    const creation = prepareCreation();

    let receiptConstructed = false;

    function attemptMutation() {
      const metadata =
        resolveGrowthEntityUpdateMetadata({
          ...identity,
          stored: creation.entity,
          expectedVersion: 1,
          changed: true,
          timestamp: updatedAt,
        });

      prepareGrowthEntityDocument(
        {
          ...creation.entity,
          ...metadata,
          title: "",
        },
        entitySchema,
        metadata,
      );

      createGrowthOperationReceipt(
        {
          ...creationLookup,
          result: {
            entityId: metadata.id,
            version: metadata.version,
            changed: true,
          },
          completedAt: updatedAt,
        },
        growthEntityMutationResultSchema,
      );

      receiptConstructed = true;
    }

    expectDomainError(
      attemptMutation,
      "INTEGRITY_ERROR",
    );

    expect(receiptConstructed).toBe(false);
    expect(creation.entity.version).toBe(1);
    expect(creation.entity.title).toBe("Guitar");
  });

  it("does not modify an existing receipt when a retry conflicts", () => {
    const { receipt } = prepareCreation();

    const original =
      structuredClone(receipt);

    const resolution =
      resolveGrowthStoredOperationReceipt(
        receipt,
        {
          ...creationLookup,
          requestFingerprint:
            createGrowthRequestFingerprint(
              "skill.create",
              {
                title: "Piano",
                favorite: false,
              },
            ),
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

    expect(receipt).toEqual(original);
  });
});

/* =========================================================
   Immutability and determinism
========================================================= */

describe("Growth idempotent lifecycle immutability", () => {
  it("produces deterministic mutation preparation", () => {
    const first = prepareCreation();
    const second = prepareCreation();

    expect(first).toEqual(second);

    expect(first.entity).not.toBe(second.entity);

    expect(first.receipt).not.toBe(second.receipt);

    expect(first.receipt.result)
      .not.toBe(second.receipt.result);
  });

  it("supports frozen receipts during replay", () => {
    const creation = prepareCreation();

    Object.freeze(creation.receipt.result);
    Object.freeze(creation.receipt);

    expect(
      resolveGrowthStoredOperationReceipt(
        creation.receipt,
        creationLookup,
        findResultSchema,
      ),
    ).toEqual({
      state: "replay",
      result: creation.result,
    });
  });

  it("returns independent replay results", () => {
    const { receipt } = prepareCreation();

    const first =
      resolveGrowthStoredOperationReceipt(
        receipt,
        creationLookup,
        findResultSchema,
      );

    const second =
      resolveGrowthStoredOperationReceipt(
        receipt,
        creationLookup,
        findResultSchema,
      );

    expect(first).toEqual(second);

    if (
      first.state !== "replay" ||
      second.state !== "replay"
    ) {
      throw new Error("Expected successful receipt replay.");
    }

    expect(first.result).not.toBe(second.result);
    expect(first.result).not.toBe(receipt.result);
  });
});
