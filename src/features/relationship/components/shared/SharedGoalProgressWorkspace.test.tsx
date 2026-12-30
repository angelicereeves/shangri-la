// @vitest-environment jsdom

import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  createGoalFixture,
} from "../../testing/projectionFixtures";

import type {
  SharedGoalProgressRecord,
} from "@/lib/validation/relationship/projections/goalChildren";

import SharedGoalProgressWorkspace
  from "./SharedGoalProgressWorkspace";

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  canLeave: vi.fn(),
}));

vi.mock(
  "@/components/shared/ConfirmationProvider",
  () => ({
    useConfirmation: () => mocks.confirm,
  }),
);

vi.mock(
  "@/hooks/useUnsavedDraftProtection",
  () => ({
    useUnsavedDraftProtection: () => ({
      canLeave: mocks.canLeave,
    }),
  }),
);

vi.mock(
  "@/hooks/useScrollToSection",
  () => ({
    useScrollToSection: () => ({
      ref: () => undefined,
    }),
  }),
);

type Props = ComponentProps<
  typeof SharedGoalProgressWorkspace
>;

const permissions = {
  canCollaborate: true,
  capabilities: ["progress.add", "history.edit"],
};

const target: NonNullable<Props["target"]> = {
  grantId: "grant-a",
  expectedGrantRevision: 1,
  resource: {
    module: "goals",
    resourceType: "goal",
    resourceId: "goal-a",
    ownerUserId: "owner-a",
  },
};

const record: SharedGoalProgressRecord = {
  id: "record-a",
  sequence: 1,
  version: 1,
  currentRevision: 1,
  measurementRevision: 2,
  effectiveDateKey: "2026-12-29",
  recordedAt: "2026-12-29T10:00:00.000Z",
  status: "effective",
  operation: {
    type: "set_percentage",
    percentage: 2500,
  },
  formattedValue: "25%",
};

function createContent(): Props["content"] {
  const fixture = createGoalFixture();

  return {
    ...fixture,
    goal: {
      ...fixture.goal,
      status: "active",
      measurementType: "percentage",
    },
    measurement: {
      type: "percentage",
      startingPercentage: 0,
    },
    concurrency: {
      ...fixture.concurrency,
      version: 5,
      measurementRevision: 2,
      historyVersion: 4,
    },
    progressHistory: {
      items: [record],
      hasMore: false,
      limit: 50,
    },
  };
}

describe("Shared Goal progress collaboration", () => {
  let container: HTMLDivElement;
  let root: Root;
  let execute: ReturnType<typeof vi.fn>;
  let mutation: NonNullable<Props["mutation"]>;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

    mocks.confirm.mockReset();
    mocks.confirm.mockResolvedValue(true);

    mocks.canLeave.mockReset();
    mocks.canLeave.mockResolvedValue(true);

    execute = vi.fn().mockResolvedValue(null);

    mutation = {
      busy: false,
      error: null,
      uncertain: false,
      uncertainRequest: null,
      execute,
      isLocked: () => false,
      clearError: vi.fn(),
      acknowledgeUncertainOutcome: vi.fn(),
    } as NonNullable<Props["mutation"]>;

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

  async function render(
    overrides: Partial<Props> = {},
  ) {
    await act(async () => {
      root.render(
        <SharedGoalProgressWorkspace
          content={createContent()}
          permissions={permissions}
          target={target}
          mutation={mutation}
          {...overrides}
        />,
      );
    });
  }

  function button(label: string) {
    return Array.from(
      container.querySelectorAll("button"),
    ).find(
      (item) => item.textContent?.trim() === label,
    );
  }

  async function click(label: string) {
    const element = button(label);

    if (!element) {
      throw new Error(`Button not found: ${label}`);
    }

    await act(async () => {
      element.click();
    });
  }

  function editor() {
    return container.querySelector("form");
  }

  function input(selector: string) {
    const element =
      container.querySelector<HTMLInputElement>(
        selector,
      );

    if (!element) {
      throw new Error(`Input not found: ${selector}`);
    }

    return element;
  }

  async function setInput(
    selector: string,
    value: string,
  ) {
    const element = input(selector);

    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;

    await act(async () => {
      setter?.call(element, value);

      element.dispatchEvent(
        new Event("input", { bubbles: true }),
      );

      element.dispatchEvent(
        new Event("change", { bubbles: true }),
      );
    });
  }

  async function acknowledge() {
    await act(async () => {
      input('input[type="checkbox"]').click();
    });
  }

  it("does not open an editor automatically", async () => {
    await render();
    expect(editor()).toBeNull();
  });

  it("shows progress and history actions", async () => {
    await render();

    expect(button("Record progress")).toBeDefined();
    expect(button("Correct")).toBeDefined();
    expect(button("Void")).toBeDefined();
    expect(button("Restore")).toBeUndefined();
  });

  it("hides all actions for view-only access", async () => {
    await render({
      permissions: {
        canCollaborate: false,
        capabilities: [],
      },
    });

    expect(button("Record progress")).toBeUndefined();
    expect(button("Correct")).toBeUndefined();
    expect(button("Void")).toBeUndefined();
  });

  it("respects progress-only permissions", async () => {
    await render({
      permissions: {
        canCollaborate: true,
        capabilities: ["progress.add"],
      },
    });

    expect(button("Record progress")).toBeDefined();
    expect(button("Correct")).toBeUndefined();
    expect(button("Void")).toBeUndefined();
  });

  it("respects history-only permissions", async () => {
    await render({
      permissions: {
        canCollaborate: true,
        capabilities: ["history.edit"],
      },
    });

    expect(button("Record progress")).toBeUndefined();
    expect(button("Correct")).toBeDefined();
    expect(button("Void")).toBeDefined();
  });

  it("requires a mutation target", async () => {
    await render({ target: undefined });

    expect(button("Record progress")).toBeUndefined();
    expect(button("Correct")).toBeUndefined();
  });

  it("requires a mutation controller", async () => {
    await render({ mutation: undefined });

    expect(button("Record progress")).toBeUndefined();
    expect(button("Correct")).toBeUndefined();
  });

  it("blocks editing while refreshing", async () => {
    await render({ editingDisabled: true });

    expect(button("Record progress")?.disabled).toBe(true);
    expect(button("Correct")?.disabled).toBe(true);
  });

  it("blocks editing during a mutation", async () => {
    await render({
      mutation: { ...mutation, busy: true },
    });

    expect(button("Record progress")?.disabled).toBe(true);
    expect(button("Correct")?.disabled).toBe(true);
  });

  it("blocks editing after an uncertain outcome", async () => {
    await render({
      mutation: { ...mutation, uncertain: true },
    });

    expect(button("Record progress")?.disabled).toBe(true);
  });

  it("opens a blank recording editor", async () => {
    await render();
    await click("Record progress");

    expect(editor()).not.toBeNull();
    expect(input('input[type="date"]').value).toBe("");
    expect(input('input[type="number"]').value).toBe("");
    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("prevents opening a second editor", async () => {
    await render();
    await click("Record progress");

    expect(button("Correct")?.disabled).toBe(true);
    expect(button("Void")?.disabled).toBe(true);
  });

  it("initializes correction with the historical value", async () => {
    await render();
    await click("Correct");

    expect(input('input[type="number"]').value).toBe("25");

    expect(input('input[type="date"]').value).toBe(
      record.effectiveDateKey,
    );

    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("submits a corrected progress value", async () => {
    await render();
    await click("Correct");
    await setInput('input[type="number"]', "35.5");
    await click("Save changes");

    expect(execute).toHaveBeenCalledTimes(1);

    expect(execute.mock.calls[0][0]).toMatchObject({
      input: {
        operation: "progress.correct",
        payload: {
          expectedGoalVersion: 5,
          recordId: record.id,
          expectation: {
            measurementRevision: 2,
            historyVersion: 4,
            recordVersion: 1,
          },
          correctedOperation: {
            type: "set_percentage",
            percentage: 3550,
          },
        },
      },
    });
  });

  it("records new progress with the selected date", async () => {
    await render();
    await click("Record progress");

    await setInput('input[type="date"]', "2026-12-30");
    await setInput('input[type="number"]', "40");

    await click("Save changes");

    expect(execute).toHaveBeenCalledTimes(1);

    expect(execute.mock.calls[0][0]).toMatchObject({
      input: {
        operation: "progress.add",
        payload: {
          expectedGoalVersion: 5,
          effectiveDateKey: "2026-12-30",
          operation: {
            type: "set_percentage",
            percentage: 4000,
          },
        },
      },
    });
  });

  it("blocks invalid percentage values", async () => {
    await render();
    await click("Correct");

    await setInput('input[type="number"]', "101");

    expect(button("Save changes")?.disabled).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });

  it("requires acknowledgment before voiding", async () => {
    await render();
    await click("Void");

    expect(button("Save changes")?.disabled).toBe(true);

    await acknowledge();

    expect(button("Save changes")?.disabled).toBe(false);
  });

  it("submits a void request", async () => {
    await render();
    await click("Void");
    await acknowledge();
    await click("Save changes");

    expect(execute.mock.calls[0][0]).toMatchObject({
      input: {
        operation: "progress.void",
        payload: {
          recordId: record.id,
          expectedGoalVersion: 5,
        },
      },
    });
  });

  it("offers restoration only for voided records", async () => {
    const content = createContent();

    await render({
      content: {
        ...content,
        progressHistory: {
          ...content.progressHistory,
          items: [{ ...record, status: "voided" }],
        },
      },
    });

    expect(button("Correct")).toBeUndefined();
    expect(button("Void")).toBeUndefined();
    expect(button("Restore")).toBeDefined();

    await click("Restore");
    await acknowledge();
    await click("Save changes");

    expect(execute.mock.calls[0][0]).toMatchObject({
      input: {
        operation: "progress.restore",
        payload: {
          recordId: record.id,
        },
      },
    });
  });

  it("preserves drafts after permission revocation", async () => {
    await render();
    await click("Correct");

    await setInput('input[type="number"]', "55");

    await render({
      permissions: {
        canCollaborate: false,
        capabilities: [],
      },
    });

    expect(editor()).not.toBeNull();
    expect(input('input[type="number"]').value).toBe("55");
    expect(button("Save changes")?.disabled).toBe(true);

    expect(container.textContent).toContain(
      "This action is no longer permitted.",
    );
  });

  it("preserves drafts when a record disappears", async () => {
    await render();
    await click("Correct");

    await setInput('input[type="number"]', "60");

    const content = createContent();

    await render({
      content: {
        ...content,
        progressHistory: {
          ...content.progressHistory,
          items: [],
        },
      },
    });

    expect(editor()).not.toBeNull();
    expect(input('input[type="number"]').value).toBe("60");
    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("blocks stale drafts after a concurrency change", async () => {
    await render();
    await click("Correct");

    await setInput('input[type="number"]', "65");

    const content = createContent();

    await render({
      content: {
        ...content,
        concurrency: {
          ...content.concurrency,
          version: 6,
        },
      },
    });

    expect(input('input[type="number"]').value).toBe("65");
    expect(button("Save changes")?.disabled).toBe(true);

    expect(container.textContent).toContain(
      "This goal changed while you were editing.",
    );
  });

  it("blocks correction of older measurement revisions", async () => {
    const content = createContent();

    await render({
      content: {
        ...content,
        progressHistory: {
          ...content.progressHistory,
          items: [{
            ...record,
            measurementRevision: 1,
          }],
        },
      },
    });

    expect(button("Correct")).toBeUndefined();
    expect(button("Void")).toBeDefined();
  });

  it("preserves the editor when confirmation is cancelled", async () => {
    mocks.confirm.mockResolvedValue(false);

    execute.mockImplementation(
      async (_request, _title, confirm) => {
        await confirm();
        return null;
      },
    );

    await render();
    await click("Void");
    await acknowledge();
    await click("Save changes");

    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    expect(editor()).not.toBeNull();
  });

  it("closes automatically after successful submission", async () => {
    execute.mockResolvedValue({ success: true });

    await render();
    await click("Void");
    await acknowledge();
    await click("Save changes");

    expect(editor()).toBeNull();
  });

  it("preserves drafts when submission fails", async () => {
    execute.mockRejectedValue(
      new Error("Unable to save progress."),
    );

    await render();
    await click("Correct");
    await setInput('input[type="number"]', "70");
    await click("Save changes");

    expect(editor()).not.toBeNull();
    expect(input('input[type="number"]').value).toBe("70");

    expect(container.textContent).toContain(
      "Unable to save progress.",
    );
  });

  it("respects cancellation of unsaved draft navigation", async () => {
    mocks.canLeave.mockResolvedValue(false);

    await render();
    await click("Correct");
    await setInput('input[type="number"]', "75");
    await click("Cancel");

    expect(mocks.canLeave).toHaveBeenCalledTimes(1);
    expect(editor()).not.toBeNull();
  });

  it("closes after approved cancellation", async () => {
    await render();
    await click("Correct");
    await click("Cancel");

    expect(editor()).toBeNull();
  });
});
