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
  NavigationGuardProvider,
  type NavigationGuardContextValue,
} from "./NavigationGuardProvider";

import {
  useNavigationGuard,
} from "@/hooks/useNavigationGuard";

function Harness({
  onReady,
}: {
  onReady: (
    navigation: NavigationGuardContextValue,
  ) => void;
}) {
  const navigation = useNavigationGuard();

  useLayoutEffect(() => {
    onReady(navigation);
  }, [navigation, onReady]);

  return null;
}

function deferredConfirmation() {
  let resolve!: (approved: boolean) => void;

  const promise = new Promise<boolean>((complete) => {
    resolve = complete;
  });

  return { promise, resolve };
}

describe("NavigationGuardProvider final safety", () => {
  let container: HTMLDivElement;
  let root: Root;
  let navigation: NavigationGuardContextValue;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);

    root = createRoot(container);

    act(() => {
      root.render(
        <NavigationGuardProvider>
          <Harness
            onReady={(value) => {
              navigation = value;
            }}
          />
        </NavigationGuardProvider>,
      );
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  async function request(action: () => void) {
    let result = false;

    await act(async () => {
      result = await navigation.requestNavigation(action);
    });

    return result;
  }

  it("preserves compatibility with existing guards", async () => {
    const guard = vi.fn(() => true);
    const action = vi.fn();

    navigation.registerGuard(Symbol(), guard);

    expect(await request(action)).toBe(true);
    expect(guard).toHaveBeenCalledOnce();
    expect(action).toHaveBeenCalledOnce();
  });

  it("checks final safety without repeating consent", async () => {
    const guard = vi.fn(() => true);
    const safety = vi.fn(() => true);
    const action = vi.fn();

    navigation.registerGuard(Symbol(), guard, safety);

    expect(await request(action)).toBe(true);
    expect(guard).toHaveBeenCalledOnce();
    expect(safety).toHaveBeenCalledOnce();
    expect(action).toHaveBeenCalledOnce();
  });

  it("blocks navigation when final safety fails", async () => {
    const action = vi.fn();

    navigation.registerGuard(
      Symbol(),
      () => true,
      () => false,
    );

    expect(await request(action)).toBe(false);
    expect(action).not.toHaveBeenCalled();
  });

  it("fails safely when a safety check throws", async () => {
    const action = vi.fn();

    navigation.registerGuard(
      Symbol(),
      () => true,
      () => {
        throw new Error("Safety unavailable");
      },
    );

    expect(await request(action)).toBe(false);
    expect(action).not.toHaveBeenCalled();
  });

  it("does not execute safety checks after consent is declined", async () => {
    const safety = vi.fn(() => true);
    const action = vi.fn();

    navigation.registerGuard(
      Symbol(),
      () => false,
      safety,
    );

    expect(await request(action)).toBe(false);
    expect(safety).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
  });

  it("rechecks an earlier guard after a later confirmation", async () => {
    let safe = true;

    const first = vi.fn(() => true);
    const confirmation = deferredConfirmation();
    const second = vi.fn(() => confirmation.promise);
    const action = vi.fn();

    navigation.registerGuard(
      Symbol(),
      first,
      () => safe,
    );

    navigation.registerGuard(Symbol(), second);

    let result!: Promise<boolean>;

    await act(async () => {
      result = navigation.requestNavigation(action);
      await Promise.resolve();
    });

    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();

    safe = false;

    await act(async () => {
      confirmation.resolve(true);
    });

    expect(await result).toBe(false);
    expect(action).not.toHaveBeenCalled();
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
  });

  it("blocks newly registered guards during confirmation", async () => {
    const confirmation = deferredConfirmation();
    const action = vi.fn();

    navigation.registerGuard(
      Symbol(),
      () => confirmation.promise,
    );

    let result!: Promise<boolean>;

    act(() => {
      result = navigation.requestNavigation(action);
    });

    navigation.registerGuard(
      Symbol(),
      () => false,
    );

    await act(async () => {
      confirmation.resolve(true);
    });

    expect(await result).toBe(false);
    expect(action).not.toHaveBeenCalled();
  });

  it("blocks replaced guards during confirmation", async () => {
    const id = Symbol();
    const confirmation = deferredConfirmation();
    const action = vi.fn();

    navigation.registerGuard(
      id,
      () => confirmation.promise,
    );

    let result!: Promise<boolean>;

    act(() => {
      result = navigation.requestNavigation(action);
    });

    navigation.registerGuard(id, () => false);

    await act(async () => {
      confirmation.resolve(true);
    });

    expect(await result).toBe(false);
    expect(action).not.toHaveBeenCalled();
  });

  it("blocks removed guards during confirmation", async () => {
    const confirmation = deferredConfirmation();
    const action = vi.fn();

    const unregister = navigation.registerGuard(
      Symbol(),
      () => confirmation.promise,
    );

    let result!: Promise<boolean>;

    act(() => {
      result = navigation.requestNavigation(action);
    });

    unregister();

    await act(async () => {
      confirmation.resolve(true);
    });

    expect(await result).toBe(false);
    expect(action).not.toHaveBeenCalled();
  });

  it("allows another navigation after a safety rejection", async () => {
    let safe = false;

    const action = vi.fn();

    navigation.registerGuard(
      Symbol(),
      () => true,
      () => safe,
    );

    expect(await request(action)).toBe(false);

    safe = true;

    expect(await request(action)).toBe(true);
    expect(action).toHaveBeenCalledOnce();
  });
});
