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
  SharedDailyScheduleRecordContent,
} from "@/lib/validation/relationship/projections/schedule";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import type {
  CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import SharedScheduleContent from "./SharedScheduleContent";

vi.mock("./SharedScheduleProgressEditor", () => ({
  default: ({ onClose }: { onClose: () => void }) => (
    <button onClick={onClose}>Close progress editor</button>
  ),
}));

vi.mock("./SharedScheduleTimingEditor", () => ({
  default: ({ onClose }: { onClose: () => void }) => (
    <button onClick={onClose}>Close timing editor</button>
  ),
}));

const target: CollaborativeMutationTarget = {
  grantId: "grant-a",
  expectedGrantRevision: 1,
  resource: {
    module: "schedule",
    resourceType: "daily-record",
    resourceId: "record-a",
    ownerUserId: "owner-a",
  },
};

const mutation: CollaborativeMutationController = {
  execute: vi.fn().mockResolvedValue(null),
  uncertainRequest: null,
  busy: false,
  error: null,
  uncertain: false,
  isLocked: () => false,
  clearError: vi.fn(),
  acknowledgeUncertainOutcome: vi.fn(),
};

function createRecord(): SharedDailyScheduleRecordContent {
  return {
    dateKey: "2026-12-30",
    dayOfWeek: "wednesday",
    timezone: "UTC",
    source: "custom",
    templateName: null,
    finalizedAt: null,
    activities: ["a", "b"].map((id) => ({
      occurrenceId: `occurrence-${id}`,
      activity: {
        id: `activity-${id}`,
        title: `Activity ${id}`,
        description: null,
        category: "routine",
        color: "emerald",
        icon: "calendar",
        priority: "medium",
        optional: false,
        sortOrder: id === "a" ? 0 : 1,
        timing: {
          mode: "fixed",
          startTime: "09:00",
          endTime: "10:00",
          durationMinutes: 60,
          endsNextDay: false,
        },
      },
      progress: {
        status: "pending",
        startedAt: null,
        completedAt: null,
        actualDurationMinutes: null,
        completionPercentage: null,
      },
      collaboration: {
        progressEditable: true,
        timingEditable: true,
      },
    })),
  };
}

describe("Shared Schedule editor selection", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers();
    vi.setSystemTime(
      new Date("2026-12-30T12:00:00Z"),
    );

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  async function render({
    record = createRecord(),
    capabilities = ["progress.edit", "timing.edit"],
    canCollaborate = true,
    editingDisabled = false,
    resourceUnavailable = false,
  }: {
    record?: SharedDailyScheduleRecordContent;
    capabilities?: string[];
    canCollaborate?: boolean;
    editingDisabled?: boolean;
    resourceUnavailable?: boolean;
  } = {}) {
    await act(async () => {
      root.render(
        <SharedScheduleContent
          resourceType="daily-record"
          content={record}
          permissions={{
            canCollaborate,
            capabilities,
          }}
          target={target}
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

  it("shows both permitted editing operations", async () => {
    await render();

    expect(buttons("Edit progress")).toHaveLength(2);
    expect(buttons("Edit timing")).toHaveLength(2);
  });

  it("supports progress-only permission", async () => {
    await render({
      capabilities: ["progress.edit"],
    });

    expect(buttons("Edit progress")).toHaveLength(2);
    expect(buttons("Edit timing")).toHaveLength(0);
  });

  it("supports timing-only permission", async () => {
    await render({
      capabilities: ["timing.edit"],
    });

    expect(buttons("Edit progress")).toHaveLength(0);
    expect(buttons("Edit timing")).toHaveLength(2);
  });

  it("does not expose editors to view-only users", async () => {
    await render({ canCollaborate: false });

    expect(buttons("Edit progress")).toHaveLength(0);
    expect(buttons("Edit timing")).toHaveLength(0);
  });

  it("does not expose editors without capabilities", async () => {
    await render({ capabilities: [] });

    expect(buttons("Edit progress")).toHaveLength(0);
    expect(buttons("Edit timing")).toHaveLength(0);
  });

  it("blocks timing changes to historical schedules", async () => {
    await render({
      record: {
        ...createRecord(),
        dateKey: "2026-12-29",
        dayOfWeek: "tuesday",
      },
    });

    expect(buttons("Edit timing")).toHaveLength(0);
    expect(buttons("Edit progress")).toHaveLength(2);
  });

  it("blocks timing changes to future schedules", async () => {
    await render({
      record: {
        ...createRecord(),
        dateKey: "2026-12-31",
        dayOfWeek: "thursday",
      },
    });

    expect(buttons("Edit timing")).toHaveLength(0);
  });

  it("blocks editing finalized schedules", async () => {
    const record = createRecord();

    record.finalizedAt = "2026-12-30T11:00:00Z";

    for (const item of record.activities) {
      item.collaboration = {
        progressEditable: false,
        timingEditable: false,
      };
    }

    await render({ record });

    expect(buttons("Edit progress")).toHaveLength(0);
    expect(buttons("Edit timing")).toHaveLength(0);
  });

  it("respects occurrence-specific timing restrictions", async () => {
    const record = createRecord();

    record.activities[0].collaboration.timingEditable = false;

    await render({ record });

    expect(buttons("Edit progress")).toHaveLength(2);
    expect(buttons("Edit timing")).toHaveLength(1);
  });

  it("respects protected occurrence restrictions", async () => {
    const record = createRecord();

    record.activities[0].collaboration = {
      progressEditable: false,
      timingEditable: false,
    };

    await render({ record });

    expect(buttons("Edit progress")).toHaveLength(1);
    expect(buttons("Edit timing")).toHaveLength(1);
  });

  it("allows only one timing editor at a time", async () => {
    await render();
    await click("Edit timing");

    expect(
      buttons("Close timing editor"),
    ).toHaveLength(1);

    expect(
      buttons("Close progress editor"),
    ).toHaveLength(0);

    for (const button of [
      ...buttons("Edit timing"),
      ...buttons("Edit progress"),
    ]) {
      expect(button.disabled).toBe(true);
    }
  });

  it("allows only one progress editor at a time", async () => {
    await render();
    await click("Edit progress");

    expect(
      buttons("Close progress editor"),
    ).toHaveLength(1);

    expect(
      buttons("Close timing editor"),
    ).toHaveLength(0);

    for (const button of [
      ...buttons("Edit timing"),
      ...buttons("Edit progress"),
    ]) {
      expect(button.disabled).toBe(true);
    }
  });

  it("restores editing controls after closing an editor", async () => {
    await render();
    await click("Edit timing");
    await click("Close timing editor");

    expect(buttons("Edit timing")).toHaveLength(2);
    expect(buttons("Edit progress")).toHaveLength(2);

    for (const button of buttons("Edit timing")) {
      expect(button.disabled).toBe(false);
    }
  });

  it("disables opening editors during resource refresh", async () => {
    await render({
      editingDisabled: true,
      resourceUnavailable: true,
    });

    for (const button of [
      ...buttons("Edit timing"),
      ...buttons("Edit progress"),
    ]) {
      expect(button.disabled).toBe(true);
    }
  });

  it("closes a timing editor when permission is revoked", async () => {
    await render();
    await click("Edit timing");

    await render({
      capabilities: ["progress.edit"],
    });

    expect(
      buttons("Close timing editor"),
    ).toHaveLength(0);

    expect(buttons("Edit timing")).toHaveLength(0);
  });

  it("closes a timing editor when occurrence eligibility is revoked", async () => {
    await render();
    await click("Edit timing");

    const record = createRecord();

    record.activities[0].collaboration.timingEditable = false;

    await render({ record });

    expect(
      buttons("Close timing editor"),
    ).toHaveLength(0);
  });

  it("does not reopen an editor when permission is restored", async () => {
    await render();
    await click("Edit timing");

    await render({
      capabilities: ["progress.edit"],
    });

    await render();

    expect(
      buttons("Close timing editor"),
    ).toHaveLength(0);

    expect(buttons("Edit timing")).toHaveLength(2);
  });

  it("uses the schedule owner's timezone", async () => {
    vi.setSystemTime(
      new Date("2026-12-31T02:00:00Z"),
    );

    await render({
      record: {
        ...createRecord(),
        timezone: "America/New_York",
      },
    });

    expect(buttons("Edit timing")).toHaveLength(2);
  });

  it("updates eligibility when the owner's calendar day changes", async () => {
    vi.setSystemTime(
      new Date("2026-12-30T23:59:50Z"),
    );

    await render();
    await click("Edit timing");

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });

    expect(buttons("Edit timing")).toHaveLength(0);

    expect(
      buttons("Close timing editor"),
    ).toHaveLength(0);

    expect(buttons("Edit progress")).toHaveLength(2);
  });
});
