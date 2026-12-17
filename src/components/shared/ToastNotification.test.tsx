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
  ToastProvider,
  useToast,
  type ToastInput,
} from "./ToastProvider";

type Controller = ReturnType<typeof useToast>;

let controller: Controller;
let container: HTMLDivElement;
let root: Root;

function Harness() {
  const currentController = useToast();

  useLayoutEffect(() => {
    controller = currentController;
  }, [currentController]);

  return <p>Application content</p>;
}

function notify(
  overrides: Partial<ToastInput> = {},
) {
  let id = "";

  act(() => {
    id = controller.notify({
      title: "Changes saved",
      tone: "success",
      ...overrides,
    });
  });

  return id;
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function getDismissButton() {
  const button =
    container.querySelector<HTMLButtonElement>(
      'button[aria-label^="Dismiss notification"]',
    );

  if (!button) {
    throw new Error("Missing dismiss button.");
  }

  return button;
}

function getToastElement() {
  const element = getDismissButton().parentElement;

  if (!element) {
    throw new Error("Missing notification.");
  }

  return element;
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "performance",
    ],
  });

  vi.stubGlobal(
    "IS_REACT_ACT_ENVIRONMENT",
    true,
  );

  container = document.createElement("div");

  document.body.appendChild(container);

  root = createRoot(container);

  act(() => {
    root.render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    );
  });
});

afterEach(() => {
  act(() => root.unmount());

  container.remove();

  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Toast notification interactions", () => {
  it("preserves application content", () => {
    expect(
      container.textContent,
    ).toContain("Application content");
  });

  it("displays success notifications", () => {
    notify();

    expect(
      container.querySelector('[role="status"]')
        ?.textContent,
    ).toContain("Changes saved");
  });

  it("displays optional descriptions", () => {
    notify({
      description: "Your learning progress was updated.",
    });

    expect(
      container.textContent,
    ).toContain(
      "Your learning progress was updated.",
    );
  });

  it("announces errors using an alert role", () => {
    notify({
      title: "Unable to save",
      tone: "error",
    });

    expect(
      container.querySelector('[role="alert"]')
        ?.textContent,
    ).toContain("Unable to save");
  });

  it("automatically dismisses successful notifications", () => {
    notify();

    advance(3999);

    expect(
      container.textContent,
    ).toContain("Changes saved");

    advance(1);

    expect(
      container.textContent,
    ).not.toContain("Changes saved");
  });

  it("preserves error notifications for longer", () => {
    notify({
      title: "Unable to save",
      tone: "error",
    });

    advance(4000);

    expect(
      container.textContent,
    ).toContain("Unable to save");

    advance(4000);

    expect(
      container.textContent,
    ).not.toContain("Unable to save");
  });

  it("supports manual dismissal", () => {
    notify();

    act(() => getDismissButton().click());

    expect(
      container.textContent,
    ).not.toContain("Changes saved");
  });

  it("supports dismissal by identifier", () => {
    const id = notify();

    act(() => controller.dismiss(id));

    expect(
      container.textContent,
    ).not.toContain("Changes saved");
  });

  it("supports persistent notifications", () => {
    notify({ durationMs: 0 });

    advance(120000);

    expect(
      container.textContent,
    ).toContain("Changes saved");
  });

  it("clears all notifications", () => {
    notify({ title: "First" });
    notify({ title: "Second" });

    act(() => controller.clear());

    expect(
      container.querySelectorAll('[role="status"]'),
    ).toHaveLength(0);
  });

  it("replaces duplicate notifications", () => {
    notify({
      title: "Original",
      dedupeKey: "operation-1",
    });

    notify({
      title: "Updated",
      dedupeKey: "operation-1",
    });

    expect(
      container.textContent,
    ).not.toContain("Original");

    expect(
      container.textContent,
    ).toContain("Updated");
  });

  it("limits visible notifications to three", () => {
    notify({ title: "First" });
    notify({ title: "Second" });
    notify({ title: "Third" });
    notify({ title: "Fourth" });

    expect(
      container.querySelectorAll('[role="status"]'),
    ).toHaveLength(3);

    expect(
      container.textContent,
    ).not.toContain("First");
  });

  it("pauses expiration during pointer interaction", () => {
    notify();

    advance(1000);

    const element = getToastElement();

    act(() => {
      element.dispatchEvent(
        new MouseEvent("mouseover", {
          bubbles: true,
        }),
      );
    });

    advance(10000);

    expect(
      container.textContent,
    ).toContain("Changes saved");

    act(() => {
      element.dispatchEvent(
        new MouseEvent("mouseout", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      );
    });

    advance(2999);

    expect(
      container.textContent,
    ).toContain("Changes saved");

    advance(1);

    expect(
      container.textContent,
    ).not.toContain("Changes saved");
  });

  it("pauses expiration during keyboard focus", () => {
    notify();

    advance(1000);

    act(() => getDismissButton().focus());

    advance(10000);

    expect(
      container.textContent,
    ).toContain("Changes saved");

    act(() => getDismissButton().blur());

    advance(3000);

    expect(
      container.textContent,
    ).not.toContain("Changes saved");
  });

  it("cancels notification timers when cleared", () => {
    notify();

    act(() => controller.clear());

    expect(vi.getTimerCount()).toBe(0);
  });
});
