import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createGrowthOperationReceiptSchema,
} from "@/lib/validation/growth/receipts";

import {
  growthEntityMutationResultSchema,
} from "@/lib/validation/growth/operations";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  parseGrowthStoredReceipt,
} from "./receiptIntegrity";

const schema = createGrowthOperationReceiptSchema(
  "skill.create",
  growthEntityMutationResultSchema,
);

const expectation = {
  operationId: "operation-1",
  userId: "user-1",
};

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

function parse(value: unknown) {
  return parseGrowthStoredReceipt(
    value,
    schema,
    expectation,
  );
}

function expectIntegrityFailure(value: unknown): void {
  expect(() => parse(value)).toThrow(
    GrowthDomainError,
  );

  expect(() => parse(value)).toThrow(
    expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }),
  );
}

describe("Growth stored receipt integrity", () => {
  it("returns a validated receipt", () => {
    expect(parse(receipt)).toEqual(receipt);
  });

  it("rejects receipt identity mismatches", () => {
    expectIntegrityFailure({
      ...receipt,
      id: "operation-2",
    });
  });

  it("rejects receipt ownership mismatches", () => {
    expectIntegrityFailure({
      ...receipt,
      userId: "user-2",
    });
  });

  it("rejects mismatched operation types", () => {
    expectIntegrityFailure({
      ...receipt,
      operationType: "skill.update",
    });
  });

  it("rejects corrupted result data", () => {
    expectIntegrityFailure({
      ...receipt,
      result: {
        ...receipt.result,
        version: -1,
      },
    });
  });

  it("rejects corrupted request fingerprints", () => {
    expectIntegrityFailure({
      ...receipt,
      requestFingerprint: "invalid",
    });
  });

  it("rejects corrupted completion timestamps", () => {
    expectIntegrityFailure({
      ...receipt,
      completedAt: "invalid",
    });
  });

  it.each([
    null,
    undefined,
    {},
    [],
    "receipt",
    123,
  ])("rejects invalid stored receipt %j", (value) => {
    expectIntegrityFailure(value);
  });

  it.each([
    { operationId: "", userId: "user-1" },
    { operationId: "operation-1", userId: "" },
    { operationId: "invalid/id", userId: "user-1" },
    { operationId: "operation-1", userId: "invalid/id" },
  ])("rejects invalid expectations %j", (invalid) => {
    expect(() =>
      parseGrowthStoredReceipt(
        receipt,
        schema,
        invalid,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("does not mutate the supplied receipt", () => {
    const frozen = Object.freeze({
      ...receipt,
      result: Object.freeze({
        ...receipt.result,
      }),
    });

    expect(parse(frozen)).toEqual(receipt);
    expect(frozen).toEqual(receipt);
  });

  it("does not mutate identity expectations", () => {
    const frozen = Object.freeze({
      ...expectation,
    });

    expect(
      parseGrowthStoredReceipt(
        receipt,
        schema,
        frozen,
      ),
    ).toEqual(receipt);

    expect(frozen).toEqual(expectation);
  });

  it("returns independently parsed result data", () => {
    const parsed = parse(receipt);

    expect(parsed).not.toBe(receipt);
    expect(parsed.result).not.toBe(receipt.result);
  });
});
