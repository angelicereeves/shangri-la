// @vitest-environment jsdom

import {
  act,
  useLayoutEffect,
} from "react";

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

import {
  useGrowthQuery,
} from "./useGrowthQuery";

type Query = ReturnType<typeof useGrowthQuery<string>>;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;

  const promise = new Promise<T>(
    (resolvePromise, rejectPromise) => {
      resolve = resolvePromise;
      reject = rejectPromise;
    },
  );

  return {
    promise,
    resolve,
    reject,
  };
}

describe("Growth query external refresh revision", () => {
  let container: HTMLDivElement;
  let root: Root;
  let current: Query;

  let commits: Array<{
    data: string | null;
    isReady: boolean;
    isRefreshing: boolean;
  }>;

  let requests: Array<
    ReturnType<typeof deferred<string>> & {
      signal: AbortSignal;
    }
  >;

  const loader = vi.fn(
    (signal: AbortSignal) => {
      const request = deferred<string>();

      requests.push({
        ...request,
        signal,
      });

      return request.promise;
    },
  );

  function Harness({
    revision,
    scope = "user-a",
  }: {
    revision: number;
    scope?: string;
  }) {
    const query = useGrowthQuery(
      scope,
      loader,
      {
        keepDataOnRefresh: true,
        refreshRevision: revision,
      },
    );

    useLayoutEffect(() => {
      current = query;

      commits.push({
        data: query.data,
        isReady: query.isReady,
        isRefreshing: query.isRefreshing,
      });
    });

    return null;
  }

  async function render(
    revision: number,
    scope = "user-a",
  ) {
    await act(async () => {
      root.render(
        <Harness
          revision={revision}
          scope={scope}
        />,
      );
    });
  }

  async function resolve(
    index: number,
    value: string,
  ) {
    await act(async () => {
      requests[index].resolve(value);
    });
  }

  beforeEach(() => {
    Object.assign(globalThis, {
      IS_REACT_ACT_ENVIRONMENT: true,
    });

    container = document.createElement("div");
    document.body.appendChild(container);

    root = createRoot(container);

    requests = [];
    commits = [];

    loader.mockClear();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });

    container.remove();
  });

  it("invalidates readiness on the first revision commit", async () => {
    await render(0);
    await resolve(0, "original");

    expect(current.isReady).toBe(true);

    commits = [];

    await render(1);

    expect(commits[0]).toEqual({
      data: "original",
      isReady: false,
      isRefreshing: true,
    });

    expect(current.loading).toBe(true);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("retains previous data until the new request succeeds", async () => {
    await render(0);
    await resolve(0, "original");

    await render(1);

    expect(current.data).toBe("original");
    expect(current.isReady).toBe(false);

    await resolve(1, "updated");

    expect(current.data).toBe("updated");
    expect(current.isReady).toBe(true);
    expect(current.isRefreshing).toBe(false);
  });

  it("cancels superseded revision requests", async () => {
    await render(0);
    await render(1);

    expect(requests[0].signal.aborted).toBe(true);

    await resolve(0, "obsolete");

    expect(current.data).toBeNull();
    expect(current.isReady).toBe(false);

    await resolve(1, "latest");

    expect(current.data).toBe("latest");
    expect(current.isReady).toBe(true);
  });

  it("supports consecutive revision changes", async () => {
    await render(0);
    await resolve(0, "original");

    await render(1);
    await render(2);

    expect(requests[1].signal.aborted).toBe(true);

    await resolve(1, "obsolete");

    expect(current.data).toBe("original");
    expect(current.isReady).toBe(false);

    await resolve(2, "latest");

    expect(current.data).toBe("latest");
    expect(current.isReady).toBe(true);
  });

  it("does not reload when the revision remains unchanged", async () => {
    await render(0);
    await resolve(0, "original");

    await render(0);

    expect(loader).toHaveBeenCalledTimes(1);
    expect(current.isReady).toBe(true);
  });

  it("preserves manual refresh support", async () => {
    await render(3);
    await resolve(0, "original");

    await act(async () => {
      current.refresh();
    });

    expect(loader).toHaveBeenCalledTimes(2);
    expect(current.isReady).toBe(false);
    expect(current.data).toBe("original");

    await resolve(1, "updated");

    expect(current.data).toBe("updated");
    expect(current.isReady).toBe(true);
  });

  it("does not retain another account's data", async () => {
    await render(0, "user-a");
    await resolve(0, "account-a");

    await render(1, "user-b");

    expect(current.data).toBeNull();
    expect(current.isReady).toBe(false);

    await resolve(1, "account-b");

    expect(current.data).toBe("account-b");
    expect(current.isReady).toBe(true);
  });

  it("retains data but not readiness after refresh failure", async () => {
    await render(0);
    await resolve(0, "original");

    await render(1);

    await act(async () => {
      requests[1].reject(
        new Error("Network failure"),
      );
    });

    expect(current.data).toBe("original");
    expect(current.isReady).toBe(false);
    expect(current.loading).toBe(false);
    expect(current.error).not.toBeNull();
  });
});
