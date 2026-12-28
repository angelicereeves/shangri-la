import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  execute: vi.fn(),
}));

vi.mock("@/lib/firebase/serverAuth", () => ({
  requireAuthenticatedUser: mocks.authenticate,
  ServerAuthenticationError:
    class ServerAuthenticationError extends Error {},
}));

vi.mock(
  "@/features/relationship/server/api/executeRelationshipOperation",
  () => ({
    executeRelationshipOperation: mocks.execute,
  }),
);

import {
  ServerAuthenticationError,
} from "@/lib/firebase/serverAuth";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

import {
  relationshipApiRequestSchema,
} from "@/lib/validation/relationship/api";

import {
  MAX_RELATIONSHIP_REQUEST_BYTES,
} from "@/features/relationship/server/api/readRelationshipRequest";

import { POST } from "./route";

function request(body: string): Request {
  return new Request(
    "http://localhost/api/relationship",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body,
    },
  );
}

const validInput = {
  operation: "record.list",
  input: {},
};

describe("Relationship API boundary", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    mocks.authenticate.mockResolvedValue("user-a");

    mocks.execute.mockImplementation(
      async (_actor: string, input: unknown) => {
        relationshipApiRequestSchema.parse(input);

        return {
          items: [],
        };
      },
    );
  });

  it("authenticates before executing an operation", async () => {
    const response = await POST(
      request(JSON.stringify(validInput)),
    );

    expect(response.status).toBe(200);

    expect(mocks.authenticate).toHaveBeenCalledOnce();

    expect(mocks.execute).toHaveBeenCalledWith(
      "user-a",
      validInput,
    );

    expect(
      mocks.authenticate.mock.invocationCallOrder[0],
    ).toBeLessThan(
      mocks.execute.mock.invocationCallOrder[0],
    );

    expect(await response.json()).toEqual({
      ok: true,
      data: {
        items: [],
      },
    });
  });

  it("rejects unauthenticated requests before parsing", async () => {
    mocks.authenticate.mockRejectedValue(
      new ServerAuthenticationError(),
    );

    const response = await POST(
      request("{invalid"),
    );

    expect(response.status).toBe(401);
    expect(mocks.execute).not.toHaveBeenCalled();

    expect(await response.json()).toMatchObject({
      ok: false,
      error: {
        code: "UNAUTHENTICATED",
      },
    });
  });

  it("rejects malformed JSON", async () => {
    const response = await POST(
      request("{invalid"),
    );

    expect(response.status).toBe(400);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("rejects oversized requests", async () => {
    const response = await POST(
      request(
        "a".repeat(
          MAX_RELATIONSHIP_REQUEST_BYTES + 1,
        ),
      ),
    );

    expect(response.status).toBe(413);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("rejects unknown operations", async () => {
    const response = await POST(
      request(JSON.stringify({
        operation: "unknown.operation",
        input: {},
      })),
    );

    expect(response.status).toBe(400);
  });

  it("rejects injected top-level actor identities", async () => {
    const response = await POST(
      request(JSON.stringify({
        ...validInput,
        actorUserId: "user-b",
      })),
    );

    expect(response.status).toBe(400);
  });

  it("rejects injected nested actor identities", async () => {
    const response = await POST(
      request(JSON.stringify({
        ...validInput,
        input: {
          actorUserId: "user-b",
        },
      })),
    );

    expect(response.status).toBe(400);
  });

  it("sanitizes permission errors", async () => {
    mocks.execute.mockRejectedValue(
      new RelationshipDomainError(
        "PERMISSION_DENIED",
        "private-resource-identifier",
      ),
    );

    const response = await POST(
      request(JSON.stringify(validInput)),
    );

    expect(response.status).toBe(403);

    const body = await response.text();

    expect(body).toContain("PERMISSION_DENIED");
    expect(body).not.toContain(
      "private-resource-identifier",
    );
  });

  it("sanitizes unavailable connection errors", async () => {
    mocks.execute.mockRejectedValue(
      new RelationshipDomainError(
        "CONNECTION_UNAVAILABLE",
        "private-account-information",
      ),
    );

    const response = await POST(
      request(JSON.stringify(validInput)),
    );

    expect(response.status).toBe(409);

    const body = await response.text();

    expect(body).toContain("CONFLICT");
    expect(body).not.toContain(
      "private-account-information",
    );
  });

  it("sanitizes unexpected failures", async () => {
    const logger = vi.spyOn(console, "error")
      .mockImplementation(() => {});

    try {
      mocks.execute.mockRejectedValue(
        new Error("private-server-information"),
      );

      const response = await POST(
        request(JSON.stringify(validInput)),
      );

      expect(response.status).toBe(500);

      const body = await response.text();

      expect(body).toContain("INTERNAL_ERROR");
      expect(body).not.toContain(
        "private-server-information",
      );

      expect(
        JSON.stringify(logger.mock.calls),
      ).not.toContain(
        "private-server-information",
      );
    } finally {
      logger.mockRestore();
    }
  });

  it("prevents caching of successful responses", async () => {
    const response = await POST(
      request(JSON.stringify(validInput)),
    );

    expect(response.headers.get("cache-control"))
      .toBe("private, no-store");

    expect(response.headers.get("x-content-type-options"))
      .toBe("nosniff");
  });

  it("prevents caching of failed responses", async () => {
    const response = await POST(
      request("{invalid"),
    );

    expect(response.headers.get("cache-control"))
      .toBe("private, no-store");

    expect(response.headers.get("x-content-type-options"))
      .toBe("nosniff");
  });
});
