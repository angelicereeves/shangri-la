import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import type {
  CollaborativeMutationContext,
  CollaborativeMutationResult,
} from "@/types/relationship/collaboration";

import {
  createCollaborativeReceiptId,
  createCollaborativeRequestFingerprint,
  createCollaborativeNotificationId,
} from "./mutationIdentity";

import {
  buildCollaborativeMutationReceipt,
  parseStoredCollaborativeReceipt,
  resolveCollaborativeMutationReplay,
} from "./mutationReceiptPolicy";

const now = "2026-12-28T10:00:00.000Z";

const context: CollaborativeMutationContext = {
  mutationId: "mutation-a",
  actorUserId: "actor-a",
  ownerUserId: "owner-a",
  connectionId: "connection-a",
  grantId: "grant-a",
  grantRevision: 1,

  resource: {
    module: "goals",
    resourceType: "goal",
    resourceId: "goal-a",
    ownerUserId: "owner-a",
  },

  operation: "progress.record",
  capability: "progress.add",
  occurredAt: now,
};

const request = {
  mutationId: context.mutationId,
  grantId: context.grantId,
  expectedGrantRevision: context.grantRevision,
  resource: context.resource,
  operation: context.operation,

  payload: {
    amount: 10,
    details: {
      first: true,
      second: "example",
    },
  },
};

const fingerprint =
  createCollaborativeRequestFingerprint(
    request,
  );

const notificationId =
  createCollaborativeNotificationId(
    context.ownerUserId,
    context.actorUserId,
    context.mutationId,
  );

const result: CollaborativeMutationResult = {
  mutationId: context.mutationId,
  resource: context.resource,
  operation: context.operation,
  changed: true,
  completedAt: now,
  notificationId,
};

function createReceipt() {
  return buildCollaborativeMutationReceipt(
    context,
    fingerprint,
    result,
  );
}

describe("collaborative mutation identities", () => {
  it("creates deterministic receipt identifiers", () => {
    expect(
      createCollaborativeReceiptId(
        "actor-a",
        "mutation-a",
      ),
    ).toBe(
      createCollaborativeReceiptId(
        "actor-a",
        "mutation-a",
      ),
    );
  });

  it("isolates mutation identifiers between actors", () => {
    expect(
      createCollaborativeReceiptId(
        "actor-a",
        "mutation-a",
      ),
    ).not.toBe(
      createCollaborativeReceiptId(
        "actor-b",
        "mutation-a",
      ),
    );
  });

  it("isolates different mutations by the same actor", () => {
    expect(
      createCollaborativeReceiptId(
        "actor-a",
        "mutation-a",
      ),
    ).not.toBe(
      createCollaborativeReceiptId(
        "actor-a",
        "mutation-b",
      ),
    );
  });

  it("creates deterministic notification identifiers", () => {
    expect(
      createCollaborativeNotificationId(
        "owner-a",
        "actor-a",
        "mutation-a",
      ),
    ).toBe(notificationId);
  });

  it("isolates notifications by owner", () => {
    expect(
      createCollaborativeNotificationId(
        "owner-b",
        "actor-a",
        "mutation-a",
      ),
    ).not.toBe(notificationId);
  });

  it("separates notification and receipt identifiers", () => {
    expect(notificationId).not.toBe(
      createCollaborativeReceiptId(
        context.actorUserId,
        context.mutationId,
      ),
    );
  });
});

describe("collaborative request fingerprints", () => {
  it("ignores object property ordering", () => {
    const reordered = {
      ...request,

      payload: {
        details: {
          second: "example",
          first: true,
        },

        amount: 10,
      },
    };

    expect(
      createCollaborativeRequestFingerprint(
        reordered,
      ),
    ).toBe(fingerprint);
  });

  it("preserves array ordering", () => {
    const first =
      createCollaborativeRequestFingerprint({
        ...request,
        payload: { values: [1, 2, 3] },
      });

    const second =
      createCollaborativeRequestFingerprint({
        ...request,
        payload: { values: [3, 2, 1] },
      });

    expect(first).not.toBe(second);
  });

  it.each([
    { mutationId: "mutation-b" },
    { grantId: "grant-b" },
    { expectedGrantRevision: 2 },
    { operation: "details.update" },
    { payload: { amount: 20 } },
    {
      resource: {
        ...context.resource,
        resourceId: "goal-b",
      },
    },
    {
      resource: {
        ...context.resource,
        ownerUserId: "owner-b",
      },
    },
  ])(
    "distinguishes materially different requests",
    (override) => {
      expect(
        createCollaborativeRequestFingerprint({
          ...request,
          ...override,
        }),
      ).not.toBe(fingerprint);
    },
  );

  it("rejects invalid payload values", () => {
    expect(() =>
      createCollaborativeRequestFingerprint({
        ...request,
        payload: { amount: Infinity },
      }),
    ).toThrow(
      "Invalid collaborative mutation payload",
    );
  });
});

describe("collaborative mutation receipt integrity", () => {
  it("constructs valid immutable receipt records", () => {
    const receipt = createReceipt();

    expect(receipt.result).toEqual(result);

    expect(receipt.requestFingerprint)
      .toBe(fingerprint);

    expect(receipt).not.toHaveProperty("payload");

    expect(
      parseStoredCollaborativeReceipt(
        receipt,
        receipt.id,
      ),
    ).toEqual(receipt);
  });

  it("supports unchanged mutation receipts", () => {
    const receipt =
      buildCollaborativeMutationReceipt(
        context,
        fingerprint,
        {
          ...result,
          changed: false,
          notificationId: null,
        },
      );

    expect(receipt.result.changed).toBe(false);

    expect(receipt.result.notificationId)
      .toBeNull();
  });

  it("rejects incorrect receipt identities", () => {
    const receipt = createReceipt();

    expect(() =>
      parseStoredCollaborativeReceipt(
        receipt,
        "incorrect-id",
      ),
    ).toThrow(
      "Collaborative receipt identity mismatch",
    );
  });

  it("rejects noncanonical notification identities", () => {
    expect(() =>
      buildCollaborativeMutationReceipt(
        context,
        fingerprint,
        {
          ...result,
          notificationId: "incorrect-notification",
        },
      ),
    ).toThrow(
      "Collaborative notification identity mismatch",
    );
  });

  it("rejects mismatched mutation results", () => {
    expect(() =>
      buildCollaborativeMutationReceipt(
        context,
        fingerprint,
        {
          ...result,
          operation: "details.update",
        },
      ),
    ).toThrow(
      "Collaborative mutation result mismatch",
    );
  });

  it("rejects mismatched resource identities", () => {
    expect(() =>
      buildCollaborativeMutationReceipt(
        context,
        fingerprint,
        {
          ...result,

          resource: {
            ...result.resource,
            resourceId: "goal-b",
          },
        },
      ),
    ).toThrow(
      "Collaborative mutation result mismatch",
    );
  });

  it("rejects inconsistent timestamps", () => {
    expect(() =>
      buildCollaborativeMutationReceipt(
        context,
        fingerprint,
        {
          ...result,
          completedAt: "2026-12-28T11:00:00.000Z",
        },
      ),
    ).toThrow(
      "Collaborative mutation result mismatch",
    );
  });
});

describe("collaborative mutation replay", () => {
  it("returns the original result for identical retries", () => {
    expect(
      resolveCollaborativeMutationReplay(
        createReceipt(),
        context.actorUserId,
        context.mutationId,
        fingerprint,
      ),
    ).toEqual(result);
  });

  it("rejects conflicting reuse of mutation identifiers", () => {
    const differentFingerprint =
      createCollaborativeRequestFingerprint({
        ...request,
        payload: { amount: 100 },
      });

    expect(() =>
      resolveCollaborativeMutationReplay(
        createReceipt(),
        context.actorUserId,
        context.mutationId,
        differentFingerprint,
      ),
    ).toThrow(
      "Mutation identifier was already used",
    );
  });

  it("rejects replay under another actor identity", () => {
    expect(() =>
      resolveCollaborativeMutationReplay(
        createReceipt(),
        "actor-b",
        context.mutationId,
        fingerprint,
      ),
    ).toThrow(
      "Collaborative receipt identity mismatch",
    );
  });

  it("rejects replay under another mutation identity", () => {
    expect(() =>
      resolveCollaborativeMutationReplay(
        createReceipt(),
        context.actorUserId,
        "mutation-b",
        fingerprint,
      ),
    ).toThrow(
      "Collaborative receipt identity mismatch",
    );
  });
});
