import {
  describe,
  expect,
  it,
} from "vitest";

import { z } from "zod";

import {
  createGrowthOperationReceipt,
  resolveGrowthStoredOperationReceipt,
} from "./operationReceipts";

import {
  createGrowthRequestFingerprint,
} from "./requestFingerprint";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

const operationType = "skill.create" as const;

const requestFingerprint =
  createGrowthRequestFingerprint(
    operationType,
    {
      title: "Guitar",
    },
  );

const base = {
  userId: "user-1",
  operationId: "operation-1",
  operationType,
  requestFingerprint,
  completedAt: "2026-12-11T12:00:00.000Z",
};

function expectIntegrityError(
  action: () => unknown,
): void {
  expect(action).toThrow(GrowthDomainError);

  expect(action).toThrow(
    expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }),
  );
}

describe("Growth receipt schema stability", () => {
  it("accepts a stable result schema", () => {
    const schema = z.strictObject({
      count: z.number(),
    });

    const receipt = createGrowthOperationReceipt(
      {
        ...base,
        result: {
          count: 1,
        },
      },
      schema,
    );

    expect(receipt.result).toEqual({
      count: 1,
    });
  });

  it("accepts stable string normalization", () => {
    const schema = z.strictObject({
      title: z.string().trim(),
    });

    const receipt = createGrowthOperationReceipt(
      {
        ...base,
        result: {
          title: "  Guitar  ",
        },
      },
      schema,
    );

    expect(receipt.result).toEqual({
      title: "Guitar",
    });
  });

  it("accepts stable default values", () => {
    const schema = z.strictObject({
      changed: z.boolean().default(false),
    });

    const receipt = createGrowthOperationReceipt(
      {
        ...base,
        result: {},
      },
      schema,
    );

    expect(receipt.result).toEqual({
      changed: false,
    });
  });

  it("rejects incrementing transformations", () => {
    const schema = z.strictObject({
      count: z.number().transform(
        (value) => value + 1,
      ),
    });

    expectIntegrityError(() =>
      createGrowthOperationReceipt(
        {
          ...base,
          result: {
            count: 1,
          },
        },
        schema,
      ),
    );
  });

  it("rejects decrementing transformations", () => {
    const schema = z.strictObject({
      count: z.number().transform(
        (value) => value - 1,
      ),
    });

    expectIntegrityError(() =>
      createGrowthOperationReceipt(
        {
          ...base,
          result: {
            count: 10,
          },
        },
        schema,
      ),
    );
  });

  it("rejects unstable string transformations", () => {
    const schema = z.strictObject({
      title: z.string().transform(
        (value) => `${value}!`,
      ),
    });

    expectIntegrityError(() =>
      createGrowthOperationReceipt(
        {
          ...base,
          result: {
            title: "Guitar",
          },
        },
        schema,
      ),
    );
  });

  it("rejects unstable boolean transformations", () => {
    const schema = z.strictObject({
      changed: z.boolean().transform(
        (value) => !value,
      ),
    });

    expectIntegrityError(() =>
      createGrowthOperationReceipt(
        {
          ...base,
          result: {
            changed: true,
          },
        },
        schema,
      ),
    );
  });

  it("rejects unstable array ordering", () => {
    const schema = z.strictObject({
      items: z.array(z.string()).transform(
        (items) => [...items].reverse(),
      ),
    });

    expectIntegrityError(() =>
      createGrowthOperationReceipt(
        {
          ...base,
          result: {
            items: ["first", "second"],
          },
        },
        schema,
      ),
    );
  });

  it("rejects unstable nested transformations", () => {
    const schema = z.strictObject({
      statistics: z.strictObject({
        count: z.number().transform(
          (value) => value + 1,
        ),
      }),
    });

    expectIntegrityError(() =>
      createGrowthOperationReceipt(
        {
          ...base,
          result: {
            statistics: {
              count: 1,
            },
          },
        },
        schema,
      ),
    );
  });

  it("preserves stable results during repeated replay", () => {
    const schema = z.strictObject({
      title: z.string().trim(),
      changed: z.boolean().default(false),
    });

    const receipt = createGrowthOperationReceipt(
      {
        ...base,
        result: {
          title: "  Guitar  ",
        },
      },
      schema,
    );

    const lookup = {
      userId: base.userId,
      operationId: base.operationId,
      operationType,
      requestFingerprint,
    };

    for (let index = 0; index < 100; index++) {
      const resolution =
        resolveGrowthStoredOperationReceipt(
          receipt,
          lookup,
          (operation) =>
            operation === operationType
              ? schema
              : undefined,
        );

      expect(resolution).toEqual({
        state: "replay",
        result: {
          title: "Guitar",
          changed: false,
        },
      });
    }
  });
});
