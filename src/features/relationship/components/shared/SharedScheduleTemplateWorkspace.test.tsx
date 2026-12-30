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
  SharedScheduleTemplateContent,
} from "@/lib/validation/relationship/projections/schedule";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import type {
  CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import SharedScheduleContent from "./SharedScheduleContent";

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
});
