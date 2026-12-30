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

import SharedHabitEditorShell from "./SharedHabitEditorShell";

import type {
  ComponentProps,
} from "react";

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  canLeave: vi.fn(),
  execute: vi.fn(),
  isLocked: vi.fn(),
  protectDraft: vi.fn(),
  scroll: vi.fn(),
}));

vi.mock("@/components/shared/ConfirmationProvider", () => ({
  useConfirmation: () => mocks.confirm,
}));

vi.mock("@/hooks/useUnsavedDraftProtection", () => ({
  useUnsavedDraftProtection: (options: unknown) => {
    mocks.protectDraft(options);
    return { canLeave: mocks.canLeave };
  },
}));

vi.mock("@/hooks/useScrollToSection", () => ({
  useScrollToSection: (...args: unknown[]) => {
    mocks.scroll(...args);
    return { ref: () => {} };
  },
}));

vi.mock("@/lib/utils/id", () => ({
  generateId: () => "mutation-a",
}));

type Props = ComponentProps<typeof SharedHabitEditorShell>;

describe("Shared Habit editor lifecycle", () => {
  let container: HTMLDivElement;
  let root: Root;

  const onClose = vi.fn();

  function props(overrides: Partial<Props> = {}): Props {
    return {
      title: "Edit habit",
      description: "Save habit changes?",
      target: {
        grantId: "grant-a",
        expectedGrantRevision: 1,
        resource: {
          module: "habits",
          resourceType: "habit",
          resourceId: "habit-a",
          ownerUserId: "owner-a",
        },
      },
      mutation: {
        busy: false,
        error: null,
        uncertain: false,
        execute: mocks.execute,
        isLocked: mocks.isLocked,
        clearError: vi.fn(),
        acknowledgeUncertainOutcome: vi.fn(),
        uncertainRequest: null,
      } as Props["mutation"],
      eligible: true,
      disabled: false,
      dirty: true,
      valid: true,
      resourceFingerprint: "version-1",
      draftFingerprint: "draft-1",
      createDraft: vi.fn(() => ({
        operation: "configuration.update",
        payload: {
          expectedVersion: 1,
          updates: {
            name: "Updated habit",
          },
        },
      }) as ReturnType<Props["createDraft"]>),
      successTitle: "Habit updated",
      onClose,
      children: <input aria-label="Habit value" />,
      ...overrides,
    };
  }

  async function render(overrides: Partial<Props> = {}) {
    await act(async () => {
      root.render(
        <SharedHabitEditorShell {...props(overrides)} />,
      );
    });
  }

  function button(label: string): HTMLButtonElement {
    const result = Array.from(
      container.querySelectorAll("button"),
    ).find((element) =>
      element.textContent?.trim().toLowerCase()
        .includes(label.toLowerCase()),
    );

    if (!result) {
      throw new Error(`Button not found: ${label}`);
    }

    return result;
  }

  async function click(label: string) {
    await act(async () => {
      button(label).click();
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();

    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

    mocks.canLeave.mockResolvedValue(true);
    mocks.confirm.mockResolvedValue(true);
    mocks.isLocked.mockReturnValue(false);
    mocks.execute.mockResolvedValue(null);

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });

    container.remove();
    vi.unstubAllGlobals();
  });

  it("allows saving an eligible valid changed draft", async () => {
    await render();

    expect(button("Save").disabled).toBe(false);
  });

  it.each([
    { eligible: false },
    { disabled: true },
    { dirty: false },
    { valid: false },
  ])("blocks an unavailable submission: %j", async (overrides) => {
    await render(overrides);

    expect(button("Save").disabled).toBe(true);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("blocks saving when the resource changes", async () => {
    await render();

    await render({
      resourceFingerprint: "version-2",
    });

    expect(button("Save").disabled).toBe(true);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("blocks saving after permission revocation", async () => {
    await render();

    await render({ eligible: false });

    expect(button("Save").disabled).toBe(true);
    expect(container.querySelector("input")).not.toBeNull();
  });

  it("preserves the editor when draft abandonment is rejected", async () => {
    mocks.canLeave.mockResolvedValue(false);

    await render();
    await click("Cancel");

    expect(mocks.canLeave).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes when draft abandonment is approved", async () => {
    await render();
    await click("Cancel");

    expect(mocks.canLeave).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not close while a submission is locked", async () => {
    mocks.isLocked.mockReturnValue(true);

    await render();
    await click("Cancel");

    expect(onClose).not.toHaveBeenCalled();
  });

  it("registers unsaved draft protection", async () => {
    await render();

    expect(mocks.protectDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        dirty: true,
        saving: false,
      }),
    );
  });

  it("registers automatic editor scrolling", async () => {
    await render();

    expect(mocks.scroll).toHaveBeenCalledWith(
      "habit-a",
      expect.objectContaining({
        enabled: true,
        scrollOnMount: true,
      }),
    );
  });

  it("dispatches a valid draft and closes after success", async () => {
    mocks.execute.mockResolvedValue({});

    await render();
    await click("Save");

    expect(mocks.execute).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("preserves the draft when a mutation fails", async () => {
    mocks.execute.mockResolvedValue(null);

    await render();
    await click("Save");

    expect(mocks.execute).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(container.querySelector("input")).not.toBeNull();
  });

  it("does not close when confirmation is cancelled", async () => {
    mocks.confirm.mockResolvedValue(false);

    mocks.execute.mockImplementation(
      async (...args: unknown[]) => {
        const confirm = args[2] as () => Promise<boolean>;

        if (!(await confirm())) {
          return null;
        }

        throw new Error("Cancelled confirmation dispatched.");
      },
    );

    await render();
    await click("Save");

    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not dispatch when submission is already locked", async () => {
    mocks.isLocked.mockReturnValue(true);

    await render();
    await click("Save");

    expect(mocks.execute).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("disables saving while a mutation is busy", async () => {
    await render({
      mutation: {
        ...props().mutation,
        busy: true,
      },
    });

    expect(button("Saving...").disabled).toBe(true);
  });

  it("disables saving when a mutation outcome is uncertain", async () => {
    await render({
      mutation: {
        ...props().mutation,
        uncertain: true,
      },
    });

    expect(button("Save").disabled).toBe(true);
  });

  it("rejects a stale draft before dispatch", async () => {
    await render();

    await render({
      resourceFingerprint: "version-2",
    });

    await click("Save");

    expect(mocks.execute).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

});
