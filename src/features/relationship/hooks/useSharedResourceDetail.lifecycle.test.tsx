// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  SharedResourceViewResponse,
} from "@/lib/validation/relationship/sharedResourceResponses";

import {
  executeRelationshipRequest,
} from "../client/relationshipService";

import {
  RelationshipClientError,
} from "../client/relationshipClientError";

import {
  useSharedResourceDetail,
} from "./useSharedResourceDetail";

vi.mock("../client/relationshipService", () => ({
  executeRelationshipRequest: vi.fn(),
}));

const executeMock = vi.mocked(executeRelationshipRequest);

// These tests exercise retrieval lifecycle behavior,
// not response schema validation.
function resource(grantId = "grant-a") {
  return {
    grantId,
  } as unknown as SharedResourceViewResponse;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;

  const promise = new Promise<T>((success, failure) => {
    resolve = success;
    reject = failure;
  });

  return { promise, resolve, reject };
}

describe("Shared resource detail lifecycle", () => {
  let root: Root;
  let mounted: boolean;

  let detail: ReturnType<
    typeof useSharedResourceDetail
  >;

  function Probe({
    userId,
    grantId,
    revision,
  }: {
    userId: string;
    grantId: string | null;
    revision: number;
  }) {
    detail = useSharedResourceDetail(
      userId,
      grantId,
      revision,
    );

    return null;
  }

  async function render(
    userId = "account-a",
    grantId: string | null = "grant-a",
    revision = 0,
  ) {
    await act(async () => {
      root.render(
        <Probe
          userId={userId}
          grantId={grantId}
          revision={revision}
        />,
      );
    });
  }

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

    executeMock.mockReset();

    root = createRoot(document.createElement("div"));
    mounted = true;
  });

  afterEach(async () => {
    if (mounted) {
      await act(() => root.unmount());
    }

    vi.unstubAllGlobals();
  });

  it("does not retrieve a resource without a selected grant", async () => {
    await render("account-a", null);

    expect(executeMock).not.toHaveBeenCalled();
    expect(detail.resource).toBeNull();
    expect(detail.loading).toBe(false);
    expect(detail.refreshing).toBe(false);
  });

  it("reports initial loading without exposing content", async () => {
    const pending = deferred<SharedResourceViewResponse>();

    executeMock.mockReturnValueOnce(pending.promise);

    await render();

    expect(detail.loading).toBe(true);
    expect(detail.refreshing).toBe(false);
    expect(detail.resource).toBeNull();

    await act(async () => {
      pending.resolve(resource());
    });

    expect(detail.loading).toBe(false);
    expect(detail.resource).toEqual(resource());
  });

  it("retrieves the selected grant using the expected account", async () => {
    executeMock.mockResolvedValueOnce(resource());

    await render();

    expect(executeMock).toHaveBeenCalledWith(
      {
        operation: "sharedResource.get",
        input: {
          grantId: "grant-a",
        },
      },
      {
        expectedUserId: "account-a",
        signal: expect.any(AbortSignal),
      },
    );
  });

  it("preserves content during a same-resource refresh", async () => {
    const original = resource();
    const pending = deferred<SharedResourceViewResponse>();

    executeMock
      .mockResolvedValueOnce(original)
      .mockReturnValueOnce(pending.promise);

    await render();
    await render("account-a", "grant-a", 1);

    expect(detail.resource).toBe(original);
    expect(detail.loading).toBe(false);
    expect(detail.refreshing).toBe(true);
    expect(detail.refreshFailed).toBe(false);

    const updated = resource();

    await act(async () => {
      pending.resolve(updated);
    });

    expect(detail.resource).toBe(updated);
    expect(detail.refreshing).toBe(false);
    expect(detail.error).toBeNull();
  });

  it("preserves content but reports a failed refresh", async () => {
    const original = resource();

    executeMock
      .mockResolvedValueOnce(original)
      .mockRejectedValueOnce(
        new RelationshipClientError("NETWORK_ERROR"),
      );

    await render();
    await render("account-a", "grant-a", 1);

    expect(detail.resource).toBe(original);
    expect(detail.refreshFailed).toBe(true);
    expect(detail.refreshing).toBe(false);
    expect(detail.accessLost).toBe(false);
    expect(detail.error).not.toBeNull();
  });

  it("clears refresh failure after successful recovery", async () => {
    executeMock
      .mockResolvedValueOnce(resource())
      .mockRejectedValueOnce(
        new RelationshipClientError("NETWORK_ERROR"),
      )
      .mockResolvedValueOnce(resource());

    await render();
    await render("account-a", "grant-a", 1);

    expect(detail.refreshFailed).toBe(true);

    await render("account-a", "grant-a", 2);

    expect(detail.refreshFailed).toBe(false);
    expect(detail.error).toBeNull();
    expect(detail.resource).not.toBeNull();
  });

  it.each([
    "UNAUTHENTICATED",
    "ACCOUNT_UNAVAILABLE",
    "EMAIL_VERIFICATION_REQUIRED",
    "PERMISSION_DENIED",
    "NOT_FOUND",
  ] as const)(
    "removes protected content after %s",
    async (code) => {
      executeMock
        .mockResolvedValueOnce(resource())
        .mockRejectedValueOnce(
          new RelationshipClientError(code),
        );

      await render();
      await render("account-a", "grant-a", 1);

      expect(detail.resource).toBeNull();
      expect(detail.accessLost).toBe(true);
      expect(detail.refreshFailed).toBe(false);
      expect(detail.loading).toBe(false);
      expect(detail.error).not.toBeNull();
    },
  );

  it("clears cached content when closing a resource", async () => {
    executeMock.mockResolvedValueOnce(resource());

    await render();

    expect(detail.resource).not.toBeNull();

    await render("account-a", null);

    expect(detail.resource).toBeNull();
    expect(detail.loading).toBe(false);
    expect(detail.refreshing).toBe(false);
    expect(detail.error).toBeNull();
  });

  it("requires fresh retrieval when reopening the same grant", async () => {
    const pending = deferred<SharedResourceViewResponse>();

    executeMock
      .mockResolvedValueOnce(resource())
      .mockReturnValueOnce(pending.promise);

    await render();
    await render("account-a", null);
    await render();

    expect(detail.resource).toBeNull();
    expect(detail.loading).toBe(true);
    expect(detail.refreshing).toBe(false);

    await act(async () => {
      pending.resolve(resource());
    });

    expect(detail.resource).not.toBeNull();
    expect(detail.loading).toBe(false);
    expect(executeMock).toHaveBeenCalledTimes(2);
  });

  it("never displays the previous grant while switching resources", async () => {
    const pending = deferred<SharedResourceViewResponse>();

    executeMock
      .mockResolvedValueOnce(resource("grant-a"))
      .mockReturnValueOnce(pending.promise);

    await render();
    await render("account-a", "grant-b");

    expect(detail.resource).toBeNull();
    expect(detail.loading).toBe(true);

    await act(async () => {
      pending.resolve(resource("grant-b"));
    });

    expect(detail.resource?.grantId).toBe("grant-b");
  });

  it("ignores obsolete responses after switching grants", async () => {
    const obsolete = deferred<SharedResourceViewResponse>();

    executeMock
      .mockReturnValueOnce(obsolete.promise)
      .mockResolvedValueOnce(resource("grant-b"));

    await render();

    const signal = executeMock.mock.calls[0][1].signal;

    await render("account-a", "grant-b");

    expect(signal?.aborted).toBe(true);

    await act(async () => {
      obsolete.resolve(resource("grant-a"));
    });

    expect(detail.resource?.grantId).toBe("grant-b");
    expect(detail.error).toBeNull();
  });

  it("ignores obsolete failures after a newer refresh succeeds", async () => {
    const obsolete = deferred<SharedResourceViewResponse>();

    executeMock
      .mockResolvedValueOnce(resource())
      .mockReturnValueOnce(obsolete.promise)
      .mockResolvedValueOnce(resource());

    await render();
    await render("account-a", "grant-a", 1);
    await render("account-a", "grant-a", 2);

    await act(async () => {
      obsolete.reject(
        new RelationshipClientError("PERMISSION_DENIED"),
      );
    });

    expect(detail.resource).not.toBeNull();
    expect(detail.accessLost).toBe(false);
    expect(detail.error).toBeNull();
  });

  it("does not expose previous-account content", async () => {
    const pending = deferred<SharedResourceViewResponse>();

    executeMock
      .mockResolvedValueOnce(resource())
      .mockReturnValueOnce(pending.promise);

    await render("account-a");
    await render("account-b");

    expect(detail.resource).toBeNull();
    expect(detail.loading).toBe(true);

    await act(async () => {
      pending.resolve(resource());
    });

    expect(detail.resource).not.toBeNull();

    expect(executeMock.mock.calls[1][1].expectedUserId)
      .toBe("account-b");
  });

  it("aborts pending retrieval when closing the resource", async () => {
    const pending = deferred<SharedResourceViewResponse>();

    executeMock.mockReturnValueOnce(pending.promise);

    await render();

    const signal = executeMock.mock.calls[0][1].signal;

    await render("account-a", null);

    expect(signal?.aborted).toBe(true);

    await act(async () => {
      pending.resolve(resource());
    });

    expect(detail.resource).toBeNull();
    expect(detail.loading).toBe(false);
  });

  it("aborts pending retrieval when unmounting", async () => {
    const pending = deferred<SharedResourceViewResponse>();

    executeMock.mockReturnValueOnce(pending.promise);

    await render();

    const signal = executeMock.mock.calls[0][1].signal;

    await act(() => root.unmount());

    mounted = false;

    expect(signal?.aborted).toBe(true);

    await act(async () => {
      pending.resolve(resource());
    });
  });
});
