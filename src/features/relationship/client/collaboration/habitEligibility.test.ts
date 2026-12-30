import { describe, expect, it } from "vitest";

import type {
  SharedHabitContent,
} from "@/lib/validation/relationship/projections/habits";

import {
  getHabitCollaborationEligibility,
  getHabitHistoryEligibility,
  type HabitCollaborationPermissions,
} from "./habitEligibility";

const permissions: HabitCollaborationPermissions = {
  canCollaborate: true,
  capabilities: [
    "configuration.edit",
    "progress.edit",
    "history.edit",
  ],
};

const today = "2026-12-30";
const yesterday = "2026-12-29";

function createContent(): SharedHabitContent {
  return {
    habit: {
      status: "active",
    },
    concurrency: {
      version: 1,
    },
    currentDay: {
      dateKey: today,
      eligible: true,
      recordEditable: true,
      effectiveTracking: {
        type: "boolean",
      },
      expectedRecord: null,
    },
    statistics: {
      historyStart: "2026-12-01",
      historyEnd: today,
    },
    recentHistory: [
      {
        dateKey: yesterday,
        value: 1,
        recordEditable: true,
        effectiveTracking: {
          type: "boolean",
        },
        expectedRecord: {
          version: 1,
          createdAt: "2026-12-29T12:00:00.000Z",
        },
      },
    ],
  } as SharedHabitContent;
}

describe("Habit collaboration eligibility", () => {
  it("allows all supported actions with valid permissions", () => {
    const content = createContent();

    expect(
      getHabitCollaborationEligibility(
        permissions,
        content,
      ),
    ).toEqual({
      canEditConfiguration: true,
      canEditProgress: true,
      canCorrectHistory: true,
    });

    expect(
      getHabitHistoryEligibility(
        permissions,
        content,
        yesterday,
      ),
    ).toBe(true);
  });

  it("denies every action without collaboration access", () => {
    const content = createContent();

    const denied = {
      ...permissions,
      canCollaborate: false,
    };

    expect(
      getHabitCollaborationEligibility(
        denied,
        content,
      ),
    ).toEqual({
      canEditConfiguration: false,
      canEditProgress: false,
      canCorrectHistory: false,
    });

    expect(
      getHabitHistoryEligibility(
        denied,
        content,
        yesterday,
      ),
    ).toBe(false);
  });

  it.each([
    ["configuration.edit", true, false, false],
    ["progress.edit", false, true, false],
    ["history.edit", false, false, true],
  ] as const)(
    "isolates capability %s",
    (capability, configuration, progress, history) => {
      expect(
        getHabitCollaborationEligibility(
          {
            canCollaborate: true,
            capabilities: [capability],
          },
          createContent(),
        ),
      ).toEqual({
        canEditConfiguration: configuration,
        canEditProgress: progress,
        canCorrectHistory: history,
      });
    },
  );

  it("denies all actions on archived habits", () => {
    const content = createContent();

    content.habit.status = "archived";

    expect(
      getHabitCollaborationEligibility(
        permissions,
        content,
      ),
    ).toEqual({
      canEditConfiguration: false,
      canEditProgress: false,
      canCorrectHistory: false,
    });
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER,
  ])("rejects invalid configuration version %s", (version) => {
    const content = createContent();

    content.concurrency.version = version;

    expect(
      getHabitCollaborationEligibility(
        permissions,
        content,
      ).canEditConfiguration,
    ).toBe(false);
  });

  it("denies progress on an ineligible day", () => {
    const content = createContent();

    content.currentDay.eligible = false;

    expect(
      getHabitCollaborationEligibility(
        permissions,
        content,
      ).canEditProgress,
    ).toBe(false);
  });

  it("denies progress for a protected record", () => {
    const content = createContent();

    content.currentDay.recordEditable = false;

    expect(
      getHabitCollaborationEligibility(
        permissions,
        content,
      ).canEditProgress,
    ).toBe(false);
  });

  it.each([null, undefined])(
    "denies progress without effective tracking: %s",
    (tracking) => {
      const content = createContent();

      content.currentDay.effectiveTracking = tracking;

      expect(
        getHabitCollaborationEligibility(
          permissions,
          content,
        ).canEditProgress,
      ).toBe(false);
    },
  );

  it("denies progress when the record version is exhausted", () => {
    const content = createContent();

    content.currentDay.expectedRecord = {
      version: Number.MAX_SAFE_INTEGER,
      createdAt: "2026-12-30T12:00:00.000Z",
    };

    expect(
      getHabitCollaborationEligibility(
        permissions,
        content,
      ).canEditProgress,
    ).toBe(false);
  });

  it.each([
    today,
    "2026-12-31",
    "2026-11-30",
    "2026-12-15",
  ])("rejects historical correction for %s", (dateKey) => {
    expect(
      getHabitHistoryEligibility(
        permissions,
        createContent(),
        dateKey,
      ),
    ).toBe(false);
  });

  it("denies correction of a protected historical record", () => {
    const content = createContent();

    content.recentHistory[0].recordEditable = false;

    expect(
      getHabitHistoryEligibility(
        permissions,
        content,
        yesterday,
      ),
    ).toBe(false);
  });

  it.each([null, undefined])(
    "denies historical correction without effective tracking: %s",
    (tracking) => {
      const content = createContent();

      content.recentHistory[0].effectiveTracking = tracking;

      expect(
        getHabitHistoryEligibility(
          permissions,
          content,
          yesterday,
        ),
      ).toBe(false);
    },
  );

  it("denies historical correction with an exhausted version", () => {
    const content = createContent();

    content.recentHistory[0].expectedRecord.version =
      Number.MAX_SAFE_INTEGER;

    expect(
      getHabitHistoryEligibility(
        permissions,
        content,
        yesterday,
      ),
    ).toBe(false);
  });

  it("denies an existing record outside the shared window", () => {
    const content = createContent();

    content.recentHistory[0].dateKey = "2026-11-30";

    expect(
      getHabitHistoryEligibility(
        permissions,
        content,
        "2026-11-30",
      ),
    ).toBe(false);
  });
});
