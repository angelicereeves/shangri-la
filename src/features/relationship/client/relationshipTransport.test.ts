import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { z } from "zod";

import {
  createRelationshipTransport,
  type RelationshipClientIdentity,
} from "./relationshipTransport";

import {
  RelationshipClientError,
} from "./relationshipClientError";

import {
  relationshipApiErrorCodes,
  relationshipApiErrorStatus,
} from "./relationshipResponseEnvelope";

import type {
  RelationshipApiRequestInput,
} from "@/types/relationship/api";

const request = {
  operation: "record.get",
  input: {
    relationshipId: "relationship-a",
  },
} satisfies RelationshipApiRequestInput;

const resultSchema = z.strictObject({
  id: z.string().min(1),
  version: z.number().int().positive(),
});

const result = {
  id: "relationship-a",
  version: 1,
};

function success(
  data: unknown = result,
  status = 200,
): Response {
  return Response.json(
    {
      ok: true,
      data,
    },
    { status },
  );
}

function failure(
  status: number,
  code: string,
  message = "Request failed.",
): Response {
  return Response.json(
    {
      ok: false,
      error: {
        code,
        message,
      },
    },
    { status },
  );
}

function fixture() {
  const user = {
    uid: "account-a",

    getIdToken: vi.fn(
      async () => "initial-token",
    ),
  };

  let currentUser:
    RelationshipClientIdentity | null = user;

  const fetch = vi.fn<typeof globalThis.fetch>();

  const execute = createRelationshipTransport({
    getCurrentUser: () => currentUser,
    fetch,
  });

  return {
    user,
    fetch,
    execute,

    options: {
      expectedUserId: user.uid,
    },

    setUser(
      value: RelationshipClientIdentity | null,
    ) {
      currentUser = value;
    },
  };
}

describe("Relationship transport authentication", () => {
  it("sends an authenticated non-cacheable POST request", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(success());

    await expect(
      test.execute(
        request,
        resultSchema,
        test.options,
      ),
    ).resolves.toEqual(result);

    expect(test.user.getIdToken).toHaveBeenCalledTimes(1);

    expect(test.fetch).toHaveBeenCalledTimes(1);

    expect(test.fetch).toHaveBeenCalledWith(
      "/api/relationship",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer initial-token",
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(request),
        signal: undefined,
        cache: "no-store",
        credentials: "same-origin",
        redirect: "error",
      },
    );
  });

  it("rejects unauthenticated requests", async () => {
    const test = fixture();

    test.setUser(null);

    await expect(
      test.execute(
        request,
        resultSchema,
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    expect(test.user.getIdToken).not.toHaveBeenCalled();
    expect(test.fetch).not.toHaveBeenCalled();
  });

  it("rejects an unexpected account", async () => {
    const test = fixture();

    await expect(
      test.execute(
        request,
        resultSchema,
        {
          expectedUserId: "account-b",
        },
      ),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    expect(test.user.getIdToken).not.toHaveBeenCalled();
    expect(test.fetch).not.toHaveBeenCalled();
  });

  it("handles token retrieval failure", async () => {
    const test = fixture();

    test.user.getIdToken.mockRejectedValueOnce(
      new Error("Private authentication exception"),
    );

    await expect(
      test.execute(
        request,
        resultSchema,
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
      message: "Please sign in to continue.",
    });

    expect(test.fetch).not.toHaveBeenCalled();
  });

  it.each(["", " ", "\t\n"])(
    "rejects an empty token: %j",
    async (token) => {
      const test = fixture();

      test.user.getIdToken.mockResolvedValueOnce(token);

      await expect(
        test.execute(
          request,
          resultSchema,
          test.options,
        ),
      ).rejects.toMatchObject({
        code: "UNAUTHENTICATED",
      });

      expect(test.fetch).not.toHaveBeenCalled();
    },
  );
});

describe("Relationship outgoing request integrity", () => {
  it("rejects invalid identifiers before network access", async () => {
    const test = fixture();

    await expect(
      test.execute(
        {
          operation: "record.get",
          input: {
            relationshipId: "",
          },
        },
        resultSchema,
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(test.user.getIdToken).not.toHaveBeenCalled();
    expect(test.fetch).not.toHaveBeenCalled();
  });

  it("rejects unexpected request fields", async () => {
    const test = fixture();

    const invalid = {
      ...request,
      input: {
        ...request.input,
        ownerUserId: "account-b",
      },
    };

    await expect(
      test.execute(
        invalid,
        resultSchema,
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(test.fetch).not.toHaveBeenCalled();
  });

  it("captures the original request before token retrieval", async () => {
    const test = fixture();

    const mutableRequest = {
      operation: "record.get" as const,
      input: {
        relationshipId: "relationship-a",
      },
    };

    test.user.getIdToken.mockImplementationOnce(
      async () => {
        mutableRequest.input.relationshipId =
          "relationship-b";

        return "initial-token";
      },
    );

    test.fetch.mockResolvedValueOnce(success());

    await test.execute(
      mutableRequest,
      resultSchema,
      test.options,
    );

    expect(test.fetch).toHaveBeenCalledWith(
      "/api/relationship",
      expect.objectContaining({
        body: JSON.stringify(request),
      }),
    );
  });

  it("serializes validated request defaults", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(success());

    await test.execute(
      {
        operation: "record.list",
        input: {},
      },
      resultSchema,
      test.options,
    );

    expect(test.fetch).toHaveBeenCalledWith(
      "/api/relationship",
      expect.objectContaining({
        body: JSON.stringify({
          operation: "record.list",
          input: {
            limit: 25,
          },
        }),
      }),
    );
  });
});

describe("Relationship response integrity", () => {
  it.each([
    null,
    {},
    [],
    { id: "", version: 1 },
    { id: "relationship-a", version: 0 },
    { id: "relationship-a", version: "1" },
    {
      id: "relationship-a",
      version: 1,
      privateContent: "unexpected",
    },
  ])(
    "rejects invalid operation data: %j",
    async (data) => {
      const test = fixture();

      test.fetch.mockResolvedValueOnce(
        success(data),
      );

      await expect(
        test.execute(
          request,
          resultSchema,
          test.options,
        ),
      ).rejects.toMatchObject({
        code: "INVALID_RESPONSE",
        status: 200,
      });
    },
  );

  it.each([
    {},
    { ok: true },
    { ok: "true", data: result },
    { ok: true, data: result, extra: true },
    {
      ok: true,
      data: result,
      error: {
        code: "NOT_FOUND",
        message: "Unexpected",
      },
    },
  ])(
    "rejects invalid success envelope: %j",
    async (response) => {
      const test = fixture();

      test.fetch.mockResolvedValueOnce(
        Response.json(response),
      );

      await expect(
        test.execute(
          request,
          resultSchema,
          test.options,
        ),
      ).rejects.toMatchObject({
        code: "INVALID_RESPONSE",
        status: 200,
      });
    },
  );

  it("rejects invalid JSON", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(
      new Response("<html>Private error</html>"),
    );

    await expect(
      test.execute(
        request,
        resultSchema,
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("rejects missing data even when the result schema permits undefined", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(
      Response.json({ ok: true }),
    );

    await expect(
      test.execute(
        request,
        z.unknown(),
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("preserves valid nullable results", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(
      success(null),
    );

    await expect(
      test.execute(
        request,
        resultSchema.nullable(),
        test.options,
      ),
    ).resolves.toBeNull();
  });

  it.each([201, 202, 400, 403, 404, 500])(
    "rejects success envelopes with HTTP %i",
    async (status) => {
      const test = fixture();

      test.fetch.mockResolvedValueOnce(
        success(result, status),
      );

      await expect(
        test.execute(
          request,
          resultSchema,
          test.options,
        ),
      ).rejects.toMatchObject({
        code: "INVALID_RESPONSE",
        status,
      });
    },
  );
});

describe("Relationship API error handling", () => {
  it.each(relationshipApiErrorCodes)(
    "preserves validated API error %s",
    async (code) => {
      const test = fixture();

      const status =
        relationshipApiErrorStatus[code];

      test.fetch.mockResolvedValueOnce(
        failure(status, code),
      );

      await expect(
        test.execute(
          request,
          resultSchema,
          test.options,
        ),
      ).rejects.toMatchObject({
        code,
        status,
      });

      expect(test.fetch).toHaveBeenCalledTimes(1);
    },
  );

  it("does not expose arbitrary server error messages", async () => {
    const test = fixture();

    const privateMessage =
      "Private account details and internal exception";

    test.fetch.mockResolvedValueOnce(
      failure(
        403,
        "PERMISSION_DENIED",
        privateMessage,
      ),
    );

    await expect(
      test.execute(
        request,
        resultSchema,
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
      message:
        "You do not have permission to perform this action.",
    });
  });

  it.each([
    [200, "NOT_FOUND"],
    [500, "PERMISSION_DENIED"],
    [403, "NOT_FOUND"],
    [404, "UNKNOWN_ERROR"],
    [500, "INTEGRITY_ERROR"],
    [409, "CONNECTION_UNAVAILABLE"],
  ] as const)(
    "rejects mismatched HTTP %i and error %s",
    async (status, code) => {
      const test = fixture();

      test.fetch.mockResolvedValueOnce(
        failure(status, code),
      );

      await expect(
        test.execute(
          request,
          resultSchema,
          test.options,
        ),
      ).rejects.toMatchObject({
        code: "INVALID_RESPONSE",
        status,
      });
    },
  );

  it("rejects additional private error fields", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(
      Response.json(
        {
          ok: false,
          error: {
            code: "NOT_FOUND",
            message: "Unavailable",
            stack: "Private stack trace",
          },
        },
        { status: 404 },
      ),
    );

    await expect(
      test.execute(
        request,
        resultSchema,
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });
});

describe("Relationship request cancellation", () => {
  it("rejects an already cancelled request", async () => {
    const test = fixture();

    const controller = new AbortController();

    controller.abort();

    await expect(
      test.execute(
        request,
        resultSchema,
        {
          ...test.options,
          signal: controller.signal,
        },
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });

    expect(test.user.getIdToken).not.toHaveBeenCalled();
    expect(test.fetch).not.toHaveBeenCalled();
  });

  it("detects cancellation during token retrieval", async () => {
    const test = fixture();

    const controller = new AbortController();

    test.user.getIdToken.mockImplementationOnce(
      async () => {
        controller.abort();

        return "initial-token";
      },
    );

    await expect(
      test.execute(
        request,
        resultSchema,
        {
          ...test.options,
          signal: controller.signal,
        },
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });

    expect(test.fetch).not.toHaveBeenCalled();
  });

  it("discards a response cancelled during fetch", async () => {
    const test = fixture();

    const controller = new AbortController();

    test.fetch.mockImplementationOnce(
      async () => {
        controller.abort();

        return success();
      },
    );

    await expect(
      test.execute(
        request,
        resultSchema,
        {
          ...test.options,
          signal: controller.signal,
        },
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });
  });

  it("discards a response cancelled during JSON parsing", async () => {
    const test = fixture();

    const controller = new AbortController();

    const response = success();

    vi.spyOn(response, "json").mockImplementationOnce(
      async () => {
        controller.abort();

        return {
          ok: true,
          data: result,
        };
      },
    );

    test.fetch.mockResolvedValueOnce(response);

    await expect(
      test.execute(
        request,
        resultSchema,
        {
          ...test.options,
          signal: controller.signal,
        },
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });
  });

  it("normalizes native abort errors", async () => {
    const test = fixture();

    test.fetch.mockRejectedValueOnce(
      new DOMException(
        "Request aborted",
        "AbortError",
      ),
    );

    await expect(
      test.execute(
        request,
        resultSchema,
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });
  });

  it("passes the cancellation signal to fetch", async () => {
    const test = fixture();

    const controller = new AbortController();

    test.fetch.mockResolvedValueOnce(success());

    await test.execute(
      request,
      resultSchema,
      {
        ...test.options,
        signal: controller.signal,
      },
    );

    expect(test.fetch).toHaveBeenCalledWith(
      "/api/relationship",
      expect.objectContaining({
        signal: controller.signal,
      }),
    );
  });
});

describe("Relationship account isolation", () => {
  it("rejects sign-out during token retrieval", async () => {
    const test = fixture();

    test.user.getIdToken.mockImplementationOnce(
      async () => {
        test.setUser(null);

        return "initial-token";
      },
    );

    await expect(
      test.execute(
        request,
        resultSchema,
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });

    expect(test.fetch).not.toHaveBeenCalled();
  });

  it("discards responses after switching accounts", async () => {
    const test = fixture();

    test.fetch.mockImplementationOnce(
      async () => {
        test.setUser({
          uid: "account-b",
          getIdToken: async () => "other-token",
        });

        return success();
      },
    );

    await expect(
      test.execute(
        request,
        resultSchema,
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });
  });

  it("rejects a replacement account object with the same UID", async () => {
    const test = fixture();

    test.fetch.mockImplementationOnce(
      async () => {
        test.setUser({
          uid: test.user.uid,
          getIdToken: async () => "new-session-token",
        });

        return success();
      },
    );

    await expect(
      test.execute(
        request,
        resultSchema,
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });
  });

  it("discards responses after account changes during JSON parsing", async () => {
    const test = fixture();

    const response = success();

    vi.spyOn(response, "json").mockImplementationOnce(
      async () => {
        test.setUser(null);

        return {
          ok: true,
          data: result,
        };
      },
    );

    test.fetch.mockResolvedValueOnce(response);

    await expect(
      test.execute(
        request,
        resultSchema,
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });
  });

  it("prioritizes account isolation over API errors", async () => {
    const test = fixture();

    test.fetch.mockImplementationOnce(
      async () => {
        test.setUser(null);

        return failure(403, "PERMISSION_DENIED");
      },
    );

    await expect(
      test.execute(
        request,
        resultSchema,
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "REQUEST_ABORTED",
    });
  });
});

describe("Relationship transport retry safety", () => {
  const mutation = {
    operation: "record.archive",
    input: {
      relationshipId: "relationship-a",
    },
  } satisfies RelationshipApiRequestInput;

  it("does not automatically retry network failures", async () => {
    const test = fixture();

    test.fetch.mockRejectedValueOnce(
      new Error("Private network exception"),
    );

    await expect(
      test.execute(
        mutation,
        resultSchema,
        test.options,
      ),
    ).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });

    expect(test.fetch).toHaveBeenCalledTimes(1);
    expect(test.user.getIdToken).toHaveBeenCalledTimes(1);
  });

  it.each([
    [401, "UNAUTHENTICATED"],
    [409, "CONFLICT"],
    [429, "RATE_LIMITED"],
    [500, "INTERNAL_ERROR"],
    [503, "TEMPORARILY_UNAVAILABLE"],
  ] as const)(
    "does not automatically retry HTTP %i",
    async (status, code) => {
      const test = fixture();

      test.fetch.mockResolvedValueOnce(
        failure(status, code),
      );

      await expect(
        test.execute(
          mutation,
          resultSchema,
          test.options,
        ),
      ).rejects.toMatchObject({
        code,
        status,
      });

      expect(test.fetch).toHaveBeenCalledTimes(1);
      expect(test.user.getIdToken).toHaveBeenCalledTimes(1);
    },
  );

  it("does not retry an unconfirmed successful mutation", async () => {
    const test = fixture();

    test.fetch.mockResolvedValueOnce(
      new Response("Invalid response"),
    );

    await expect(
      test.execute(
        mutation,
        resultSchema,
        test.options,
      ),
    ).rejects.toBeInstanceOf(
      RelationshipClientError,
    );

    expect(test.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("Relationship concurrent request isolation", () => {
  it("keeps cancellation isolated between concurrent requests", async () => {
    const test = fixture();

    const first = new AbortController();
    const second = new AbortController();

    test.fetch
      .mockImplementationOnce(async () => {
        first.abort();

        return success();
      })
      .mockResolvedValueOnce(
        success({
          id: "relationship-b",
          version: 2,
        }),
      );

    const firstRequest = test.execute(
      request,
      resultSchema,
      {
        ...test.options,
        signal: first.signal,
      },
    );

    const secondRequest = test.execute(
      {
        operation: "record.get",
        input: {
          relationshipId: "relationship-b",
        },
      },
      resultSchema,
      {
        ...test.options,
        signal: second.signal,
      },
    );

    const responses = await Promise.allSettled([
      firstRequest,
      secondRequest,
    ]);

    expect(responses[0]).toMatchObject({
      status: "rejected",
      reason: {
        code: "REQUEST_ABORTED",
      },
    });

    expect(responses[1]).toEqual({
      status: "fulfilled",
      value: {
        id: "relationship-b",
        version: 2,
      },
    });

    expect(second.signal.aborted).toBe(false);
  });
});
