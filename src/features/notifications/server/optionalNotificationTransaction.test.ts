import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  deliver: vi.fn(),
}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: () => ({
    runTransaction: mocks.runTransaction,
  }),
}));

vi.mock("./notificationDelivery", () => ({
  deliverRelationshipNotification: mocks.deliver,
}));

import {
  deliverOptionalNotifications,
  runTransactionWithOptionalNotifications,
} from "./optionalNotificationTransaction";

const event = {
  type: "relationship.invitation.received",
  recipientUserId: "recipient",
  actorUserId: "actor",
  invitationId: "invitation",
  createdAt: "2026-12-28T12:00:00.000Z",
} as const;

describe("optional notification transaction isolation", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    mocks.deliver.mockResolvedValue({
      delivered: true,
      notificationId: "notification",
      created: true,
    });

    vi.spyOn(console, "warn")
      .mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("delivers notifications only after the transaction commits", async () => {
    let committed = false;

    mocks.runTransaction.mockImplementation(
      async (operation) => {
        const result = await operation({});

        expect(mocks.deliver)
          .not.toHaveBeenCalled();

        committed = true;

        return result;
      },
    );

    mocks.deliver.mockImplementation(
      async () => {
        expect(committed).toBe(true);
      },
    );

    const result =
      await runTransactionWithOptionalNotifications(
        async (_transaction, queue) => {
          queue(event);

          return "committed";
        },
      );

    expect(result).toBe("committed");

    expect(mocks.deliver)
      .toHaveBeenCalledExactlyOnceWith(event);
  });

  it("preserves successful operation results when delivery fails", async () => {
    mocks.runTransaction.mockImplementation(
      async (operation) => operation({}),
    );

    mocks.deliver.mockRejectedValue(
      new Error("Notification unavailable"),
    );

    const result =
      await runTransactionWithOptionalNotifications(
        async (_transaction, queue) => {
          queue(event);

          return {
            disconnected: true,
          };
        },
      );

    expect(result).toEqual({
      disconnected: true,
    });

    expect(console.warn).toHaveBeenCalledOnce();
  });

  it("does not deliver notifications for failed transactions", async () => {
    mocks.runTransaction.mockImplementation(
      async (operation) => {
        await operation({});

        throw new Error("Transaction failed");
      },
    );

    await expect(
      runTransactionWithOptionalNotifications(
        async (_transaction, queue) => {
          queue(event);
        },
      ),
    ).rejects.toThrow("Transaction failed");

    expect(mocks.deliver)
      .not.toHaveBeenCalled();
  });

  it("discards notification events from retried transaction attempts", async () => {
    let attempt = 0;

    mocks.runTransaction.mockImplementation(
      async (operation) => {
        await operation({});

        return operation({});
      },
    );

    await runTransactionWithOptionalNotifications(
      async (_transaction, queue) => {
        attempt++;

        queue({
          ...event,
          invitationId: `attempt-${attempt}`,
        });

        return attempt;
      },
    );

    expect(mocks.deliver)
      .toHaveBeenCalledExactlyOnceWith({
        ...event,
        invitationId: "attempt-2",
      });
  });

  it("continues delivering subsequent events after an individual failure", async () => {
    mocks.deliver.mockRejectedValueOnce(
      new Error("First delivery failed"),
    );

    const result = await deliverOptionalNotifications([
      event,
      {
        ...event,
        invitationId: "second-invitation",
      },
    ]);

    expect(result).toEqual({
      attemptedCount: 2,
      failedCount: 1,
    });

    expect(mocks.deliver)
      .toHaveBeenCalledTimes(2);
  });

  it("handles operations without notification events", async () => {
    mocks.runTransaction.mockImplementation(
      async (operation) => operation({}),
    );

    const result =
      await runTransactionWithOptionalNotifications(
        async () => "unchanged",
      );

    expect(result).toBe("unchanged");

    expect(mocks.deliver)
      .not.toHaveBeenCalled();
  });

  it("does not log private notification identifiers or error details", async () => {
    mocks.deliver.mockRejectedValue(
      new Error("Sensitive account information"),
    );

    await deliverOptionalNotifications([event]);

    expect(console.warn)
      .toHaveBeenCalledExactlyOnceWith(
        "[notifications] Optional notification delivery failed.",
        { type: event.type },
      );
  });
});
