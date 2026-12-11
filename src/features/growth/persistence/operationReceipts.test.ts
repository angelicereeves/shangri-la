import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { z } from "zod";

import {
  growthEntityMutationResultSchema,
} from "@/lib/validation/growth/operations";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import {
  createGrowthRequestFingerprint,
} from "./requestFingerprint";

import {
  createGrowthOperationReceipt,
  resolveGrowthStoredOperationReceipt,
  assertNoGrowthOperationReceiptConflict,
} from "./operationReceipts";

const completedAt =
  "2026-12-11T12:00:00.000Z";

const payload = {
  title: "Guitar",
  favorite: false,
};

const result = {
  entityId: "skill-1",
  version: 1,
  changed: true,
};

const lookup = {
  userId: "user-1",
  operationId: "operation-1",
  operationType: "skill.create" as const,

  requestFingerprint:
    createGrowthRequestFingerprint(
      "skill.create",
      payload,
    ),
};

const practiceResultSchema = z.strictObject({
  sessionId: z.string().min(1),

  durationMilliseconds:
    z.number().int().nonnegative(),
});

function findResultSchema(
  operationType: GrowthOperationType,
): z.ZodType<object> | undefined {
  switch (operationType) {
    case "skill.create":
    case "skill.update":
      return growthEntityMutationResultSchema;

    case "practice.stop":
      return practiceResultSchema;

    default:
      return undefined;
  }
}

function createReceipt() {
  return createGrowthOperationReceipt(
    {
      ...lookup,
      result,
      completedAt,
    },
    growthEntityMutationResultSchema,
  );
}

function resolve(stored: unknown) {
  return resolveGrowthStoredOperationReceipt(
    stored,
    lookup,
    findResultSchema,
  );
}

function expectIntegrityFailure(
  callback: () => unknown,
): void {
  expect(callback).toThrow(
    expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }),
  );
}

/* =========================================================
   Receipt construction
========================================================= */

describe("Growth operation receipt construction", () => {
  it("constructs complete validated receipts", () => {
    expect(createReceipt()).toEqual({
      id: lookup.operationId,
      userId: lookup.userId,
      schemaVersion: 1,
      operationType: lookup.operationType,
      requestFingerprint: lookup.requestFingerprint,
      result,
      completedAt,
    });
  });

  it("generates a canonical completion timestamp", () => {
    const receipt = createGrowthOperationReceipt(
      {
        ...lookup,
        result,
      },
      growthEntityMutationResultSchema,
    );

    expect(receipt.completedAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
  });

  it("preserves unchanged mutation results", () => {
    const receipt = createGrowthOperationReceipt(
      {
        ...lookup,
        result: {
          ...result,
          changed: false,
        },
        completedAt,
      },
      growthEntityMutationResultSchema,
    );

    expect(receipt.result.changed).toBe(false);
  });

  it("rejects invalid mutation results", () => {
    expectIntegrityFailure(() =>
      createGrowthOperationReceipt(
        {
          ...lookup,
          result: {
            ...result,
            version: 0,
          },
          completedAt,
        },
        growthEntityMutationResultSchema,
      ),
    );
  });

  it.each([
    { userId: "" },
    { operationId: "" },
    { operationId: "invalid/id" },
    { requestFingerprint: "invalid" },
    { completedAt: "invalid" },
    {
      completedAt:
        "2026-12-11T13:00:00.000+01:00",
    },
  ])("rejects invalid construction metadata %j", (override) => {
    expectIntegrityFailure(() =>
      createGrowthOperationReceipt(
        {
          ...lookup,
          result,
          completedAt,
          ...override,
        },
        growthEntityMutationResultSchema,
      ),
    );
  });

  it("returns independent result data", () => {
    const receipt = createReceipt();

    expect(receipt.result).toEqual(result);
    expect(receipt.result).not.toBe(result);
  });

  it("omits undefined optional result properties", () => {
    const schema = z.strictObject({
      entityId: z.string(),
      notes: z.string().optional(),
    });

    const receipt = createGrowthOperationReceipt(
      {
        ...lookup,
        completedAt,
        result: {
          entityId: "skill-1",
          notes: undefined,
        },
      },
      schema,
    );

    expect(receipt.result).toEqual({
      entityId: "skill-1",
    });
  });

  it("rejects unsupported persistence values", () => {
    expect(() =>
      createGrowthOperationReceipt(
        {
          ...lookup,
          completedAt,
          result: {
            value: new Date(),
          },
        },
        z.strictObject({
          value: z.date(),
        }),
      ),
    ).toThrow();
  });

  it("rejects oversized receipts", () => {
    expect(() =>
      createGrowthOperationReceipt(
        {
          ...lookup,
          completedAt,
          result: {
            text: "a".repeat(600 * 1024),
          },
        },
        z.strictObject({
          text: z.string(),
        }),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "LIMIT_EXCEEDED",
      }),
    );
  });
});

/* =========================================================
   Missing receipts
========================================================= */

describe("Growth missing operation receipts", () => {
  it("allows a mutation when no receipt exists", () => {
    expect(resolve(undefined)).toEqual({
      state: "not-found",
    });
  });

  it("does not consult stored result schemas for missing receipts", () => {
    const findSchema = vi.fn(findResultSchema);

    expect(
      resolveGrowthStoredOperationReceipt(
        undefined,
        lookup,
        findSchema,
      ),
    ).toEqual({
      state: "not-found",
    });

    expect(findSchema).not.toHaveBeenCalled();
  });

  it("does not treat null as a missing receipt", () => {
    expectIntegrityFailure(() => resolve(null));
  });

  it("does not treat empty documents as missing receipts", () => {
    expectIntegrityFailure(() => resolve({}));
  });
});

/* =========================================================
   Successful replay
========================================================= */

describe("Growth operation receipt replay", () => {
  it("replays the original mutation result", () => {
    expect(resolve(createReceipt())).toEqual({
      state: "replay",
      result,
    });
  });

  it("replays equivalent reordered payloads", () => {
    const reorderedFingerprint =
      createGrowthRequestFingerprint(
        "skill.create",
        {
          favorite: false,
          title: "Guitar",
        },
      );

    expect(
      resolveGrowthStoredOperationReceipt(
        createReceipt(),
        {
          ...lookup,
          requestFingerprint:
            reorderedFingerprint,
        },
        findResultSchema,
      ),
    ).toEqual({
      state: "replay",
      result,
    });
  });

  it("preserves the original result version", () => {
    expect(resolve(createReceipt())).toEqual({
      state: "replay",
      result: {
        ...result,
        version: 1,
      },
    });
  });

  it("produces stable repeated replays", () => {
    const receipt = createReceipt();

    const expected = resolve(receipt);

    for (let index = 0; index < 100; index++) {
      expect(resolve(receipt)).toEqual(expected);
    }
  });

  it("returns independently validated replay results", () => {
    const receipt = createReceipt();

    const resolution = resolve(receipt);

    expect(resolution.state).toBe("replay");

    if (resolution.state === "replay") {
      expect(resolution.result)
        .not.toBe(receipt.result);
    }
  });
});

/* =========================================================
   Conflicting operation reuse
========================================================= */

describe("Growth operation receipt conflicts", () => {
  it("rejects changed mutation payloads", () => {
    const changedFingerprint =
      createGrowthRequestFingerprint(
        "skill.create",
        {
          ...payload,
          title: "Piano",
        },
      );

    expect(
      resolveGrowthStoredOperationReceipt(
        createReceipt(),
        {
          ...lookup,
          requestFingerprint:
            changedFingerprint,
        },
        findResultSchema,
      ),
    ).toEqual({
      state: "conflict",
    });
  });

  it("rejects changed operation types", () => {
    expect(
      resolveGrowthStoredOperationReceipt(
        createReceipt(),
        {
          ...lookup,
          operationType: "skill.update",
        },
        findResultSchema,
      ),
    ).toEqual({
      state: "conflict",
    });
  });

  it("validates different operation-specific result shapes before reporting conflict", () => {
    const practiceReceipt =
      createGrowthOperationReceipt(
        {
          ...lookup,
          operationType: "practice.stop",
          requestFingerprint:
            createGrowthRequestFingerprint(
              "practice.stop",
              {
                timerId: "timer-1",
              },
            ),
          result: {
            sessionId: "session-1",
            durationMilliseconds: 60000,
          },
          completedAt,
        },
        practiceResultSchema,
      );

    expect(resolve(practiceReceipt)).toEqual({
      state: "conflict",
    });
  });

  it("maps conflicts to the existing domain error code", () => {
    expect(() =>
      assertNoGrowthOperationReceiptConflict({
        state: "conflict",
      }),
    ).toThrow(
      expect.objectContaining({
        code: "OPERATION_ID_CONFLICT",
      }),
    );
  });

  it("allows missing receipts through conflict enforcement", () => {
    expect(() =>
      assertNoGrowthOperationReceiptConflict({
        state: "not-found",
      }),
    ).not.toThrow();
  });

  it("allows replay results through conflict enforcement", () => {
    expect(() =>
      assertNoGrowthOperationReceiptConflict({
        state: "replay",
        result,
      }),
    ).not.toThrow();
  });
});

/* =========================================================
   Stored receipt corruption
========================================================= */

describe("Growth persisted receipt corruption", () => {
  it.each([
    { id: "operation-2" },
    { userId: "user-2" },
    { schemaVersion: 2 },
    { requestFingerprint: "invalid" },
    { completedAt: "invalid" },
    { operationType: "invalid.operation" },
    { unexpected: true },
    { result: undefined },
    { result: null },
    { result: {} },
  ])("rejects corrupted receipt metadata or result %j", (override) => {
    expectIntegrityFailure(() =>
      resolve({
        ...createReceipt(),
        ...override,
      }),
    );
  });

  it("rejects corrupted receipts even when fingerprints differ", () => {
    expectIntegrityFailure(() =>
      resolve({
        ...createReceipt(),
        requestFingerprint: "b".repeat(64),
        result: {
          ...result,
          version: -1,
        },
      }),
    );
  });

  it("rejects corrupted results belonging to another operation", () => {
    expectIntegrityFailure(() =>
      resolve({
        ...createReceipt(),
        operationType: "practice.stop",
        result: {
          sessionId: "session-1",
          durationMilliseconds: -1,
        },
      }),
    );
  });

  it("rejects unsupported stored operations", () => {
    expectIntegrityFailure(() =>
      resolve({
        ...createReceipt(),
        operationType: "skill.unknownOperation",
      }),
    );
  });

  it("rejects identity corruption before consulting result schemas", () => {
    const findSchema = vi.fn(findResultSchema);

    expectIntegrityFailure(() =>
      resolveGrowthStoredOperationReceipt(
        {
          ...createReceipt(),
          userId: "different-user",
        },
        lookup,
        findSchema,
      ),
    );

    expect(findSchema).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Lookup validation
========================================================= */

describe("Growth receipt lookup validation", () => {
  it.each([
    { userId: "" },
    { operationId: "" },
    { operationId: "invalid/id" },
    { requestFingerprint: "" },
    { requestFingerprint: "A".repeat(64) },
    { requestFingerprint: "a".repeat(63) },
  ])("rejects invalid lookups %j", (override) => {
    expect(() =>
      resolveGrowthStoredOperationReceipt(
        undefined,
        {
          ...lookup,
          ...override,
        },
        findResultSchema,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "VALIDATION_FAILED",
      }),
    );
  });
});

/* =========================================================
   Receipt lifecycle immutability
========================================================= */

describe("Growth receipt lifecycle immutability", () => {
  it("does not mutate construction inputs", () => {
    const input = Object.freeze({
      ...lookup,
      completedAt,
      result: Object.freeze({ ...result }),
    });

    const before = JSON.stringify(input);

    createGrowthOperationReceipt(
      input,
      growthEntityMutationResultSchema,
    );

    expect(JSON.stringify(input)).toBe(before);
  });

  it("does not mutate stored receipts or lookup inputs", () => {
    const receipt = Object.freeze({
      ...createReceipt(),
      result: Object.freeze({ ...result }),
    });

    const frozenLookup = Object.freeze({
      ...lookup,
    });

    const before = JSON.stringify({
      receipt,
      frozenLookup,
    });

    resolveGrowthStoredOperationReceipt(
      receipt,
      frozenLookup,
      findResultSchema,
    );

    expect(
      JSON.stringify({
        receipt,
        frozenLookup,
      }),
    ).toBe(before);
  });
});
