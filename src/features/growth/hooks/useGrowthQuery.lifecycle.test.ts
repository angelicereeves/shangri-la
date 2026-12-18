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

import { useGrowthQuery } from "./useGrowthQuery";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;

  const promise = new Promise<T>((success, failure) => {
    resolve = success;
    reject = failure;
  });

  return { promise, resolve, reject };
}

type Loader = (signal: AbortSignal) => Promise<string>;

describe("Growth query lifecycle", () => {
  let root: Root;

  let query: ReturnType<
    typeof useGrowthQuery<string>
  >;

  const load = vi.fn<Loader>();

  function Probe({
    scope,
    loader = load,
  }: {
    scope: string | null;
    loader?: Loader;
  }) {
    query = useGrowthQuery(scope, loader, {
      keepDataOnRefresh: true,
    });

    return null;
  }

  async function render(
    scope: string | null,
    loader: Loader = load,
  ) {
    await act(async () => {
      root.render(
        createElement(Probe, { scope, loader }),
      );
    });
  }

  beforeEach(() => {
    vi.stubGlobal(
      "IS_REACT_ACT_ENVIRONMENT",
      true,
    );

    load.mockReset();

    root = createRoot(
      document.createElement("div"),
    );
  });

  afterEach(async () => {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  it("loads an authoritative initial snapshot", async () => {
    load.mockResolvedValueOnce("initial");

    await render("account-a");

    expect(query).toMatchObject({
      data: "initial",
      loading: false,
      isReady: true,
      error: null,
    });
  });

  it("retains data during refresh without marking it ready", async () => {
    const pending = deferred<string>();

    load
      .mockResolvedValueOnce("initial")
      .mockReturnValueOnce(pending.promise);

    await render("account-a");

    await act(async () => query.refresh());

    expect(query).toMatchObject({
      data: "initial",
      loading: true,
      isRefreshing: true,
      isReady: false,
    });

    await act(async () => {
      pending.resolve("updated");
    });

    expect(query).toMatchObject({
      data: "updated",
      loading: false,
      isReady: true,
    });
  });

  it("retains stale data after a failed refresh", async () => {
    load
      .mockResolvedValueOnce("initial")
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce("recovered");

    await render("account-a");

    await act(async () => query.refresh());

    expect(query).toMatchObject({
      data: "initial",
      loading: false,
      isReady: false,
      error: "Unable to load Growth data. Please try again.",
    });

    await act(async () => query.refresh());

    expect(query).toMatchObject({
      data: "recovered",
      isReady: true,
      error: null,
    });
  });

  it("does not restore stale data after A to B to A", async () => {
    const accountB = deferred<string>();
    const returningA = deferred<string>();

    load
      .mockResolvedValueOnce("old A")
      .mockReturnValueOnce(accountB.promise)
      .mockReturnValueOnce(returningA.promise);

    await render("account-a");
    await render("account-b");

    expect(query.data).toBeNull();

    await render("account-a");

    expect(query).toMatchObject({
      data: null,
      loading: true,
      isReady: false,
    });

    expect(load.mock.calls[1][0].aborted)
      .toBe(true);

    await act(async () => {
      accountB.resolve("late B");
    });

    expect(query.data).toBeNull();

    await act(async () => {
      returningA.resolve("new A");
    });

    expect(query).toMatchObject({
      data: "new A",
      isReady: true,
    });
  });

  it("invalidates data when the loader changes", async () => {
    const pending = deferred<string>();

    load.mockResolvedValueOnce("old loader");

    await render("account-a");

    const replacement = vi.fn<Loader>(
      () => pending.promise,
    );

    await render("account-a", replacement);

    expect(query).toMatchObject({
      data: null,
      loading: true,
      isReady: false,
    });

    await act(async () => {
      pending.resolve("new loader");
    });

    expect(query).toMatchObject({
      data: "new loader",
      isReady: true,
    });
  });

  it("clears data when disabled and reloads when enabled", async () => {
    const pending = deferred<string>();

    load
      .mockResolvedValueOnce("initial")
      .mockReturnValueOnce(pending.promise);

    await render("account-a");
    await render(null);

    expect(query).toMatchObject({
      data: null,
      loading: false,
      isReady: false,
    });

    await render("account-a");

    expect(query).toMatchObject({
      data: null,
      loading: true,
      isReady: false,
    });

    await act(async () => {
      pending.resolve("reloaded");
    });

    expect(query.data).toBe("reloaded");
  });

  it("ignores an aborted request that rejects late", async () => {
    const pending = deferred<string>();

    load
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce("account B");

    await render("account-a");
    await render("account-b");

    await act(async () => {
      pending.reject(new Error("late failure"));
    });

    expect(query).toMatchObject({
      data: "account B",
      error: null,
      isReady: true,
    });
  });
});
