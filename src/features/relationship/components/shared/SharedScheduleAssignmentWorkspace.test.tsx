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
  SharedScheduleAssignmentContent,
  SharedScheduleAssignmentState,
} from "@/lib/validation/relationship/projections/schedule";

import {
  createAssignmentStateFingerprint,
} from "../../shared/collaboration/scheduleAssignmentState";

import type {
  ScheduleCollaborationPermissions,
} from "../../client/collaboration/scheduleEligibility";

import type {
  CollaborativeMutationTarget,
  CollaborativeRequest,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import SharedScheduleContent from "./SharedScheduleContent";

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  canLeave: vi.fn(),
  execute: vi.fn(),
  dispatch: vi.fn(),
  clearError: vi.fn(),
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

const updatedAt = "2026-12-30T12:00:00.000Z";

const target: CollaborativeMutationTarget = {
  grantId: "grant-a",
  expectedGrantRevision: 1,
  resource: {
    module: "schedule",
    resourceType: "assignment",
    resourceId: "assignment-a",
    ownerUserId: "owner-a",
  },
};

const permissions: ScheduleCollaborationPermissions = {
  canCollaborate: true,
  capabilities: ["assignment.edit", "recurrence.edit"],
};

function createAssignment(
  overrides: Partial<SharedScheduleAssignmentState> = {},
): SharedScheduleAssignmentContent {
  const state: SharedScheduleAssignmentState = {
    label: "Morning routine",
    enabled: true,
    priority: 10,
    recurrence: {
      type: "daily",
      startDate: "2027-01-01",
      endDate: null,
      daysOfWeek: [],
    },
    ...overrides,
  };

  const referenceDate = "2026-12-30";

  const detailsEditable =
    state.enabled &&
    (
      state.recurrence.endDate === null ||
      state.recurrence.endDate >= referenceDate
    );

  const futureEditable =
    detailsEditable &&
    state.recurrence.startDate > referenceDate;

  return {
    ...state,
    stateFingerprint: createAssignmentStateFingerprint(state),
    collaboration: {
      detailsEditable,
      priorityEditable: futureEditable,
      recurrenceEditable: futureEditable,
      referenceDate,
    },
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

describe("Shared Schedule assignment workspace", () => {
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
    assignment = createAssignment(),
    resourcePermissions = permissions,
    resourceTarget = target,
    resourceUpdatedAt = updatedAt as string | null,
    mutation = createMutation(),
    editingDisabled = false,
    resourceUnavailable = false,
  } = {}) {
    await act(async () => {
      root.render(
        <SharedScheduleContent
          resourceType="assignment"
          content={assignment}
          resourceUpdatedAt={resourceUpdatedAt}
          permissions={resourcePermissions}
          target={resourceTarget}
          mutation={mutation}
          editingDisabled={editingDisabled}
          resourceUnavailable={resourceUnavailable}
        />,
      );
    });
  }

  function findButton(label: string) {
    return Array.from(
      container.querySelectorAll("button"),
    ).find((item) => item.textContent?.trim() === label);
  }

  function button(label: string) {
    const result = findButton(label);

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

  function editor() {
    return container.querySelector(
      'section[aria-label="Edit shared assignment"],' +
      'section[aria-label="Edit shared recurrence"]',
    );
  }

  function field(label: string) {
    const wrapper = Array.from(
      container.querySelectorAll("label"),
    ).find(
      (item) =>
        item.querySelector("span")?.textContent?.trim() === label,
    );

    const input = wrapper?.querySelector("input, select");

    if (
      !(input instanceof HTMLInputElement) &&
      !(input instanceof HTMLSelectElement)
    ) {
      throw new Error(`Missing field: ${label}`);
    }

    return input;
  }

  async function change(label: string, value: string) {
    const input = field(label);

    const prototype =
      input instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;

    const setter = Object.getOwnPropertyDescriptor(
      prototype,
      "value",
    )?.set;

    await act(async () => {
      setter?.call(input, value);

      input.dispatchEvent(
        new Event(
          input instanceof HTMLSelectElement ? "change" : "input",
          { bubbles: true },
        ),
      );
    });
  }

  async function editLabel(value = "Updated routine") {
    await click("Edit assignment");
    await change("Assignment label", value);
  }

  it("displays the assignment and both eligible actions", async () => {
    await render();

    expect(container.textContent).toContain("Morning routine");
    expect(button("Edit assignment").disabled).toBe(false);
    expect(button("Edit recurrence").disabled).toBe(false);
    expect(editor()).toBeNull();
    expect(mocks.scroll).not.toHaveBeenCalled();
  });

  it.each([
    ["assignment.edit", "Edit assignment", "Edit recurrence"],
    ["recurrence.edit", "Edit recurrence", "Edit assignment"],
  ])("isolates capability %s", async (capability, allowed, denied) => {
    await render({
      resourcePermissions: {
        canCollaborate: true,
        capabilities: [capability],
      },
    });

    expect(findButton(allowed)).toBeDefined();
    expect(findButton(denied)).toBeUndefined();
  });

  it("hides editing actions for view-only access", async () => {
    await render({
      resourcePermissions: {
        ...permissions,
        canCollaborate: false,
      },
    });

    expect(findButton("Edit assignment")).toBeUndefined();
    expect(findButton("Edit recurrence")).toBeUndefined();
  });

  it("hides editing actions without a concurrency timestamp", async () => {
    await render({ resourceUpdatedAt: null });

    expect(findButton("Edit assignment")).toBeUndefined();
    expect(findButton("Edit recurrence")).toBeUndefined();
  });

  it("fails closed for historical projections", async () => {
    const assignment = createAssignment();
    delete assignment.collaboration;

    await render({ assignment });

    expect(findButton("Edit assignment")).toBeUndefined();
    expect(findButton("Edit recurrence")).toBeUndefined();
  });

  it("protects disabled assignments", async () => {
    await render({
      assignment: createAssignment({ enabled: false }),
    });

    expect(findButton("Edit assignment")).toBeUndefined();
    expect(findButton("Edit recurrence")).toBeUndefined();
  });

  it("allows only label editing for an active assignment", async () => {
    const assignment = createAssignment({
      recurrence: {
        type: "daily",
        startDate: "2026-12-30",
        endDate: null,
        daysOfWeek: [],
      },
    });

    await render({ assignment });

    expect(findButton("Edit recurrence")).toBeUndefined();

    await click("Edit assignment");

    expect(field("Priority").disabled).toBe(true);
    expect(field("Assignment label").disabled).toBe(false);
  });

  it("opens one editor and scrolls to it", async () => {
    await render();
    await click("Edit assignment");

    expect(editor()).not.toBeNull();
    expect(findButton("Edit recurrence")).toBeUndefined();
    expect(button("Save changes").disabled).toBe(true);

    expect(mocks.scroll).toHaveBeenCalledWith(
      "assignment-a",
      { enabled: true, scrollOnMount: true },
    );
  });

  it("submits only changed metadata and closes after success", async () => {
    const assignment = createAssignment();

    await render({ assignment });
    await editLabel();
    await click("Save changes");

    expect(mocks.dispatch).toHaveBeenCalledExactlyOnceWith({
      operation: "collaboration.execute",
      input: {
        mutationId: "mutation-a",
        grantId: target.grantId,
        expectedGrantRevision: 1,
        resource: target.resource,
        operation: "assignment.update",
        payload: {
          expectedUpdatedAt: updatedAt,
          expectedStateFingerprint: assignment.stateFingerprint,
          changes: {
            label: "Updated routine",
          },
        },
      },
    });

    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Update shared assignment?",
      }),
    );

    expect(editor()).toBeNull();
  });

  it("submits priority changes independently", async () => {
    await render();
    await click("Edit assignment");
    await change("Priority", "2");
    await click("Save changes");

    expect(mocks.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          operation: "assignment.update",
          payload: expect.objectContaining({
            changes: { priority: 2 },
          }),
        }),
      }),
    );
  });

  it("rejects negative priority values", async () => {
    await render();
    await click("Edit assignment");
    await change("Priority", "-1");

    expect(button("Save changes").disabled).toBe(true);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("submits recurrence changes independently", async () => {
    await render();
    await click("Edit recurrence");
    await change("Start date", "2027-01-05");
    await click("Save changes");

    expect(mocks.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          operation: "recurrence.update",
          payload: expect.objectContaining({
            recurrence: {
              type: "daily",
              startDate: "2027-01-05",
            },
          }),
        }),
      }),
    );

    expect(editor()).toBeNull();
  });

  it("rejects recurrence starting on the owner's current date", async () => {
    await render();
    await click("Edit recurrence");
    await change("Start date", "2026-12-30");

    expect(button("Save changes").disabled).toBe(true);
    expect(container.textContent).toContain(
      "Select a start date after",
    );
  });

  it("requires weekdays for weekly recurrence", async () => {
    await render();
    await click("Edit recurrence");
    await change("Recurrence", "weekly");

    expect(button("Save changes").disabled).toBe(true);

    await click("monday");

    expect(button("Save changes").disabled).toBe(false);
  });

  it("preserves drafts when confirmation is declined", async () => {
    mocks.confirm.mockResolvedValue(false);

    await render();
    await editLabel();
    await click("Save changes");

    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(editor()).not.toBeNull();
    expect(field("Assignment label").value).toBe("Updated routine");
  });

  it("protects unsaved changes when cancelling", async () => {
    mocks.canLeave.mockResolvedValue(false);

    await render();
    await editLabel();
    await click("Cancel");

    expect(mocks.canLeave).toHaveBeenCalled();
    expect(editor()).not.toBeNull();

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({ dirty: true }),
    );
  });

  it("closes when discarding is permitted", async () => {
    await render();
    await editLabel();
    await click("Cancel");

    expect(editor()).toBeNull();
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("preserves drafts after unsuccessful mutations", async () => {
    mocks.execute.mockResolvedValue(null);

    await render();
    await editLabel();
    await click("Save changes");

    expect(editor()).not.toBeNull();
    expect(field("Assignment label").value).toBe("Updated routine");
  });

  it("preserves drafts during temporary unavailability", async () => {
    await render();
    await editLabel();

    await render({ resourceUnavailable: true });

    expect(button("Save changes").disabled).toBe(true);
    expect(field("Assignment label").value).toBe("Updated routine");

    await render();

    expect(button("Save changes").disabled).toBe(false);
  });

  it("blocks stale assignment timestamps", async () => {
    await render();
    await editLabel();

    await render({
      resourceUpdatedAt: "2026-12-30T13:00:00.000Z",
    });

    expect(button("Save changes").disabled).toBe(true);
    expect(container.textContent).toContain("Close and reopen");
  });

  it("blocks stale assignment fingerprints", async () => {
    await render();
    await editLabel();

    await render({
      assignment: createAssignment({ label: "Owner update" }),
    });

    expect(button("Save changes").disabled).toBe(true);
    expect(field("Assignment label").value).toBe("Updated routine");
  });

  it("blocks saving when permission is revoked", async () => {
    await render();
    await editLabel();

    await render({
      resourcePermissions: {
        canCollaborate: false,
        capabilities: [],
      },
    });

    expect(button("Save changes").disabled).toBe(true);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("blocks editing and cancellation while saving", async () => {
    await render();
    await editLabel();

    await render({
      mutation: createMutation({ busy: true }),
    });

    expect(button("Saving...").disabled).toBe(true);
    expect(button("Cancel").disabled).toBe(true);
  });

  it("blocks saving after an uncertain mutation outcome", async () => {
    await render();
    await editLabel();

    await render({
      mutation: createMutation({ uncertain: true }),
    });

    expect(button("Save changes").disabled).toBe(true);
    expect(editor()).not.toBeNull();
  });

  it("displays mutation errors outside the editor", async () => {
    await render({
      mutation: createMutation({
        error: "Assignment could not be refreshed.",
      }),
    });

    expect(container.textContent).toContain(
      "Assignment could not be refreshed.",
    );
  });

  it("rejects pending confirmation after a grant revision changes", async () => {
    let resolveConfirmation: (value: boolean) => void = () => {};

    mocks.confirm.mockImplementation(
      () => new Promise<boolean>((resolve) => {
        resolveConfirmation = resolve;
      }),
    );

    await render();
    await editLabel();
    await click("Save changes");

    expect(mocks.confirm).toHaveBeenCalledTimes(1);

    await render({
      resourceTarget: {
        ...target,
        expectedGrantRevision: 2,
      },
    });

    await act(async () => resolveConfirmation(true));

    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(editor()).not.toBeNull();
  });
});
