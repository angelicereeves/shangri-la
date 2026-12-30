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
  RelationshipApiRequestInput,
} from "@/lib/validation/relationship/api";

import {
  executeRelationshipRequest,
} from "../client/relationshipService";

import {
  RelationshipClientError,
} from "../client/relationshipClientError";

import {
  useRelationshipAction,
} from "./useRelationshipAction";

const { notify } = vi.hoisted(() => ({
  notify: vi.fn(),
}));

vi.mock("@/components/shared/ToastProvider", () => ({
  useToast: () => ({ notify }),
}));

vi.mock("@/hooks/useNavigationGuard", () => ({
  useRegisterNavigationGuard: vi.fn(),
}));

vi.mock("../client/relationshipService", () => ({
  executeRelationshipRequest: vi.fn(),
}));

const executeMock = vi.mocked(executeRelationshipRequest);

type Result = Awaited<
  ReturnType<typeof executeRelationshipRequest>
>;

const result = {
  testResult: true,
} as unknown as Result;

function request(id = "mutation-a"): RelationshipApiRequestInput {
  return {
    operation: "collaboration.execute",
    input: {
      mutationId: id,
      grantId: "grant-a",
      expectedGrantRevision: 1,
      resource: {
        module: "schedule",
        resourceType: "daily-record",
        resourceId: "record-a",
        ownerUserId: "owner-a",
      },
      operation: "progress.update",
      payload: {
        occurrenceId: "occurrence-a",
        status: "completed",
      },
    },
  };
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

describe("Relationship action lifecycle", () => {
  let root: Root;
  let action: ReturnType<typeof useRelationshipAction>;

  const refresh = vi.fn();

  function Probe({ userId }: { userId: string }) {
    action = useRelationshipAction(userId, refresh);
    return null;
  }

  async function render(userId = "account-a") {
    await act(async () => {
      root.render(<Probe userId={userId} />);
    });
  }

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

    executeMock.mockReset();
    refresh.mockReset();
    notify.mockReset();

    root = createRoot(document.createElement("div"));
  });

  afterEach(async () => {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  it("refreshes and releases the lock after success", async () => {
    executeMock.mockResolvedValueOnce(result);

    await render();

    await act(async () => {
      expect(
        await action.execute(request(), "Saved"),
      ).toEqual(result);
    });

    expect(refresh).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith({
      title: "Saved",
      tone: "success",
    });

    expect(action.busy).toBe(false);
    expect(action.isLocked()).toBe(false);
    expect(action.uncertain).toBe(false);
  });

  it("blocks simultaneous submissions", async () => {
    const pending = deferred<Result>();

    executeMock.mockReturnValueOnce(pending.promise);

    await render();

    await act(async () => {
      const first = action.execute(request(), "Saved");

      expect(action.isLocked()).toBe(true);

      expect(
        await action.execute(request("mutation-b"), "Saved"),
      ).toBeNull();

      pending.resolve(result);
      await first;
    });

    expect(executeMock).toHaveBeenCalledOnce();
    expect(action.isLocked()).toBe(false);
  });

  it("does not dispatch when confirmation is declined", async () => {
    await render();

    await act(async () => {
      expect(
        await action.execute(
          request(),
          "Saved",
          async () => false,
        ),
      ).toBeNull();
    });

    expect(executeMock).not.toHaveBeenCalled();
    expect(action.isLocked()).toBe(false);
    expect(action.uncertain).toBe(false);
  });

  it("revalidates eligibility after asynchronous confirmation", async () => {
    const confirmation = deferred<boolean>();
    let eligible = true;

    await render();

    let completion!: Promise<unknown>;

    await act(async () => {
      completion = action.execute(
        request(),
        "Saved",
        () => confirmation.promise,
        () => eligible,
      );
    });

    expect(action.busy).toBe(true);

    eligible = false;

    await act(async () => {
      confirmation.resolve(true);
      expect(await completion).toBeNull();
    });

    expect(executeMock).not.toHaveBeenCalled();
    expect(action.error).not.toBeNull();
    expect(action.uncertain).toBe(false);
    expect(action.isLocked()).toBe(false);
  });

  it("does not classify confirmation failure as uncertain", async () => {
    await render();

    await act(async () => {
      await action.execute(
        request(),
        "Saved",
        async () => {
          throw new Error("Confirmation failed");
        },
      );
    });

    expect(executeMock).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(action.uncertain).toBe(false);
    expect(action.uncertainRequest).toBeNull();
    expect(action.isLocked()).toBe(false);
  });

  it("does not classify validation failure as uncertain", async () => {
    await render();

    await act(async () => {
      await action.execute(
        request(),
        "Saved",
        undefined,
        () => {
          throw new Error("Validation failed");
        },
      );
    });

    expect(executeMock).not.toHaveBeenCalled();
    expect(action.uncertain).toBe(false);
    expect(action.isLocked()).toBe(false);
  });

  it("allows another action after definitive rejection", async () => {
    executeMock
      .mockRejectedValueOnce(
        new RelationshipClientError("CONFLICT"),
      )
      .mockResolvedValueOnce(result);

    await render();

    await act(async () => {
      expect(
        await action.execute(request(), "Saved"),
      ).toBeNull();
    });

    expect(action.error).not.toBeNull();
    expect(action.uncertain).toBe(false);

    await act(async () => {
      expect(
        await action.execute(request("mutation-b"), "Saved"),
      ).toEqual(result);
    });

    expect(executeMock).toHaveBeenCalledTimes(2);
    expect(action.error).toBeNull();
  });

  it.each([
    "NETWORK_ERROR",
    "INVALID_RESPONSE",
    "REQUEST_ABORTED",
    "INTERNAL_ERROR",
    "TEMPORARILY_UNAVAILABLE",
  ] as const)(
    "retains request identity after %s",
    async (code) => {
      executeMock.mockRejectedValueOnce(
        new RelationshipClientError(code),
      );

      await render();

      const original = request();

      await act(async () => {
        await action.execute(original, "Saved");
      });

      expect(action.uncertain).toBe(true);
      expect(action.uncertainRequest).toEqual(original);
      expect(action.isLocked()).toBe(false);

      await act(async () => {
        expect(
          await action.execute(
            request("mutation-b"),
            "Saved",
          ),
        ).toBeNull();
      });

      expect(executeMock).toHaveBeenCalledOnce();

      await act(async () => {
        action.acknowledgeUncertainOutcome();
      });

      expect(action.uncertain).toBe(false);
      expect(action.uncertainRequest).toBeNull();
      expect(action.error).toBeNull();
    },
  );

  it("aborts pending confirmation on account change", async () => {
    const confirmation = deferred<boolean>();

    await render("account-a");

    let completion!: Promise<unknown>;

    await act(async () => {
      completion = action.execute(
        request(),
        "Saved",
        () => confirmation.promise,
      );
    });

    await render("account-b");

    expect(action.busy).toBe(false);
    expect(action.isLocked()).toBe(false);

    await act(async () => {
      confirmation.resolve(true);
      expect(await completion).toBeNull();
    });

    expect(executeMock).not.toHaveBeenCalled();
  });

  it("ignores an obsolete account response", async () => {
    const pending = deferred<Result>();

    executeMock.mockReturnValueOnce(pending.promise);

    await render("account-a");

    let completion!: Promise<unknown>;

    await act(async () => {
      completion = action.execute(request(), "Saved");
    });

    const signal = executeMock.mock.calls[0][1].signal;

    await render("account-b");

    expect(signal?.aborted).toBe(true);
    expect(action.busy).toBe(false);
    expect(action.isLocked()).toBe(false);

    await act(async () => {
      pending.resolve(result);
      expect(await completion).toBeNull();
    });

    expect(refresh).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it("rejects stale callbacks after A to B to A", async () => {
    await render("account-a");

    const staleExecute = action.execute;

    await render("account-b");
    await render("account-a");

    await act(async () => {
      expect(
        await staleExecute(request(), "Saved"),
      ).toBeNull();
    });

    expect(executeMock).not.toHaveBeenCalled();
  });

  it("clears uncertainty when the account changes", async () => {
    executeMock.mockRejectedValueOnce(
      new RelationshipClientError("NETWORK_ERROR"),
    );

    await render("account-a");

    await act(async () => {
      await action.execute(request(), "Saved");
    });

    expect(action.uncertain).toBe(true);

    await render("account-b");
    await render("account-a");

    expect(action.uncertain).toBe(false);
    expect(action.uncertainRequest).toBeNull();
    expect(action.error).toBeNull();
    expect(action.isLocked()).toBe(false);
  });

  it("blocks stale execution callbacks after uncertainty", async () => {
    executeMock.mockRejectedValueOnce(
      new RelationshipClientError("NETWORK_ERROR"),
    );

    await render();

    const capturedExecute = action.execute;

    await act(async () => {
      await capturedExecute(request(), "Saved");
    });

    expect(action.uncertain).toBe(true);

    await act(async () => {
      expect(
        await capturedExecute(
          request("mutation-b"),
          "Saved",
        ),
      ).toBeNull();
    });

    expect(executeMock).toHaveBeenCalledOnce();
  });

  it("restores execution after uncertainty is acknowledged", async () => {
    executeMock
      .mockRejectedValueOnce(
        new RelationshipClientError("NETWORK_ERROR"),
      )
      .mockResolvedValueOnce(result);

    await render();

    await act(async () => {
      await action.execute(request(), "Saved");
    });

    const capturedExecute = action.execute;

    expect(action.uncertain).toBe(true);

    await act(async () => {
      action.acknowledgeUncertainOutcome();
    });

    await act(async () => {
      expect(
        await capturedExecute(
          request("mutation-b"),
          "Saved",
        ),
      ).toEqual(result);
    });

    expect(executeMock).toHaveBeenCalledTimes(2);
    expect(action.uncertain).toBe(false);
    expect(action.uncertainRequest).toBeNull();
    expect(action.isLocked()).toBe(false);
  });

});
