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
} from "@/providers/NavigationGuardProvider";

import {
  useNavigationGuard,
} from "@/hooks/useNavigationGuard";

import {
  useGrowthNavigationProtection,
  type GrowthNavigationProtectionOptions,
} from "./useGrowthNavigationProtection";

type Protection =
  ReturnType<typeof useGrowthNavigationProtection>;

type Navigation =
  ReturnType<typeof useNavigationGuard>;

interface HarnessProps {
  options: GrowthNavigationProtectionOptions;
  onReady: (
    protection: Protection,
    navigation: Navigation,
  ) => void;
}

function Harness({
  options,
  onReady,
}: HarnessProps) {
  const protection =
    useGrowthNavigationProtection(options);

  const navigation = useNavigationGuard();

  useLayoutEffect(() => {
    onReady(protection, navigation);
  }, [
    protection,
    navigation,
    onReady,
  ]);

  return null;
}

describe("Growth asynchronous navigation protection", () => {
  let container: HTMLDivElement;
  let root: Root;

  let protection: Protection;
  let navigation: Navigation;

  let unresolved: boolean;

  function render(
    overrides: Partial<GrowthNavigationProtectionOptions> = {},
  ) {
    act(() => {
      root.render(
        <NavigationGuardProvider>
          <Harness
            options={{
              dirty: false,
              saving: false,
              hasPendingRetry: false,
              hasUnresolvedOperation:
                () => unresolved,
              ...overrides,
            }}
            onReady={(current, guard) => {
              protection = current;
              navigation = guard;
            }}
          />
        </NavigationGuardProvider>,
      );
    });
  }

  function beginNavigation(
    action: () => void,
  ): Promise<boolean> {
    let result!: Promise<boolean>;

    act(() => {
      result = navigation.requestNavigation(action);
    });

    return result;
  }

  function beginClose(): Promise<boolean> {
    let result!: Promise<boolean>;

    act(() => {
      result = protection.canLeave();
    });

    return result;
  }

  async function approve() {
    await act(async () => {
      protection.confirmation.confirm();
    });
  }

  async function decline() {
    await act(async () => {
      protection.confirmation.cancel();
    });
  }

  beforeEach(() => {
    unresolved = false;

    container = document.createElement("div");
    document.body.appendChild(container);

    root = createRoot(container);

    render();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("allows navigation from a clean workspace", async () => {
    const action = vi.fn();

    await act(async () => {
      expect(
        await navigation.requestNavigation(action),
      ).toBe(true);
    });

    expect(action).toHaveBeenCalledOnce();
    expect(protection.confirmation.isOpen).toBe(false);
  });

  it("waits for discard confirmation before navigating", async () => {
    render({ dirty: true });

    const action = vi.fn();
    const result = beginNavigation(action);

    expect(action).not.toHaveBeenCalled();
    expect(protection.confirmation.isOpen).toBe(true);

    await approve();

    expect(await result).toBe(true);
    expect(action).toHaveBeenCalledOnce();
  });

  it("preserves the draft when navigation is declined", async () => {
    render({ dirty: true });

    const action = vi.fn();
    const result = beginNavigation(action);

    await decline();

    expect(await result).toBe(false);
    expect(action).not.toHaveBeenCalled();
  });

  it("allows closing an unchanged editor", async () => {
    expect(await beginClose()).toBe(true);
    expect(protection.confirmation.isOpen).toBe(false);
  });

  it("allows closing a dirty editor after confirmation", async () => {
    render({ dirty: true });

    const result = beginClose();

    await approve();

    expect(await result).toBe(true);
  });

  it("prevents closing a dirty editor when declined", async () => {
    render({ dirty: true });

    const result = beginClose();

    await decline();

    expect(await result).toBe(false);
  });

  it.each([
    { saving: true },
    { hasPendingRetry: true },
  ])(
    "blocks navigation during protected operations: %j",
    async (overrides) => {
      render({
        dirty: true,
        ...overrides,
      });

      const action = vi.fn();

      await act(async () => {
        expect(
          await navigation.requestNavigation(action),
        ).toBe(false);
      });

      expect(action).not.toHaveBeenCalled();
      expect(protection.confirmation.isOpen).toBe(false);
    },
  );

  it("checks unresolved operations before the next render", async () => {
    unresolved = true;

    const action = vi.fn();

    await act(async () => {
      expect(
        await navigation.requestNavigation(action),
      ).toBe(false);
    });

    expect(action).not.toHaveBeenCalled();
  });

  it("blocks an operation started while confirmation is open", async () => {
    render({ dirty: true });

    const action = vi.fn();
    const result = beginNavigation(action);

    unresolved = true;

    await approve();

    expect(await result).toBe(false);
    expect(action).not.toHaveBeenCalled();
  });

  it("rechecks saving state after confirmation", async () => {
    render({ dirty: true });

    const result = beginClose();

    render({
      dirty: true,
      saving: true,
    });

    await approve();

    expect(await result).toBe(false);
  });

  it("rechecks pending retry state after confirmation", async () => {
    render({ dirty: true });

    const result = beginClose();

    render({
      dirty: true,
      hasPendingRetry: true,
    });

    await approve();

    expect(await result).toBe(false);
  });

  it("rejects overlapping navigation requests", async () => {
    render({ dirty: true });

    const firstAction = vi.fn();
    const secondAction = vi.fn();

    const first = beginNavigation(firstAction);
    const second = beginNavigation(secondAction);

    expect(await second).toBe(false);

    await approve();

    expect(await first).toBe(true);
    expect(firstAction).toHaveBeenCalledOnce();
    expect(secondAction).not.toHaveBeenCalled();
  });

  it("rejects overlapping editor close requests", async () => {
    render({ dirty: true });

    const first = beginClose();
    const second = beginClose();

    expect(await second).toBe(false);

    await approve();

    expect(await first).toBe(true);
  });

  it("rejects navigation while editor discard is pending", async () => {
    render({ dirty: true });

    const close = beginClose();
    const action = vi.fn();

    await act(async () => {
      expect(
        await navigation.requestNavigation(action),
      ).toBe(false);
    });

    expect(action).not.toHaveBeenCalled();

    await decline();

    expect(await close).toBe(false);
  });

  it("allows a new navigation request after cancellation", async () => {
    render({ dirty: true });

    const action = vi.fn();

    const first = beginNavigation(action);

    await decline();

    expect(await first).toBe(false);

    const second = beginNavigation(action);

    await approve();

    expect(await second).toBe(true);
    expect(action).toHaveBeenCalledOnce();
  });

  it("cancels a pending editor confirmation on unmount", async () => {
    render({ dirty: true });

    const result = beginClose();

    act(() => {
      root.render(null);
    });

    expect(await result).toBe(false);
  });

  it("protects dirty drafts during browser unload", () => {
    render({ dirty: true });

    const event = new Event("beforeunload", {
      cancelable: true,
    });

    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it("does not block browser unload for a clean workspace", () => {
    const event = new Event("beforeunload", {
      cancelable: true,
    });

    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });

  it("protects unresolved operations during browser unload", () => {
    unresolved = true;

    const event = new Event("beforeunload", {
      cancelable: true,
    });

    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });
});
