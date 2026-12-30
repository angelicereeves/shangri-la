import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  GROWTH_SCHEMA_VERSION,
} from "@/config/growth";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthRequestFingerprint,
} from "@/features/growth/persistence/requestFingerprint";

import {
  resolveGrowthStoredOperationReceipt,
} from "@/features/growth/persistence/operationReceipts";

import {
  findGrowthMutationResultSchema,
} from "@/lib/validation/growth/mutationResultRegistry";

import {
  growthOperationReceiptInspectionSchema,
} from "@/lib/validation/growth/receipts";

import {
  createGrowthCollaborativeMutationIdentity,
} from "./growthMutationIdentity";

import {
  createGrowthCollaborativeReceiptFingerprint,
} from "./growthReceiptFingerprint";

import {
  buildGrowthCollaborativeOperationReceipt,
  type GrowthCollaborativeReceiptConstructionInput,
} from "./growthReceiptConstruction";

const BASE_INPUT = {
  actorUserId: "collaborator-a",
  ownerUserId: "owner-a",
  mutationId: "mutation-a",
  operationType: "skill.updateSkill",
  payload: {
    entityId: "skill-a",
    expectedVersion: 1,
    changes: {
      title: "Updated skill",
    },
  },
  result: {
    entityId: "skill-a",
    version: 2,
    changed: true,
  },
  completedAt: "2026-12-29T10:00:00.000Z",
} satisfies GrowthCollaborativeReceiptConstructionInput;

function buildReceipt(
  overrides: Partial<
    GrowthCollaborativeReceiptConstructionInput
  > = {},
) {
  return buildGrowthCollaborativeOperationReceipt({
    ...BASE_INPUT,
    ...overrides,
  });
}

function expectIntegrityFailure(
  action: () => unknown,
): void {
  let capturedError: unknown;

  try {
    action();
  } catch (error) {
    capturedError = error;
  }

  expect(capturedError)
    .toBeInstanceOf(GrowthDomainError);

  expect(capturedError).toMatchObject({
    code: "INTEGRITY_ERROR",
  });
}

/* =========================================================
   Canonical receipt construction
========================================================= */

describe("Collaborative Growth receipt construction", () => {
  it("constructs the exact canonical receipt", () => {
    const identity =
      createGrowthCollaborativeMutationIdentity(
        BASE_INPUT,
      );

    const fingerprint =
      createGrowthCollaborativeReceiptFingerprint(
        BASE_INPUT,
      );

    expect(buildReceipt()).toEqual({
      id: identity.operationId,
      userId: BASE_INPUT.ownerUserId,
      schemaVersion: GROWTH_SCHEMA_VERSION,
      operationType: BASE_INPUT.operationType,
      requestFingerprint: fingerprint,
      result: BASE_INPUT.result,
      completedAt: BASE_INPUT.completedAt,
    });
  });

  it("satisfies the canonical receipt inspection schema", () => {
    expect(
      growthOperationReceiptInspectionSchema.safeParse(
        buildReceipt(),
      ).success,
    ).toBe(true);
  });

  it("uses the resource owner's identity", () => {
    const receipt = buildReceipt();

    expect(receipt.userId)
      .toBe(BASE_INPUT.ownerUserId);

    expect(receipt.userId)
      .not.toBe(BASE_INPUT.actorUserId);
  });

  it("uses the internal Growth operation identifier", () => {
    const identity =
      createGrowthCollaborativeMutationIdentity(
        BASE_INPUT,
      );

    const receipt = buildReceipt();

    expect(receipt.id)
      .toBe(identity.operationId);

    expect(receipt.id)
      .not.toBe(identity.relationshipReceiptId);

    expect(receipt.id)
      .not.toBe(BASE_INPUT.mutationId);
  });

  it("uses the supplied completion timestamp", () => {
    const completedAt =
      "2026-12-29T12:30:00.000Z";

    expect(
      buildReceipt({ completedAt }).completedAt,
    ).toBe(completedAt);
  });

  it("supports successful no-op results", () => {
    const result = {
      entityId: "skill-a",
      version: 1,
      changed: false,
    };

    expect(
      buildReceipt({ result }).result,
    ).toEqual(result);
  });

  it("does not persist the raw request payload", () => {
    const receipt = buildReceipt();

    expect(receipt).not.toHaveProperty("payload");
    expect(receipt).not.toHaveProperty("actorUserId");
    expect(receipt).not.toHaveProperty("mutationId");

    expect(JSON.stringify(receipt))
      .not.toContain("Updated skill");
  });
});

/* =========================================================
   Determinism and mutation isolation
========================================================= */

describe("Collaborative Growth receipt determinism", () => {
  it("constructs equivalent receipts across calls", () => {
    expect(buildReceipt()).toEqual(buildReceipt());
  });

  it("preserves receipt identity across transaction retries", () => {
    const first = buildReceipt();

    const second = buildReceipt({
      completedAt: "2026-12-29T10:00:01.000Z",
    });

    expect(second.id).toBe(first.id);

    expect(second.requestFingerprint)
      .toBe(first.requestFingerprint);

    expect(second.completedAt)
      .not.toBe(first.completedAt);
  });

  it("preserves identity when canonical payload ordering changes", () => {
    const receipt = buildReceipt({
      payload: {
        changes: {
          title: "Updated skill",
        },
        expectedVersion: 1,
        entityId: "skill-a",
      },
    });

    expect(receipt).toEqual(buildReceipt());
  });

  it.each([
    { actorUserId: "collaborator-b" },
    { ownerUserId: "owner-b" },
    { mutationId: "mutation-b" },
  ])("isolates changed identity %j", (overrides) => {
    const first = buildReceipt();
    const second = buildReceipt(overrides);

    expect(second.id).not.toBe(first.id);

    expect(second.requestFingerprint)
      .not.toBe(first.requestFingerprint);
  });

  it("preserves operation identity but changes fingerprint for changed payload", () => {
    const first = buildReceipt();

    const second = buildReceipt({
      payload: {
        ...BASE_INPUT.payload,
        changes: {
          title: "Different title",
        },
      },
    });

    expect(second.id).toBe(first.id);

    expect(second.requestFingerprint)
      .not.toBe(first.requestFingerprint);
  });

  it("does not mutate the input", () => {
    const input = structuredClone(BASE_INPUT);
    const original = structuredClone(input);

    buildGrowthCollaborativeOperationReceipt(input);

    expect(input).toEqual(original);
  });

  it("does not retain mutable references to the result input", () => {
    const result = {
      entityId: "skill-a",
      version: 2,
      changed: true,
    };

    const receipt = buildReceipt({ result });

    result.entityId = "different-skill";
    result.version = 999;
    result.changed = false;

    expect(receipt.result).toEqual({
      entityId: "skill-a",
      version: 2,
      changed: true,
    });
  });
});

/* =========================================================
   Canonical result validation
========================================================= */

describe("Collaborative Growth receipt result validation", () => {
  it.each([
    { result: undefined },
    { result: null },
    { result: true },
    { result: "invalid" },
    { result: 123 },
    { result: [] },
    { result: {} },
    {
      result: {
        version: 2,
        changed: true,
      },
    },
    {
      result: {
        entityId: "skill-a",
        changed: true,
      },
    },
    {
      result: {
        entityId: "skill-a",
        version: 2,
      },
    },
    {
      result: {
        entityId: "",
        version: 2,
        changed: true,
      },
    },
    {
      result: {
        entityId: "invalid/path",
        version: 2,
        changed: true,
      },
    },
    {
      result: {
        entityId: "skill-a",
        version: 0,
        changed: true,
      },
    },
    {
      result: {
        entityId: "skill-a",
        version: -1,
        changed: true,
      },
    },
    {
      result: {
        entityId: "skill-a",
        version: 1.5,
        changed: true,
      },
    },
    {
      result: {
        entityId: "skill-a",
        version: NaN,
        changed: true,
      },
    },
    {
      result: {
        entityId: "skill-a",
        version: Infinity,
        changed: true,
      },
    },
    {
      result: {
        entityId: "skill-a",
        version: "2",
        changed: true,
      },
    },
    {
      result: {
        entityId: "skill-a",
        version: 2,
        changed: "true",
      },
    },
    {
      result: {
        entityId: "skill-a",
        version: 2,
        changed: true,
        privateNotes: "Private owner information",
      },
    },
  ])("rejects invalid result %#", ({ result }) => {
    expectIntegrityFailure(() =>
      buildReceipt({ result }),
    );
  });

  it("does not disclose invalid private result content", () => {
    const privateValue =
      "PRIVATE-OWNER-INFORMATION";

    let capturedError: unknown;

    try {
      buildReceipt({
        result: {
          ...BASE_INPUT.result,
          privateNotes: privateValue,
        },
      });
    } catch (error) {
      capturedError = error;
    }

    expect(capturedError)
      .toBeInstanceOf(GrowthDomainError);

    expect(capturedError).toMatchObject({
      code: "INTEGRITY_ERROR",
      message:
        "Collaborative Growth mutation result is invalid.",
    });

    expect(String(capturedError))
      .not.toContain(privateValue);
  });

  it("preserves valid construction after a rejected result", () => {
    const expected = buildReceipt();

    expectIntegrityFailure(() =>
      buildReceipt({
        result: {},
      }),
    );

    expect(buildReceipt()).toEqual(expected);
  });
});

/* =========================================================
   Identity and timestamp validation
========================================================= */

describe("Collaborative Growth receipt metadata validation", () => {
  it.each([
    { actorUserId: "" },
    { actorUserId: "invalid/path" },
    { ownerUserId: "" },
    { ownerUserId: "invalid/path" },
    { mutationId: "" },
    { mutationId: "invalid/path" },
    { actorUserId: BASE_INPUT.ownerUserId },
  ])("rejects invalid identity %j", (overrides) => {
    expectIntegrityFailure(() =>
      buildReceipt(overrides),
    );
  });

  it.each([
    "",
    "invalid",
    "2026-12-29",
    "2026-12-29T10:00:00",
    "2026-12-29T10:00:00.000+01:00",
    "2026-13-29T10:00:00.000Z",
  ])("rejects invalid completion timestamp %s", (completedAt) => {
    expect(() =>
      buildReceipt({ completedAt }),
    ).toThrow(GrowthDomainError);
  });

  it("rejects unsupported operation types", () => {
    expect(() =>
      buildReceipt({
        operationType:
          "invalid.operation" as typeof BASE_INPUT.operationType,
      }),
    ).toThrow(GrowthDomainError);
  });
});

/* =========================================================
   Canonical receipt compatibility
========================================================= */

describe("Collaborative Growth constructed receipt compatibility", () => {
  it("satisfies the existing canonical receipt resolver", () => {
    const receipt = buildReceipt();

    const resolution =
      resolveGrowthStoredOperationReceipt(
        receipt,
        {
          userId: receipt.userId,
          operationId: receipt.id,
          operationType: receipt.operationType,
          requestFingerprint:
            receipt.requestFingerprint,
        },
        findGrowthMutationResultSchema,
      );

    expect(resolution).toEqual({
      state: "replay",
      result: BASE_INPUT.result,
    });
  });

  it("prevents ordinary owner-side replay", () => {
    const receipt = buildReceipt();

    const ownerFingerprint =
      createGrowthRequestFingerprint(
        BASE_INPUT.operationType,
        BASE_INPUT.payload,
      );

    const resolution =
      resolveGrowthStoredOperationReceipt(
        receipt,
        {
          userId: receipt.userId,
          operationId: receipt.id,
          operationType: receipt.operationType,
          requestFingerprint: ownerFingerprint,
        },
        findGrowthMutationResultSchema,
      );

    expect(resolution).toEqual({
      state: "conflict",
    });
  });

  it("prevents ordinary owner-side replay of a no-op receipt", () => {
    const receipt = buildReceipt({
      result: {
        entityId: "skill-a",
        version: 1,
        changed: false,
      },
    });

    const resolution =
      resolveGrowthStoredOperationReceipt(
        receipt,
        {
          userId: receipt.userId,
          operationId: receipt.id,
          operationType: receipt.operationType,
          requestFingerprint:
            createGrowthRequestFingerprint(
              BASE_INPUT.operationType,
              BASE_INPUT.payload,
            ),
        },
        findGrowthMutationResultSchema,
      );

    expect(resolution).toEqual({
      state: "conflict",
    });
  });
});
