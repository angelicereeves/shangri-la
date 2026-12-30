// @vitest-environment jsdom

import { act } from "react";
import { SCHEDULE_LIMITS } from "@/config/schedule";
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

import SharedScheduleTemplateActivityEditor from "./SharedScheduleTemplateActivityEditor";

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  canLeave: vi.fn(),
  execute: vi.fn(),
  close: vi.fn(),
  clearError: vi.fn(),
  isLocked: vi.fn(),
  protectDraft: vi.fn(),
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
  useScrollToSection: () => ({
    ref: () => {},
  }),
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
  capabilities: ["activities.add", "activities.edit"],
};

type EditorMode =
  | { kind: "add" }
  | { kind: "edit"; activityId: string };

const editMode: EditorMode = {
  kind: "edit",
  activityId: "activity-a",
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
    activities: [createActivity()],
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

describe("Shared Schedule template activity editor", () => {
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
    mode = editMode,
    resourcePermissions = permissions,
    resourceTarget = target,
    disabled = false,
    mutation = createMutation(),
  }: {
    template?: SharedScheduleTemplateContent;
    mode?: EditorMode;
    resourcePermissions?: ScheduleCollaborationPermissions;
    resourceTarget?: CollaborativeMutationTarget;
    disabled?: boolean;
    mutation?: CollaborativeMutationController;
  } = {}) {
    await act(async () => {
      root.render(
        <SharedScheduleTemplateActivityEditor
          template={template}
          mode={mode}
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
      (item) => item.textContent?.trim() === label,
    );

    if (!result) {
      throw new Error(`Missing button: ${label}`);
    }

    return result;
  }

  function titleInput() {
    const input =
      container.querySelector<HTMLInputElement>(
        'input[id$="-title"]',
      );

    if (!input) {
      throw new Error("Missing activity title input.");
    }

    return input;
  }

  function descriptionInput() {
    const input =
      container.querySelector<HTMLTextAreaElement>(
        'textarea[id$="-description"]',
      );

    if (!input) {
      throw new Error("Missing description input.");
    }

    return input;
  }

  async function change(
    input: HTMLInputElement | HTMLTextAreaElement,
    value: string,
  ) {
    const prototype =
      input instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;

    const setter = Object.getOwnPropertyDescriptor(
      prototype,
      "value",
    )?.set;

    if (!setter) {
      throw new Error("Missing native value setter.");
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

  async function click(label: string) {
    await act(async () => {
      button(label).click();
    });
  }


  function input(suffix: string) {
    const result = container.querySelector<HTMLInputElement>(
      `input[id$="-${suffix}"]`,
    );

    if (!result) {
      throw new Error(`Missing input: ${suffix}`);
    }

    return result;
  }

  async function selectTiming(
    mode: "fixed" | "flexible" | "all-day",
  ) {
    const radio = container.querySelector<HTMLInputElement>(
      `input[type="radio"][name$="-mode"][value="${mode}"]`,
    );

    if (!radio) {
      throw new Error(`Missing timing mode: ${mode}`);
    }

    await act(async () => radio.click());
  }

  function request() {
    expect(mocks.execute).toHaveBeenCalledTimes(1);
    return mocks.execute.mock.calls[0][0];
  }

  it("initializes an existing activity", async () => {
    await render();

    expect(titleInput().value).toBe("Morning walk");
    expect(descriptionInput().value).toBe(
      "Walk around the neighborhood",
    );
    expect(input("start").value).toBe("08:00");
    expect(input("end").value).toBe("08:30");
    expect(button("Save changes").disabled).toBe(true);
  });

  it("initializes a clean creation draft", async () => {
    await render({ mode: { kind: "add" } });

    expect(titleInput().value).toBe("");
    expect(button("Add activity").disabled).toBe(true);

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ dirty: false }),
    );
  });

  it("creates an activity using the canonical request", async () => {
    await render({ mode: { kind: "add" } });

    await change(titleInput(), "  Evening reading  ");
    await change(descriptionInput(), "Read one chapter");
    await selectTiming("flexible");
    await change(input("duration"), "45");

    await click("Add activity");

    expect(request()).toEqual({
      operation: "collaboration.execute",
      input: {
        mutationId: "mutation-a",
        grantId: target.grantId,
        expectedGrantRevision: 1,
        resource: target.resource,
        operation: "activity.add",
        payload: {
          expectedVersion: 7,
          activity: {
            title: "Evening reading",
            description: "Read one chapter",
            category: "routine",
            color: "emerald",
            icon: "calendar",
            priority: "medium",
            optional: false,
            timing: {
              mode: "flexible",
              durationMinutes: 45,
            },
          },
        },
      },
    });

    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    expect(mocks.execute.mock.calls[0][1]).toBe(
      "Activity added.",
    );
    expect(mocks.close).toHaveBeenCalledTimes(1);
  });

  it("updates only changed fields", async () => {
    await render();

    await change(titleInput(), "  Evening walk  ");
    await click("Save changes");

    expect(request()).toEqual({
      operation: "collaboration.execute",
      input: {
        mutationId: "mutation-a",
        grantId: target.grantId,
        expectedGrantRevision: 1,
        resource: target.resource,
        operation: "activity.update",
        payload: {
          expectedVersion: 7,
          activityId: "activity-a",
          changes: {
            title: "Evening walk",
          },
        },
      },
    });

    expect(mocks.execute.mock.calls[0][1]).toBe(
      "Activity changes saved.",
    );
    expect(mocks.close).toHaveBeenCalledTimes(1);
  });

  it("explicitly clears the description", async () => {
    await render();

    await change(descriptionInput(), "");
    await click("Save changes");

    expect(request().input.payload).toEqual({
      expectedVersion: 7,
      activityId: "activity-a",
      changes: { description: "" },
    });
  });

  it("submits a timing-only update", async () => {
    await render();

    await selectTiming("flexible");
    await change(input("duration"), "60");
    await click("Save changes");

    expect(request().input.payload).toEqual({
      expectedVersion: 7,
      activityId: "activity-a",
      changes: {
        timing: {
          mode: "flexible",
          durationMinutes: 60,
        },
      },
    });
  });

  it("does not submit unchanged or reverted fields", async () => {
    await render();

    await change(titleInput(), "Evening walk");
    await change(titleInput(), "  Morning walk  ");

    expect(button("Save changes").disabled).toBe(true);

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ dirty: false }),
    );
  });

  it.each(["", "   "])(
    "rejects invalid activity title %j",
    async (title) => {
      await render();

      await change(titleInput(), title);

      expect(button("Save changes").disabled).toBe(true);
      await click("Save changes");

      expect(mocks.execute).not.toHaveBeenCalled();
    },
  );

  it("rejects missing flexible duration", async () => {
    await render();

    await selectTiming("flexible");
    await change(input("duration"), "");

    expect(button("Save changes").disabled).toBe(true);
    expect(container.textContent).toContain(
      "Enter an estimated duration.",
    );

    await click("Save changes");
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("blocks invalid custom color input", async () => {
    await render();

    await change(titleInput(), "Evening walk");
    await change(input("hex"), "#123");

    expect(button("Save changes").disabled).toBe(true);

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ dirty: true }),
    );

    await click("Save changes");
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("recovers from invalid custom color input", async () => {
    await render();

    await change(input("hex"), "#123");
    await change(input("hex"), "#AABBCC");

    expect(button("Save changes").disabled).toBe(false);

    await click("Save changes");

    expect(request().input.payload).toEqual({
      expectedVersion: 7,
      activityId: "activity-a",
      changes: { color: "#aabbcc" },
    });
  });

  it("blocks creation without the add capability", async () => {
    await render({
      mode: { kind: "add" },
      resourcePermissions: {
        canCollaborate: true,
        capabilities: ["activities.edit"],
      },
    });

    expect(titleInput().matches(":disabled")).toBe(true);
    expect(button("Add activity").disabled).toBe(true);
  });

  it("blocks editing without the edit capability", async () => {
    await render({
      resourcePermissions: {
        canCollaborate: true,
        capabilities: ["activities.add"],
      },
    });

    expect(titleInput().matches(":disabled")).toBe(true);
    expect(button("Save changes").disabled).toBe(true);
  });

  it("blocks operations without collaboration permission", async () => {
    await render({
      resourcePermissions: {
        ...permissions,
        canCollaborate: false,
      },
    });

    expect(titleInput().matches(":disabled")).toBe(true);
  });

  it("blocks editing protected activities", async () => {
    await render({
      template: {
        ...createTemplate(),
        activities: [
          createActivity({
            collaboration: {
              editable: false,
              removable: false,
            },
          }),
        ],
      },
    });

    expect(titleInput().matches(":disabled")).toBe(true);
    expect(button("Save changes").disabled).toBe(true);
  });

  it("allows editing a non-removable but editable activity", async () => {
    await render({
      template: {
        ...createTemplate(),
        activities: [
          createActivity({
            collaboration: {
              editable: true,
              removable: false,
            },
          }),
        ],
      },
    });

    await change(titleInput(), "Evening walk");

    expect(button("Save changes").disabled).toBe(false);
  });

  it("blocks structurally protected templates", async () => {
    await render({
      mode: { kind: "add" },
      template: {
        ...createTemplate(),
        activities: [],
        collaboration: { structuralEditable: false },
      },
    });

    expect(titleInput().matches(":disabled")).toBe(true);
  });

  it("blocks creation at the activity limit", async () => {
    await render({
      mode: { kind: "add" },
      template: {
        ...createTemplate(),
        activities: Array.from(
          { length: SCHEDULE_LIMITS.activitiesPerTemplate },
          (_, index) => createActivity({
            id: `activity-${index}`,
            sortOrder: index,
          }),
        ),
      },
    });

    expect(titleInput().matches(":disabled")).toBe(true);
    expect(button("Add activity").disabled).toBe(true);
  });

  it("blocks editing a missing activity", async () => {
    await render({
      mode: {
        kind: "edit",
        activityId: "missing-activity",
      },
    });

    expect(titleInput().matches(":disabled")).toBe(true);
    expect(button("Save changes").disabled).toBe(true);
  });

  it("blocks editing at the maximum template version", async () => {
    await render({
      template: {
        ...createTemplate(),
        version: Number.MAX_SAFE_INTEGER,
      },
    });

    expect(titleInput().matches(":disabled")).toBe(true);
  });

  it("preserves the draft when the template version changes", async () => {
    await render();
    await change(titleInput(), "Evening walk");

    await render({
      template: {
        ...createTemplate(),
        version: 8,
      },
    });

    expect(button("Save changes").disabled).toBe(true);
    expect(titleInput().value).toBe("Evening walk");
    expect(container.textContent).toContain(
      "This template changed while you were",
    );
  });

  it("blocks stale grant revisions", async () => {
    await render();
    await change(titleInput(), "Evening walk");

    await render({
      resourceTarget: {
        ...target,
        expectedGrantRevision: 2,
      },
    });

    expect(button("Save changes").disabled).toBe(true);
  });

  it("blocks unexpected activity changes at the same version", async () => {
    await render();
    await change(titleInput(), "Evening walk");

    await render({
      template: {
        ...createTemplate(),
        activities: [
          createActivity({ title: "Owner changed activity" }),
        ],
      },
    });

    expect(button("Save changes").disabled).toBe(true);
    expect(titleInput().value).toBe("Evening walk");
  });

  it("preserves the draft during temporary unavailability", async () => {
    await render();
    await change(titleInput(), "Evening walk");

    await render({ disabled: true });

    expect(button("Save changes").disabled).toBe(true);
    expect(titleInput().matches(":disabled")).toBe(true);
    expect(titleInput().value).toBe("Evening walk");

    await render();

    expect(button("Save changes").disabled).toBe(false);
    expect(titleInput().value).toBe("Evening walk");
  });

  it("preserves invalid color input during refresh", async () => {
    await render();
    await change(input("hex"), "#123");

    await render({ disabled: true });
    expect(input("hex").value).toBe("#123");

    await render();
    expect(input("hex").value).toBe("#123");
    expect(button("Save changes").disabled).toBe(true);
  });

  it("keeps the editor open when confirmation is declined", async () => {
    mocks.confirm.mockResolvedValue(false);

    await render();
    await change(titleInput(), "Evening walk");
    await click("Save changes");

    expect(mocks.close).not.toHaveBeenCalled();
    expect(titleInput().value).toBe("Evening walk");
  });

  it("preserves the draft after an unsuccessful mutation", async () => {
    mocks.execute.mockResolvedValue(null);

    await render();
    await change(titleInput(), "Evening walk");
    await click("Save changes");

    expect(mocks.close).not.toHaveBeenCalled();
    expect(titleInput().value).toBe("Evening walk");
  });

  it("displays mutation errors and clears them on editing", async () => {
    await render({
      mutation: createMutation({
        error: "Activity could not be saved.",
      }),
    });

    expect(container.textContent).toContain(
      "Activity could not be saved.",
    );

    expect(mocks.clearError).not.toHaveBeenCalled();

    await change(titleInput(), "Evening walk");

    expect(mocks.clearError).toHaveBeenCalledTimes(1);
  });

  it.each(["add", "edit"] as const)(
    "preserves mutation errors during passive %s rerenders",
    async (kind) => {
      const mode: EditorMode =
        kind === "add" ? { kind: "add" } : editMode;

      await render({ mode });
      await change(titleInput(), "Evening walk");

      mocks.clearError.mockClear();

      const error = "Activity could not be saved.";

      await render({
        mode,
        mutation: createMutation({ error }),
      });

      expect(container.textContent).toContain(error);
      expect(mocks.clearError).not.toHaveBeenCalled();

      await render({
        mode,
        disabled: true,
        mutation: createMutation({ error }),
      });

      expect(container.textContent).toContain(error);
      expect(mocks.clearError).not.toHaveBeenCalled();

      await render({
        mode,
        mutation: createMutation({ error }),
      });

      expect(container.textContent).toContain(error);
      expect(mocks.clearError).not.toHaveBeenCalled();
      expect(titleInput().value).toBe("Evening walk");

      await change(titleInput(), "Evening reading");

      expect(mocks.clearError).toHaveBeenCalledTimes(1);
    },
  );

  it("blocks submission after an uncertain outcome", async () => {
    await render();
    await change(titleInput(), "Evening walk");

    await render({
      mutation: createMutation({ uncertain: true }),
    });

    expect(button("Save changes").disabled).toBe(true);
    expect(titleInput().value).toBe("Evening walk");
  });

  it("locks submission and cancellation while busy", async () => {
    await render();
    await change(titleInput(), "Evening walk");

    await render({
      mutation: createMutation({ busy: true }),
    });

    expect(button("Saving...").disabled).toBe(true);
    expect(button("Cancel").disabled).toBe(true);
    expect(titleInput().matches(":disabled")).toBe(true);

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dirty: true,
        saving: true,
      }),
    );
  });

  it("honors the synchronous mutation lock", async () => {
    await render();
    await change(titleInput(), "Evening walk");

    mocks.isLocked.mockReturnValue(true);

    await click("Save changes");
    await click("Cancel");

    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.canLeave).not.toHaveBeenCalled();
    expect(mocks.close).not.toHaveBeenCalled();
  });

  it("registers draft protection and honors cancellation", async () => {
    mocks.canLeave.mockResolvedValue(false);

    await render();
    await change(titleInput(), "Evening walk");

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ dirty: true }),
    );

    await click("Cancel");

    expect(mocks.canLeave).toHaveBeenCalledTimes(1);
    expect(mocks.close).not.toHaveBeenCalled();
    expect(titleInput().value).toBe("Evening walk");

    mocks.canLeave.mockResolvedValue(true);

    await click("Cancel");

    expect(mocks.close).toHaveBeenCalledTimes(1);
  });

  it.each(["add", "edit"] as const)(
    "allows confirmed %s while its own mutation is busy",
    async (kind) => {
      let resolveConfirmation: (value: boolean) => void =
        () => {};

      mocks.confirm.mockImplementation(
        () => new Promise<boolean>((resolve) => {
          resolveConfirmation = resolve;
        }),
      );

      const mode: EditorMode =
        kind === "add" ? { kind: "add" } : editMode;

      await render({ mode });
      await change(titleInput(), "Evening walk");

      await click(
        kind === "add" ? "Add activity" : "Save changes",
      );

      expect(mocks.confirm).toHaveBeenCalledTimes(1);

      mocks.isLocked.mockReturnValue(true);

      await render({
        mode,
        mutation: createMutation({ busy: true }),
      });

      await act(async () => resolveConfirmation(true));

      expect(mocks.close).toHaveBeenCalledTimes(1);
      expect(mocks.execute).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    "version",
    "grant",
    "permission",
    "protected",
    "unavailable",
    "uncertain",
    "missing",
  ] as const)(
    "rejects confirmation after %s changes",
    async (reason) => {
      let resolveConfirmation: (value: boolean) => void =
        () => {};

      mocks.confirm.mockImplementation(
        () => new Promise<boolean>((resolve) => {
          resolveConfirmation = resolve;
        }),
      );

      await render();
      await change(titleInput(), "Evening walk");
      await click("Save changes");

      expect(mocks.confirm).toHaveBeenCalledTimes(1);

      switch (reason) {
        case "version":
          await render({
            template: { ...createTemplate(), version: 8 },
          });
          break;

        case "grant":
          await render({
            resourceTarget: {
              ...target,
              expectedGrantRevision: 2,
            },
          });
          break;

        case "permission":
          await render({
            resourcePermissions: {
              canCollaborate: false,
              capabilities: [],
            },
          });
          break;

        case "protected":
          await render({
            template: {
              ...createTemplate(),
              activities: [
                createActivity({
                  collaboration: {
                    editable: false,
                    removable: false,
                  },
                }),
              ],
            },
          });
          break;

        case "unavailable":
          await render({ disabled: true });
          break;

        case "uncertain":
          await render({
            mutation: createMutation({ uncertain: true }),
          });
          break;

        case "missing":
          await render({
            template: {
              ...createTemplate(),
              activities: [],
            },
          });
          break;
      }

      await act(async () => resolveConfirmation(true));

      expect(mocks.close).not.toHaveBeenCalled();
    },
  );
});
