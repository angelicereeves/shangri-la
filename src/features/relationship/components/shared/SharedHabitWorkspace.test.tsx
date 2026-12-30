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
  ComponentProps,
} from "react";

import {
  sharedProjectionFixtures,
} from "../../testing/projectionFixtures";

import SharedHabitContent from "./SharedHabitContent";

vi.mock("./SharedHabitConfigurationEditor", () => ({
  default: ({
    eligible,
    disabled,
    onClose,
  }: {
    eligible: boolean;
    disabled: boolean;
    onClose: () => void;
  }) => (
    <div data-editor="configuration">
      <button
        disabled={!eligible || disabled}
      >
        Configuration save
      </button>
      <button onClick={onClose}>Close editor</button>
    </div>
  ),
}));

vi.mock("./SharedHabitProgressEditor", () => ({
  default: ({
    mode,
    eligible,
    disabled,
    record,
    onClose,
  }: {
    mode: string;
    eligible: boolean;
    disabled: boolean;
    record: { dateKey: string } | null;
    onClose: () => void;
  }) => (
    <div data-editor={mode}>
      <span data-record-date>
        {record?.dateKey ?? "Unavailable"}
      </span>
      <button disabled={!eligible || disabled}>
        Progress save
      </button>
      <button onClick={onClose}>Close editor</button>
    </div>
  ),
}));

type Props = ComponentProps<typeof SharedHabitContent>;

const permissions = {
  canCollaborate: true,
  capabilities: [
    "configuration.edit",
    "progress.edit",
    "history.edit",
  ],
};

const target: NonNullable<Props["target"]> = {
  grantId: "grant-a",
  expectedGrantRevision: 1,
  resource: {
    module: "habits",
    resourceType: "habit",
    resourceId: "habit-a",
    ownerUserId: "owner-a",
  },
};

function createContent() {
  const content = sharedProjectionFixtures.habits.habit();

  return {
    ...content,
    currentDay: {
      ...content.currentDay,
      effectiveTracking: content.habit.tracking,
    },
    recentHistory: content.recentHistory.map((record) => ({
      ...record,
      effectiveTracking: content.habit.tracking,
    })),
  };
}

describe("Shared Habit collaboration workspace", () => {
  let container: HTMLDivElement;
  let root: Root;

  function createProps(
    overrides: Partial<Props> = {},
  ): Props {
    return {
      content: createContent(),
      permissions,
      target,
      mutation: {
        busy: false,
        error: null,
        uncertain: false,
        uncertainRequest: null,
        execute: vi.fn(),
        isLocked: () => false,
        clearError: vi.fn(),
        acknowledgeUncertainOutcome: vi.fn(),
      } as NonNullable<Props["mutation"]>,
      ...overrides,
    };
  }

  async function render(overrides: Partial<Props> = {}) {
    await act(async () => {
      root.render(
        <SharedHabitContent {...createProps(overrides)} />,
      );
    });
  }

  function findButton(label: string) {
    return Array.from(
      container.querySelectorAll("button"),
    ).find(
      (button) => button.textContent?.trim() === label,
    );
  }

  async function click(label: string) {
    const button = findButton(label);

    if (!button) {
      throw new Error(`Button not found: ${label}`);
    }

    await act(async () => {
      button.click();
    });
  }

  function editor(mode: string) {
    return container.querySelector(
      `[data-editor="${mode}"]`,
    );
  }

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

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

  it("does not open an editor automatically", async () => {
    await render();

    expect(
      container.querySelector("[data-editor]"),
    ).toBeNull();
  });

  it("exposes configuration editing to collaborators", async () => {
    await render();

    expect(
      findButton("Edit configuration"),
    ).toBeDefined();
  });

  it("opens the configuration editor", async () => {
    await render();
    await click("Edit configuration");

    expect(editor("configuration")).not.toBeNull();
  });

  it("prevents opening another editor while editing", async () => {
    await render();
    await click("Edit configuration");

    expect(findButton("Edit configuration")).toBeUndefined();
    expect(findButton("Update progress")).toBeUndefined();
    expect(findButton("Correct")).toBeUndefined();
  });

  it("restores editing actions after closing an editor", async () => {
    await render();
    await click("Edit configuration");
    await click("Close editor");

    expect(editor("configuration")).toBeNull();
    expect(findButton("Edit configuration")).toBeDefined();
  });

  it("hides editing actions from read-only viewers", async () => {
    await render({
      permissions: {
        canCollaborate: false,
        capabilities: [],
      },
    });

    expect(findButton("Edit configuration")).toBeUndefined();
    expect(findButton("Update progress")).toBeUndefined();
    expect(findButton("Correct")).toBeUndefined();
  });

  it("does not expose configuration editing without its capability", async () => {
    await render({
      permissions: {
        canCollaborate: true,
        capabilities: ["progress.edit"],
      },
    });

    expect(findButton("Edit configuration")).toBeUndefined();
  });

  it("does not expose progress editing without its capability", async () => {
    await render({
      permissions: {
        canCollaborate: true,
        capabilities: ["configuration.edit"],
      },
    });

    expect(findButton("Update progress")).toBeUndefined();
    expect(findButton("Correct")).toBeUndefined();
  });

  it("hides editing actions when editing is disabled", async () => {
    await render({ editingDisabled: true });

    expect(findButton("Edit configuration")).toBeUndefined();
    expect(findButton("Update progress")).toBeUndefined();
    expect(findButton("Correct")).toBeUndefined();
  });

  it("preserves the open editor after permission revocation", async () => {
    await render();
    await click("Edit configuration");

    await render({
      permissions: {
        canCollaborate: false,
        capabilities: [],
      },
    });

    expect(editor("configuration")).not.toBeNull();
    expect(findButton("Configuration save")?.disabled).toBe(true);
  });

  it("preserves the open editor when editing becomes disabled", async () => {
    await render();
    await click("Edit configuration");

    await render({ editingDisabled: true });

    expect(editor("configuration")).not.toBeNull();
    expect(findButton("Configuration save")?.disabled).toBe(true);
  });

  it("does not expose editors without a mutation controller", async () => {
    await render({ mutation: undefined });

    expect(findButton("Edit configuration")).toBeUndefined();
    expect(findButton("Update progress")).toBeUndefined();
    expect(findButton("Correct")).toBeUndefined();
  });

  it("does not expose editors without a mutation target", async () => {
    await render({ target: undefined });

    expect(findButton("Edit configuration")).toBeUndefined();
    expect(findButton("Update progress")).toBeUndefined();
    expect(findButton("Correct")).toBeUndefined();
  });

  it("opens the daily progress editor for the current date", async () => {
    await render();
    await click("Update progress");

    expect(editor("daily")).not.toBeNull();

    expect(
      editor("daily")?.querySelector("[data-record-date]")
        ?.textContent?.trim(),
    ).toBe("2026-12-29");

    expect(findButton("Progress save")?.disabled).toBe(false);
    expect(findButton("Edit configuration")).toBeUndefined();
    expect(findButton("Correct")).toBeUndefined();
  });

  it("opens historical correction for the selected record", async () => {
    await render();

    const correction = container.querySelector<HTMLButtonElement>(
      '[aria-label="Correct progress for 2026-12-28"]',
    );

    expect(correction).not.toBeNull();

    await act(async () => {
      correction?.click();
    });

    expect(editor("history")).not.toBeNull();

    expect(
      editor("history")?.querySelector("[data-record-date]")
        ?.textContent?.trim(),
    ).toBe("2026-12-28");

    expect(findButton("Progress save")?.disabled).toBe(false);
    expect(findButton("Update progress")).toBeUndefined();
  });

  it("does not offer historical correction for today", async () => {
    await render();

    expect(
      container.querySelector(
        '[aria-label="Correct progress for 2026-12-29"]',
      ),
    ).toBeNull();
  });

  it("preserves daily progress editing after permission revocation", async () => {
    await render();
    await click("Update progress");

    await render({
      permissions: {
        canCollaborate: true,
        capabilities: ["configuration.edit"],
      },
    });

    expect(editor("daily")).not.toBeNull();
    expect(findButton("Progress save")?.disabled).toBe(true);
  });

  it("preserves historical editing after permission revocation", async () => {
    await render();
    await click("Correct");

    await render({
      permissions: {
        canCollaborate: true,
        capabilities: ["progress.edit"],
      },
    });

    expect(editor("history")).not.toBeNull();
    expect(findButton("Progress save")?.disabled).toBe(true);
  });

  it("blocks daily progress editing for protected records", async () => {
    const content = createContent();

    await render({
      content: {
        ...content,
        currentDay: {
          ...content.currentDay,
          recordEditable: false,
        },
        recentHistory: content.recentHistory.map((record) =>
          record.dateKey === content.currentDay.dateKey
            ? { ...record, recordEditable: false }
            : record,
        ),
      },
    });

    expect(findButton("Edit configuration")).toBeDefined();
    expect(findButton("Update progress")).toBeUndefined();
  });

  it("blocks historical correction for protected records", async () => {
    const content = createContent();

    await render({
      content: {
        ...content,
        recentHistory: content.recentHistory.map((record) =>
          record.dateKey === "2026-12-28"
            ? { ...record, recordEditable: false }
            : record,
        ),
      },
    });

    expect(findButton("Update progress")).toBeDefined();
    expect(findButton("Correct")).toBeUndefined();
  });

  it("fails closed when daily effective tracking is unavailable", async () => {
    const content = createContent();

    await render({
      content: {
        ...content,
        currentDay: {
          ...content.currentDay,
          effectiveTracking: null,
        },
        recentHistory: content.recentHistory.map((record) =>
          record.dateKey === content.currentDay.dateKey
            ? { ...record, effectiveTracking: null }
            : record,
        ),
      },
    });

    expect(findButton("Edit configuration")).toBeDefined();
    expect(findButton("Update progress")).toBeUndefined();
  });

  it("fails closed when historical effective tracking is unavailable", async () => {
    const content = createContent();

    await render({
      content: {
        ...content,
        recentHistory: content.recentHistory.map((record) =>
          record.dateKey === "2026-12-28"
            ? { ...record, effectiveTracking: null }
            : record,
        ),
      },
    });

    expect(findButton("Update progress")).toBeDefined();
    expect(findButton("Correct")).toBeUndefined();
  });

  it("preserves an open historical editor when its record disappears", async () => {
    await render();
    await click("Correct");

    const content = createContent();

    await render({
      content: {
        ...content,
        statistics: {
          ...content.statistics,
          totalRecords: content.statistics.totalRecords - 1,
        },
        recentHistory: content.recentHistory.filter(
          (record) => record.dateKey !== "2026-12-28",
        ),
      },
    });

    expect(editor("history")).not.toBeNull();
    expect(findButton("Progress save")?.disabled).toBe(true);

    expect(
      editor("history")?.querySelector("[data-record-date]")
        ?.textContent?.trim(),
    ).toBe("Unavailable");
  });

});
