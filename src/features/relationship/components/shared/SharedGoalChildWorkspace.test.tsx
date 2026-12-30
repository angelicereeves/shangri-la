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

import SharedGoalContent
  from "./SharedGoalContent";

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
  typeof SharedGoalContent
>;

const permissions = {
  canCollaborate: true,
  capabilities: [
    "progress.add",
    "history.edit",
    "children.manage",
    "children.progress",
    "configuration.edit",
  ],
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

function createContent(): ReturnType<typeof createGoalFixture> {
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
    milestones: {
      hasMore: false,
      items: [
        {
          id: "milestone-a",
          title: "First milestone",
          status: "not_started",
          order: 0,
          priority: "medium",
          weight: null,
          plannedStartDate: null,
          targetDate: null,
          completedAt: null,
          version: 2,
        },
        {
          id: "milestone-b",
          title: "Second milestone",
          status: "not_started",
          order: 1,
          priority: null,
          weight: null,
          plannedStartDate: null,
          targetDate: null,
          completedAt: null,
          version: 1,
        },
      ],
    },
    actions: {
      hasMore: false,
      items: [
        {
          id: "action-a",
          title: "First action",
          status: "pending",
          milestoneId: "milestone-a",
          order: 0,
          priority: "high",
          isRequired: true,
          targetDate: null,
          estimatedDurationMinutes: 30,
          completedAt: null,
          version: 3,
        },
        {
          id: "action-b",
          title: "Second action",
          status: "pending",
          milestoneId: null,
          order: 1,
          priority: null,
          isRequired: false,
          targetDate: null,
          estimatedDurationMinutes: null,
          completedAt: null,
          version: 1,
        },
      ],
    },
    progressHistory: {
      items: [record],
      hasMore: false,
      limit: 50,
    },
  };
}

describe("Shared Goal structural collaboration", () => {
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
        <SharedGoalContent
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

  async function cancelEditor() {
    const cancel = Array.from(
      editor()?.querySelectorAll("button") ?? [],
    ).find(
      (element) => element.textContent?.trim() === "Cancel",
    );

    if (!cancel) {
      throw new Error("Editor cancellation button not found.");
    }

    expect(cancel.disabled).toBe(false);

    await act(async () => {
      cancel.click();
    });
  }

  async function selectValue(
    label: string,
    value: string,
  ) {
    const wrapper = Array.from(
      container.querySelectorAll("form label"),
    ).find((element) =>
      element.textContent?.trim().startsWith(label),
    );

    const select = wrapper?.querySelector("select");

    if (!select) {
      throw new Error(`Select not found: ${label}`);
    }

    await act(async () => {
      select.value = value;
      select.dispatchEvent(
        new Event("change", { bubbles: true }),
      );
    });
  }

  function childButton(
    title: string,
    label: string,
  ) {
    const article = Array.from(
      container.querySelectorAll("article"),
    ).find((element) =>
      element.querySelector("h4")?.textContent === title,
    );

    return Array.from(
      article?.querySelectorAll("button") ?? [],
    ).find(
      (element) => element.textContent?.trim() === label,
    );
  }

  async function clickChild(
    title: string,
    label: string,
  ) {
    const element = childButton(title, label);

    if (!element) {
      throw new Error(
        `Child button not found: ${title} / ${label}`,
      );
    }

    await act(async () => {
      element.click();
    });
  }

  function expectOperation(
    operation: string,
    payload: Record<string, unknown>,
  ) {
    expect(execute).toHaveBeenCalledTimes(1);

    expect(execute.mock.calls[0][0]).toMatchObject({
      input: {
        operation,
        payload,
      },
    });
  }

  it("renders shared children without opening an editor", async () => {
    await render();

    expect(editor()).toBeNull();

    expect(container.textContent).toContain(
      "First milestone",
    );

    expect(container.textContent).toContain(
      "First action",
    );

    expect(container.textContent).toContain(
      "Second action",
    );
  });

  it("preserves read-only child presentation", async () => {
    await render({
      permissions: {
        canCollaborate: false,
        capabilities: [],
      },
    });

    expect(container.textContent).toContain(
      "First milestone",
    );

    expect(container.textContent).toContain(
      "First action",
    );

    expect(container.textContent).toContain("30 min");
    expect(container.textContent).toContain("Required");
    expect(container.textContent).toContain("Optional");

    expect(button("Add milestone")).toBeUndefined();
    expect(button("Add action")).toBeUndefined();
    expect(button("Reorder milestones")).toBeUndefined();
    expect(button("Reorder actions")).toBeUndefined();

    expect(
      childButton("First milestone", "Edit"),
    ).toBeUndefined();

    expect(
      childButton("First action", "Complete"),
    ).toBeUndefined();
  });

  it("isolates structural management permissions", async () => {
    await render({
      permissions: {
        canCollaborate: true,
        capabilities: ["children.manage"],
      },
    });

    expect(button("Add milestone")).toBeDefined();
    expect(button("Add action")).toBeDefined();
    expect(button("Reorder milestones")).toBeDefined();
    expect(button("Reorder actions")).toBeDefined();

    expect(
      childButton("First milestone", "Edit"),
    ).toBeDefined();

    expect(
      childButton("First action", "Complete"),
    ).toBeUndefined();

    expect(button("Record progress")).toBeUndefined();
  });

  it("isolates structural progress permissions", async () => {
    await render({
      permissions: {
        canCollaborate: true,
        capabilities: ["children.progress"],
      },
    });

    expect(button("Add milestone")).toBeUndefined();
    expect(button("Add action")).toBeUndefined();
    expect(button("Reorder milestones")).toBeUndefined();

    expect(
      childButton("First milestone", "Edit"),
    ).toBeUndefined();

    expect(
      childButton("First milestone", "Start"),
    ).toBeDefined();

    expect(
      childButton("First action", "Complete"),
    ).toBeDefined();
  });

  it("does not expose structural operations for progress-only access", async () => {
    await render({
      permissions: {
        canCollaborate: true,
        capabilities: ["progress.add", "history.edit"],
      },
    });

    expect(button("Record progress")).toBeDefined();
    expect(button("Add milestone")).toBeUndefined();
    expect(button("Add action")).toBeUndefined();

    expect(
      childButton("First action", "Edit"),
    ).toBeUndefined();

    expect(
      childButton("First action", "Complete"),
    ).toBeUndefined();
  });

  it("requires a mutation target", async () => {
    await render({ target: undefined });

    expect(button("Add milestone")).toBeUndefined();
    expect(button("Add action")).toBeUndefined();
  });

  it("requires a mutation controller", async () => {
    await render({ mutation: undefined });

    expect(button("Add milestone")).toBeUndefined();
    expect(button("Add action")).toBeUndefined();
  });

  it("blocks opening editors during refresh", async () => {
    await render({ editingDisabled: true });

    expect(button("Add milestone")?.disabled).toBe(true);
    expect(button("Add action")?.disabled).toBe(true);
    expect(button("Reorder actions")?.disabled).toBe(true);
  });

  it("blocks opening editors during a mutation", async () => {
    await render({
      mutation: { ...mutation, busy: true },
    });

    expect(button("Add milestone")?.disabled).toBe(true);
    expect(button("Add action")?.disabled).toBe(true);
  });

  it("blocks opening editors after an uncertain outcome", async () => {
    await render({
      mutation: { ...mutation, uncertain: true },
    });

    expect(button("Add milestone")?.disabled).toBe(true);
    expect(button("Add action")?.disabled).toBe(true);
  });

  it("blocks opening editors while submission is locked", async () => {
    await render({
      mutation: {
        ...mutation,
        isLocked: () => true,
      },
    });

    expect(button("Add milestone")?.disabled).toBe(true);
    expect(button("Add action")?.disabled).toBe(true);
  });

  it("opens a blank milestone creation editor", async () => {
    await render();
    await click("Add milestone");

    expect(editor()).not.toBeNull();
    expect(input('input[type="text"]').value).toBe("");
    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("submits a new milestone", async () => {
    await render();
    await click("Add milestone");

    await setInput('input[type="text"]', "New milestone");
    await selectValue("Priority", "high");
    await click("Save changes");

    expectOperation("milestone.create", {
      expectedGoalVersion: 5,
      order: 2,
      input: {
        title: "New milestone",
        priority: "high",
      },
    });
  });

  it("submits a new action assigned to a milestone", async () => {
    await render();
    await click("Add action");

    await setInput('input[type="text"]', "New action");
    await setInput('input[type="number"]', "45");
    await selectValue("Parent milestone", "milestone-a");

    await click("Save changes");

    expectOperation("action.create", {
      expectedGoalVersion: 5,
      order: 2,
      input: {
        title: "New action",
        milestoneId: "milestone-a",
        estimatedDurationMinutes: 45,
        isRequired: true,
      },
    });
  });

  it("initializes a milestone edit with existing values", async () => {
    await render();
    await clickChild("First milestone", "Edit");

    expect(input('input[type="text"]').value).toBe(
      "First milestone",
    );

    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("submits only changed milestone fields", async () => {
    await render();
    await clickChild("First milestone", "Edit");

    await setInput(
      'input[type="text"]',
      "Updated milestone",
    );

    await click("Save changes");

    expectOperation("milestone.edit", {
      expectedGoalVersion: 5,
      entityId: "milestone-a",
      expectedVersion: 2,
      updates: {
        title: "Updated milestone",
      },
    });
  });

  it("clears milestone priority explicitly", async () => {
    await render();
    await clickChild("First milestone", "Edit");

    await selectValue("Priority", "");
    await click("Save changes");

    expectOperation("milestone.edit", {
      entityId: "milestone-a",
      updates: {
        priority: null,
      },
    });
  });

  it("moves an action to the goal level", async () => {
    await render();
    await clickChild("First action", "Edit");

    await selectValue("Parent milestone", "");
    await click("Save changes");

    expectOperation("action.edit", {
      expectedGoalVersion: 5,
      entityId: "action-a",
      expectedVersion: 3,
      updates: {
        milestoneId: null,
      },
    });
  });

  it("updates action duration and required status", async () => {
    await render();
    await clickChild("First action", "Edit");

    await setInput('input[type="number"]', "90");
    await acknowledge();
    await click("Save changes");

    expectOperation("action.edit", {
      entityId: "action-a",
      updates: {
        estimatedDurationMinutes: 90,
        isRequired: false,
      },
    });
  });

  it("rejects invalid action durations", async () => {
    await render();
    await clickChild("First action", "Edit");

    await setInput('input[type="number"]', "-1");

    expect(button("Save changes")?.disabled).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });

  it("requires acknowledgment before a transition", async () => {
    await render();
    await clickChild("First milestone", "Start");

    expect(button("Save changes")?.disabled).toBe(true);

    await acknowledge();

    expect(button("Save changes")?.disabled).toBe(false);
  });

  it("submits a milestone transition", async () => {
    await render();
    await clickChild("First milestone", "Start");

    await acknowledge();
    await click("Save changes");

    expectOperation("milestone.transition", {
      expectedGoalVersion: 5,
      entityId: "milestone-a",
      expectedVersion: 2,
      transition: "start",
    });
  });

  it("submits an action transition", async () => {
    await render();
    await clickChild("First action", "Complete");

    await acknowledge();
    await click("Save changes");

    expectOperation("action.transition", {
      expectedGoalVersion: 5,
      entityId: "action-a",
      expectedVersion: 3,
      transition: "complete",
    });
  });

  it("submits a complete milestone reorder", async () => {
    await render();
    await click("Reorder milestones");

    const move = container.querySelector<HTMLButtonElement>(
      '[aria-label="Move Second milestone up"]',
    );

    expect(move).not.toBeNull();

    await act(async () => {
      move?.click();
    });

    await click("Save changes");

    expectOperation("milestone.reorder", {
      expectedGoalVersion: 5,
      orderedIds: ["milestone-b", "milestone-a"],
    });
  });

  it("submits a complete action reorder", async () => {
    await render();
    await click("Reorder actions");

    const move = container.querySelector<HTMLButtonElement>(
      '[aria-label="Move First action down"]',
    );

    expect(move).not.toBeNull();

    await act(async () => {
      move?.click();
    });

    await click("Save changes");

    expectOperation("action.reorder", {
      expectedGoalVersion: 5,
      orderedIds: ["action-b", "action-a"],
    });
  });

  it("blocks creation and reordering of truncated collections", async () => {
    const content = createContent();

    await render({
      content: {
        ...content,
        milestones: {
          ...content.milestones,
          hasMore: true,
          items: [
            ...content.milestones.items,
            ...Array.from({ length: 98 }, (_, index) => ({
              ...content.milestones.items[0],
              id: `extra-milestone-${index}`,
              title: `Extra milestone ${index}`,
              order: index + 2,
            })),
          ],
        },
        actions: {
          ...content.actions,
          hasMore: true,
          items: [
            ...content.actions.items,
            ...Array.from({ length: 98 }, (_, index) => ({
              ...content.actions.items[0],
              id: `extra-action-${index}`,
              title: `Extra action ${index}`,
              order: index + 2,
            })),
          ],
        },
      },
    });

    expect(button("Add milestone")).toBeUndefined();
    expect(button("Add action")).toBeUndefined();
    expect(button("Reorder milestones")).toBeUndefined();
    expect(button("Reorder actions")).toBeUndefined();

    expect(
      childButton("First milestone", "Edit"),
    ).toBeDefined();
  });

  it("blocks simultaneous milestone and action editors", async () => {
    await render();
    await click("Add milestone");

    expect(button("Add action")?.disabled).toBe(true);
    expect(button("Reorder actions")?.disabled).toBe(true);

    expect(
      childButton("First action", "Edit")?.disabled,
    ).toBe(true);

    expect(container.querySelectorAll("form")).toHaveLength(1);
  });

  it("blocks progress editing while a structural editor is open", async () => {
    await render();
    await click("Add milestone");

    expect(button("Record progress")?.disabled).toBe(true);
    expect(button("Correct")?.disabled).toBe(true);
    expect(button("Void")?.disabled).toBe(true);
  });

  it("blocks structural editing while a progress editor is open", async () => {
    await render();
    await click("Record progress");

    expect(button("Add milestone")?.disabled).toBe(true);
    expect(button("Add action")?.disabled).toBe(true);
    expect(button("Reorder milestones")?.disabled).toBe(true);
  });

  it("releases workspace coordination after cancellation", async () => {
    await render();
    await click("Add milestone");
    await cancelEditor();

    expect(editor()).toBeNull();
    expect(button("Add action")?.disabled).toBe(false);
    expect(button("Record progress")?.disabled).toBe(false);
  });

  it("preserves a draft when permissions are revoked", async () => {
    await render();
    await clickChild("First milestone", "Edit");

    await setInput('input[type="text"]', "Unsaved milestone");

    await render({
      permissions: {
        canCollaborate: false,
        capabilities: [],
      },
    });

    expect(editor()).not.toBeNull();

    expect(input('input[type="text"]').value).toBe(
      "Unsaved milestone",
    );

    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("preserves a draft when its child disappears", async () => {
    await render();
    await clickChild("First action", "Edit");

    await setInput('input[type="text"]', "Unsaved action");

    const content = createContent();

    await render({
      content: {
        ...content,
        actions: {
          ...content.actions,
          items: content.actions.items.filter(
            (item) => item.id !== "action-a",
          ),
        },
      },
    });

    expect(editor()).not.toBeNull();

    expect(input('input[type="text"]').value).toBe(
      "Unsaved action",
    );

    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("blocks stale drafts after a goal version change", async () => {
    await render();
    await clickChild("First milestone", "Edit");

    await setInput('input[type="text"]', "Unsaved milestone");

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

    expect(editor()).not.toBeNull();
    expect(button("Save changes")?.disabled).toBe(true);

    expect(container.textContent).toContain(
      "This goal changed while you were editing.",
    );
  });

  it("blocks stale drafts after a child version change", async () => {
    await render();
    await clickChild("First milestone", "Edit");

    await setInput('input[type="text"]', "Unsaved milestone");

    const content = createContent();

    await render({
      content: {
        ...content,
        milestones: {
          ...content.milestones,
          items: content.milestones.items.map((item) =>
            item.id === "milestone-a"
              ? { ...item, version: item.version + 1 }
              : item,
          ),
        },
      },
    });

    expect(editor()).not.toBeNull();
    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("preserves reorder drafts when the collection changes", async () => {
    await render();
    await click("Reorder milestones");

    const move = container.querySelector<HTMLButtonElement>(
      '[aria-label="Move Second milestone up"]',
    );

    await act(async () => {
      move?.click();
    });

    const content = createContent();

    await render({
      content: {
        ...content,
        milestones: {
          ...content.milestones,
          items: content.milestones.items.filter(
            (item) => item.id !== "milestone-b",
          ),
        },
      },
    });

    expect(editor()).not.toBeNull();
    expect(editor()?.textContent).toContain("Second milestone");
    expect(button("Save changes")?.disabled).toBe(true);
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
    await click("Add milestone");

    await setInput('input[type="text"]', "New milestone");
    await click("Save changes");

    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    expect(editor()).not.toBeNull();
  });

  it("preserves drafts when a mutation fails", async () => {
    execute.mockRejectedValue(
      new Error("Unable to save milestone."),
    );

    await render();
    await click("Add milestone");

    await setInput('input[type="text"]', "New milestone");
    await click("Save changes");

    expect(editor()).not.toBeNull();

    expect(input('input[type="text"]').value).toBe(
      "New milestone",
    );

    expect(container.textContent).toContain(
      "Unable to save milestone.",
    );
  });

  it("protects unsaved structural drafts", async () => {
    mocks.canLeave.mockResolvedValue(false);

    await render();
    await click("Add action");

    await setInput('input[type="text"]', "Unsaved action");

    expect(container.textContent).toContain("Unsaved changes");

    await cancelEditor();

    expect(mocks.canLeave).toHaveBeenCalledTimes(1);
    expect(editor()).not.toBeNull();
  });

  it("closes successful editors and releases other workspaces", async () => {
    execute.mockResolvedValue({ success: true });

    await render();
    await click("Add milestone");

    await setInput('input[type="text"]', "New milestone");
    await click("Save changes");

    expect(editor()).toBeNull();
    expect(button("Add action")?.disabled).toBe(false);
    expect(button("Record progress")?.disabled).toBe(false);
  });

  it("isolates configuration permissions", async () => {
    await render({
      permissions: {
        canCollaborate: true,
        capabilities: ["configuration.edit"],
      },
    });

    expect(button("Edit goal details")).toBeDefined();
    expect(button("Add milestone")).toBeUndefined();
    expect(button("Add action")).toBeUndefined();
    expect(button("Record progress")).toBeUndefined();
  });

  it("hides configuration editing without permission", async () => {
    await render({
      permissions: {
        canCollaborate: true,
        capabilities: ["children.manage"],
      },
    });

    expect(button("Edit goal details")).toBeUndefined();
  });

  it("initializes configuration with existing goal values", async () => {
    await render();
    await click("Edit goal details");

    expect(input('input[type="text"]').value).toBe(
      createContent().goal.title,
    );

    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("submits only changed goal configuration fields", async () => {
    await render();
    await click("Edit goal details");

    await setInput(
      'input[type="text"]',
      "Updated shared goal",
    );

    await click("Save changes");

    expectOperation("configuration.update", {
      expectedVersion: 5,
      updates: {
        title: "Updated shared goal",
      },
    });
  });

  it("clears an existing goal priority", async () => {
    const content = createContent();

    await render({
      content: {
        ...content,
        goal: {
          ...content.goal,
          priority: "high",
        },
      },
    });

    await click("Edit goal details");
    await selectValue("Priority", "");
    await click("Save changes");

    expectOperation("configuration.update", {
      expectedVersion: 5,
      updates: {
        priority: null,
      },
    });
  });

  it("blocks other workspaces during configuration editing", async () => {
    await render();
    await click("Edit goal details");

    expect(button("Add milestone")?.disabled).toBe(true);
    expect(button("Add action")?.disabled).toBe(true);
    expect(button("Record progress")?.disabled).toBe(true);
    expect(container.querySelectorAll("form")).toHaveLength(1);
  });

  it("blocks configuration during structural editing", async () => {
    await render();
    await click("Add milestone");

    expect(button("Edit goal details")?.disabled).toBe(true);
  });

  it("blocks configuration during progress editing", async () => {
    await render();
    await click("Record progress");

    expect(button("Edit goal details")?.disabled).toBe(true);
  });

  it("preserves configuration drafts after permission revocation", async () => {
    await render();
    await click("Edit goal details");

    await setInput(
      'input[type="text"]',
      "Unsaved goal",
    );

    await render({
      permissions: {
        canCollaborate: false,
        capabilities: [],
      },
    });

    expect(editor()).not.toBeNull();
    expect(input('input[type="text"]').value).toBe(
      "Unsaved goal",
    );

    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("blocks stale configuration drafts", async () => {
    await render();
    await click("Edit goal details");

    await setInput(
      'input[type="text"]',
      "Unsaved goal",
    );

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

    expect(editor()).not.toBeNull();
    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("protects unsaved configuration drafts", async () => {
    mocks.canLeave.mockResolvedValue(false);

    await render();
    await click("Edit goal details");

    await setInput(
      'input[type="text"]',
      "Unsaved goal",
    );

    await cancelEditor();

    expect(mocks.canLeave).toHaveBeenCalledTimes(1);
    expect(editor()).not.toBeNull();
  });

  it("preserves configuration drafts after failure", async () => {
    execute.mockRejectedValue(
      new Error("Unable to update goal."),
    );

    await render();
    await click("Edit goal details");

    await setInput(
      'input[type="text"]',
      "Unsaved goal",
    );

    await click("Save changes");

    expect(editor()).not.toBeNull();
    expect(input('input[type="text"]').value).toBe(
      "Unsaved goal",
    );

    expect(container.textContent).toContain(
      "Unable to update goal.",
    );
  });

  it("closes successful configuration editors", async () => {
    execute.mockResolvedValue({ success: true });

    await render();
    await click("Edit goal details");

    await setInput(
      'input[type="text"]',
      "Updated goal",
    );

    await click("Save changes");

    expect(editor()).toBeNull();
    expect(button("Edit goal details")?.disabled).toBe(false);
    expect(button("Add milestone")?.disabled).toBe(false);
    expect(button("Record progress")?.disabled).toBe(false);
  });


  it.each([
    "completed",
    "skipped",
    "cancelled",
  ] as const)(
    "blocks action mutations under a %s milestone",
    async (status) => {
      const content = createContent();

      await render({
        content: {
          ...content,
          milestones: {
            ...content.milestones,
            items: content.milestones.items.map((item) =>
              item.id === "milestone-a"
                ? { ...item, status }
                : item,
            ),
          },
        },
      });

      expect(
        childButton("First action", "Edit"),
      ).toBeUndefined();

      expect(
        childButton("First action", "Complete"),
      ).toBeUndefined();

      expect(
        childButton("Second action", "Edit"),
      ).toBeDefined();
    },
  );

  it("excludes closed milestones from action assignment", async () => {
    const content = createContent();

    await render({
      content: {
        ...content,
        milestones: {
          ...content.milestones,
          items: content.milestones.items.map((item) =>
            item.id === "milestone-b"
              ? { ...item, status: "cancelled" as const }
              : item,
          ),
        },
      },
    });

    await click("Add action");

    const options = Array.from(
      editor()?.querySelectorAll("option") ?? [],
    );

    expect(
      options.some(
        (option) => option.value === "milestone-a",
      ),
    ).toBe(true);

    expect(
      options.some(
        (option) => option.value === "milestone-b",
      ),
    ).toBe(false);
  });

  it("preserves an action draft when its parent closes", async () => {
    await render();
    await clickChild("First action", "Edit");

    await setInput(
      'input[type="text"]',
      "Unsaved action",
    );

    const content = createContent();

    await render({
      content: {
        ...content,
        milestones: {
          ...content.milestones,
          items: content.milestones.items.map((item) =>
            item.id === "milestone-a"
              ? { ...item, status: "cancelled" as const }
              : item,
          ),
        },
      },
    });

    expect(editor()).not.toBeNull();

    expect(input('input[type="text"]').value).toBe(
      "Unsaved action",
    );

    expect(button("Save changes")?.disabled).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });

  it("exposes permitted transitions while a goal is paused", async () => {
    const content = createContent();

    await render({
      content: {
        ...content,
        goal: {
          ...content.goal,
          status: "paused",
        },
      },
    });

    expect(
      childButton("First milestone", "Start"),
    ).toBeUndefined();

    expect(
      childButton("First milestone", "Complete"),
    ).toBeUndefined();

    expect(
      childButton("First milestone", "Skip"),
    ).toBeDefined();

    expect(
      childButton("First milestone", "Cancel"),
    ).toBeDefined();
  });

});
