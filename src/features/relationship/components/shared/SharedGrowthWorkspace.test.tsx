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



import type {
  SharedGrowthLearningUnit,
} from "@/lib/validation/relationship/projections/growth";

import {
  createGrowthLearningFixture,
} from "../../testing/projectionFixtures";

import SharedGrowthWorkspace from "./SharedGrowthWorkspace";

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

type Props = ComponentProps<typeof SharedGrowthWorkspace>;

const permissions = {
  canCollaborate: true,
  capabilities: [
    "configuration.edit",
    "progress.edit",
    "children.manage",
    "children.progress",
  ],
};

const target: NonNullable<Props["target"]> = {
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


describe("Shared Growth workspace coordination", () => {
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
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  function content() {
    const fixture = createContent();

    return {
      ...fixture,
      progress: {
        ...fixture.progress,
        progressMode: "manual" as const,
      },
    };
  }

  async function render(overrides: Partial<Props> = {}) {
    await act(async () => {
      root.render(
        <SharedGrowthWorkspace
          resourceType="learning-item"
          content={content()}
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
    ).find(element =>
      element.textContent?.trim() === label ||
      element.getAttribute("aria-label") === label
    );
  }

  async function click(label: string) {
    const element = button(label);

    if (!element) {
      throw new Error("Missing button: " + label);
    }

    await act(async () => element.click());
  }

  it("exposes granted collaboration operations", async () => {
    await render();

    expect(button("Edit learning item details")).toBeDefined();
    expect(button("Update learning progress")).toBeDefined();
    expect(button("Add learning unit")).toBeDefined();
    expect(button("Edit First unit")).toBeDefined();
    expect(button("Update status for First unit")).toBeDefined();
  });

  it("hides mutation controls for read-only access", async () => {
    await render({
      permissions: {
        canCollaborate: false,
        capabilities: [],
      },
    });

    expect(button("Edit learning item details")).toBeUndefined();
    expect(button("Update learning progress")).toBeUndefined();
    expect(button("Add learning unit")).toBeUndefined();
    expect(button("Edit First unit")).toBeUndefined();
    expect(container.textContent).toContain("First unit");
  });

  it("allows only one active editor", async () => {
    await render();
    await click("Edit First unit");

    expect(container.querySelectorAll("form")).toHaveLength(1);

    expect(button("Edit learning item details")?.disabled)
      .toBe(true);

    expect(button("Update learning progress")?.disabled)
      .toBe(true);

    expect(button("Add learning unit")?.disabled)
      .toBe(true);

    expect(button("Update status for First unit")?.disabled)
      .toBe(true);
  });

  it("unlocks other editors after cancellation", async () => {
    await render();
    await click("Edit First unit");
    await click("Cancel");

    expect(container.querySelectorAll("form")).toHaveLength(0);

    expect(button("Add learning unit")?.disabled)
      .toBe(false);

    expect(button("Update learning progress")?.disabled)
      .toBe(false);
  });

  it("preserves the editor when its child disappears", async () => {
    await render();
    await click("Edit First unit");

    const original = content();

    await render({
      content: {
        ...original,
        units: {
          ...original.units,
          items: [],
        },
      },
    });

    expect(container.querySelectorAll("form")).toHaveLength(1);

    expect(
      container.querySelector<HTMLInputElement>('input[type="text"]')
        ?.value,
    ).toBe("First unit");

    expect(
      container.querySelector<HTMLButtonElement>('button[type="submit"]')
        ?.disabled,
    ).toBe(true);

    expect(execute).not.toHaveBeenCalled();
  });

  it("preserves an open editor after permission revocation", async () => {
    await render();
    await click("Edit First unit");

    await render({
      permissions: {
        canCollaborate: false,
        capabilities: [],
      },
    });

    expect(container.querySelectorAll("form")).toHaveLength(1);

    expect(
      container.querySelector<HTMLButtonElement>('button[type="submit"]')
        ?.disabled,
    ).toBe(true);
  });

  it("blocks creation when the child collection is truncated", async () => {
    const original = content();

    await render({
      content: {
        ...original,
        units: {
          ...original.units,
          hasMore: true,
        },
      },
    });

    expect(button("Add learning unit")?.disabled).toBe(true);
  });
});
