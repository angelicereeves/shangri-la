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

import type {
  SharedScheduleTiming,
} from "@/lib/validation/relationship/projections/schedule";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import type {
  CollaborativeMutationTarget,
  CollaborativeRequest,
} from "../../client/collaboration/collaborativeRequest";

import {
  getSharedTimingFingerprint,
} from "../../client/collaboration/scheduleTimingPayload";

import SharedScheduleTimingEditor from "./SharedScheduleTimingEditor";

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  canLeave: vi.fn(),
  execute: vi.fn(),
  close: vi.fn(),
  clearError: vi.fn(),
  isLocked: vi.fn(),
}));

vi.mock("@/components/shared/ConfirmationProvider", () => ({
  useConfirmation: () => mocks.confirm,
}));

vi.mock("@/hooks/useUnsavedDraftProtection", () => ({
  useUnsavedDraftProtection: () => ({
    canLeave: mocks.canLeave,
  }),
}));

vi.mock("@/hooks/useScrollToSection", () => ({
  useScrollToSection: () => ({
    ref: { current: null },
  }),
}));

vi.mock("@/lib/utils/id", () => ({
  generateId: () => "mutation-a",
}));

const originalTiming: SharedScheduleTiming = {
  mode: "fixed",
  startTime: "09:00",
  endTime: "10:00",
  durationMinutes: 60,
  endsNextDay: false,
};

const target: CollaborativeMutationTarget = {
  grantId: "grant-a",
  expectedGrantRevision: 1,
  resource: {
    module: "schedule",
    resourceType: "daily-record",
    resourceId: "record-a",
    ownerUserId: "owner-a",
  },
};

describe("Shared Schedule timing editor", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

    vi.useFakeTimers();
    vi.setSystemTime(
      new Date("2026-12-30T12:00:00Z"),
    );

    vi.resetAllMocks();

    mocks.confirm.mockResolvedValue(true);
    mocks.canLeave.mockResolvedValue(true);
    mocks.isLocked.mockReturnValue(false);

    mocks.execute.mockImplementation(
      async (
        request: CollaborativeRequest,
        _successTitle: string,
        confirmation?: () => Promise<boolean>,
        validateBeforeDispatch?: () => boolean,
      ) => {
        if (confirmation && !(await confirmation())) {
          return null;
        }

        if (
          validateBeforeDispatch &&
          !validateBeforeDispatch()
        ) {
          return null;
        }

        return {
          mutationId: request.input.mutationId,
          changed: true,
        };
      },
    );

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());

    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function render({
    timing = originalTiming,
    grantRevision = 1,
    disabled = false,
    busy = false,
    uncertain = false,
    error = null,
    dateKey = "2026-12-30",
    timezone = "UTC",
  }: {
    timing?: SharedScheduleTiming;
    grantRevision?: number;
    disabled?: boolean;
    busy?: boolean;
    uncertain?: boolean;
    error?: string | null;
    dateKey?: string;
    timezone?: string;
  } = {}) {
    const mutation: CollaborativeMutationController = {
      execute: mocks.execute,
      uncertainRequest: null,
      busy,
      error,
      uncertain,
      isLocked: mocks.isLocked,
      clearError: mocks.clearError,
      acknowledgeUncertainOutcome: vi.fn(),
    };

    await act(async () => {
      root.render(
        <SharedScheduleTimingEditor
          mutation={mutation}
          target={{
            ...target,
            expectedGrantRevision: grantRevision,
          }}
          occurrenceId="occurrence-a"
          timing={timing}
          dateKey={dateKey}
          timezone={timezone}
          disabled={disabled}
          onClose={mocks.close}
        />,
      );
    });
  }

  function button(label: string) {
    const result = Array.from(
      container.querySelectorAll("button"),
    ).find(
      (element) => element.textContent?.trim() === label,
    );

    if (!result) {
      throw new Error(`Button not found: ${label}`);
    }

    return result;
  }

  async function click(label: string) {
    await act(async () => button(label).click());
  }

  async function selectMode(mode: string) {
    const input =
      container.querySelector<HTMLInputElement>(
        `input[type="radio"][value="${mode}"]`,
      );

    if (!input) {
      throw new Error(`Timing mode not found: ${mode}`);
    }

    await act(async () => input.click());
  }

  async function changeInput(
    selector: string,
    value: string,
  ) {
    const input =
      container.querySelector<HTMLInputElement>(selector);

    if (!input) {
      throw new Error(`Input not found: ${selector}`);
    }

    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;

    if (!setter) {
      throw new Error("Native input setter unavailable.");
    }

    await act(async () => {
      setter.call(input, value);

      input.dispatchEvent(
        new Event("input", { bubbles: true }),
      );

      input.dispatchEvent(
        new Event("change", { bubbles: true }),
      );
    });
  }

  it("disables saving an unchanged timing draft", async () => {
    await render();

    expect(button("Save timing").disabled).toBe(true);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("enables saving after a valid timing change", async () => {
    await render();
    await selectMode("all-day");

    expect(button("Save timing").disabled).toBe(false);
    expect(container.textContent).toContain("Unsaved");
  });

  it("disables saving after reverting to the original timing", async () => {
    await render();

    await selectMode("all-day");
    await selectMode("fixed");

    expect(button("Save timing").disabled).toBe(true);
  });

  it("submits the canonical operation and original fingerprint", async () => {
    await render();
    await selectMode("all-day");
    await click("Save timing");

    expect(mocks.execute).toHaveBeenCalledOnce();

    const request = mocks.execute.mock.calls[0][0];

    expect(request).toMatchObject({
      operation: "collaboration.execute",
      input: {
        mutationId: "mutation-a",
        grantId: "grant-a",
        expectedGrantRevision: 1,
        resource: target.resource,
        operation: "timing.update",
        payload: {
          occurrenceId: "occurrence-a",
          expectedTimingFingerprint:
            getSharedTimingFingerprint(originalTiming),
          timing: {
            mode: "all-day",
          },
        },
      },
    });

    expect(mocks.confirm).toHaveBeenCalledOnce();
    expect(mocks.close).toHaveBeenCalledOnce();
  });

  it("submits normalized flexible duration", async () => {
    await render();
    await selectMode("flexible");

    await changeInput(
      'input[type="number"]',
      "45",
    );

    await click("Save timing");

    expect(
      mocks.execute.mock.calls[0][0].input.payload.timing,
    ).toMatchObject({
      mode: "flexible",
      durationMinutes: 45,
    });

    expect(mocks.close).toHaveBeenCalledOnce();
  });

  it("blocks an invalid flexible duration", async () => {
    await render();
    await selectMode("flexible");

    await changeInput(
      'input[type="number"]',
      "0",
    );

    expect(button("Save timing").disabled).toBe(true);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("keeps the editor open when confirmation is declined", async () => {
    mocks.confirm.mockResolvedValue(false);

    await render();
    await selectMode("all-day");
    await click("Save timing");

    expect(mocks.confirm).toHaveBeenCalledOnce();
    expect(mocks.close).not.toHaveBeenCalled();
  });

  it("keeps the editor open after an unsuccessful mutation", async () => {
    mocks.execute.mockResolvedValue(null);

    await render();
    await selectMode("all-day");
    await click("Save timing");

    expect(mocks.close).not.toHaveBeenCalled();
  });

  it("blocks submission after the original timing changes", async () => {
    await render();
    await selectMode("all-day");

    await render({
      timing: {
        ...originalTiming,
        endTime: "11:00",
        durationMinutes: 120,
      },
    });

    expect(button("Save timing").disabled).toBe(true);

    expect(container.textContent).toContain(
      "Close and reopen the editor",
    );
  });

  it("blocks submission after the grant revision changes", async () => {
    await render();
    await selectMode("all-day");

    await render({ grantRevision: 2 });

    expect(button("Save timing").disabled).toBe(true);
  });

  it("blocks submission while the resource is unavailable", async () => {
    await render();
    await selectMode("all-day");

    await render({ disabled: true });

    expect(button("Save timing").disabled).toBe(true);
  });

  it("blocks submission while another mutation is busy", async () => {
    await render();
    await selectMode("all-day");

    await render({ busy: true });

    expect(button("Saving...").disabled).toBe(true);
    expect(button("Close").disabled).toBe(true);
  });

  it("blocks submission after an uncertain outcome", async () => {
    await render();
    await selectMode("all-day");

    await render({ uncertain: true });

    expect(button("Save timing").disabled).toBe(true);

    expect(container.textContent).toContain(
      "could not be confirmed",
    );
  });

  it("respects the synchronous submission lock", async () => {
    await render();
    await selectMode("all-day");

    mocks.isLocked.mockReturnValue(true);

    await click("Save timing");

    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("blocks historical timing edits", async () => {
    await render({ dateKey: "2026-12-29" });

    expect(button("Save timing").disabled).toBe(true);

    expect(container.textContent).toContain(
      "current calendar day",
    );
  });

  it("blocks future timing edits", async () => {
    await render({ dateKey: "2026-12-31" });

    expect(button("Save timing").disabled).toBe(true);
  });

  it("checks the owner timezone rather than the browser timezone", async () => {
    vi.setSystemTime(
      new Date("2026-12-31T02:00:00Z"),
    );

    await render({
      timezone: "America/New_York",
    });

    await selectMode("all-day");

    expect(button("Save timing").disabled).toBe(false);
  });

  it("rejects dispatch if midnight passes during confirmation", async () => {
    await render();
    await selectMode("all-day");

    mocks.confirm.mockImplementation(async () => {
      vi.setSystemTime(
        new Date("2026-12-31T00:00:01Z"),
      );

      return true;
    });

    await click("Save timing");

    expect(mocks.execute).toHaveBeenCalledOnce();
    expect(mocks.confirm).toHaveBeenCalledOnce();
    expect(mocks.close).not.toHaveBeenCalled();

    const validateBeforeDispatch =
      mocks.execute.mock.calls[0][3];

    expect(validateBeforeDispatch()).toBe(false);
  });

  it("rejects dispatch if permissions change during confirmation", async () => {
    await render();
    await selectMode("all-day");

    let resolveConfirmation!: (value: boolean) => void;

    mocks.confirm.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirmation = resolve;
        }),
    );

    await click("Save timing");

    await render({ grantRevision: 2 });

    await act(async () => {
      resolveConfirmation(true);
    });

    expect(mocks.close).not.toHaveBeenCalled();

    const validateBeforeDispatch =
      mocks.execute.mock.calls[0][3];

    expect(validateBeforeDispatch()).toBe(false);
  });

  it("displays mutation errors", async () => {
    await render({
      error: "The activity has changed.",
    });

    expect(container.textContent).toContain(
      "The activity has changed.",
    );
  });

  it("checks draft protection before closing", async () => {
    await render();
    await selectMode("all-day");
    await click("Close");

    expect(mocks.canLeave).toHaveBeenCalledOnce();
    expect(mocks.close).toHaveBeenCalledOnce();
  });

  it("keeps the draft when closing is declined", async () => {
    mocks.canLeave.mockResolvedValue(false);

    await render();
    await selectMode("all-day");
    await click("Close");

    expect(mocks.canLeave).toHaveBeenCalledOnce();
    expect(mocks.close).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Unsaved");
  });
});
