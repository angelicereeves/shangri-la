import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { z } from "zod";

const binding = vi.hoisted(() => ({
  auth: {
    currentUser: null as {
      uid: string;
      getIdToken: () => Promise<string>;
    } | null,
  },
}));

vi.mock("@/lib/firebase/client", () => ({
  auth: binding.auth,
}));

import {
  relationshipTransport,
} from "./relationshipTransportBinding";

const request = {
  operation: "record.get",
  input: {
    relationshipId: "relationship-a",
  },
} as const;

const schema = z.strictObject({
  id: z.string(),
});

const result = {
  id: "relationship-a",
};

function createUser(uid: string) {
  return {
    uid,
    getIdToken: vi.fn(
      async () => `token-${uid}`,
    ),
  };
}

function success() {
  return Response.json({
    ok: true,
    data: result,
  });
}

describe("Relationship production transport binding", () => {
  const fetchMock =
    vi.fn<typeof globalThis.fetch>();

  beforeEach(() => {
    fetchMock.mockReset();

    binding.auth.currentUser =
      createUser("account-a");

    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    binding.auth.currentUser = null;
    vi.unstubAllGlobals();
  });

  it("uses the current Firebase account", async () => {
    fetchMock.mockResolvedValueOnce(success());

    await expect(
      relationshipTransport(
        request,
        schema,
        {
          expectedUserId: "account-a",
        },
      ),
    ).resolves.toEqual(result);

    expect(fetchMock).toHaveBeenCalledTimes(1);

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/relationship",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer token-account-a",
        }),
        cache: "no-store",
      }),
    );
  });

  it("rejects requests without an authenticated account", async () => {
    binding.auth.currentUser = null;

    await expect(
      relationshipTransport(
        request,
        schema,
        {
          expectedUserId: "account-a",
        },
      ),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects requests for a different account", async () => {
    await expect(
      relationshipTransport(
        request,
        schema,
        {
          expectedUserId: "account-b",
        },
      ),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("resolves the authenticated account for each request", async () => {
    fetchMock.mockImplementation(
      async () => success(),
    );

    await relationshipTransport(
      request,
      schema,
      {
        expectedUserId: "account-a",
      },
    );

    binding.auth.currentUser =
      createUser("account-b");

    await relationshipTransport(
      request,
      schema,
      {
        expectedUserId: "account-b",
      },
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);

    expect(fetchMock.mock.calls[0][1])
      .toMatchObject({
        headers: {
          Authorization: "Bearer token-account-a",
        },
      });

    expect(fetchMock.mock.calls[1][1])
      .toMatchObject({
        headers: {
          Authorization: "Bearer token-account-b",
        },
      });
  });

  it("rejects account replacement during token acquisition", async () => {
    const originalUser =
      createUser("account-a");

    originalUser.getIdToken.mockImplementation(
      async () => {
        binding.auth.currentUser =
          createUser("account-a");

        return "outdated-token";
      },
    );

    binding.auth.currentUser = originalUser;

    await expect(
      relationshipTransport(
        request,
        schema,
        {
          expectedUserId: "account-a",
        },
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects responses after an account change", async () => {
    fetchMock.mockImplementationOnce(
      async () => {
        binding.auth.currentUser =
          createUser("account-b");

        return success();
      },
    );

    await expect(
      relationshipTransport(
        request,
        schema,
        {
          expectedUserId: "account-a",
        },
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });
  });

  it("preserves preflight cancellation", async () => {
    const controller =
      new AbortController();

    controller.abort();

    await expect(
      relationshipTransport(
        request,
        schema,
        {
          expectedUserId: "account-a",
          signal: controller.signal,
        },
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("preserves in-flight cancellation", async () => {
    const controller =
      new AbortController();

    fetchMock.mockImplementationOnce(
      async () => {
        controller.abort();

        return success();
      },
    );

    await expect(
      relationshipTransport(
        request,
        schema,
        {
          expectedUserId: "account-a",
          signal: controller.signal,
        },
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });

    expect(fetchMock.mock.calls[0][1]?.signal)
      .toBe(controller.signal);
  });

  it("resolves the current fetch implementation", async () => {
    const replacementFetch =
      vi.fn<typeof globalThis.fetch>();

    replacementFetch.mockResolvedValueOnce(
      success(),
    );

    vi.stubGlobal("fetch", replacementFetch);

    await expect(
      relationshipTransport(
        request,
        schema,
        {
          expectedUserId: "account-a",
        },
      ),
    ).resolves.toEqual(result);

    expect(replacementFetch)
      .toHaveBeenCalledTimes(1);

    expect(fetchMock)
      .not.toHaveBeenCalled();
  });

  it("does not automatically retry failed requests", async () => {
    fetchMock.mockRejectedValueOnce(
      new TypeError("Network unavailable"),
    );

    await expect(
      relationshipTransport(
        request,
        schema,
        {
          expectedUserId: "account-a",
        },
      ),
    ).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
