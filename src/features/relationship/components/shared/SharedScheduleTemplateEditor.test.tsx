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
  CollaborativeRequest,
} from "../../client/collaboration/collaborativeRequest";

import SharedScheduleTemplateEditor from "./SharedScheduleTemplateEditor";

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
      structuralEditable: false,
    },
    activities: [],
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

describe("Shared Schedule template metadata editor", () => {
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
    resourceTarget = target,
    disabled = false,
    mutation = createMutation(),
  }: {
    template?: SharedScheduleTemplateContent;
    resourceTarget?: CollaborativeMutationTarget;
    disabled?: boolean;
    mutation?: CollaborativeMutationController;
  } = {}) {
    await act(async () => {
      root.render(
        <SharedScheduleTemplateEditor
          template={template}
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

  function nameInput() {
    const input =
      container.querySelector<HTMLInputElement>(
        'input[id$="-name"]',
      );

    if (!input) {
      throw new Error("Missing template name input.");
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

  it("initializes the editable metadata", async () => {
    await render();

    expect(nameInput().value).toBe("Morning routine");

    expect(descriptionInput().value).toBe(
      "Start the day well.",
    );

    expect(button("Save template").disabled).toBe(true);
  });

  it("does not expose a template type editor", async () => {
    await render();

    expect(
      container.querySelector('select[name="type"]'),
    ).toBeNull();

    expect(container.textContent).toContain(
      "Template type and activities are not editable",
    );
  });

  it("enables saving after a meaningful change", async () => {
    await render();
    await change(nameInput(), "Evening routine");

    expect(button("Save template").disabled).toBe(false);

    expect(container.textContent).toContain(
      "Unsaved changes",
    );
  });

  it("disables saving when changes are reverted", async () => {
    await render();

    await change(nameInput(), "Evening routine");
    await change(nameInput(), "Morning routine");

    expect(button("Save template").disabled).toBe(true);
  });

  it("does not submit whitespace-only differences", async () => {
    await render();

    await change(nameInput(), "  Morning routine  ");

    expect(button("Save template").disabled).toBe(true);
  });

  it("blocks an empty template name", async () => {
    await render();
    await change(nameInput(), "");

    expect(button("Save template").disabled).toBe(true);

    expect(
      nameInput().getAttribute("aria-invalid"),
    ).toBe("true");
  });

  it("submits only changed metadata with the original version", async () => {
    await render();

    await change(nameInput(), "  Evening routine  ");
    await click("Save template");

    expect(mocks.execute).toHaveBeenCalledTimes(1);

    expect(mocks.execute.mock.calls[0][0]).toEqual({
      operation: "collaboration.execute",
      input: {
        mutationId: "mutation-a",
        grantId: target.grantId,
        expectedGrantRevision: 1,
        resource: target.resource,
        operation: "template.update",
        payload: {
          expectedVersion: 7,
          changes: {
            name: "Evening routine",
          },
        },
      },
    });

    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    expect(mocks.close).toHaveBeenCalledTimes(1);
  });

  it("explicitly clears an existing description", async () => {
    await render();

    await change(descriptionInput(), "");
    await click("Save template");

    expect(
      mocks.execute.mock.calls[0][0].input.payload,
    ).toEqual({
      expectedVersion: 7,
      changes: {
        description: "",
      },
    });
  });

  it("does not submit an unchanged absent description", async () => {
    await render({
      template: {
        ...createTemplate(),
        description: null,
      },
    });

    expect(descriptionInput().value).toBe("");

    await change(nameInput(), "Evening routine");
    await click("Save template");

    expect(
      mocks.execute.mock.calls[0][0].input.payload,
    ).toEqual({
      expectedVersion: 7,
      changes: {
        name: "Evening routine",
      },
    });
  });

  it("submits multiple metadata changes together", async () => {
    await render();

    await change(nameInput(), "Evening routine");
    await change(descriptionInput(), "Wind down.");
    await click("Save template");

    expect(
      mocks.execute.mock.calls[0][0].input.payload,
    ).toEqual({
      expectedVersion: 7,
      changes: {
        name: "Evening routine",
        description: "Wind down.",
      },
    });
  });

  it("keeps the editor open when confirmation is declined", async () => {
    mocks.confirm.mockResolvedValue(false);

    await render();
    await change(nameInput(), "Evening routine");
    await click("Save template");

    expect(mocks.close).not.toHaveBeenCalled();
    expect(nameInput().value).toBe("Evening routine");
  });

  it("keeps the editor open after an unsuccessful mutation", async () => {
    mocks.execute.mockResolvedValue(null);

    await render();
    await change(nameInput(), "Evening routine");
    await click("Save template");

    expect(mocks.close).not.toHaveBeenCalled();
    expect(nameInput().value).toBe("Evening routine");
  });

  it("blocks submission when the template version changes", async () => {
    await render();
    await change(nameInput(), "Evening routine");

    await render({
      template: {
        ...createTemplate(),
        version: 8,
      },
    });

    expect(button("Save template").disabled).toBe(true);

    expect(container.textContent).toContain(
      "This template or its permissions have changed",
    );

    expect(nameInput().value).toBe("Evening routine");
  });

  it("blocks submission when the grant revision changes", async () => {
    await render();
    await change(nameInput(), "Evening routine");

    await render({
      resourceTarget: {
        ...target,
        expectedGrantRevision: 2,
      },
    });

    expect(button("Save template").disabled).toBe(true);
  });

  it("blocks submission when metadata changes without a version increment", async () => {
    await render();
    await change(nameInput(), "Evening routine");

    await render({
      template: {
        ...createTemplate(),
        description: "Owner updated this.",
      },
    });

    expect(button("Save template").disabled).toBe(true);
  });

  it("blocks submission during resource refresh", async () => {
    await render();
    await change(nameInput(), "Evening routine");

    await render({ disabled: true });

    expect(button("Save template").disabled).toBe(true);

    expect(
      nameInput().closest("fieldset")?.disabled,
    ).toBe(true);
  });

  it("blocks duplicate submissions during an active mutation", async () => {
    await render();
    await change(nameInput(), "Evening routine");

    await render({
      mutation: createMutation({ busy: true }),
    });

    expect(button("Saving...").disabled).toBe(true);
    expect(button("Close").disabled).toBe(true);
  });

  it("honors the synchronous submission lock", async () => {
    await render();
    await change(nameInput(), "Evening routine");

    mocks.isLocked.mockReturnValue(true);

    await click("Save template");

    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("blocks submission after an uncertain mutation", async () => {
    await render();
    await change(nameInput(), "Evening routine");

    await render({
      mutation: createMutation({ uncertain: true }),
    });

    expect(button("Save template").disabled).toBe(true);

    expect(container.textContent).toContain(
      "could not be confirmed",
    );
  });

  it("blocks changes at the maximum template version", async () => {
    await render({
      template: {
        ...createTemplate(),
        version: Number.MAX_SAFE_INTEGER,
      },
    });

    expect(button("Save template").disabled).toBe(true);

    expect(container.textContent).toContain(
      "version limit",
    );
  });

  it("allows a confirmed submission while its own mutation is busy", async () => {
    let resolveConfirmation:
      (confirmed: boolean) => void = () => {};

    mocks.confirm.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirmation = resolve;
        }),
    );

    await render();
    await change(nameInput(), "Evening routine");
    await click("Save template");

    expect(mocks.execute).toHaveBeenCalledTimes(1);
    expect(mocks.confirm).toHaveBeenCalledTimes(1);

    mocks.isLocked.mockReturnValue(true);

    await render({
      mutation: createMutation({ busy: true }),
    });

    expect(button("Saving...").disabled).toBe(true);
    expect(button("Close").disabled).toBe(true);

    await act(async () => {
      resolveConfirmation(true);
    });

    expect(mocks.close).toHaveBeenCalledTimes(1);
    expect(mocks.execute).toHaveBeenCalledTimes(1);
  });

  it("rejects a confirmed submission if the resource becomes unavailable", async () => {
    let resolveConfirmation:
      (confirmed: boolean) => void = () => {};

    mocks.confirm.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirmation = resolve;
        }),
    );

    await render();
    await change(nameInput(), "Evening routine");
    await click("Save template");

    expect(mocks.confirm).toHaveBeenCalledTimes(1);

    await render({
      disabled: true,
      mutation: createMutation({ busy: true }),
    });

    await act(async () => {
      resolveConfirmation(true);
    });

    expect(mocks.close).not.toHaveBeenCalled();
  });

  it("rejects a stale submission after confirmation", async () => {
    let resolveConfirmation:
      (confirmed: boolean) => void = () => {};

    mocks.confirm.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirmation = resolve;
        }),
    );

    await render();
    await change(nameInput(), "Evening routine");
    await click("Save template");

    expect(mocks.confirm).toHaveBeenCalledTimes(1);

    await render({
      template: {
        ...createTemplate(),
        version: 8,
      },
    });

    await act(async () => {
      resolveConfirmation(true);
    });

    expect(mocks.close).not.toHaveBeenCalled();
  });

  it("clears previous mutation errors when editing", async () => {
    await render();

    await change(nameInput(), "Evening routine");

    expect(mocks.clearError).toHaveBeenCalled();
  });

  it("displays mutation errors", async () => {
    await render({
      mutation: createMutation({
        error: "The template could not be updated.",
      }),
    });

    expect(container.textContent).toContain(
      "The template could not be updated.",
    );
  });

  function hexInput() {
    const input =
      container.querySelector<HTMLInputElement>(
        'input[id$="-hex"]',
      );

    if (!input) {
      throw new Error("Missing hexadecimal color input.");
    }

    return input;
  }

  function presetButton(label: string) {
    const result =
      container.querySelector<HTMLButtonElement>(
        `button[aria-label="Select color ${label}"]`,
      );

    if (!result) {
      throw new Error(`Missing color preset: ${label}`);
    }

    return result;
  }

  function iconInput(value: string) {
    const input =
      container.querySelector<HTMLInputElement>(
        `input[type="radio"][value="${value}"]`,
      );

    if (!input) {
      throw new Error(`Missing template icon: ${value}`);
    }

    return input;
  }

  async function selectPreset(label: string) {
    await act(async () => {
      presetButton(label).click();
    });
  }

  async function selectIcon(value: string) {
    await act(async () => {
      iconInput(value).click();
    });
  }

  it("initializes the selected preset and icon", async () => {
    await render();

    expect(
      presetButton("Emerald").getAttribute("aria-pressed"),
    ).toBe("true");

    expect(iconInput("calendar").checked).toBe(true);
    expect(hexInput().value).toBe("#10b981");
    expect(button("Save template").disabled).toBe(true);
  });

  it("submits a selected preset color", async () => {
    await render();

    await selectPreset("Purple");

    expect(
      presetButton("Purple").getAttribute("aria-pressed"),
    ).toBe("true");

    expect(
      presetButton("Emerald").getAttribute("aria-pressed"),
    ).toBe("false");

    expect(button("Save template").disabled).toBe(false);

    await click("Save template");

    expect(
      mocks.execute.mock.calls[0][0].input.payload,
    ).toEqual({
      expectedVersion: 7,
      changes: {
        color: "purple",
      },
    });
  });

  it("normalizes a valid custom hexadecimal color", async () => {
    await render();

    await change(hexInput(), "#AABBCC");

    expect(hexInput().value).toBe("#aabbcc");
    expect(button("Save template").disabled).toBe(false);

    await click("Save template");

    expect(
      mocks.execute.mock.calls[0][0].input.payload,
    ).toEqual({
      expectedVersion: 7,
      changes: {
        color: "#aabbcc",
      },
    });
  });

  it("does not submit equivalent hexadecimal casing", async () => {
    await render({
      template: {
        ...createTemplate(),
        color: "#AABBCC",
      },
    });

    await change(hexInput(), "#aabbcc");

    expect(button("Save template").disabled).toBe(true);

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dirty: false,
      }),
    );
  });

  it.each(["", "#", "#123", "#zzzzzz"])(
    "protects invalid custom color input %j",
    async (value) => {
      await render();

      await change(hexInput(), value);

      expect(hexInput().value).toBe(value);

      expect(
        hexInput().getAttribute("aria-invalid"),
      ).toBe("true");

      expect(button("Save template").disabled).toBe(true);

      expect(container.textContent).toContain(
        "Unsaved changes",
      );

      expect(mocks.protectDraft).toHaveBeenLastCalledWith(
        expect.objectContaining({
          dirty: true,
        }),
      );

      await click("Save template");

      expect(mocks.execute).not.toHaveBeenCalled();
    },
  );

  it("blocks valid metadata changes while custom color is invalid", async () => {
    await render();

    await change(nameInput(), "Evening routine");

    expect(button("Save template").disabled).toBe(false);

    await change(hexInput(), "#123");

    expect(button("Save template").disabled).toBe(true);

    await click("Save template");

    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it("recovers from invalid input after entering a valid color", async () => {
    await render();

    await change(hexInput(), "#123");
    await change(hexInput(), "#336699");

    expect(
      hexInput().getAttribute("aria-invalid"),
    ).toBe("false");

    expect(button("Save template").disabled).toBe(false);

    await click("Save template");

    expect(
      mocks.execute.mock.calls[0][0].input.payload,
    ).toEqual({
      expectedVersion: 7,
      changes: {
        color: "#336699",
      },
    });
  });

  it("clears an invalid draft when the original preset is selected", async () => {
    await render();

    await change(hexInput(), "#123");
    await selectPreset("Emerald");

    expect(hexInput().value).toBe("#10b981");

    expect(
      hexInput().getAttribute("aria-invalid"),
    ).toBe("false");

    expect(button("Save template").disabled).toBe(true);

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dirty: false,
      }),
    );
  });

  it("preserves invalid custom input when discarding is declined", async () => {
    mocks.canLeave.mockResolvedValue(false);

    await render();

    await change(hexInput(), "#123");
    await click("Close");

    expect(mocks.close).not.toHaveBeenCalled();
    expect(hexInput().value).toBe("#123");
  });

  it("submits a changed template icon", async () => {
    await render();

    await selectIcon("moon");

    expect(iconInput("moon").checked).toBe(true);
    expect(iconInput("calendar").checked).toBe(false);

    expect(button("Save template").disabled).toBe(false);

    await click("Save template");

    expect(
      mocks.execute.mock.calls[0][0].input.payload,
    ).toEqual({
      expectedVersion: 7,
      changes: {
        icon: "moon",
      },
    });
  });

  it("submits appearance and text changes together", async () => {
    await render();

    await change(nameInput(), "Evening routine");
    await selectPreset("Purple");
    await selectIcon("moon");

    await click("Save template");

    expect(
      mocks.execute.mock.calls[0][0].input.payload,
    ).toEqual({
      expectedVersion: 7,
      changes: {
        name: "Evening routine",
        color: "purple",
        icon: "moon",
      },
    });
  });

  it("disables saving after reverting all appearance changes", async () => {
    await render();

    await selectPreset("Purple");
    await selectIcon("moon");

    expect(button("Save template").disabled).toBe(false);

    await selectPreset("Emerald");
    await selectIcon("calendar");

    expect(button("Save template").disabled).toBe(true);

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dirty: false,
      }),
    );
  });

  it("disables appearance controls during refresh", async () => {
    await render({ disabled: true });

    expect(presetButton("Purple").disabled).toBe(true);
    expect(hexInput().disabled).toBe(true);

    expect(
      iconInput("moon").closest("fieldset")?.disabled,
    ).toBe(true);
  });

  it("preserves invalid appearance input during refresh", async () => {
    await render();

    await change(hexInput(), "#123");

    await render({ disabled: true });

    expect(hexInput().value).toBe("#123");
    expect(hexInput().disabled).toBe(true);

    await render();

    expect(hexInput().value).toBe("#123");
    expect(hexInput().disabled).toBe(false);
    expect(button("Save template").disabled).toBe(true);
  });

  it("registers unsaved draft protection", async () => {
    await render();

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dirty: false,
      }),
    );

    await change(nameInput(), "Evening routine");

    expect(mocks.protectDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dirty: true,
      }),
    );
  });

  it("closes when the navigation guard permits it", async () => {
    await render();
    await change(nameInput(), "Evening routine");

    await click("Close");

    expect(mocks.canLeave).toHaveBeenCalledTimes(1);
    expect(mocks.close).toHaveBeenCalledTimes(1);
  });

  it("preserves the draft when closing is declined", async () => {
    mocks.canLeave.mockResolvedValue(false);

    await render();
    await change(nameInput(), "Evening routine");

    await click("Close");

    expect(mocks.close).not.toHaveBeenCalled();
    expect(nameInput().value).toBe("Evening routine");
  });
});
