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

import { GROWTH_VALIDATION_LIMITS } from "@/config/growth";

import type {
  SharedGrowthLearningUnit,
} from "@/lib/validation/relationship/projections/growth";

import {
  createGrowthLearningFixture,
} from "../../testing/projectionFixtures";

import SharedGrowthChildEditor from "./SharedGrowthChildEditor";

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

type Props = ComponentProps<typeof SharedGrowthChildEditor>;

const permissions = {
  canCollaborate: true,
  capabilities: [
    "configuration.edit",
    "progress.edit",
    "children.manage",
    "children.progress",
  ],
};

const target: Props["target"] = {
  grantId: "grant-a",
  expectedGrantRevision: 1,
  resource: {
    module: "growth",
    resourceType: "learning-item",
    resourceId: "learning-a",
    ownerUserId: "owner-a",
  },
};

const unit: SharedGrowthLearningUnit = {
  id: "unit-a",
  title: "First unit",
  description: "Existing description",
  order: 0,
  version: 3,
  status: "not-started",
  completedAt: null,
  estimatedDurationMs: null,
};

function createContent() {
  const fixture = createGrowthLearningFixture();

  return {
    ...fixture,
    version: 7,
    units: {
      ...fixture.units,
      items: [unit],
    },
    progress: {
      ...fixture.progress,
      totalUnits: 1,
    },
  };
}

describe("Shared Growth child editor", () => {
  let container: HTMLDivElement;
  let root: Root;
  let execute: ReturnType<typeof vi.fn>;
  let onClose: ReturnType<typeof vi.fn<() => void>>;
  let mutation: Props["mutation"];

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

    mocks.confirm.mockReset();
    mocks.confirm.mockResolvedValue(true);

    mocks.canLeave.mockReset();
    mocks.canLeave.mockResolvedValue(true);

    execute = vi.fn().mockResolvedValue(null);
    onClose = vi.fn<() => void>();

    mutation = {
      busy: false,
      error: null,
      uncertain: false,
      uncertainRequest: null,
      execute,
      isLocked: () => false,
      clearError: vi.fn(),
      acknowledgeUncertainOutcome: vi.fn(),
    } as Props["mutation"];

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

  async function render(overrides: Partial<Props> = {}) {
    await act(async () => {
      root.render(
        <SharedGrowthChildEditor
          resourceType="learning-item"
          content={createContent()}
          child={unit}
          childAvailable
          mode="edit"
          nextOrder={1}
          permissions={permissions}
          target={target}
          mutation={mutation}
          disabled={false}
          onClose={onClose}
          {...overrides}
        />,
      );
    });
  }

  function button(label: string) {
    return Array.from(
      container.querySelectorAll("button"),
    ).find(element => element.textContent?.trim() === label);
  }

  function titleInput() {
    const element = container.querySelector<HTMLInputElement>(
      'input[type="text"]',
    );

    if (!element) {
      throw new Error("Title input not found.");
    }

    return element;
  }

  async function setTitle(value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;

    await act(async () => {
      const element = titleInput();

      setter?.call(element, value);

      element.dispatchEvent(
        new Event("input", { bubbles: true }),
      );

      element.dispatchEvent(
        new Event("change", { bubbles: true }),
      );
    });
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

  it("initializes existing child values", async () => {
    await render();

    expect(titleInput().value).toBe("First unit");
    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("uses the canonical title limit", async () => {
    await render();

    expect(titleInput().maxLength).toBe(
      GROWTH_VALIDATION_LIMITS.titleLength,
    );
  });

  it("submits only changed fields", async () => {
    await render();
    await setTitle("Updated unit");
    await click("Save changes");

    expect(execute).toHaveBeenCalledTimes(1);

    expect(execute.mock.calls[0][0]).toMatchObject({
      input: {
        operation: "children.update",
        payload: {
          entityId: "unit-a",
          expectedVersion: 3,
          changes: {
            title: "Updated unit",
          },
        },
      },
    });
  });

  it("submits a new learning unit", async () => {
    await render({
      mode: "create",
      child: null,
    });

    await setTitle("New unit");
    await click("Save changes");

    expect(execute).toHaveBeenCalledTimes(1);

    expect(execute.mock.calls[0][0]).toMatchObject({
      input: {
        operation: "children.create",
        payload: {
          learningItemId: "learning-a",
          title: "New unit",
          order: 1,
        },
      },
    });
  });

  it("rejects empty titles", async () => {
    await render();
    await setTitle(" ");

    expect(button("Save changes")?.disabled).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });

  it("rejects normalized no-op changes", async () => {
    await render();
    await setTitle(" First unit ");

    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("preserves drafts after permission revocation", async () => {
    await render();
    await setTitle("Unsaved unit");

    await render({
      permissions: {
        canCollaborate: false,
        capabilities: [],
      },
    });

    expect(titleInput().value).toBe("Unsaved unit");
    expect(button("Save changes")?.disabled).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });

  it("preserves drafts when the child disappears", async () => {
    await render();
    await setTitle("Unsaved unit");

    await render({
      child: null,
      childAvailable: false,
    });

    expect(titleInput().value).toBe("Unsaved unit");
    expect(button("Save changes")?.disabled).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });

  it("blocks stale parent versions", async () => {
    await render();
    await setTitle("Unsaved unit");

    await render({
      content: {
        ...createContent(),
        version: 8,
      },
    });

    expect(titleInput().value).toBe("Unsaved unit");
    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("blocks stale child versions", async () => {
    await render();
    await setTitle("Unsaved unit");

    await render({
      child: {
        ...unit,
        version: 4,
      },
    });

    expect(titleInput().value).toBe("Unsaved unit");
    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("blocks abandoned parent resources", async () => {
    await render();
    await setTitle("Unsaved unit");

    await render({
      content: {
        ...createContent(),
        status: "abandoned",
      },
    });

    expect(titleInput().value).toBe("Unsaved unit");
    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("blocks exhausted child versions", async () => {
    await render({
      child: {
        ...unit,
        version: GROWTH_VALIDATION_LIMITS.maximumVersion,
      },
    });

    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("blocks submission while refreshing", async () => {
    await render();
    await setTitle("Unsaved unit");
    await render({ disabled: true });

    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("blocks submission during another mutation", async () => {
    await render();
    await setTitle("Unsaved unit");

    await render({
      mutation: {
        ...mutation,
        busy: true,
      },
    });

    expect(container.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    expect(titleInput().value).toBe("Unsaved unit");
    expect(execute).not.toHaveBeenCalled();
  });

  it("blocks submission after uncertain outcomes", async () => {
    await render();
    await setTitle("Unsaved unit");

    await render({
      mutation: {
        ...mutation,
        uncertain: true,
      },
    });

    expect(button("Save changes")?.disabled).toBe(true);
  });

  it("protects unsaved drafts during cancellation", async () => {
    mocks.canLeave.mockResolvedValue(false);

    await render();
    await setTitle("Unsaved unit");
    await click("Cancel");

    expect(mocks.canLeave).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("allows confirmed cancellation", async () => {
    await render();
    await setTitle("Unsaved unit");
    await click("Cancel");

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("preserves drafts after mutation failure", async () => {
    execute.mockRejectedValue(
      new Error("Unable to update learning unit."),
    );

    await render();
    await setTitle("Unsaved unit");
    await click("Save changes");

    expect(titleInput().value).toBe("Unsaved unit");
    expect(onClose).not.toHaveBeenCalled();

    expect(container.textContent).toContain(
      "Unable to update learning unit.",
    );
  });

  it("preserves drafts after cancelled confirmation", async () => {
    mocks.confirm.mockResolvedValue(false);

    execute.mockImplementation(
      async (_request, _title, confirm) => {
        await confirm();
        return null;
      },
    );

    await render();
    await setTitle("Unsaved unit");
    await click("Save changes");

    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(titleInput().value).toBe("Unsaved unit");
  });

  it("closes the editor after successful submission", async () => {
    execute.mockResolvedValue({ success: true });

    await render();
    await setTitle("Updated unit");
    await click("Save changes");

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
