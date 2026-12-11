import {
  describe,
  expect,
  it,
} from "vitest";

import { z } from "zod";

import {
  growthRequestFingerprintSchema,
  createGrowthOperationReceiptSchema,
} from "./receipts";

import {
  growthEntityMutationResultSchema,
} from "./operations";

const schema = createGrowthOperationReceiptSchema(
  "skill.create",
  growthEntityMutationResultSchema,
);

const receipt = {
  id: "operation-1",
  userId: "user-1",
  schemaVersion: 1,
  operationType: "skill.create",
  requestFingerprint: "a".repeat(64),
  completedAt: "2026-12-11T12:00:00.000Z",
  result: {
    entityId: "skill-1",
    version: 1,
    changed: true,
  },
};

/* =========================================================
   Fingerprints
========================================================= */

describe("Growth request fingerprint validation", () => {
  it.each([
    "a".repeat(64),
    "0".repeat(64),
    "0123456789abcdef".repeat(4),
  ])("accepts valid SHA-256 fingerprints", (value) => {
    expect(
      growthRequestFingerprintSchema.safeParse(value)
        .success,
    ).toBe(true);
  });

  it.each([
    "",
    "a".repeat(63),
    "a".repeat(65),
    "A".repeat(64),
    "g".repeat(64),
    " ".repeat(64),
    "a".repeat(64) + "\n",
    null,
    undefined,
    123,
  ])("rejects invalid fingerprints %s", (value) => {
    expect(
      growthRequestFingerprintSchema.safeParse(value)
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   Receipt structure
========================================================= */

describe("Growth operation receipt validation", () => {
  it("accepts a valid operation receipt", () => {
    expect(schema.parse(receipt)).toEqual(receipt);
  });

  it.each([
    "id",
    "userId",
    "schemaVersion",
    "operationType",
    "requestFingerprint",
    "completedAt",
    "result",
  ])("rejects missing receipt field %s", (field) => {
    const incomplete: Record<string, unknown> = {
      ...receipt,
    };

    delete incomplete[field];

    expect(
      schema.safeParse(incomplete).success,
    ).toBe(false);
  });

  it("rejects unknown receipt fields", () => {
    expect(
      schema.safeParse({
        ...receipt,
        unexpected: true,
      }).success,
    ).toBe(false);
  });

  it("rejects mismatched operation types", () => {
    expect(
      schema.safeParse({
        ...receipt,
        operationType: "skill.update",
      }).success,
    ).toBe(false);
  });

  it.each([
    0,
    2,
    -1,
    "1",
    null,
  ])("rejects unsupported schema version %s", (value) => {
    expect(
      schema.safeParse({
        ...receipt,
        schemaVersion: value,
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    "invalid/id",
    "__reserved__",
    " leading",
    "trailing ",
  ])("rejects invalid operation identifiers %s", (id) => {
    expect(
      schema.safeParse({
        ...receipt,
        id,
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    "invalid/id",
    "__reserved__",
  ])("rejects invalid owner identifiers %s", (userId) => {
    expect(
      schema.safeParse({
        ...receipt,
        userId,
      }).success,
    ).toBe(false);
  });

  it.each([
    "invalid",
    "2026-12-11T13:00:00.000+01:00",
    "2026-12-11T12:00:00Z",
    "2026-02-30T12:00:00.000Z",
    "0000-01-01T12:00:00.000Z",
  ])("rejects invalid completion timestamp %s", (completedAt) => {
    expect(
      schema.safeParse({
        ...receipt,
        completedAt,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Operation-specific results
========================================================= */

describe("Growth receipt result validation", () => {
  it("accepts unchanged mutation results", () => {
    expect(
      schema.safeParse({
        ...receipt,
        result: {
          ...receipt.result,
          changed: false,
        },
      }).success,
    ).toBe(true);
  });

  it.each([
    null,
    [],
    {},
    "result",
    {
      entityId: "skill-1",
      version: 0,
      changed: true,
    },
    {
      entityId: "skill-1",
      version: 1,
      changed: "true",
    },
    {
      entityId: "skill-1",
      version: 1,
      changed: true,
      unexpected: true,
    },
  ])("rejects invalid operation results %j", (result) => {
    expect(
      schema.safeParse({
        ...receipt,
        result,
      }).success,
    ).toBe(false);
  });

  it("supports different operation-specific results", () => {
    const customSchema =
      createGrowthOperationReceiptSchema(
        "practice.stop",
        z.strictObject({
          sessionId: z.string().min(1),
          durationMilliseconds:
            z.number().int().nonnegative(),
        }),
      );

    expect(
      customSchema.safeParse({
        ...receipt,
        operationType: "practice.stop",
        result: {
          sessionId: "session-1",
          durationMilliseconds: 60000,
        },
      }).success,
    ).toBe(true);

    expect(
      customSchema.safeParse({
        ...receipt,
        operationType: "practice.stop",
      }).success,
    ).toBe(false);
  });

  it("rejects malformed operation schema definitions", () => {
    expect(() =>
      createGrowthOperationReceiptSchema(
        "skill.",
        growthEntityMutationResultSchema,
      ),
    ).toThrow();
  });
});
