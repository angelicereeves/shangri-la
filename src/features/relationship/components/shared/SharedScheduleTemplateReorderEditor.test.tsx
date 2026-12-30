// @vitest-environment jsdom

import { act } from "react";
import type { ScheduleCollaborationPermissions } from "../../client/collaboration/scheduleEligibility";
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
  SharedScheduleTemplateContent,
  SharedScheduleTemplateActivity,
} from "@/lib/validation/relationship/projections/schedule";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import type {
  CollaborativeMutationTarget,
  CollaborativeRequest,
} from "../../client/collaboration/collaborativeRequest";

import SharedScheduleTemplateReorderEditor from "./SharedScheduleTemplateReorderEditor";

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  canLeave: vi.fn(),
  execute: vi.fn(),
  close: vi.fn(),
  clearError: vi.fn(),
  isLocked: vi.fn(),
  protectDraft: vi.fn(),
  scroll: vi.fn(),
  dispatch: vi.fn(),
}));

vi.mock("@/components/shared/ConfirmationProvider", () => ({
  useConfirmation: () => mocks.confirm,
}));

vi.mock("@/hooks/useUnsavedDraftProtection", () => ({
  useUnsavedDraftProtection: (options: unknown) => {
    mocks.protectDraft(options);

    return {
      canLeave: mocks.canLeave,
    };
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

const target: CollaborativeMutationTarget = {
  grantId: "grant-a",
  expectedGrantRevision: 1,
  resource: {
    module: "schedule",
    resourceType: "template",
    resourceId: "template-a",
    ownerUserId: "owner-a",
  },
};


function createActivity(
  overrides: Partial<SharedScheduleTemplateActivity> = {},
): SharedScheduleTemplateActivity {
  return {
    id: "activity-a",
    title: "Morning walk",
    description: "Walk around the neighborhood",
    category: "routine",
    color: "emerald",
    icon: "calendar",
    priority: "medium",
    optional: false,
    sortOrder: 0,
    timing: {
      mode: "fixed",
      startTime: "08:00",
      endTime: "08:30",
      durationMinutes: null,
      endsNextDay: null,
    },
    collaboration: {
      editable: true,
      removable: true,
    },
    ...overrides,
  };
}

const permissions: ScheduleCollaborationPermissions = {
  canCollaborate: true,
  capabilities: ["activities.reorder"],
};

function createTemplate(): SharedScheduleTemplateContent {
  return {
    name: "Morning routine",
    description: "Start the day well.",
    type: "standard",
    color: "emerald",
    icon: "calendar",
    version: 7,
    archived: false,
    collaboration: {
      structuralEditable: true,
    },
    activities: [
      createActivity({
        id: "activity-c",
        title: "Evening reading",
        sortOrder: 2,
      }),
      createActivity(),
      createActivity({
        id: "activity-b",
        title: "Afternoon study",
        sortOrder: 1,
      }),
    ],
  };
}

function createMutation(
  overrides: Partial<CollaborativeMutationController> = {},
): CollaborativeMutationController {
  return {
    execute: mocks.execute,
    uncertainRequest: null,
    busy: false,
    error: null,
    uncertain: false,
    isLocked: mocks.isLocked,
    clearError: mocks.clearError,
    acknowledgeUncertainOutcome: vi.fn(),
    ...overrides,
  };
}

describe("Shared Schedule template reorder editor", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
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

        mocks.dispatch(request);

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
    vi.unstubAllGlobals();
  });

  async function render({
    template = createTemplate(),
    resourcePermissions = permissions,
    resourceTarget = target,
    disabled = false,
    mutation = createMutation(),
  }: {
    template?: SharedScheduleTemplateContent;
    resourcePermissions?: ScheduleCollaborationPermissions;
    resourceTarget?: CollaborativeMutationTarget;
    disabled?: boolean;
    mutation?: CollaborativeMutationController;
  } = {}) {
    await act(async () => {
      root.render(
        <SharedScheduleTemplateReorderEditor
          template={template}
          permissions={resourcePermissions}
          target={resourceTarget}
          disabled={disabled}
          mutation={mutation}
          onClose={mocks.close}
        />,
      );
    });
  }

  function button(label: string) {
    const result = Array.from(
      container.querySelectorAll("button"),
    ).find(
      (item) =>
        item.getAttribute("aria-label") === label ||
        item.textContent?.trim() === label,
    );

    if (!result) {
      throw new Error(`Missing button: ${label}`);
    }

    return result;
  }

  async function click(label: string) {
    await act(async () => {
      button(label).click();
    });
  }

  function order() {
    return Array.from(
      container.querySelectorAll(
        'ol[aria-label="Draft activity order"] li',
      ),
    ).map((item) => item.querySelector("p")?.textContent);
  }

  function movementButtons() {
    return Array.from(
      container.querySelectorAll<HTMLButtonElement>(
        'button[aria-label^="Move "]',
      ),
    );
  }

  const originalOrder = [
    "Morning walk",
    "Afternoon study",
    "Evening reading",
  ];

  const changedOrder = [
    "Afternoon study",
    "Morning walk",
    "Evening reading",
  ];

  async function makeDirty() {
    await click("Move Morning walk down");
  }

  function expectMovementBlocked() {
    const controls = movementButtons();

    expect(controls.length).toBeGreaterThan(0);
    expect(controls.every((item) => item.disabled)).toBe(true);
  }

  it("initializes activities in their canonical order", async () => {
    await render();

    expect(order()).toEqual(originalOrder);
    expect(button("Save order").disabled).toBe(true);
    expect(button("Reset order").disabled).toBe(true);

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ dirty: false }),
    );
  });

  it("requests automatic scrolling on mount", async () => {
    await render();

    expect(mocks.scroll).toHaveBeenCalledWith(
      "template-a",
      {
        enabled: true,
        scrollOnMount: true,
      },
    );
  });

  it("disables movement beyond the list boundaries", async () => {
    await render();

    expect(button("Move Morning walk up").disabled).toBe(true);
    expect(button("Move Evening reading down").disabled).toBe(true);

    await click("Move Morning walk up");
    await click("Move Evening reading down");

    expect(order()).toEqual(originalOrder);
    expect(mocks.clearError).not.toHaveBeenCalled();
  });

  it("moves activities down without submitting", async () => {
    await render();
    await makeDirty();

    expect(order()).toEqual(changedOrder);
    expect(button("Save order").disabled).toBe(false);
    expect(button("Reset order").disabled).toBe(false);
    expect(mocks.execute).not.toHaveBeenCalled();

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ dirty: true }),
    );
  });

  it("supports repeated upward movement", async () => {
    await render();

    await click("Move Evening reading up");
    await click("Move Evening reading up");

    expect(order()).toEqual([
      "Evening reading",
      "Morning walk",
      "Afternoon study",
    ]);

    expect(button("Move Evening reading up").disabled).toBe(true);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("announces the new activity position", async () => {
    await render();
    await makeDirty();

    expect(
      container.querySelector('[aria-live="polite"]')?.textContent,
    ).toContain("Morning walk moved to position 2 of 3.");
  });

  it("restores a clean draft when movement is reversed", async () => {
    await render();
    await makeDirty();
    await click("Move Morning walk up");

    expect(order()).toEqual(originalOrder);
    expect(button("Save order").disabled).toBe(true);

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ dirty: false }),
    );
  });

  it("resets the draft without submitting", async () => {
    await render();
    await makeDirty();
    await click("Reset order");

    expect(order()).toEqual(originalOrder);
    expect(button("Save order").disabled).toBe(true);
    expect(button("Reset order").disabled).toBe(true);
    expect(mocks.execute).not.toHaveBeenCalled();

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ dirty: false }),
    );
  });

  it("submits only the complete ordered identifier list", async () => {
    const template = createTemplate();
    const before = JSON.stringify(template);

    await render({ template });
    await makeDirty();
    await click("Save order");

    expect(mocks.dispatch).toHaveBeenCalledExactlyOnceWith({
      operation: "collaboration.execute",
      input: {
        mutationId: "mutation-a",
        grantId: target.grantId,
        expectedGrantRevision: 1,
        resource: target.resource,
        operation: "activity.reorder",
        payload: {
          expectedVersion: 7,
          activityIds: [
            "activity-b",
            "activity-a",
            "activity-c",
          ],
        },
      },
    });

    expect(JSON.stringify(template)).toBe(before);
    expect(mocks.execute.mock.calls[0][1]).toBe(
      "Activity order saved.",
    );
    expect(mocks.close).toHaveBeenCalledTimes(1);
  });

  it("uses the shared confirmation dialog", async () => {
    await render();
    await makeDirty();
    await click("Save order");

    expect(mocks.confirm).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        title: "Update shared activity order?",
        confirmLabel: "Save order",
        cancelLabel: "Keep editing",
      }),
    );
  });

  it("allows protected activities to be reordered", async () => {
    const template = createTemplate();

    template.activities = template.activities.map(
      (activity) => ({
        ...activity,
        collaboration: {
          editable: false,
          removable: false,
        },
      }),
    );

    await render({ template });
    await makeDirty();
    await click("Save order");

    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    expect(mocks.dispatch.mock.calls[0][0].input.payload).toEqual({
      expectedVersion: 7,
      activityIds: [
        "activity-b",
        "activity-a",
        "activity-c",
      ],
    });
  });

  it("requires the independent reorder capability", async () => {
    await render({
      resourcePermissions: {
        canCollaborate: true,
        capabilities: [
          "activities.add",
          "activities.edit",
          "activities.remove",
        ],
      },
    });

    expectMovementBlocked();
    expect(button("Save order").disabled).toBe(true);
  });

  it("blocks reordering without collaboration permission", async () => {
    await render({
      resourcePermissions: {
        ...permissions,
        canCollaborate: false,
      },
    });

    expectMovementBlocked();
    expect(button("Save order").disabled).toBe(true);
  });

  it("blocks structurally protected templates", async () => {
    await render({
      template: {
        ...createTemplate(),
        collaboration: { structuralEditable: false },
      },
    });

    expectMovementBlocked();
    expect(button("Save order").disabled).toBe(true);
  });

  it("blocks templates with only one activity", async () => {
    await render({
      template: {
        ...createTemplate(),
        activities: [createActivity()],
      },
    });

    expectMovementBlocked();
    expect(button("Save order").disabled).toBe(true);
  });

  it("blocks templates without activities", async () => {
    await render({
      template: {
        ...createTemplate(),
        activities: [],
      },
    });

    expect(order()).toEqual([]);
    expect(button("Save order").disabled).toBe(true);
  });

  it("blocks templates at the maximum writable version limit", async () => {
    await render({
      template: {
        ...createTemplate(),
        version: Number.MAX_SAFE_INTEGER,
      },
    });

    expectMovementBlocked();
    expect(button("Save order").disabled).toBe(true);
  });

  it("closes a clean draft through the navigation guard", async () => {
    await render();
    await click("Cancel");

    expect(mocks.canLeave).toHaveBeenCalledTimes(1);
    expect(mocks.close).toHaveBeenCalledTimes(1);
  });

  it("preserves the draft when discarding is declined", async () => {
    mocks.canLeave.mockResolvedValue(false);

    await render();
    await makeDirty();
    await click("Cancel");

    expect(mocks.canLeave).toHaveBeenCalledTimes(1);
    expect(mocks.close).not.toHaveBeenCalled();
    expect(order()).toEqual(changedOrder);
  });

  it("closes a dirty draft when discarding is permitted", async () => {
    await render();
    await makeDirty();
    await click("Cancel");

    expect(mocks.close).toHaveBeenCalledTimes(1);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("preserves the draft when saving is declined", async () => {
    mocks.confirm.mockResolvedValue(false);

    await render();
    await makeDirty();
    await click("Save order");

    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(mocks.close).not.toHaveBeenCalled();
    expect(order()).toEqual(changedOrder);
  });

  it("preserves the draft after an unsuccessful mutation", async () => {
    mocks.execute.mockResolvedValue(null);

    await render();
    await makeDirty();
    await click("Save order");

    expect(mocks.close).not.toHaveBeenCalled();
    expect(order()).toEqual(changedOrder);
    expect(button("Save order").disabled).toBe(false);
  });

  it("preserves errors during passive rerenders", async () => {
    await render();
    await makeDirty();

    mocks.clearError.mockClear();

    const mutation = createMutation({
      error: "Activity order could not be saved.",
    });

    await render({ mutation });
    await render({ mutation, disabled: true });
    await render({ mutation });

    expect(container.textContent).toContain(
      "Activity order could not be saved.",
    );

    expect(order()).toEqual(changedOrder);
    expect(mocks.clearError).not.toHaveBeenCalled();

    await click("Move Morning walk up");

    expect(mocks.clearError).toHaveBeenCalledTimes(1);
  });

  it("preserves the draft during temporary unavailability", async () => {
    await render();
    await makeDirty();

    await render({ disabled: true });

    expectMovementBlocked();
    expect(button("Save order").disabled).toBe(true);
    expect(button("Reset order").disabled).toBe(true);
    expect(order()).toEqual(changedOrder);

    await render();

    expect(button("Save order").disabled).toBe(false);
    expect(order()).toEqual(changedOrder);
  });

  it("blocks editing and cancellation while saving", async () => {
    await render();
    await makeDirty();

    await render({
      mutation: createMutation({ busy: true }),
    });

    expectMovementBlocked();
    expect(button("Saving...").disabled).toBe(true);
    expect(button("Reset order").disabled).toBe(true);
    expect(button("Cancel").disabled).toBe(true);

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dirty: true,
        saving: true,
      }),
    );
  });

  it("honors the synchronous mutation lock", async () => {
    await render();
    await makeDirty();

    mocks.isLocked.mockReturnValue(true);

    await click("Move Morning walk up");
    await click("Reset order");
    await click("Save order");
    await click("Cancel");

    expect(order()).toEqual(changedOrder);
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.canLeave).not.toHaveBeenCalled();
    expect(mocks.close).not.toHaveBeenCalled();
  });

  it("blocks editing after an uncertain outcome", async () => {
    await render();
    await makeDirty();

    await render({
      mutation: createMutation({ uncertain: true }),
    });

    expectMovementBlocked();
    expect(button("Save order").disabled).toBe(true);
    expect(button("Reset order").disabled).toBe(true);
    expect(order()).toEqual(changedOrder);
    expect(container.textContent).toContain("not be confirmed");
  });

  it("preserves the draft when the template version changes", async () => {
    await render();
    await makeDirty();

    await render({
      template: { ...createTemplate(), version: 8 },
    });

    expectMovementBlocked();
    expect(button("Save order").disabled).toBe(true);
    expect(order()).toEqual(changedOrder);
    expect(container.textContent).toContain("Close and reopen");
  });

  it("blocks stale grant revisions", async () => {
    await render();
    await makeDirty();

    await render({
      resourceTarget: {
        ...target,
        expectedGrantRevision: 2,
      },
    });

    expectMovementBlocked();
    expect(button("Save order").disabled).toBe(true);
    expect(order()).toEqual(changedOrder);
  });

  it("blocks unexpected activity changes at the same version", async () => {
    await render();
    await makeDirty();

    const template = createTemplate();

    template.activities = template.activities.map(
      (activity) =>
        activity.id === "activity-a"
          ? { ...activity, title: "Owner changed activity" }
          : activity,
    );

    await render({ template });

    expectMovementBlocked();
    expect(button("Save order").disabled).toBe(true);
    expect(order()).toEqual(changedOrder);
  });

  function deferConfirmation() {
    let resolveConfirmation: (value: boolean) => void =
      () => {};

    mocks.confirm.mockImplementation(
      () => new Promise<boolean>((resolve) => {
        resolveConfirmation = resolve;
      }),
    );

    return async (value: boolean) => {
      await act(async () => resolveConfirmation(value));
    };
  }

  it("allows confirmation while its own mutation is busy", async () => {
    const resolve = deferConfirmation();

    await render();
    await makeDirty();
    await click("Save order");

    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    expect(mocks.dispatch).not.toHaveBeenCalled();

    mocks.isLocked.mockReturnValue(true);

    await render({
      mutation: createMutation({ busy: true }),
    });

    await resolve(true);

    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    expect(mocks.close).toHaveBeenCalledTimes(1);
  });

  it.each([
    "version",
    "grantRevision",
    "grantIdentity",
    "resourceIdentity",
    "permission",
    "collaboration",
    "structuralProtection",
    "activityRemoved",
    "activityChanged",
    "unavailable",
    "uncertain",
  ] as const)(
    "rejects pending confirmation after %s changes",
    async (reason) => {
      const resolve = deferConfirmation();

      await render();
      await makeDirty();
      await click("Save order");

      expect(mocks.confirm).toHaveBeenCalledTimes(1);

      mocks.isLocked.mockReturnValue(true);

      const options: NonNullable<
        Parameters<typeof render>[0]
      > = {
        mutation: createMutation({ busy: true }),
      };

      switch (reason) {
        case "version":
          options.template = {
            ...createTemplate(),
            version: 8,
          };
          break;

        case "grantRevision":
          options.resourceTarget = {
            ...target,
            expectedGrantRevision: 2,
          };
          break;

        case "grantIdentity":
          options.resourceTarget = {
            ...target,
            grantId: "grant-b",
          };
          break;

        case "resourceIdentity":
          options.resourceTarget = {
            ...target,
            resource: {
              ...target.resource,
              resourceId: "template-b",
            },
          };
          break;

        case "permission":
          options.resourcePermissions = {
            canCollaborate: true,
            capabilities: ["activities.edit"],
          };
          break;

        case "collaboration":
          options.resourcePermissions = {
            ...permissions,
            canCollaborate: false,
          };
          break;

        case "structuralProtection":
          options.template = {
            ...createTemplate(),
            collaboration: { structuralEditable: false },
          };
          break;

        case "activityRemoved":
          options.template = {
            ...createTemplate(),
            activities: createTemplate().activities.filter(
              (activity) => activity.id !== "activity-c",
            ),
          };
          break;

        case "activityChanged":
          options.template = {
            ...createTemplate(),
            activities: createTemplate().activities.map(
              (activity) => ({
                ...activity,
                title: `${activity.title} updated`,
              }),
            ),
          };
          break;

        case "unavailable":
          options.disabled = true;
          break;

        case "uncertain":
          options.mutation = createMutation({
            busy: true,
            uncertain: true,
          });
          break;
      }

      await render(options);
      await resolve(true);

      expect(mocks.dispatch).not.toHaveBeenCalled();
      expect(mocks.close).not.toHaveBeenCalled();
      expect(order()).toEqual(changedOrder);
    },
  );

  it("rejects confirmation after the editor unmounts", async () => {
    const resolve = deferConfirmation();

    await render();
    await makeDirty();
    await click("Save order");

    await act(async () => root.render(null));

    await resolve(true);

    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(mocks.close).not.toHaveBeenCalled();
  });
});
