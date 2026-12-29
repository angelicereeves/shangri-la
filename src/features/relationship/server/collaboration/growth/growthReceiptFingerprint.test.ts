import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import { createHash } from "node:crypto";

import {
  createGrowthRequestFingerprint,
} from "@/features/growth/persistence/requestFingerprint";

import {
  createGrowthOperationReceipt,
  resolveGrowthStoredOperationReceipt,
  assertNoGrowthOperationReceiptConflict,
} from "@/features/growth/persistence/operationReceipts";

import {
  findGrowthMutationResultSchema,
} from "@/lib/validation/growth/mutationResultRegistry";

import {
  growthRequestFingerprintSchema,
} from "@/lib/validation/growth/receipts";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthCollaborativeMutationIdentity,
} from "./growthMutationIdentity";

import {
  createGrowthCollaborativeReceiptFingerprint,
  type GrowthCollaborativeReceiptFingerprintInput,
} from "./growthReceiptFingerprint";

const BASE_INPUT = {
  actorUserId: "collaborator-a",
  ownerUserId: "owner-a",
  mutationId: "mutation-a",
  operationType: "skill.updateSkill",
  payload: {
    skillId: "skill-a",
    expectedVersion: 1,
    changes: {
      title: "Updated skill",
      description: "Updated description",
    },
  },
} satisfies GrowthCollaborativeReceiptFingerprintInput;

function fingerprint(
  overrides: Partial<
    GrowthCollaborativeReceiptFingerprintInput
  > = {},
): string {
  return createGrowthCollaborativeReceiptFingerprint({
    ...BASE_INPUT,
    ...overrides,
  });
}

function ownerFingerprint(): string {
  return createGrowthRequestFingerprint(
    BASE_INPUT.operationType,
    BASE_INPUT.payload,
  );
}

function createReceipt(
  requestFingerprint: string,
  changed = true,
) {
  const identity =
    createGrowthCollaborativeMutationIdentity(BASE_INPUT);

  const schema = findGrowthMutationResultSchema(
    BASE_INPUT.operationType,
  );

  if (!schema) {
    throw new Error("Missing test result schema.");
  }

  return createGrowthOperationReceipt(
    {
      userId: BASE_INPUT.ownerUserId,
      operationId: identity.operationId,
      operationType: BASE_INPUT.operationType,
      requestFingerprint,
      result: {
        entityId: "skill-a",
        version: changed ? 2 : 1,
        changed,
      },
      completedAt: "2026-12-29T10:00:00.000Z",
    },
    schema,
  );
}

function resolveReceipt(
  receipt: unknown,
  requestFingerprint: string,
) {
  const identity =
    createGrowthCollaborativeMutationIdentity(BASE_INPUT);

  return resolveGrowthStoredOperationReceipt(
    receipt,
    {
      userId: BASE_INPUT.ownerUserId,
      operationId: identity.operationId,
      operationType: BASE_INPUT.operationType,
      requestFingerprint,
    },
    findGrowthMutationResultSchema,
  );
}

/* =========================================================
   Fingerprint persistence contract
========================================================= */

describe("Collaborative Growth receipt fingerprint contract", () => {
  it("produces a canonical SHA-256 fingerprint", () => {
    const result = fingerprint();

    expect(result).toMatch(/^[a-f0-9]{64}$/);

    expect(
      growthRequestFingerprintSchema.safeParse(result).success,
    ).toBe(true);
  });

  it("preserves the versioned fingerprint namespace", () => {
    const identity =
      createGrowthCollaborativeMutationIdentity(BASE_INPUT);

    const expected = createHash("sha256")
      .update(
        JSON.stringify([
          "growth-collaborative-receipt-fingerprint-v1",
          BASE_INPUT.actorUserId,
          BASE_INPUT.ownerUserId,
          identity.relationshipReceiptId,
          identity.operationId,
          ownerFingerprint(),
        ]),
        "utf8",
      )
      .digest("hex");

    expect(fingerprint()).toBe(expected);
  });

  it("separates owner and collaborative fingerprints", () => {
    expect(fingerprint()).not.toBe(ownerFingerprint());
  });

  it("separates fingerprints from operation identities", () => {
    const identity =
      createGrowthCollaborativeMutationIdentity(BASE_INPUT);

    expect(fingerprint())
      .not.toBe(identity.operationId);

    expect(fingerprint())
      .not.toBe(identity.relationshipReceiptId);
  });

  it("does not embed readable private payload values", () => {
    const result = fingerprint();

    expect(result).not.toContain("Updated skill");
    expect(result).not.toContain("Updated description");
    expect(result).not.toContain(BASE_INPUT.actorUserId);
    expect(result).not.toContain(BASE_INPUT.ownerUserId);
  });
});

/* =========================================================
   Determinism and canonical normalization
========================================================= */

describe("Collaborative Growth fingerprint determinism", () => {
  it("produces identical results across independent calls", () => {
    expect(fingerprint()).toBe(fingerprint());
  });

  it("remains stable across repeated transaction attempts", () => {
    const expected = fingerprint();

    for (let attempt = 0; attempt < 100; attempt++) {
      expect(fingerprint()).toBe(expected);
    }
  });

  it("ignores root payload property ordering", () => {
    expect(
      fingerprint({
        payload: {
          changes: BASE_INPUT.payload.changes,
          expectedVersion: 1,
          skillId: "skill-a",
        },
      }),
    ).toBe(fingerprint());
  });

  it("ignores nested payload property ordering", () => {
    expect(
      fingerprint({
        payload: {
          ...BASE_INPUT.payload,
          changes: {
            description: "Updated description",
            title: "Updated skill",
          },
        },
      }),
    ).toBe(fingerprint());
  });

  it("preserves canonical omission of undefined properties", () => {
    expect(
      fingerprint({
        payload: {
          ...BASE_INPUT.payload,
          changes: {
            ...BASE_INPUT.payload.changes,
            unused: undefined,
          },
        },
      }),
    ).toBe(fingerprint());
  });

  it("distinguishes null from omitted properties", () => {
    const omitted = fingerprint({
      payload: {
        ...BASE_INPUT.payload,
        changes: {
          title: "Updated skill",
        },
      },
    });

    const cleared = fingerprint({
      payload: {
        ...BASE_INPUT.payload,
        changes: {
          title: "Updated skill",
          description: null,
        },
      },
    });

    expect(omitted).not.toBe(cleared);
  });

  it("does not mutate the supplied payload", () => {
    const payload = structuredClone(BASE_INPUT.payload);
    const original = structuredClone(payload);

    fingerprint({ payload });

    expect(payload).toEqual(original);
  });
});

/* =========================================================
   Identity isolation
========================================================= */

describe("Collaborative Growth fingerprint identity isolation", () => {
  it.each([
    {
      actorUserId: "collaborator-b",
    },
    {
      ownerUserId: "owner-b",
    },
    {
      mutationId: "mutation-b",
    },
  ])("isolates changed identity %j", (overrides) => {
    expect(fingerprint(overrides))
      .not.toBe(fingerprint());
  });

  it("distinguishes reversed actor and owner roles", () => {
    expect(
      fingerprint({
        actorUserId: BASE_INPUT.ownerUserId,
        ownerUserId: BASE_INPUT.actorUserId,
      }),
    ).not.toBe(fingerprint());
  });

  it("distinguishes different canonical operation types", () => {
    expect(
      fingerprint({
        operationType: "skill.archiveSkill",
      }),
    ).not.toBe(fingerprint());
  });

  it("distinguishes different target entities", () => {
    expect(
      fingerprint({
        payload: {
          ...BASE_INPUT.payload,
          skillId: "skill-b",
        },
      }),
    ).not.toBe(fingerprint());
  });

  it("distinguishes different expected versions", () => {
    expect(
      fingerprint({
        payload: {
          ...BASE_INPUT.payload,
          expectedVersion: 2,
        },
      }),
    ).not.toBe(fingerprint());
  });

  it("distinguishes different title updates", () => {
    expect(
      fingerprint({
        payload: {
          ...BASE_INPUT.payload,
          changes: {
            ...BASE_INPUT.payload.changes,
            title: "Another title",
          },
        },
      }),
    ).not.toBe(fingerprint());
  });

  it("distinguishes different description updates", () => {
    expect(
      fingerprint({
        payload: {
          ...BASE_INPUT.payload,
          changes: {
            ...BASE_INPUT.payload.changes,
            description: "Another description",
          },
        },
      }),
    ).not.toBe(fingerprint());
  });

  it("preserves array ordering in canonical payloads", () => {
    const first = fingerprint({
      payload: {
        values: ["a", "b"],
      },
    });

    const second = fingerprint({
      payload: {
        values: ["b", "a"],
      },
    });

    expect(first).not.toBe(second);
  });
});

/* =========================================================
   Canonical receipt compatibility
========================================================= */

describe("Collaborative Growth receipt compatibility", () => {
  it("constructs a valid canonical Growth receipt", () => {
    const receipt = createReceipt(fingerprint());

    expect(receipt).toMatchObject({
      userId: BASE_INPUT.ownerUserId,
      operationType: BASE_INPUT.operationType,
      requestFingerprint: fingerprint(),
      result: {
        entityId: "skill-a",
        version: 2,
        changed: true,
      },
    });
  });

  it("preserves canonical receipt resolution", () => {
    const receipt = createReceipt(fingerprint());

    expect(
      resolveReceipt(receipt, fingerprint()),
    ).toEqual({
      state: "replay",
      result: {
        entityId: "skill-a",
        version: 2,
        changed: true,
      },
    });
  });

  it("supports canonical no-op receipts", () => {
    const receipt = createReceipt(
      fingerprint(),
      false,
    );

    expect(
      resolveReceipt(receipt, fingerprint()),
    ).toEqual({
      state: "replay",
      result: {
        entityId: "skill-a",
        version: 1,
        changed: false,
      },
    });
  });

  it("preserves ordinary owner receipt replay", () => {
    const receipt = createReceipt(ownerFingerprint());

    expect(
      resolveReceipt(receipt, ownerFingerprint()),
    ).toMatchObject({
      state: "replay",
    });
  });

  it("preserves missing receipt resolution", () => {
    expect(
      resolveReceipt(undefined, fingerprint()),
    ).toEqual({
      state: "not-found",
    });
  });
});

/* =========================================================
   Owner and collaborator collision protection
========================================================= */

describe("Collaborative Growth receipt domain separation", () => {
  it("prevents owner replay of a collaborative receipt", () => {
    const receipt = createReceipt(fingerprint());

    expect(
      resolveReceipt(receipt, ownerFingerprint()),
    ).toEqual({
      state: "conflict",
    });
  });

  it("prevents owner replay of a collaborative no-op receipt", () => {
    const receipt = createReceipt(
      fingerprint(),
      false,
    );

    expect(
      resolveReceipt(receipt, ownerFingerprint()),
    ).toEqual({
      state: "conflict",
    });
  });

  it("distinguishes an existing owner-generated receipt", () => {
    const receipt = createReceipt(ownerFingerprint());

    expect(
      resolveReceipt(receipt, fingerprint()),
    ).toEqual({
      state: "conflict",
    });
  });

  it("enforces the existing owner-side conflict contract", () => {
    const receipt = createReceipt(fingerprint());

    const resolution = resolveReceipt(
      receipt,
      ownerFingerprint(),
    );

    let capturedError: unknown;

    try {
      assertNoGrowthOperationReceiptConflict(resolution);
    } catch (error) {
      capturedError = error;
    }

    expect(capturedError)
      .toBeInstanceOf(GrowthDomainError);

    expect(capturedError).toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });
  });

  it("rejects changed collaborative payloads", () => {
    const receipt = createReceipt(fingerprint());

    const changedFingerprint = fingerprint({
      payload: {
        ...BASE_INPUT.payload,
        expectedVersion: 2,
      },
    });

    expect(
      resolveReceipt(receipt, changedFingerprint),
    ).toEqual({
      state: "conflict",
    });
  });

  it("rejects a fingerprint belonging to another collaborator", () => {
    const receipt = createReceipt(fingerprint());

    expect(
      resolveReceipt(
        receipt,
        fingerprint({
          actorUserId: "collaborator-b",
        }),
      ),
    ).toEqual({
      state: "conflict",
    });
  });
});

/* =========================================================
   Invalid input rejection
========================================================= */

describe("Collaborative Growth fingerprint validation", () => {
  it.each([
    { actorUserId: "" },
    { actorUserId: "invalid/path" },
    { ownerUserId: "" },
    { ownerUserId: "invalid/path" },
    { mutationId: "" },
    { mutationId: "invalid/path" },
    { actorUserId: BASE_INPUT.ownerUserId },
  ])("rejects invalid identity %j", (overrides) => {
    expect(() => fingerprint(overrides))
      .toThrow(GrowthDomainError);
  });

  it("rejects an unsupported canonical operation type", () => {
    expect(() =>
      fingerprint({
        operationType:
          "invalid.operation" as typeof BASE_INPUT.operationType,
      }),
    ).toThrow(GrowthDomainError);
  });

  it.each([
    null,
    undefined,
    123,
    "invalid",
    [],
    new Date(),
    new Map(),
    { value: NaN },
    { value: Infinity },
    { value: BigInt(1) },
    { value: Symbol("invalid") },
    { value: () => undefined },
  ])("rejects unsupported payload %s", (payload) => {
    expect(() =>
      fingerprint({ payload }),
    ).toThrow(GrowthDomainError);
  });

  it("rejects circular payload structures", () => {
    const payload: Record<string, unknown> = {};

    payload.circular = payload;

    expect(() =>
      fingerprint({ payload }),
    ).toThrow(GrowthDomainError);
  });

  it("does not alter valid fingerprints after invalid input", () => {
    const original = fingerprint();

    expect(() =>
      fingerprint({
        actorUserId: "invalid/path",
      }),
    ).toThrow(GrowthDomainError);

    expect(fingerprint()).toBe(original);
  });
});
