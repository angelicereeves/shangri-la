// @vitest-environment jsdom

import { act, createElement } from "react";

import {
  createRoot,
  type Root,
} from "react-dom/client";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  GrowthMutationRequest,
  GrowthOperationType,
} from "@/types/growth/operations";

import { GrowthDomainError } from "../shared/mutationError";

import {
  executeGrowthMutation,
  type GrowthClientMutationResult,
} from "../client/mutationService";

import { useGrowthMutation } from "./useGrowthMutation";

vi.mock("../client/mutationService", () => ({
  executeGrowthMutation: vi.fn(),
}));

const executeMock = vi.mocked(executeGrowthMutation);

type Request = GrowthMutationRequest<
  GrowthOperationType,
  unknown
>;

type Result = GrowthClientMutationResult<
  GrowthOperationType
>;

function request(id = "operation-1"): Request {
  return {
    operationId: id,
    operationType: "organization.createDomain",
    payload: {
      name: "Professional development",
    },
  } as Request;
}

// The service boundary is mocked here. These tests
// verify controller behavior, not result validation.
const result = {
  testResult: true,
} as unknown as Result;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;

  const promise = new Promise<T>((success, failure) => {
    resolve = success;
    reject = failure;
  });

  return { promise, resolve, reject };
}

describe("Growth mutation lifecycle", () => {
  let root: Root;

  let mutation: ReturnType<
    typeof useGrowthMutation
  >;

  const refresh = vi.fn();

  function Probe({
    userId,
  }: {
    userId: string | null;
  }) {
    mutation = useGrowthMutation(userId, refresh);
    return null;
  }

  async function render(userId: string | null) {
    await act(async () => {
      root.render(
        createElement(Probe, { userId }),
      );
    });
  }

  beforeEach(() => {
    vi.stubGlobal(
      "IS_REACT_ACT_ENVIRONMENT",
      true,
    );

    executeMock.mockReset();
    refresh.mockReset();

    root = createRoot(
      document.createElement("div"),
    );
  });

  afterEach(async () => {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  it("refreshes after a successful mutation", async () => {
    executeMock.mockResolvedValueOnce(result);

    await render("account-a");

    await act(async () => {
      const outcome = await mutation.execute(request());

      expect(outcome).toEqual({
        status: "success",
        data: result,
      });
    });

    expect(refresh).toHaveBeenCalledOnce();
    expect(mutation.isSaving).toBe(false);
    expect(mutation.hasPendingRetry).toBe(false);
    expect(mutation.mutationError).toBeNull();
  });

  it("blocks simultaneous submissions", async () => {
    const pending = deferred<Result>();

    executeMock.mockReturnValueOnce(pending.promise);

    await render("account-a");

    await act(async () => {
      const first = mutation.execute(request());

      expect(mutation.hasUnresolvedOperation())
        .toBe(true);

      const second = await mutation.execute(
        request("operation-2"),
      );

      expect(second).toEqual({
        status: "ignored",
      });

      pending.resolve(result);

      expect((await first).status).toBe("success");
    });

    expect(executeMock).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("reports saving while a request is pending", async () => {
    const pending = deferred<Result>();

    executeMock.mockReturnValueOnce(pending.promise);

    await render("account-a");

    let completion!: Promise<unknown>;

    await act(async () => {
      completion = mutation.execute(request());
    });

    expect(mutation.isSaving).toBe(true);
    expect(mutation.hasUnresolvedOperation()).toBe(true);

    await act(async () => {
      pending.resolve(result);
      await completion;
    });

    expect(mutation.isSaving).toBe(false);
    expect(mutation.hasUnresolvedOperation()).toBe(false);
  });

  it("preserves the exact original request for retry", async () => {
    executeMock
      .mockRejectedValueOnce(
        new GrowthDomainError(
          "TEMPORARILY_UNAVAILABLE",
          "Unable to confirm operation.",
        ),
      )
      .mockResolvedValueOnce(result);

    await render("account-a");

    const original = request();
    const expected = JSON.parse(JSON.stringify(original));

    await act(async () => {
      expect(
        (await mutation.execute(original)).status,
      ).toBe("error");
    });

    expect(mutation.hasPendingRetry).toBe(true);
    expect(mutation.hasUnresolvedOperation()).toBe(true);

    // Caller-side changes must not modify the retry.
    (original.payload as { name: string }).name =
      "Modified after submission";

    await act(async () => {
      expect(
        (await mutation.retryOriginal()).status,
      ).toBe("success");
    });

    expect(executeMock.mock.calls[0][1])
      .toEqual(expected);

    expect(executeMock.mock.calls[1][1])
      .toEqual(expected);

    expect(mutation.hasPendingRetry).toBe(false);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("blocks new operations while a retry is unresolved", async () => {
    executeMock.mockRejectedValueOnce(
      new GrowthDomainError(
        "TEMPORARILY_UNAVAILABLE",
        "Network failure.",
      ),
    );

    await render("account-a");

    await act(async () => {
      await mutation.execute(request());
    });

    await act(async () => {
      const outcome = await mutation.execute(
        request("operation-2"),
      );

      expect(outcome).toEqual({
        status: "ignored",
      });

      mutation.clearError();
    });

    expect(executeMock).toHaveBeenCalledOnce();
    expect(mutation.hasPendingRetry).toBe(true);
    expect(mutation.mutationError).not.toBeNull();
  });

  it("preserves retry protection after repeated failures", async () => {
    executeMock.mockRejectedValue(
      new GrowthDomainError(
        "TEMPORARILY_UNAVAILABLE",
        "Network failure.",
      ),
    );

    await render("account-a");

    await act(async () => {
      await mutation.execute(request());
    });

    await act(async () => {
      await mutation.retryOriginal();
    });

    expect(executeMock).toHaveBeenCalledTimes(2);

    expect(executeMock.mock.calls[0][1])
      .toEqual(executeMock.mock.calls[1][1]);

    expect(mutation.hasPendingRetry).toBe(true);
    expect(mutation.hasUnresolvedOperation()).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("allows another submission after definitive rejection", async () => {
    executeMock
      .mockRejectedValueOnce(
        new GrowthDomainError(
          "VALIDATION_FAILED",
          "Invalid name.",
        ),
      )
      .mockResolvedValueOnce(result);

    await render("account-a");

    await act(async () => {
      await mutation.execute(request());
    });

    expect(mutation.hasPendingRetry).toBe(false);
    expect(mutation.hasUnresolvedOperation()).toBe(false);

    await act(async () => {
      expect(
        (
          await mutation.execute(
            request("operation-2"),
          )
        ).status,
      ).toBe("success");
    });

    expect(executeMock).toHaveBeenCalledTimes(2);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("refreshes after a version conflict", async () => {
    executeMock.mockRejectedValueOnce(
      new GrowthDomainError(
        "VERSION_CONFLICT",
        "Version conflict.",
      ),
    );

    await render("account-a");

    await act(async () => {
      await mutation.execute(request());
    });

    expect(refresh).toHaveBeenCalledOnce();
    expect(mutation.hasPendingRetry).toBe(false);
    expect(mutation.feedback?.code)
      .toBe("VERSION_CONFLICT");
  });

  it("ignores submissions without an authenticated user", async () => {
    await render(null);

    await act(async () => {
      expect(
        await mutation.execute(request()),
      ).toEqual({
        status: "ignored",
      });
    });

    expect(executeMock).not.toHaveBeenCalled();
  });

  it("aborts an old account request and ignores its result", async () => {
    const pending = deferred<Result>();

    executeMock.mockReturnValueOnce(pending.promise);

    await render("account-a");

    let completion!: Promise<unknown>;

    await act(async () => {
      completion = mutation.execute(request());
    });

    const signal =
      executeMock.mock.calls[0][2]?.signal;

    await render("account-b");

    expect(signal?.aborted).toBe(true);
    expect(mutation.isSaving).toBe(false);
    expect(mutation.hasPendingRetry).toBe(false);

    await act(async () => {
      pending.resolve(result);

      expect(await completion).toEqual({
        status: "ignored",
      });
    });

    expect(refresh).not.toHaveBeenCalled();
    expect(mutation.mutationError).toBeNull();
  });

  it("does not restore stale mutation state after A to B to A", async () => {
    executeMock.mockRejectedValueOnce(
      new GrowthDomainError(
        "TEMPORARILY_UNAVAILABLE",
        "Network failure.",
      ),
    );

    await render("account-a");

    await act(async () => {
      await mutation.execute(request());
    });

    expect(mutation.hasPendingRetry).toBe(true);

    await render("account-b");
    await render("account-a");

    expect(mutation.hasPendingRetry).toBe(false);
    expect(mutation.mutationError).toBeNull();
    expect(mutation.hasUnresolvedOperation()).toBe(false);

    await act(async () => {
      expect(
        await mutation.retryOriginal(),
      ).toEqual({
        status: "ignored",
      });
    });

    expect(executeMock).toHaveBeenCalledOnce();
  });

  it("rejects a stale execution callback after account changes", async () => {
    await render("account-a");

    const staleExecute = mutation.execute;

    await render("account-b");
    await render("account-a");

    await act(async () => {
      expect(
        await staleExecute(request()),
      ).toEqual({
        status: "ignored",
      });
    });

    expect(executeMock).not.toHaveBeenCalled();
  });

  it("clears definitive errors without submitting another request", async () => {
    executeMock.mockRejectedValueOnce(
      new GrowthDomainError(
        "VALIDATION_FAILED",
        "Invalid name.",
      ),
    );

    await render("account-a");

    await act(async () => {
      await mutation.execute(request());
    });

    expect(mutation.mutationError).not.toBeNull();

    await act(async () => {
      mutation.clearError();
    });

    expect(mutation.mutationError).toBeNull();
    expect(mutation.fieldErrors).toEqual([]);
    expect(executeMock).toHaveBeenCalledOnce();
  });
});
