import {
  describe,
  expect,
  it,
} from "vitest";

import {
  RequestCancelledError,
  isRequestCancelled,
  throwIfRequestCancelled,
  isRequestCancellationError,
  type RequestCancellationOptions,
} from "./requestCancellation";

/* =========================================================
   Cancellation state
========================================================= */

describe("isRequestCancelled", () => {
  it("returns false without a cancellation signal", () => {
    expect(
      isRequestCancelled()
    ).toBe(false);
  });

  it("returns false for an active request", () => {
    const controller = new AbortController();

    expect(
      isRequestCancelled(controller.signal)
    ).toBe(false);
  });

  it("returns true for a cancelled request", () => {
    const controller = new AbortController();

    controller.abort();

    expect(
      isRequestCancelled(controller.signal)
    ).toBe(true);
  });

  it("detects cancellation after a request starts", () => {
    const controller = new AbortController();

    expect(
      isRequestCancelled(controller.signal)
    ).toBe(false);

    controller.abort();

    expect(
      isRequestCancelled(controller.signal)
    ).toBe(true);
  });

  it("keeps independent request signals isolated", () => {
    const first = new AbortController();
    const second = new AbortController();

    first.abort();

    expect(
      isRequestCancelled(first.signal)
    ).toBe(true);

    expect(
      isRequestCancelled(second.signal)
    ).toBe(false);
  });
});

/* =========================================================
   Cancellation enforcement
========================================================= */

describe("throwIfRequestCancelled", () => {
  it("allows requests without a cancellation signal", () => {
    expect(() =>
      throwIfRequestCancelled()
    ).not.toThrow();
  });

  it("allows active requests", () => {
    const controller = new AbortController();

    expect(() =>
      throwIfRequestCancelled(
        controller.signal
      )
    ).not.toThrow();
  });

  it("rejects cancelled requests", () => {
    const controller = new AbortController();

    controller.abort();

    expect(() =>
      throwIfRequestCancelled(
        controller.signal
      )
    ).toThrow(RequestCancelledError);
  });

  it("detects cancellation between asynchronous operations", async () => {
    const controller = new AbortController();

    async function executeRequest() {
      throwIfRequestCancelled(
        controller.signal
      );

      await Promise.resolve();

      throwIfRequestCancelled(
        controller.signal
      );

      return "completed";
    }

    const request = executeRequest();

    controller.abort();

    await expect(request).rejects.toBeInstanceOf(
      RequestCancelledError
    );
  });

  it("prevents subsequent work after cancellation", async () => {
    const controller = new AbortController();

    const completedOperations: string[] = [];

    async function executeRequest() {
      throwIfRequestCancelled(
        controller.signal
      );

      completedOperations.push("first");

      await Promise.resolve();

      throwIfRequestCancelled(
        controller.signal
      );

      completedOperations.push("second");
    }

    const request = executeRequest();

    controller.abort();

    await expect(request).rejects.toBeInstanceOf(
      RequestCancelledError
    );

    expect(completedOperations).toEqual([
      "first",
    ]);
  });
});

/* =========================================================
   Cancellation error identification
========================================================= */

describe("isRequestCancellationError", () => {
  it("recognizes the shared cancellation error", () => {
    expect(
      isRequestCancellationError(
        new RequestCancelledError()
      )
    ).toBe(true);
  });

  it("recognizes native abort errors", () => {
    const error = new DOMException(
      "The operation was aborted.",
      "AbortError"
    );

    expect(
      isRequestCancellationError(error)
    ).toBe(true);
  });

  it("does not classify ordinary errors as cancellation", () => {
    expect(
      isRequestCancellationError(
        new Error("Database request failed.")
      )
    ).toBe(false);
  });

  it("does not classify permission errors as cancellation", () => {
    const error = new Error(
      "Missing or insufficient permissions."
    );

    error.name = "FirebaseError";

    expect(
      isRequestCancellationError(error)
    ).toBe(false);
  });

  it.each([
    null,
    undefined,
    false,
    true,
    0,
    "",
    "AbortError",
    {},
    [],
  ])(
    "rejects unrelated values: %j",
    (value) => {
      expect(
        isRequestCancellationError(value)
      ).toBe(false);
    }
  );
});

/* =========================================================
   Cancellation error contract
========================================================= */

describe("RequestCancelledError", () => {
  it("provides a recognizable error name", () => {
    const error = new RequestCancelledError();

    expect(error.name).toBe(
      "RequestCancelledError"
    );

    expect(error).toBeInstanceOf(Error);
  });

  it("provides a default error message", () => {
    const error = new RequestCancelledError();

    expect(error.message).toBe(
      "The request was cancelled."
    );
  });

  it("supports a custom error message", () => {
    const error = new RequestCancelledError(
      "History retrieval was cancelled."
    );

    expect(error.message).toBe(
      "History retrieval was cancelled."
    );
  });
});

/* =========================================================
   Optional cancellation contract
========================================================= */

describe("RequestCancellationOptions", () => {
  it("supports existing callers without a signal", () => {
    const options: RequestCancellationOptions = {};

    expect(
      isRequestCancelled(options.signal)
    ).toBe(false);
  });

  it("supports cancellation-aware callers", () => {
    const controller = new AbortController();

    const options: RequestCancellationOptions = {
      signal: controller.signal,
    };

    controller.abort();

    expect(
      isRequestCancelled(options.signal)
    ).toBe(true);
  });
});