// @vitest-environment jsdom

import { act } from "react";
import { SCHEDULE_LIMITS } from "@/config/schedule";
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
} from "../../client/collaboration/collaborativeRequest";

import SharedScheduleContent from "./SharedScheduleContent";

const { confirmRemoval } = vi.hoisted(() => ({
  confirmRemoval: vi.fn().mockResolvedValue(false),
}));

vi.mock("@/components/shared/ConfirmationProvider", () => ({
  useConfirmation: () => confirmRemoval,
}));

vi.mock("./SharedScheduleProgressEditor", () => ({
  default: () => null,
}));

vi.mock("./SharedScheduleTimingEditor", () => ({
  default: () => null,
}));

vi.mock("./SharedScheduleTemplateEditor", () => ({
  default: ({
    onClose,
    disabled,
  }: {
    onClose: () => void;
    disabled: boolean;
  }) => (
    <div>
      <button onClick={onClose}>
        Close template editor
      </button>

      <input
        aria-label="Mock template name"
        disabled={disabled}
      />
    </div>
  ),
}));

vi.mock("./SharedScheduleTemplateActivityEditor", () => ({
  default: ({
    mode,
    disabled,
    onClose,
  }: {
    mode:
      | { kind: "add" }
      | { kind: "edit"; activityId: string };
    disabled: boolean;
    onClose: () => void;
  }) => (
    <div
      data-testid="activity-editor"
      data-mode={mode.kind}
      data-activity-id={
        mode.kind === "edit" ? mode.activityId : undefined
      }
    >
      <input
        aria-label="Mock activity title"
        disabled={disabled}
      />

      <button type="button" onClick={onClose}>
        Close activity editor
      </button>
    </div>
  ),
}));

vi.mock("./SharedScheduleTemplateReorderEditor", () => ({
  default: ({
    disabled,
    onClose,
  }: {
    disabled: boolean;
    onClose: () => void;
  }) => (
    <div data-testid="reorder-editor">
      <input
        aria-label="Mock activity order"
        disabled={disabled}
      />

      <button type="button" onClick={onClose}>
        Close reorder editor
      </button>
    </div>
  ),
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

function createMutation(
  overrides: Partial<CollaborativeMutationController> = {},
): CollaborativeMutationController {
  return {
    execute: vi.fn().mockResolvedValue(null),
    uncertainRequest: null,
    busy: false,
    error: null,
    uncertain: false,
    isLocked: () => false,
    clearError: vi.fn(),
    acknowledgeUncertainOutcome: vi.fn(),
    ...overrides,
  };
}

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

function createEditableTemplate(
  overrides: Partial<SharedScheduleTemplateContent> = {},
): SharedScheduleTemplateContent {
  return {
    ...createTemplate(),
    collaboration: {
      structuralEditable: true,
    },
    activities: [
      createActivity(),
      createActivity({
        id: "activity-b",
        title: "Evening reading",
        sortOrder: 1,
      }),
    ],
    ...overrides,
  };
}

const activityCapabilities = [
  "template.edit",
  "activities.add",
  "activities.edit",
];

function createTemplate(): SharedScheduleTemplateContent {
  return {
    name: "Morning routine",
    description: "Start the day well.",
    type: "standard",
    color: "emerald",
    icon: "calendar",
    version: 3,
    archived: false,
    collaboration: {
      structuralEditable: false,
    },
    activities: [],
  };
}

describe("Shared Schedule template workspace", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());

    container.remove();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  async function render({
    template = createTemplate(),
    capabilities = ["template.edit"],
    canCollaborate = true,
    editingDisabled = false,
    resourceUnavailable = false,
    mutation = createMutation(),
    resourceTarget = target,
  }: {
    template?: SharedScheduleTemplateContent;
    capabilities?: string[];
    canCollaborate?: boolean;
    editingDisabled?: boolean;
    resourceUnavailable?: boolean;
    mutation?: CollaborativeMutationController;
    resourceTarget?: CollaborativeMutationTarget;
  } = {}) {
    await act(async () => {
      root.render(
        <SharedScheduleContent
          resourceType="template"
          content={template}
          permissions={{
            canCollaborate,
            capabilities,
          }}
          target={resourceTarget}
          mutation={mutation}
          editingDisabled={editingDisabled}
          resourceUnavailable={resourceUnavailable}
        />,
      );
    });
  }

  function buttons(label: string) {
    return Array.from(
      container.querySelectorAll("button"),
    ).filter(
      (button) => button.textContent?.trim() === label,
    );
  }

  async function click(label: string) {
    const button = buttons(label)[0];

    expect(button).toBeDefined();

    await act(async () => button.click());
  }

  function editorInput() {
    return container.querySelector<HTMLInputElement>(
      'input[aria-label="Mock template name"]',
    );
  }

  it("displays the template metadata", async () => {
    await render();

    expect(container.textContent).toContain(
      "Morning routine",
    );

    expect(container.textContent).toContain(
      "Start the day well.",
    );
  });

  it("shows metadata editing with the required capability", async () => {
    await render();

    expect(
      buttons("Edit template details"),
    ).toHaveLength(1);

    expect(
      buttons("Edit template details")[0].disabled,
    ).toBe(false);
  });

  it("hides editing from view-only collaborators", async () => {
    await render({ canCollaborate: false });

    expect(
      buttons("Edit template details"),
    ).toHaveLength(0);
  });

  it("hides editing without the metadata capability", async () => {
    await render({ capabilities: [] });

    expect(
      buttons("Edit template details"),
    ).toHaveLength(0);
  });

  it.each([
    "activities.add",
    "activities.edit",
    "activities.remove",
    "activities.reorder",
    "progress.edit",
    "timing.edit",
    "assignment.edit",
    "recurrence.edit",
  ])(
    "does not grant metadata editing through %s",
    async (capability) => {
      await render({
        capabilities: [capability],
      });

      expect(
        buttons("Edit template details"),
      ).toHaveLength(0);
    },
  );

  it("opens a single metadata editor", async () => {
    await render();
    await click("Edit template details");

    expect(
      buttons("Close template editor"),
    ).toHaveLength(1);

    expect(
      buttons("Edit template details"),
    ).toHaveLength(0);
  });

  it("clears previous mutation errors when opening", async () => {
    const mutation = createMutation();

    await render({ mutation });
    await click("Edit template details");

    expect(mutation.clearError).toHaveBeenCalledTimes(1);
  });

  it("restores the editing control after closing", async () => {
    await render();
    await click("Edit template details");
    await click("Close template editor");

    expect(
      buttons("Close template editor"),
    ).toHaveLength(0);

    expect(
      buttons("Edit template details"),
    ).toHaveLength(1);
  });

  it("disables opening during a resource refresh", async () => {
    await render({
      editingDisabled: true,
      resourceUnavailable: true,
    });

    expect(
      buttons("Edit template details")[0].disabled,
    ).toBe(true);
  });

  it("disables opening when editing is globally blocked", async () => {
    await render({ editingDisabled: true });

    expect(
      buttons("Edit template details")[0].disabled,
    ).toBe(true);
  });

  it("disables opening during an active mutation", async () => {
    await render({
      mutation: createMutation({ busy: true }),
    });

    expect(
      buttons("Edit template details")[0].disabled,
    ).toBe(true);
  });

  it("disables opening after an uncertain mutation", async () => {
    await render({
      mutation: createMutation({ uncertain: true }),
    });

    expect(
      buttons("Edit template details")[0].disabled,
    ).toBe(true);
  });

  it("honors the synchronous mutation lock", async () => {
    await render({
      mutation: createMutation({
        isLocked: () => true,
      }),
    });

    await click("Edit template details");

    expect(
      buttons("Close template editor"),
    ).toHaveLength(0);
  });

  it("does not externally disable an open editor during its own mutation", async () => {
    await render();
    await click("Edit template details");

    await render({
      editingDisabled: true,
      resourceUnavailable: false,
      mutation: createMutation({
        busy: true,
        isLocked: () => true,
      }),
    });

    expect(
      buttons("Close template editor"),
    ).toHaveLength(1);

    expect(editorInput()?.disabled).toBe(false);

    expect(
      buttons("Edit template details"),
    ).toHaveLength(0);
  });

  it("keeps resource unavailability separate from the mutation lock", async () => {
    await render();
    await click("Edit template details");

    const mutation = createMutation({
      busy: true,
      isLocked: () => true,
    });

    await render({
      editingDisabled: true,
      resourceUnavailable: true,
      mutation,
    });

    expect(editorInput()?.disabled).toBe(true);

    await render({
      editingDisabled: true,
      resourceUnavailable: false,
      mutation,
    });

    expect(editorInput()?.disabled).toBe(false);

    expect(
      buttons("Close template editor"),
    ).toHaveLength(1);
  });

  it("leaves uncertain mutation handling to the mounted editor", async () => {
    await render();
    await click("Edit template details");

    await render({
      editingDisabled: true,
      resourceUnavailable: false,
      mutation: createMutation({
        uncertain: true,
      }),
    });

    expect(
      buttons("Close template editor"),
    ).toHaveLength(1);

    expect(editorInput()?.disabled).toBe(false);
  });

  it("keeps an open draft mounted during refresh", async () => {
    await render();
    await click("Edit template details");

    await render({
      editingDisabled: true,
      resourceUnavailable: true,
    });

    expect(
      buttons("Close template editor"),
    ).toHaveLength(1);

    expect(editorInput()?.disabled).toBe(true);
  });

  it("restores an open editor after refresh", async () => {
    await render();
    await click("Edit template details");

    await render({
      editingDisabled: true,
      resourceUnavailable: true,
    });

    await render();

    expect(
      buttons("Close template editor"),
    ).toHaveLength(1);

    expect(editorInput()?.disabled).toBe(false);
  });

  it("closes the editor when metadata permission is revoked", async () => {
    await render();
    await click("Edit template details");

    await render({
      capabilities: ["activities.edit"],
    });

    expect(
      buttons("Close template editor"),
    ).toHaveLength(0);

    expect(
      buttons("Edit template details"),
    ).toHaveLength(0);
  });

  it("closes the editor when collaboration is revoked", async () => {
    await render();
    await click("Edit template details");

    await render({ canCollaborate: false });

    expect(
      buttons("Close template editor"),
    ).toHaveLength(0);
  });

  it("does not reopen a revoked editor when permission returns", async () => {
    await render();
    await click("Edit template details");

    await render({ capabilities: [] });
    await render();

    expect(
      buttons("Close template editor"),
    ).toHaveLength(0);

    expect(
      buttons("Edit template details"),
    ).toHaveLength(1);
  });

  it("keeps the editor mounted when the template version changes", async () => {
    await render();
    await click("Edit template details");

    await render({
      template: {
        ...createTemplate(),
        version: 4,
      },
    });

    expect(
      buttons("Close template editor"),
    ).toHaveLength(1);
  });

  it("resets editor state when the resource identity changes", async () => {
    await render();
    await click("Edit template details");

    await render({
      resourceTarget: {
        ...target,
        resource: {
          ...target.resource,
          resourceId: "template-b",
        },
      },
    });

    expect(
      buttons("Close template editor"),
    ).toHaveLength(0);

    expect(
      buttons("Edit template details"),
    ).toHaveLength(1);
  });

  it("resets editor state when the grant identity changes", async () => {
    await render();
    await click("Edit template details");

    await render({
      resourceTarget: {
        ...target,
        grantId: "grant-b",
      },
    });

    expect(
      buttons("Close template editor"),
    ).toHaveLength(0);
  });

  it("blocks editing at the maximum template version", async () => {
    await render({
      template: {
        ...createTemplate(),
        version: Number.MAX_SAFE_INTEGER,
      },
    });

    expect(
      buttons("Edit template details"),
    ).toHaveLength(0);

    expect(container.textContent).toContain(
      "version limit",
    );
  });

  it("closes an editor when the version limit is reached", async () => {
    await render();
    await click("Edit template details");

    await render({
      template: {
        ...createTemplate(),
        version: Number.MAX_SAFE_INTEGER,
      },
    });

    expect(
      buttons("Close template editor"),
    ).toHaveLength(0);
  });

  it("does not expose editing for invalid template content", async () => {
    await render({
      template: {
        ...createTemplate(),
        version: 0,
      },
    });

    expect(
      buttons("Edit template details"),
    ).toHaveLength(0);

    expect(container.textContent).toContain(
      "Schedule content unavailable.",
    );
  });

  function activityEditor() {
    return container.querySelector<HTMLElement>(
      '[data-testid="activity-editor"]',
    );
  }

  function activityInput() {
    return container.querySelector<HTMLInputElement>(
      'input[aria-label="Mock activity title"]',
    );
  }

  function activityEditButton(title: string) {
    return Array.from(
      container.querySelectorAll<HTMLButtonElement>("button"),
    ).find(
      (button) =>
        button.getAttribute("aria-label") ===
        `Edit activity: ${title}`,
    );
  }

  async function clickActivity(title: string) {
    const button = activityEditButton(title);

    expect(button).toBeDefined();

    await act(async () => button!.click());
  }

  async function renderEditable(
    overrides: Parameters<typeof render>[0] = {},
  ) {
    await render({
      template: createEditableTemplate(),
      capabilities: activityCapabilities,
      ...overrides,
    });
  }

  it("shows authorized activity creation and editing controls", async () => {
    await renderEditable();

    expect(buttons("Add activity")).toHaveLength(1);
    expect(buttons("Add activity")[0].disabled).toBe(false);

    expect(buttons("Edit activity")).toHaveLength(2);

    expect(
      activityEditButton("Morning walk")?.disabled,
    ).toBe(false);

    expect(
      activityEditButton("Evening reading")?.disabled,
    ).toBe(false);
  });

  it("does not expose activity controls to view-only users", async () => {
    await renderEditable({ canCollaborate: false });

    expect(buttons("Add activity")).toHaveLength(0);
    expect(buttons("Edit activity")).toHaveLength(0);
  });

  it("does not grant activity editing through metadata permission", async () => {
    await renderEditable({
      capabilities: ["template.edit"],
    });

    expect(buttons("Add activity")).toHaveLength(0);
    expect(buttons("Edit activity")).toHaveLength(0);
  });

  it("allows creation independently of editing permission", async () => {
    await renderEditable({
      capabilities: ["activities.add"],
    });

    expect(buttons("Add activity")).toHaveLength(1);
    expect(buttons("Edit activity")).toHaveLength(0);
  });

  it("allows editing independently of creation permission", async () => {
    await renderEditable({
      capabilities: ["activities.edit"],
    });

    expect(buttons("Add activity")).toHaveLength(0);
    expect(buttons("Edit activity")).toHaveLength(2);
  });

  it.each([
    "activities.remove",
    "activities.reorder",
    "assignment.edit",
    "recurrence.edit",
    "timing.edit",
    "progress.edit",
  ])(
    "does not authorize creation or editing through %s",
    async (capability) => {
      await renderEditable({
        capabilities: [capability],
      });

      expect(buttons("Add activity")).toHaveLength(0);
      expect(buttons("Edit activity")).toHaveLength(0);
    },
  );

  it("allows creation in an empty editable template", async () => {
    await renderEditable({
      template: createEditableTemplate({
        activities: [],
      }),
    });

    expect(buttons("Add activity")).toHaveLength(1);

    expect(container.textContent).toContain(
      "No activities in this template.",
    );

    await click("Add activity");

    expect(activityEditor()?.dataset.mode).toBe("add");

    expect(container.textContent).not.toContain(
      "No activities in this template.",
    );
  });

  it("blocks creation at the template activity limit", async () => {
    await renderEditable({
      template: createEditableTemplate({
        activities: Array.from(
          { length: SCHEDULE_LIMITS.activitiesPerTemplate },
          (_, index) => createActivity({
            id: `activity-${index}`,
            sortOrder: index,
          }),
        ),
      }),
    });

    expect(buttons("Add activity")).toHaveLength(0);

    expect(container.textContent).toContain(
      "This template has reached its activity limit.",
    );

    expect(buttons("Edit activity")).toHaveLength(
      SCHEDULE_LIMITS.activitiesPerTemplate,
    );
  });

  it("blocks structural changes to protected templates", async () => {
    await renderEditable({
      template: createEditableTemplate({
        collaboration: {
          structuralEditable: false,
        },
        activities: [
          createActivity({
            collaboration: {
              editable: false,
              removable: false,
            },
          }),
        ],
      }),
    });

    expect(buttons("Add activity")).toHaveLength(0);
    expect(buttons("Edit activity")).toHaveLength(0);

    expect(container.textContent).toContain(
      "Activity changes are currently unavailable",
    );

    expect(
      buttons("Edit template details")[0].disabled,
    ).toBe(false);
  });

  it("hides editing only for the protected activity", async () => {
    await renderEditable({
      template: createEditableTemplate({
        activities: [
          createActivity({
            collaboration: {
              editable: false,
              removable: false,
            },
          }),
          createActivity({
            id: "activity-b",
            title: "Evening reading",
            sortOrder: 1,
          }),
        ],
      }),
    });

    expect(
      activityEditButton("Morning walk"),
    ).toBeUndefined();

    expect(
      activityEditButton("Evening reading"),
    ).toBeDefined();

    expect(buttons("Add activity")).toHaveLength(1);
  });

  it("allows editing an editable but non-removable activity", async () => {
    await renderEditable({
      template: createEditableTemplate({
        activities: [
          createActivity({
            collaboration: {
              editable: true,
              removable: false,
            },
          }),
        ],
      }),
    });

    expect(
      activityEditButton("Morning walk"),
    ).toBeDefined();
  });

  it("opens the creation editor and locks other editors", async () => {
    await renderEditable();
    await click("Add activity");

    expect(activityEditor()?.dataset.mode).toBe("add");

    expect(buttons("Add activity")).toHaveLength(0);

    expect(
      buttons("Edit template details")[0].disabled,
    ).toBe(true);

    expect(
      activityEditButton("Morning walk")?.disabled,
    ).toBe(true);

    expect(
      activityEditButton("Evening reading")?.disabled,
    ).toBe(true);
  });

  it("opens editing for the selected activity only", async () => {
    await renderEditable();
    await clickActivity("Evening reading");

    expect(activityEditor()?.dataset.mode).toBe("edit");

    expect(
      activityEditor()?.dataset.activityId,
    ).toBe("activity-b");

    expect(
      activityEditButton("Evening reading"),
    ).toBeUndefined();

    expect(
      activityEditButton("Morning walk")?.disabled,
    ).toBe(true);

    expect(buttons("Add activity")[0].disabled).toBe(true);

    expect(
      buttons("Edit template details")[0].disabled,
    ).toBe(true);
  });

  it("locks activity controls while metadata editing is open", async () => {
    await renderEditable();
    await click("Edit template details");

    expect(buttons("Add activity")[0].disabled).toBe(true);

    expect(
      activityEditButton("Morning walk")?.disabled,
    ).toBe(true);

    await click("Add activity");
    await clickActivity("Morning walk");

    expect(activityEditor()).toBeNull();
    expect(editorInput()).not.toBeNull();
  });

  it("restores all eligible controls after closing an activity editor", async () => {
    await renderEditable();
    await clickActivity("Morning walk");
    await click("Close activity editor");

    expect(activityEditor()).toBeNull();

    expect(buttons("Add activity")[0].disabled).toBe(false);

    expect(
      activityEditButton("Morning walk")?.disabled,
    ).toBe(false);

    expect(
      buttons("Edit template details")[0].disabled,
    ).toBe(false);
  });

  it("clears previous mutation errors when opening creation", async () => {
    const mutation = createMutation();

    await renderEditable({ mutation });
    await click("Add activity");

    expect(mutation.clearError).toHaveBeenCalledTimes(1);
  });

  it("clears previous mutation errors when opening editing", async () => {
    const mutation = createMutation();

    await renderEditable({ mutation });
    await clickActivity("Morning walk");

    expect(mutation.clearError).toHaveBeenCalledTimes(1);
  });

  it.each([
    "refresh",
    "global",
    "busy",
    "uncertain",
  ] as const)(
    "blocks opening activity editors during %s",
    async (reason) => {
      await renderEditable({
        editingDisabled: reason === "global",
        resourceUnavailable: reason === "refresh",
        mutation: createMutation({
          busy: reason === "busy",
          uncertain: reason === "uncertain",
        }),
      });

      expect(buttons("Add activity")[0].disabled).toBe(true);

      expect(
        activityEditButton("Morning walk")?.disabled,
      ).toBe(true);

      await click("Add activity");
      await clickActivity("Morning walk");

      expect(activityEditor()).toBeNull();
    },
  );

  it("honors the synchronous lock for both activity operations", async () => {
    await renderEditable({
      mutation: createMutation({
        isLocked: () => true,
      }),
    });

    await click("Add activity");
    await clickActivity("Morning walk");

    expect(activityEditor()).toBeNull();
  });

  it.each(["add", "edit"] as const)(
    "preserves the mounted %s editor during refresh",
    async (mode) => {
      await renderEditable();

      if (mode === "add") {
        await click("Add activity");
      } else {
        await clickActivity("Morning walk");
      }

      const originalEditor = activityEditor();

      await renderEditable({
        editingDisabled: true,
        resourceUnavailable: true,
      });

      expect(activityEditor()).toBe(originalEditor);
      expect(activityInput()?.disabled).toBe(true);

      await renderEditable();

      expect(activityEditor()).toBe(originalEditor);
      expect(activityInput()?.disabled).toBe(false);
    },
  );

  it.each(["add", "edit"] as const)(
    "does not externally disable the %s editor during its own mutation",
    async (mode) => {
      await renderEditable();

      if (mode === "add") {
        await click("Add activity");
      } else {
        await clickActivity("Morning walk");
      }

      const originalEditor = activityEditor();

      await renderEditable({
        editingDisabled: true,
        resourceUnavailable: false,
        mutation: createMutation({
          busy: true,
          isLocked: () => true,
        }),
      });

      expect(activityEditor()).toBe(originalEditor);
      expect(activityInput()?.disabled).toBe(false);
    },
  );

  it("leaves uncertain mutation handling to the mounted activity editor", async () => {
    await renderEditable();
    await clickActivity("Morning walk");

    const originalEditor = activityEditor();

    await renderEditable({
      editingDisabled: true,
      mutation: createMutation({ uncertain: true }),
    });

    expect(activityEditor()).toBe(originalEditor);
    expect(activityInput()?.disabled).toBe(false);
    expect(buttons("Add activity")[0].disabled).toBe(true);
  });

  it("closes creation when the add capability is revoked", async () => {
    await renderEditable();
    await click("Add activity");

    await renderEditable({
      capabilities: ["activities.edit"],
    });

    expect(activityEditor()).toBeNull();
    expect(buttons("Add activity")).toHaveLength(0);
    expect(buttons("Edit activity")).toHaveLength(2);
  });

  it("closes editing when the edit capability is revoked", async () => {
    await renderEditable();
    await clickActivity("Morning walk");

    await renderEditable({
      capabilities: ["activities.add"],
    });

    expect(activityEditor()).toBeNull();
    expect(buttons("Edit activity")).toHaveLength(0);
    expect(buttons("Add activity")[0].disabled).toBe(false);
  });

  it("closes editing when collaboration is revoked", async () => {
    await renderEditable();
    await clickActivity("Morning walk");

    await renderEditable({ canCollaborate: false });

    expect(activityEditor()).toBeNull();
  });

  it("does not reopen an editor when permission returns", async () => {
    await renderEditable();
    await clickActivity("Morning walk");

    await renderEditable({ capabilities: [] });
    await renderEditable();

    expect(activityEditor()).toBeNull();

    expect(
      activityEditButton("Morning walk")?.disabled,
    ).toBe(false);
  });

  it("closes editing when the activity is deleted", async () => {
    await renderEditable();
    await clickActivity("Morning walk");

    await renderEditable({
      template: createEditableTemplate({
        version: 4,
        activities: [
          createActivity({
            id: "activity-b",
            title: "Evening reading",
          }),
        ],
      }),
    });

    expect(activityEditor()).toBeNull();

    expect(
      activityEditButton("Evening reading")?.disabled,
    ).toBe(false);
  });

  it("closes editing when the selected activity becomes protected", async () => {
    await renderEditable();
    await clickActivity("Morning walk");

    await renderEditable({
      template: createEditableTemplate({
        activities: [
          createActivity({
            collaboration: {
              editable: false,
              removable: false,
            },
          }),
        ],
      }),
    });

    expect(activityEditor()).toBeNull();

    expect(
      activityEditButton("Morning walk"),
    ).toBeUndefined();
  });

  it("closes creation when the template becomes structurally protected", async () => {
    await renderEditable();
    await click("Add activity");

    await renderEditable({
      template: createEditableTemplate({
        collaboration: {
          structuralEditable: false,
        },
        activities: [],
      }),
    });

    expect(activityEditor()).toBeNull();
    expect(buttons("Add activity")).toHaveLength(0);
  });

  it("closes creation when the activity limit is reached externally", async () => {
    await renderEditable();
    await click("Add activity");

    await renderEditable({
      template: createEditableTemplate({
        version: 4,
        activities: Array.from(
          { length: SCHEDULE_LIMITS.activitiesPerTemplate },
          (_, index) => createActivity({
            id: `activity-${index}`,
            sortOrder: index,
          }),
        ),
      }),
    });

    expect(activityEditor()).toBeNull();
    expect(buttons("Add activity")).toHaveLength(0);
  });

  it.each(["add", "edit"] as const)(
    "keeps the %s editor mounted for ordinary version changes",
    async (mode) => {
      await renderEditable();

      if (mode === "add") {
        await click("Add activity");
      } else {
        await clickActivity("Morning walk");
      }

      const originalEditor = activityEditor();

      await renderEditable({
        template: createEditableTemplate({
          version: 4,
        }),
      });

      expect(activityEditor()).toBe(originalEditor);
    },
  );

  it("keeps the editor mounted for grant revision changes", async () => {
    await renderEditable();
    await clickActivity("Morning walk");

    const originalEditor = activityEditor();

    await renderEditable({
      resourceTarget: {
        ...target,
        expectedGrantRevision: 2,
      },
    });

    expect(activityEditor()).toBe(originalEditor);
  });

  it("resets activity editor state when resource identity changes", async () => {
    await renderEditable();
    await clickActivity("Morning walk");

    await renderEditable({
      resourceTarget: {
        ...target,
        resource: {
          ...target.resource,
          resourceId: "template-b",
        },
      },
    });

    expect(activityEditor()).toBeNull();
  });

  it("resets activity editor state when grant identity changes", async () => {
    await renderEditable();
    await click("Add activity");

    await renderEditable({
      resourceTarget: {
        ...target,
        grantId: "grant-b",
      },
    });

    expect(activityEditor()).toBeNull();
  });

  it("blocks activity operations at the maximum version", async () => {
    await renderEditable({
      template: createEditableTemplate({
        version: Number.MAX_SAFE_INTEGER,
        collaboration: {
          structuralEditable: false,
        },
        activities: [],
      }),
    });

    expect(buttons("Add activity")).toHaveLength(0);
    expect(buttons("Edit activity")).toHaveLength(0);

    expect(container.textContent).toContain("version limit");
  });

  it("does not expose activity controls for invalid content", async () => {
    await renderEditable({
      template: createEditableTemplate({
        version: 0,
      }),
    });

    expect(buttons("Add activity")).toHaveLength(0);
    expect(buttons("Edit activity")).toHaveLength(0);

    expect(container.textContent).toContain(
      "Schedule content unavailable.",
    );
  });

  const removalCapabilities = [
    ...activityCapabilities,
    "activities.remove",
  ];

  function removalButton(title: string) {
    return Array.from(
      container.querySelectorAll<HTMLButtonElement>("button"),
    ).find(
      (button) =>
        button.getAttribute("aria-label") ===
        `Remove activity: ${title}`,
    );
  }

  async function clickRemoval(title = "Morning walk") {
    const button = removalButton(title);

    expect(button).toBeDefined();

    await act(async () => button!.click());
  }

  async function renderRemoval(
    overrides: Parameters<typeof render>[0] = {},
  ) {
    await renderEditable({
      capabilities: removalCapabilities,
      ...overrides,
    });
  }

  it("allows removal independently of activity editing", async () => {
    await renderRemoval({
      capabilities: ["activities.remove"],
    });

    expect(buttons("Remove activity")).toHaveLength(2);
    expect(buttons("Edit activity")).toHaveLength(0);
    expect(buttons("Add activity")).toHaveLength(0);

    expect(
      removalButton("Morning walk")?.disabled,
    ).toBe(false);
  });

  it("does not grant removal through other capabilities", async () => {
    await renderEditable();

    expect(buttons("Remove activity")).toHaveLength(0);
  });

  it("hides removal from view-only collaborators", async () => {
    await renderRemoval({
      canCollaborate: false,
    });

    expect(buttons("Remove activity")).toHaveLength(0);
  });

  it("hides removal for non-removable activities", async () => {
    await renderRemoval({
      template: createEditableTemplate({
        activities: [
          createActivity({
            collaboration: {
              editable: true,
              removable: false,
            },
          }),
          createActivity({
            id: "activity-b",
            title: "Evening reading",
            sortOrder: 1,
          }),
        ],
      }),
    });

    expect(
      removalButton("Morning walk"),
    ).toBeUndefined();

    expect(
      activityEditButton("Morning walk"),
    ).toBeDefined();

    expect(
      removalButton("Evening reading"),
    ).toBeDefined();
  });

  it("hides removal for structurally protected templates", async () => {
    await renderRemoval({
      template: createEditableTemplate({
        collaboration: {
          structuralEditable: false,
        },
        activities: [
          createActivity({
            collaboration: {
              editable: false,
              removable: false,
            },
          }),
        ],
      }),
    });

    expect(buttons("Remove activity")).toHaveLength(0);
  });

  it("does not expose removal at the version limit", async () => {
    await renderRemoval({
      template: createEditableTemplate({
        version: Number.MAX_SAFE_INTEGER,
        collaboration: {
          structuralEditable: false,
        },
        activities: [],
      }),
    });

    expect(buttons("Remove activity")).toHaveLength(0);
  });

  it.each([
    "refresh",
    "global",
    "busy",
    "uncertain",
  ] as const)(
    "blocks removal during %s",
    async (reason) => {
      const mutation = createMutation({
        busy: reason === "busy",
        uncertain: reason === "uncertain",
      });

      await renderRemoval({
        editingDisabled: reason === "global",
        resourceUnavailable: reason === "refresh",
        mutation,
      });

      expect(
        removalButton("Morning walk")?.disabled,
      ).toBe(true);

      await clickRemoval();

      expect(mutation.execute).not.toHaveBeenCalled();
    },
  );

  it("honors the synchronous removal lock", async () => {
    const mutation = createMutation({
      isLocked: () => true,
    });

    await renderRemoval({ mutation });
    await clickRemoval();

    expect(mutation.execute).not.toHaveBeenCalled();
  });

  it.each([
    "Edit template details",
    "Add activity",
  ])(
    "blocks removal while %s is open",
    async (label) => {
      const mutation = createMutation();

      await renderRemoval({ mutation });
      await click(label);

      expect(
        removalButton("Morning walk")?.disabled,
      ).toBe(true);

      expect(
        removalButton("Evening reading")?.disabled,
      ).toBe(true);

      await clickRemoval();

      expect(mutation.execute).not.toHaveBeenCalled();
    },
  );

  it("blocks removal while an activity editor is open", async () => {
    const mutation = createMutation();

    await renderRemoval({ mutation });
    await clickActivity("Morning walk");

    expect(
      removalButton("Morning walk"),
    ).toBeUndefined();

    expect(
      removalButton("Evening reading")?.disabled,
    ).toBe(true);

    await clickRemoval("Evening reading");

    expect(mutation.execute).not.toHaveBeenCalled();

    await click("Close activity editor");

    expect(
      removalButton("Morning walk")?.disabled,
    ).toBe(false);

    expect(
      removalButton("Evening reading")?.disabled,
    ).toBe(false);
  });

  it("constructs a versioned removal request", async () => {
    const mutation = createMutation();

    await renderRemoval({ mutation });
    await clickRemoval();

    expect(mutation.execute).toHaveBeenCalledTimes(1);

    expect(mutation.execute).toHaveBeenCalledWith(
      {
        operation: "collaboration.execute",
        input: {
          mutationId: expect.any(String),
          grantId: target.grantId,
          expectedGrantRevision: target.expectedGrantRevision,
          resource: target.resource,
          operation: "activity.remove",
          payload: {
            expectedVersion: 3,
            activityId: "activity-a",
          },
        },
      },
      "Activity removed.",
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("requests a destructive confirmation naming the activity", async () => {
    const mutation = createMutation();

    await renderRemoval({ mutation });
    await clickRemoval();

    const confirmation =
      vi.mocked(mutation.execute).mock.calls[0][2];

    expect(confirmation).toBeDefined();

    confirmRemoval.mockResolvedValueOnce(false);

    await expect(confirmation!()).resolves.toBe(false);

    expect(confirmRemoval).toHaveBeenCalledWith({
      title: "Remove shared activity?",
      description: expect.stringContaining("Morning walk"),
      confirmLabel: "Remove activity",
      cancelLabel: "Keep activity",
      tone: "danger",
    });
  });

  it("returns an affirmative confirmation to the controller", async () => {
    const mutation = createMutation();

    await renderRemoval({ mutation });
    await clickRemoval();

    const confirmation =
      vi.mocked(mutation.execute).mock.calls[0][2];

    confirmRemoval.mockResolvedValueOnce(true);

    await expect(confirmation!()).resolves.toBe(true);
  });

  it("does not invalidate removal during its own mutation lock", async () => {
    const mutation = createMutation();

    await renderRemoval({ mutation });
    await clickRemoval();

    const validate =
      vi.mocked(mutation.execute).mock.calls[0][3];

    expect(validate!()).toBe(true);

    await renderRemoval({
      editingDisabled: true,
      resourceUnavailable: false,
      mutation: {
        ...mutation,
        busy: true,
        isLocked: () => true,
      },
    });

    expect(validate!()).toBe(true);

    expect(
      removalButton("Morning walk")?.disabled,
    ).toBe(true);

    expect(
      removalButton("Evening reading")?.disabled,
    ).toBe(true);

    expect(buttons("Add activity")[0].disabled).toBe(true);

    expect(
      buttons("Edit template details")[0].disabled,
    ).toBe(true);
  });

  it.each([
    "version",
    "grant revision",
    "grant identity",
    "resource identity",
    "permission",
    "collaboration",
    "activity deletion",
    "activity protection",
    "activity content",
    "refresh",
    "uncertain outcome",
  ] as const)(
    "rejects pending removal after a change in %s",
    async (reason) => {
      const mutation = createMutation();

      await renderRemoval({ mutation });
      await clickRemoval();

      const validate =
        vi.mocked(mutation.execute).mock.calls[0][3];

      expect(validate!()).toBe(true);

      const overrides: NonNullable<
        Parameters<typeof render>[0]
      > = { mutation };

      switch (reason) {
        case "version":
          overrides.template = createEditableTemplate({
            version: 4,
          });
          break;

        case "grant revision":
          overrides.resourceTarget = {
            ...target,
            expectedGrantRevision: 2,
          };
          break;

        case "grant identity":
          overrides.resourceTarget = {
            ...target,
            grantId: "grant-b",
          };
          break;

        case "resource identity":
          overrides.resourceTarget = {
            ...target,
            resource: {
              ...target.resource,
              resourceId: "template-b",
            },
          };
          break;

        case "permission":
          overrides.capabilities = activityCapabilities;
          break;

        case "collaboration":
          overrides.canCollaborate = false;
          break;

        case "activity deletion":
          overrides.template = createEditableTemplate({
            version: 4,
            activities: [],
          });
          break;

        case "activity protection":
          overrides.template = createEditableTemplate({
            activities: [
              createActivity({
                collaboration: {
                  editable: true,
                  removable: false,
                },
              }),
            ],
          });
          break;

        case "activity content":
          overrides.template = createEditableTemplate({
            activities: [
              createActivity({
                title: "Updated morning walk",
              }),
            ],
          });
          break;

        case "refresh":
          overrides.resourceUnavailable = true;
          break;

        case "uncertain outcome":
          overrides.mutation = {
            ...mutation,
            uncertain: true,
          };
          break;
      }

      await renderRemoval(overrides);

      expect(validate!()).toBe(false);
    },
  );

  it("does not revive a pending removal after permission is restored", async () => {
    const mutation = createMutation();

    await renderRemoval({ mutation });
    await clickRemoval();

    const validate =
      vi.mocked(mutation.execute).mock.calls[0][3];

    await renderRemoval({
      mutation,
      capabilities: activityCapabilities,
    });

    expect(validate!()).toBe(false);

    await renderRemoval({ mutation });

    expect(
      removalButton("Morning walk")?.disabled,
    ).toBe(false);

    expect(validate!()).toBe(false);
  });

  it("displays mutation errors without requiring an open editor", async () => {
    await renderRemoval({
      mutation: createMutation({
        error: "Unable to remove this activity.",
      }),
    });

    expect(
      container.querySelector('[role="alert"]')?.textContent,
    ).toContain("Unable to remove this activity.");
  });

  it("preserves the activity until refreshed content confirms removal", async () => {
    const mutation = createMutation();

    await renderRemoval({ mutation });
    await clickRemoval();

    expect(
      removalButton("Morning walk"),
    ).toBeDefined();

    await renderRemoval({
      mutation,
      template: createEditableTemplate({
        version: 4,
        activities: [
          createActivity({
            id: "activity-b",
            title: "Evening reading",
            sortOrder: 0,
          }),
        ],
      }),
    });

    expect(
      removalButton("Morning walk"),
    ).toBeUndefined();

    expect(
      removalButton("Evening reading"),
    ).toBeDefined();
  });


  const reorderCapabilities = [
    ...removalCapabilities,
    "activities.reorder",
  ];

  function reorderEditor() {
    return container.querySelector<HTMLElement>(
      '[data-testid="reorder-editor"]',
    );
  }

  function reorderInput() {
    return container.querySelector<HTMLInputElement>(
      'input[aria-label="Mock activity order"]',
    );
  }

  async function renderReorder(
    overrides: Parameters<typeof render>[0] = {},
  ) {
    await renderEditable({
      capabilities: reorderCapabilities,
      ...overrides,
    });
  }

  it("allows reordering independently of other capabilities", async () => {
    await renderReorder({
      capabilities: ["activities.reorder"],
    });

    expect(buttons("Reorder activities")).toHaveLength(1);
    expect(buttons("Reorder activities")[0].disabled).toBe(false);

    expect(buttons("Add activity")).toHaveLength(0);
    expect(buttons("Edit activity")).toHaveLength(0);
    expect(buttons("Remove activity")).toHaveLength(0);
    expect(buttons("Edit template details")).toHaveLength(0);

    await click("Reorder activities");

    expect(reorderEditor()).not.toBeNull();
  });

  it.each([
    "template.edit",
    "activities.add",
    "activities.edit",
    "activities.remove",
    "assignment.edit",
    "recurrence.edit",
    "progress.edit",
    "timing.edit",
  ])(
    "does not authorize reordering through %s",
    async (capability) => {
      await renderReorder({
        capabilities: [capability],
      });

      expect(buttons("Reorder activities")).toHaveLength(0);
    },
  );

  it("hides reordering from view-only collaborators", async () => {
    await renderReorder({
      canCollaborate: false,
    });

    expect(buttons("Reorder activities")).toHaveLength(0);
  });

  it.each([0, 1])(
    "hides reordering for a template with %i activities",
    async (count) => {
      await renderReorder({
        template: createEditableTemplate({
          activities: createEditableTemplate().activities.slice(0, count),
        }),
      });

      expect(buttons("Reorder activities")).toHaveLength(0);
    },
  );

  it("hides reordering for structurally protected templates", async () => {
    await renderReorder({
      template: createEditableTemplate({
        collaboration: {
          structuralEditable: false,
        },
        activities: createEditableTemplate().activities.map(
          (activity) => ({
            ...activity,
            collaboration: {
              editable: false,
              removable: false,
            },
          }),
        ),
      }),
    });

    expect(buttons("Reorder activities")).toHaveLength(0);
  });

  it("allows reordering independently of individual activity protection", async () => {
    await renderReorder({
      template: createEditableTemplate({
        activities: createEditableTemplate().activities.map(
          (activity) => ({
            ...activity,
            collaboration: {
              editable: false,
              removable: false,
            },
          }),
        ),
      }),
    });

    expect(buttons("Reorder activities")[0].disabled).toBe(false);
    expect(buttons("Edit activity")).toHaveLength(0);
    expect(buttons("Remove activity")).toHaveLength(0);
  });

  it("allows reordering at the activity capacity limit", async () => {
    await renderReorder({
      template: createEditableTemplate({
        activities: Array.from(
          { length: SCHEDULE_LIMITS.activitiesPerTemplate },
          (_, index) => createActivity({
            id: `activity-${index}`,
            sortOrder: index,
          }),
        ),
      }),
    });

    expect(buttons("Add activity")).toHaveLength(0);
    expect(buttons("Reorder activities")[0].disabled).toBe(false);
  });

  it("opens one reorder editor and clears previous mutation errors", async () => {
    const mutation = createMutation();

    await renderReorder({ mutation });
    await click("Reorder activities");

    expect(
      container.querySelectorAll('[data-testid="reorder-editor"]'),
    ).toHaveLength(1);

    expect(buttons("Reorder activities")).toHaveLength(0);
    expect(mutation.clearError).toHaveBeenCalledTimes(1);
    expect(mutation.execute).not.toHaveBeenCalled();
  });

  it("locks all competing operations while reordering", async () => {
    const mutation = createMutation();

    await renderReorder({ mutation });
    await click("Reorder activities");

    expect(buttons("Edit template details")[0].disabled).toBe(true);
    expect(buttons("Add activity")[0].disabled).toBe(true);

    for (const title of ["Morning walk", "Evening reading"]) {
      expect(activityEditButton(title)?.disabled).toBe(true);
      expect(removalButton(title)?.disabled).toBe(true);
    }

    await click("Edit template details");
    await click("Add activity");
    await clickActivity("Morning walk");
    await clickRemoval();

    expect(editorInput()).toBeNull();
    expect(activityEditor()).toBeNull();
    expect(reorderEditor()).not.toBeNull();
    expect(mutation.execute).not.toHaveBeenCalled();
  });

  it.each([
    "Edit template details",
    "Add activity",
  ])(
    "blocks reordering while %s is open",
    async (label) => {
      await renderReorder();
      await click(label);

      expect(buttons("Reorder activities")[0].disabled).toBe(true);

      await click("Reorder activities");

      expect(reorderEditor()).toBeNull();
    },
  );

  it("blocks reordering while an activity editor is open", async () => {
    await renderReorder();
    await clickActivity("Morning walk");

    expect(buttons("Reorder activities")[0].disabled).toBe(true);

    await click("Reorder activities");

    expect(reorderEditor()).toBeNull();
    expect(activityEditor()).not.toBeNull();
  });

  it("restores eligible controls after closing the reorder editor", async () => {
    await renderReorder();
    await click("Reorder activities");
    await click("Close reorder editor");

    expect(reorderEditor()).toBeNull();
    expect(buttons("Reorder activities")[0].disabled).toBe(false);
    expect(buttons("Add activity")[0].disabled).toBe(false);
    expect(buttons("Edit template details")[0].disabled).toBe(false);

    for (const title of ["Morning walk", "Evening reading"]) {
      expect(activityEditButton(title)?.disabled).toBe(false);
      expect(removalButton(title)?.disabled).toBe(false);
    }
  });

  it.each([
    "refresh",
    "global",
    "busy",
    "uncertain",
  ] as const)(
    "blocks opening the reorder editor during %s",
    async (reason) => {
      await renderReorder({
        editingDisabled: reason === "global",
        resourceUnavailable: reason === "refresh",
        mutation: createMutation({
          busy: reason === "busy",
          uncertain: reason === "uncertain",
        }),
      });

      expect(buttons("Reorder activities")[0].disabled).toBe(true);

      await click("Reorder activities");

      expect(reorderEditor()).toBeNull();
    },
  );

  it("honors the synchronous mutation lock when opening reordering", async () => {
    await renderReorder({
      mutation: createMutation({
        isLocked: () => true,
      }),
    });

    await click("Reorder activities");

    expect(reorderEditor()).toBeNull();
  });

  it("preserves the mounted reorder editor during refresh", async () => {
    await renderReorder();
    await click("Reorder activities");

    const originalEditor = reorderEditor();

    await renderReorder({
      editingDisabled: true,
      resourceUnavailable: true,
    });

    expect(reorderEditor()).toBe(originalEditor);
    expect(reorderInput()?.disabled).toBe(true);

    await renderReorder();

    expect(reorderEditor()).toBe(originalEditor);
    expect(reorderInput()?.disabled).toBe(false);
  });

  it("does not externally disable the reorder editor during its own mutation", async () => {
    await renderReorder();
    await click("Reorder activities");

    const originalEditor = reorderEditor();

    await renderReorder({
      editingDisabled: true,
      resourceUnavailable: false,
      mutation: createMutation({
        busy: true,
        isLocked: () => true,
      }),
    });

    expect(reorderEditor()).toBe(originalEditor);
    expect(reorderInput()?.disabled).toBe(false);
  });

  it("leaves uncertain mutation handling to the mounted reorder editor", async () => {
    await renderReorder();
    await click("Reorder activities");

    const originalEditor = reorderEditor();

    await renderReorder({
      editingDisabled: true,
      mutation: createMutation({
        uncertain: true,
      }),
    });

    expect(reorderEditor()).toBe(originalEditor);
    expect(reorderInput()?.disabled).toBe(false);
    expect(buttons("Add activity")[0].disabled).toBe(true);
  });

  it("closes reordering when its capability is revoked", async () => {
    await renderReorder();
    await click("Reorder activities");

    await renderReorder({
      capabilities: removalCapabilities,
    });

    expect(reorderEditor()).toBeNull();
    expect(buttons("Reorder activities")).toHaveLength(0);

    await renderReorder();

    expect(reorderEditor()).toBeNull();
    expect(buttons("Reorder activities")[0].disabled).toBe(false);
  });

  it("closes reordering when collaboration is revoked", async () => {
    await renderReorder();
    await click("Reorder activities");

    await renderReorder({
      canCollaborate: false,
    });

    expect(reorderEditor()).toBeNull();
    expect(buttons("Reorder activities")).toHaveLength(0);
  });

  it("closes reordering when fewer than two activities remain", async () => {
    await renderReorder();
    await click("Reorder activities");

    await renderReorder({
      template: createEditableTemplate({
        version: 4,
        activities: [createActivity()],
      }),
    });

    expect(reorderEditor()).toBeNull();
    expect(buttons("Reorder activities")).toHaveLength(0);
  });

  it("closes reordering when structural eligibility is lost", async () => {
    await renderReorder();
    await click("Reorder activities");

    await renderReorder({
      template: createEditableTemplate({
        collaboration: {
          structuralEditable: false,
        },
        activities: createEditableTemplate().activities.map(
          (activity) => ({
            ...activity,
            collaboration: {
              editable: false,
              removable: false,
            },
          }),
        ),
      }),
    });

    expect(reorderEditor()).toBeNull();
    expect(buttons("Reorder activities")).toHaveLength(0);
  });

  it("preserves the reorder editor across ordinary version changes", async () => {
    await renderReorder();
    await click("Reorder activities");

    const originalEditor = reorderEditor();

    await renderReorder({
      template: createEditableTemplate({
        version: 4,
      }),
    });

    expect(reorderEditor()).toBe(originalEditor);
  });

  it("preserves the reorder editor across grant revision changes", async () => {
    await renderReorder();
    await click("Reorder activities");

    const originalEditor = reorderEditor();

    await renderReorder({
      resourceTarget: {
        ...target,
        expectedGrantRevision: 2,
      },
    });

    expect(reorderEditor()).toBe(originalEditor);
  });

  it.each(["resource", "grant"] as const)(
    "resets reorder editor state when %s identity changes",
    async (identity) => {
      await renderReorder();
      await click("Reorder activities");

      await renderReorder({
        resourceTarget: identity === "grant"
          ? {
              ...target,
              grantId: "grant-b",
            }
          : {
              ...target,
              resource: {
                ...target.resource,
                resourceId: "template-b",
              },
            },
      });

      expect(reorderEditor()).toBeNull();
      expect(buttons("Reorder activities")[0].disabled).toBe(false);
    },
  );

  it("blocks reordering at the maximum template version", async () => {
    await renderReorder({
      template: createEditableTemplate({
        version: Number.MAX_SAFE_INTEGER,
        collaboration: {
          structuralEditable: false,
        },
        activities: createEditableTemplate().activities.map(
          (activity) => ({
            ...activity,
            collaboration: {
              editable: false,
              removable: false,
            },
          }),
        ),
      }),
    });

    expect(buttons("Reorder activities")).toHaveLength(0);
    expect(container.textContent).toContain("version limit");
  });

  it("does not expose reordering for invalid template content", async () => {
    await renderReorder({
      template: createEditableTemplate({
        version: 0,
      }),
    });

    expect(buttons("Reorder activities")).toHaveLength(0);
    expect(container.textContent).toContain(
      "Schedule content unavailable.",
    );
  });

  it("displays mutation errors after the reorder editor closes", async () => {
    await renderReorder();
    await click("Reorder activities");
    await click("Close reorder editor");

    await renderReorder({
      mutation: createMutation({
        error: "Unable to save activity order.",
      }),
    });

    expect(
      container.querySelector('[role="alert"]')?.textContent,
    ).toContain("Unable to save activity order.");
  });

  it("renders the authoritative activity order after refresh", async () => {
    await renderReorder();

    function displayedTitles() {
      return Array.from(
        container.querySelectorAll("article h4"),
      ).map((heading) => heading.textContent?.trim());
    }

    expect(displayedTitles()).toEqual([
      "Morning walk",
      "Evening reading",
    ]);

    await click("Reorder activities");

    expect(displayedTitles()).toEqual([
      "Morning walk",
      "Evening reading",
    ]);

    await click("Close reorder editor");

    await renderReorder({
      template: createEditableTemplate({
        version: 4,
        activities: [
          createActivity({
            sortOrder: 1,
          }),
          createActivity({
            id: "activity-b",
            title: "Evening reading",
            sortOrder: 0,
          }),
        ],
      }),
    });

    expect(displayedTitles()).toEqual([
      "Evening reading",
      "Morning walk",
    ]);
  });

});
