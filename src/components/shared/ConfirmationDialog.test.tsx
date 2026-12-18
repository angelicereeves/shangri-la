// @vitest-environment jsdom

import { act } from "react";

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

import ConfirmationDialog, {
  type ConfirmationDialogProps,
} from "./ConfirmationDialog";

let container: HTMLDivElement;
let root: Root;
let trigger: HTMLButtonElement;

const onConfirm = vi.fn();
const onCancel = vi.fn();

function render(
  overrides: Partial<ConfirmationDialogProps> = {},
) {
  act(() => {
    root.render(
      <ConfirmationDialog
        open
        title="Archive learning item?"
        description="Historical records will be preserved."
        confirmLabel="Archive item"
        tone="warning"
        onConfirm={onConfirm}
        onCancel={onCancel}
        {...overrides}
      />,
    );
  });
}

function getDialog() {
  const dialog =
    container.querySelector("dialog");

  if (!dialog) {
    throw new Error("Missing confirmation dialog.");
  }

  return dialog;
}

function getButton(label: string) {
  const button = [
    ...container.querySelectorAll("button"),
  ].find(
    (element) =>
      element.textContent?.trim() === label ||
      element.getAttribute("aria-label") === label,
  );

  if (!button) {
    throw new Error(`Missing button: ${label}`);
  }

  return button;
}

function click(button: HTMLButtonElement) {
  act(() => button.click());
}

beforeEach(() => {
  vi.stubGlobal(
    "IS_REACT_ACT_ENVIRONMENT",
    true,
  );

  onConfirm.mockClear();
  onCancel.mockClear();

  Object.defineProperty(
    HTMLDialogElement.prototype,
    "showModal",
    {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
    },
  );

  Object.defineProperty(
    HTMLDialogElement.prototype,
    "close",
    {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.removeAttribute("open");
      },
    },
  );

  trigger = document.createElement("button");
  trigger.textContent = "Open confirmation";

  document.body.appendChild(trigger);

  trigger.focus();

  container = document.createElement("div");

  document.body.appendChild(container);

  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());

  container.remove();
  trigger.remove();

  vi.unstubAllGlobals();
});

describe("ConfirmationDialog", () => {
  it("opens a modal confirmation", () => {
    render();

    expect(getDialog().open).toBe(true);
  });

  it("does not open when disabled", () => {
    render({ open: false });

    expect(getDialog().open).toBe(false);
  });

  it("displays the action title and description", () => {
    render();

    expect(
      container.textContent,
    ).toContain("Archive learning item?");

    expect(
      container.textContent,
    ).toContain(
      "Historical records will be preserved.",
    );
  });

  it("provides an accessible dialog title", () => {
    render();

    const titleId =
      getDialog().getAttribute("aria-labelledby");

    expect(titleId).toBeTruthy();

    expect(
      document.getElementById(titleId!)?.textContent,
    ).toBe("Archive learning item?");
  });

  it("initially focuses the safer cancel action", () => {
    render();

    expect(document.activeElement).toBe(
      getButton("Cancel"),
    );
  });

  it("invokes confirmation when confirmed", () => {
    render();

    click(getButton("Archive item"));

    expect(onConfirm).toHaveBeenCalledTimes(1);

    expect(onCancel).not.toHaveBeenCalled();
  });

  it("invokes cancellation from the cancel button", () => {
    render();

    click(getButton("Cancel"));

    expect(onCancel).toHaveBeenCalledTimes(1);

    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("supports cancellation from the close button", () => {
    render();

    click(getButton("Close confirmation"));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("supports Escape cancellation", () => {
    render();

    const event = new Event("cancel", {
      cancelable: true,
    });

    act(() => {
      getDialog().dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("disables all action buttons while busy", () => {
    render({ busy: true });

    expect(
      getButton("Cancel").disabled,
    ).toBe(true);

    expect(
      getButton("Archive item").disabled,
    ).toBe(true);

    expect(
      getButton("Close confirmation").disabled,
    ).toBe(true);
  });

  it("prevents Escape cancellation while busy", () => {
    render({ busy: true });

    const event = new Event("cancel", {
      cancelable: true,
    });

    act(() => {
      getDialog().dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);

    expect(onCancel).not.toHaveBeenCalled();
  });

  it("restores focus when the dialog closes", () => {
    render();

    render({ open: false });

    expect(document.activeElement).toBe(trigger);
  });

  it("restores focus when the dialog unmounts", () => {
    render();

    act(() => root.render(null));

    expect(document.activeElement).toBe(trigger);
  });

  it("displays an accessible error", () => {
    render({
      error: "Unable to complete this operation.",
    });

    expect(
      container.querySelector('[role="alert"]')
        ?.textContent,
    ).toBe("Unable to complete this operation.");
  });

  it("supports custom button labels", () => {
    render({
      confirmLabel: "Restore",
      cancelLabel: "Keep archived",
    });

    expect(getButton("Restore")).toBeTruthy();

    expect(getButton("Keep archived")).toBeTruthy();
  });

  it("supports additional confirmation content", () => {
    render({
      children: (
        <p>Additional action information.</p>
      ),
    });

    expect(container.textContent).toContain(
      "Additional action information.",
    );
  });
});
