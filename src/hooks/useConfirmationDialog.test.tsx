// @vitest-environment jsdom

import { act, useLayoutEffect } from "react";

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
  useConfirmationDialog,
} from "./useConfirmationDialog";

type Controller = ReturnType<
  typeof useConfirmationDialog
>;

let controller: Controller;
let container: HTMLDivElement;
let root: Root | null;

const configuration = {
  title: "Archive item?",
  description: "Your history will be preserved.",
  confirmLabel: "Archive",
  tone: "warning",
} as const;

function Harness() {
  const currentController = useConfirmationDialog();

  useLayoutEffect(() => {
    controller = currentController;
  }, [currentController]);

  return (
    <div>
      {currentController.configuration?.title}
    </div>
  );
}

function requestConfirmation() {
  let result!: Promise<boolean>;

  act(() => {
    result = controller.request(configuration);
  });

  return result;
}

beforeEach(() => {
  vi.stubGlobal(
    "IS_REACT_ACT_ENVIRONMENT",
    true,
  );

  container = document.createElement("div");

  document.body.appendChild(container);

  root = createRoot(container);

  act(() => {
    root?.render(<Harness />);
  });
});

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
  }

  root = null;

  container.remove();

  vi.unstubAllGlobals();
});

describe("useConfirmationDialog", () => {
  it("starts without a pending confirmation", () => {
    expect(controller.isOpen).toBe(false);

    expect(
      controller.configuration,
    ).toBeNull();

    expect(
      controller.hasPendingConfirmation(),
    ).toBe(false);
  });

  it("opens a requested confirmation", async () => {
    const result = requestConfirmation();

    expect(controller.isOpen).toBe(true);

    expect(
      controller.configuration,
    ).toEqual(configuration);

    expect(
      controller.hasPendingConfirmation(),
    ).toBe(true);

    act(() => controller.cancel());

    await expect(result).resolves.toBe(false);
  });

  it("resolves confirmed requests as true", async () => {
    const result = requestConfirmation();

    act(() => controller.confirm());

    await expect(result).resolves.toBe(true);

    expect(controller.isOpen).toBe(false);
  });

  it("resolves cancelled requests as false", async () => {
    const result = requestConfirmation();

    act(() => controller.cancel());

    await expect(result).resolves.toBe(false);

    expect(controller.isOpen).toBe(false);
  });

  it("clears the configuration after confirmation", async () => {
    const result = requestConfirmation();

    act(() => controller.confirm());

    await result;

    expect(
      controller.configuration,
    ).toBeNull();

    expect(
      controller.hasPendingConfirmation(),
    ).toBe(false);
  });

  it("rejects overlapping confirmation requests", async () => {
    const first = requestConfirmation();
    const second = requestConfirmation();

    await expect(second).resolves.toBe(false);

    expect(controller.isOpen).toBe(true);

    act(() => controller.confirm());

    await expect(first).resolves.toBe(true);
  });

  it("rejects duplicate requests before rerendering", async () => {
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;

    act(() => {
      first = controller.request(configuration);
      second = controller.request(configuration);
    });

    await expect(second).resolves.toBe(false);

    act(() => controller.cancel());

    await expect(first).resolves.toBe(false);
  });

  it("supports consecutive confirmations", async () => {
    const first = requestConfirmation();

    act(() => controller.confirm());

    await expect(first).resolves.toBe(true);

    const second = requestConfirmation();

    act(() => controller.cancel());

    await expect(second).resolves.toBe(false);
  });

  it("ignores confirmation without a pending request", () => {
    act(() => controller.confirm());

    expect(controller.isOpen).toBe(false);
  });

  it("ignores cancellation without a pending request", () => {
    act(() => controller.cancel());

    expect(controller.isOpen).toBe(false);
  });

  it("settles a request only once", async () => {
    const result = requestConfirmation();

    act(() => {
      controller.confirm();
      controller.cancel();
      controller.confirm();
    });

    await expect(result).resolves.toBe(true);
  });

  it("cancels outstanding confirmation on unmount", async () => {
    const result = requestConfirmation();

    act(() => root?.unmount());

    root = null;

    await expect(result).resolves.toBe(false);
  });

  it("rejects requests from an unmounted controller", async () => {
    const previousController = controller;

    act(() => root?.unmount());

    root = null;

    await expect(
      previousController.request(configuration),
    ).resolves.toBe(false);
  });

  it("preserves configuration during overlapping requests", async () => {
    const first = requestConfirmation();

    let second!: Promise<boolean>;

    act(() => {
      second = controller.request({
        title: "Different action",
        description: "Different description",
      });
    });

    await expect(second).resolves.toBe(false);

    expect(
      controller.configuration?.title,
    ).toBe(configuration.title);

    act(() => controller.cancel());

    await first;
  });
});
