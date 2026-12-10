// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useGoalQuery } from "./useGoalQuery";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((success, failure) => {
    resolve = success;
    reject = failure;
  });
  return { promise, resolve, reject };
}

describe("Goals query refresh", () => {
  let root: Root;
  let query: ReturnType<typeof useGoalQuery<string>>;
  const load = vi.fn<(signal: AbortSignal) => Promise<string>>();

  function Probe({ scope }: { scope: string | null }) {
    query = useGoalQuery(scope, load, { keepDataOnRefresh: true });
    return null;
  }

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    load.mockReset();
    root = createRoot(document.createElement("div"));
  });

  afterEach(async () => {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  it("preserves the last result through a failed refresh, then replaces it after retry", async () => {
    const refresh = deferred<string>();
    load.mockResolvedValueOnce("initial")
      .mockReturnValueOnce(refresh.promise)
      .mockResolvedValueOnce("updated");

    await act(async () => root.render(createElement(Probe, { scope: "account:goal" })));
    expect(query).toMatchObject({ data: "initial", isReady: true });

    await act(async () => query.refresh());
    expect(query).toMatchObject({ data: "initial", loading: true, isReady: false });

    await act(async () => refresh.reject(new Error("Transient error")));
    expect(query).toMatchObject({
      data: "initial", error: "Transient error", loading: false, isReady: false,
    });

    await act(async () => query.refresh());
    expect(query).toMatchObject({ data: "updated", error: null, isReady: true });
  });

  it("hides another account's data and ignores its aborted refresh", async () => {
    const oldRequest = deferred<string>();
    const newRequest = deferred<string>();
    load.mockResolvedValueOnce("private first account")
      .mockReturnValueOnce(oldRequest.promise)
      .mockReturnValueOnce(newRequest.promise);

    await act(async () => root.render(createElement(Probe, { scope: "first:goal" })));
    await act(async () => query.refresh());
    const oldSignal = load.mock.calls[1][0];

    await act(async () => root.render(createElement(Probe, { scope: "second:goal" })));
    expect(oldSignal.aborted).toBe(true);
    expect(query).toMatchObject({ data: null, loading: true, isReady: false });

    await act(async () => newRequest.resolve("private second account"));
    await act(async () => oldRequest.resolve("late first account data"));
    expect(query).toMatchObject({ data: "private second account", isReady: true });

    await act(async () => root.render(createElement(Probe, { scope: null })));
    expect(query).toMatchObject({ data: null, loading: false, isReady: false });
  });

});
