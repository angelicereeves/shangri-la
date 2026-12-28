import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  createNotificationTransport,
  type NotificationClientIdentity,
} from "./notificationTransport";

function success(
  data: unknown,
): Response {
  return Response.json({
    ok: true,
    data,
  });
}

function failure(
  status: number,
  code: string,
): Response {
  return Response.json(
    {
      ok: false,
      error: {
        code,
        message: "Request failed.",
      },
    },
    { status },
  );
}

function fixture() {
  const user = {
    uid: "account-a",

    getIdToken: vi.fn(
      async (forceRefresh?: boolean) =>
        forceRefresh
          ? "refreshed-token"
          : "initial-token",
    ),
  };

  let currentUser:
    NotificationClientIdentity | null = user;

  const fetch = vi.fn<typeof globalThis.fetch>();

  const execute =
    createNotificationTransport({
      getCurrentUser: () => currentUser,
      fetch,
    });

  return {
    user,
    fetch,
    execute,

    setUser(
      value: NotificationClientIdentity | null,
    ) {
      currentUser = value;
    },
  };
}

describe("notification client authentication", () => {
  it("authenticates requests using the current account", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(
      success({ unreadCount: 3 }),
    );

    await expect(
      test.execute("unreadCount", {}),
    ).resolves.toEqual({
      unreadCount: 3,
    });

    expect(test.fetch).toHaveBeenCalledWith(
      "/api/notifications",
      expect.objectContaining({
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer initial-token",
        },

        cache: "no-store",
      }),
    );
  });

  it("rejects requests without an authenticated account", async () => {
    const test = fixture();

    test.setUser(null);

    await expect(
      test.execute("unreadCount", {}),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    expect(test.fetch).not.toHaveBeenCalled();
  });

  it("refreshes an expired token once", async () => {
    const test = fixture();

    test.fetch
      .mockResolvedValueOnce(
        failure(401, "UNAUTHENTICATED"),
      )
      .mockResolvedValueOnce(
        success({ unreadCount: 2 }),
      );

    await expect(
      test.execute("unreadCount", {}),
    ).resolves.toEqual({
      unreadCount: 2,
    });

    expect(test.user.getIdToken)
      .toHaveBeenNthCalledWith(1, false);

    expect(test.user.getIdToken)
      .toHaveBeenNthCalledWith(2, true);

    expect(test.fetch).toHaveBeenCalledTimes(2);
  });

  it("does not retry authentication indefinitely", async () => {
    const test = fixture();

    test.fetch
      .mockResolvedValueOnce(
        failure(401, "UNAUTHENTICATED"),
      )
      .mockResolvedValueOnce(
        failure(401, "UNAUTHENTICATED"),
      );

    await expect(
      test.execute("unreadCount", {}),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    expect(test.fetch).toHaveBeenCalledTimes(2);
  });

  it("handles token retrieval failures", async () => {
    const test = fixture();

    test.user.getIdToken.mockRejectedValueOnce(
      new Error("Token unavailable"),
    );

    await expect(
      test.execute("unreadCount", {}),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    expect(test.fetch).not.toHaveBeenCalled();
  });
});

describe("notification response validation", () => {
  it("rejects malformed successful responses", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(
      success({ unreadCount: -1 }),
    );

    await expect(
      test.execute("unreadCount", {}),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("rejects invalid JSON", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(
      new Response("<html>Error</html>"),
    );

    await expect(
      test.execute("unreadCount", {}),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("rejects successful payloads with failed HTTP status", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(
      Response.json(
        {
          ok: true,
          data: { unreadCount: 3 },
        },
        { status: 500 },
      ),
    );

    await expect(
      test.execute("unreadCount", {}),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("preserves validated API errors", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(
      failure(404, "NOT_FOUND"),
    );

    await expect(
      test.execute("get", {
        notificationId: "notification-a",
      }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
  });

  it("rejects invalid requests before network access", async () => {
    const test = fixture();

    await expect(
      test.execute("list", {
        limit: 1000,
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(test.fetch).not.toHaveBeenCalled();
  });
});

describe("notification request cancellation", () => {
  it("rejects already cancelled requests", async () => {
    const test = fixture();

    const controller = new AbortController();

    controller.abort();

    await expect(
      test.execute(
        "unreadCount",
        {},
        { signal: controller.signal },
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });

    expect(test.fetch).not.toHaveBeenCalled();
  });

  it("discards responses after signing out", async () => {
    const test = fixture();

    test.fetch.mockImplementationOnce(
      async () => {
        test.setUser(null);

        return success({
          unreadCount: 5,
        });
      },
    );

    await expect(
      test.execute("unreadCount", {}),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });
  });

  it("discards responses after switching accounts", async () => {
    const test = fixture();

    test.fetch.mockImplementationOnce(
      async () => {
        test.setUser({
          uid: "account-b",
          getIdToken: async () => "other-token",
        });

        return success({
          unreadCount: 5,
        });
      },
    );

    await expect(
      test.execute("unreadCount", {}),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });
  });

  it("does not automatically retry failed mutations", async () => {
    const test = fixture();

    test.fetch.mockRejectedValueOnce(
      new Error("Connection interrupted"),
    );

    await expect(
      test.execute("setReadState", {
        notificationId: "notification-a",
        state: "read",
      }),
    ).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });

    expect(test.fetch).toHaveBeenCalledTimes(1);
  });
});
