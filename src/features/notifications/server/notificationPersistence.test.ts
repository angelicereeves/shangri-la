import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Transaction,
} from "firebase-admin/firestore";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  create: vi.fn(),
  runTransaction: vi.fn(),
  reference: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: () => ({
    runTransaction: mocks.runTransaction,
  }),
}));

vi.mock(
  "@/lib/firebase/relationshipAdminReferences",
  () => ({
    userNotificationAdminRef: mocks.reference,
  }),
);

import {
  buildRelationshipNotification,
} from "./notificationIntegrity";

import {
  prepareRelationshipNotification,
  persistRelationshipNotification,
} from "./notificationPersistence";

const input = {
  type: "relationship.invitation.received",
  recipientUserId: "recipient-a",
  actorUserId: "actor-a",
  invitationId: "invitation-a",
  createdAt: "2026-12-28T10:00:00.000Z",
} as const;

const reference = {
  path: "notification-test-reference",
};

const transaction = {
  get: mocks.get,
  create: mocks.create,
} as unknown as Transaction;

beforeEach(() => {
  vi.resetAllMocks();

  mocks.reference.mockReturnValue(reference);

  mocks.get.mockResolvedValue({
    exists: false,
    data: () => undefined,
  });

  mocks.runTransaction.mockImplementation(
    async (
      callback: (
        transaction: Transaction,
      ) => Promise<unknown>,
    ) => callback(transaction),
  );
});

describe("notification persistence", () => {
  it("prepares new notifications without writing", async () => {
    const prepared =
      await prepareRelationshipNotification(
        transaction,
        input,
      );

    expect(prepared.result.created).toBe(true);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("writes to the recipient's notification collection", async () => {
    const prepared =
      await prepareRelationshipNotification(
        transaction,
        input,
      );

    expect(mocks.reference)
      .toHaveBeenCalledWith(
        input.recipientUserId,
        prepared.result.notificationId,
      );
  });

  it("creates notifications inside the supplied transaction", async () => {
    const prepared =
      await prepareRelationshipNotification(
        transaction,
        input,
      );

    prepared.apply(transaction);

    expect(mocks.create)
      .toHaveBeenCalledExactlyOnceWith(
        reference,
        buildRelationshipNotification(input),
      );
  });

  it("does not recreate existing notifications", async () => {
    const existing =
      buildRelationshipNotification(input);

    mocks.get.mockResolvedValue({
      exists: true,
      data: () => existing,
    });

    const prepared =
      await prepareRelationshipNotification(
        transaction,
        input,
      );

    expect(prepared.result).toEqual({
      notificationId: existing.id,
      created: false,
    });

    prepared.apply(transaction);

    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("preserves existing notification read states", async () => {
    const existing = {
      ...buildRelationshipNotification(input),
      readAt: "2026-12-28T11:00:00.000Z",
    };

    mocks.get.mockResolvedValue({
      exists: true,
      data: () => existing,
    });

    const prepared =
      await prepareRelationshipNotification(
        transaction,
        {
          ...input,
          createdAt: "2026-12-28T12:00:00.000Z",
        },
      );

    prepared.apply(transaction);

    expect(prepared.result.created).toBe(false);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("rejects conflicting stored notifications", async () => {
    mocks.get.mockResolvedValue({
      exists: true,
      data: () => ({
        ...buildRelationshipNotification(input),
        actorUserId: "different-actor",
      }),
    });

    await expect(
      prepareRelationshipNotification(
        transaction,
        input,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("rejects application using a different transaction", async () => {
    const prepared =
      await prepareRelationshipNotification(
        transaction,
        input,
      );

    expect(() =>
      prepared.apply({} as Transaction),
    ).toThrow(
      "Notification must use its original transaction.",
    );

    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("supports standalone transactional persistence", async () => {
    const result =
      await persistRelationshipNotification(input);

    expect(result.created).toBe(true);

    expect(mocks.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(mocks.create)
      .toHaveBeenCalledTimes(1);
  });

  it("propagates persistence failures", async () => {
    mocks.create.mockImplementation(() => {
      throw new Error("Persistence failed.");
    });

    await expect(
      persistRelationshipNotification(input),
    ).rejects.toThrow("Persistence failed.");
  });
});

