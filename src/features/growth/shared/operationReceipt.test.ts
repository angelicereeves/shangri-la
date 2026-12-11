import { describe, expect, it } from "vitest";

import type {
  GrowthOperationReceipt,
  GrowthEntityMutationResult,
} from "@/types/growth/operations";

import {
  resolveGrowthOperationReceipt,
} from "./operationReceipt";

import type {
  GrowthReceiptLookup,
} from "./operationReceipt";

const lookup: GrowthReceiptLookup = {
  userId: "user-1",
  operationId: "operation-1",
  operationType: "skill.create",
  requestFingerprint: "fingerprint-1",
};

const receipt: GrowthOperationReceipt<
  "skill.create",
  GrowthEntityMutationResult
> = {
  id: "operation-1",
  userId: "user-1",
  schemaVersion: 1,
  operationType: "skill.create",
  requestFingerprint: "fingerprint-1",
  result: {
    entityId: "skill-1",
    version: 1,
    changed: true,
  },
  completedAt: "2026-12-11T12:00:00.000Z",
};

describe("Growth operation receipt resolution", () => {
  it("identifies operations without receipts", () => {
    expect(
      resolveGrowthOperationReceipt(
        undefined,
        lookup,
      ),
    ).toEqual({
      state: "not-found",
    });
  });

  it("replays identical completed operations", () => {
    expect(
      resolveGrowthOperationReceipt(receipt, lookup),
    ).toEqual({
      state: "replay",
      result: receipt.result,
    });
  });

  it("rejects changed request fingerprints", () => {
    expect(
      resolveGrowthOperationReceipt(receipt, {
        ...lookup,
        requestFingerprint: "different",
      }),
    ).toEqual({
      state: "conflict",
    });
  });

  it("rejects changed operation types", () => {
    expect(
      resolveGrowthOperationReceipt(receipt, {
        ...lookup,
        operationType: "skill.update",
      }),
    ).toEqual({
      state: "conflict",
    });
  });

  it("rejects inconsistent operation identifiers", () => {
    expect(() =>
      resolveGrowthOperationReceipt(receipt, {
        ...lookup,
        operationId: "different",
      }),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects inconsistent receipt ownership", () => {
    expect(() =>
      resolveGrowthOperationReceipt(receipt, {
        ...lookup,
        userId: "different-user",
      }),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("preserves the original result version", () => {
    const resolution =
      resolveGrowthOperationReceipt(receipt, lookup);

    expect(resolution.state).toBe("replay");

    if (resolution.state === "replay") {
      expect(resolution.result.version).toBe(1);
    }
  });

  it("produces consistent repeated replay results", () => {
    const first =
      resolveGrowthOperationReceipt(receipt, lookup);

    const second =
      resolveGrowthOperationReceipt(receipt, lookup);

    expect(first).toEqual(second);
  });

  it("does not mutate the supplied receipt or lookup", () => {
    const frozenReceipt = Object.freeze({
      ...receipt,
      result: Object.freeze({ ...receipt.result }),
    });

    const frozenLookup = Object.freeze({ ...lookup });

    const before = JSON.stringify({
      frozenReceipt,
      frozenLookup,
    });

    resolveGrowthOperationReceipt(
      frozenReceipt,
      frozenLookup,
    );

    expect(
      JSON.stringify({
        frozenReceipt,
        frozenLookup,
      }),
    ).toBe(before);
  });
});
