import type {
  SharedScheduleAssignmentContent,
  SharedDailyScheduleRecordContent,
} from "@/lib/validation/relationship/projections/schedule";

import {
  describe,
  expect,
  it,
} from "vitest";

import {
  getScheduleTemplateEligibility,
  getScheduleAssignmentEligibility,
  getDailyScheduleEligibility,
  hasScheduleCapability,
} from "./scheduleEligibility";

const capabilities = [
  "template.edit",
  "activities.add",
  "activities.edit",
  "activities.remove",
  "activities.reorder",
  "assignment.edit",
  "recurrence.edit",
  "timing.edit",
  "progress.edit",
] as const;

describe("hasScheduleCapability", () => {
  it.each(capabilities)(
    "allows explicitly granted capability %s",
    (capability) => {
      expect(
        hasScheduleCapability(
          {
            canCollaborate: true,
            capabilities: [capability],
          },
          capability,
        ),
      ).toBe(true);
    },
  );

  it.each(capabilities)(
    "rejects capability %s without collaborative access",
    (capability) => {
      expect(
        hasScheduleCapability(
          {
            canCollaborate: false,
            capabilities: [capability],
          },
          capability,
        ),
      ).toBe(false);
    },
  );

  it.each(capabilities)(
    "rejects ungranted capability %s",
    (capability) => {
      expect(
        hasScheduleCapability(
          {
            canCollaborate: true,
            capabilities: [],
          },
          capability,
        ),
      ).toBe(false);
    },
  );

  it("does not infer permissions from similar capabilities", () => {
    expect(
      hasScheduleCapability(
        {
          canCollaborate: true,
          capabilities: ["activities.edit"],
        },
        "activities.remove",
      ),
    ).toBe(false);
  });
});

describe("getScheduleTemplateEligibility", () => {
  const operations = [
    ["template.edit", "canEditTemplate"],
    ["activities.add", "canAddActivity"],
    ["activities.edit", "canEditActivity"],
    ["activities.remove", "canRemoveActivity"],
    ["activities.reorder", "canReorderActivities"],
  ] as const;

  it.each(operations)(
    "isolates %s from other template operations",
    (capability, expectedField) => {
      const result = getScheduleTemplateEligibility({
        canCollaborate: true,
        capabilities: [capability],
      });

      for (const [field, allowed] of Object.entries(result)) {
        expect(allowed).toBe(field === expectedField);
      }
    },
  );

  it("allows all explicitly granted template operations", () => {
    const result = getScheduleTemplateEligibility({
      canCollaborate: true,
      capabilities,
    });

    expect(Object.values(result).every(Boolean)).toBe(true);
  });

  it("disables all operations for view-only access", () => {
    const result = getScheduleTemplateEligibility({
      canCollaborate: false,
      capabilities,
    });

    expect(Object.values(result).every(
      (allowed) => !allowed,
    )).toBe(true);
  });
});

describe("getScheduleAssignmentEligibility", () => {
  const assignment: SharedScheduleAssignmentContent = {
    label: "Morning routine",
    enabled: true,
    priority: 10,
    recurrence: {
      type: "daily",
      startDate: "2026-12-01",
      endDate: null,
      daysOfWeek: [],
    },
    stateFingerprint: "test-fingerprint",
  };

  const permissions = {
    canCollaborate: true,
    capabilities: [
      "assignment.edit",
      "recurrence.edit",
    ],
  };

  it("allows both granted operations for enabled assignments", () => {
    expect(
      getScheduleAssignmentEligibility(
        permissions,
        assignment,
      ),
    ).toEqual({
      canEditAssignment: true,
      canEditRecurrence: true,
    });
  });

  it("rejects editing disabled assignments", () => {
    expect(
      getScheduleAssignmentEligibility(
        permissions,
        {
          ...assignment,
          enabled: false,
        },
      ),
    ).toEqual({
      canEditAssignment: false,
      canEditRecurrence: false,
    });
  });

  it("isolates assignment metadata permissions", () => {
    expect(
      getScheduleAssignmentEligibility(
        {
          canCollaborate: true,
          capabilities: ["assignment.edit"],
        },
        assignment,
      ),
    ).toEqual({
      canEditAssignment: true,
      canEditRecurrence: false,
    });
  });

  it("isolates recurrence permissions", () => {
    expect(
      getScheduleAssignmentEligibility(
        {
          canCollaborate: true,
          capabilities: ["recurrence.edit"],
        },
        assignment,
      ),
    ).toEqual({
      canEditAssignment: false,
      canEditRecurrence: true,
    });
  });

  it("rejects view-only assignment editing", () => {
    expect(
      getScheduleAssignmentEligibility(
        {
          ...permissions,
          canCollaborate: false,
        },
        assignment,
      ),
    ).toEqual({
      canEditAssignment: false,
      canEditRecurrence: false,
    });
  });
});

describe("getDailyScheduleEligibility", () => {
  const now = new Date("2026-12-30T12:00:00Z");

  const record = {
    dateKey: "2026-12-30",
    timezone: "Europe/Tirane",
    finalizedAt: null,
  } as SharedDailyScheduleRecordContent;

  const permissions = {
    canCollaborate: true,
    capabilities: [
      "timing.edit",
      "progress.edit",
    ],
  };

  it.each([
    ["2026-12-29", "past", false, true],
    ["2026-12-30", "today", true, true],
    ["2026-12-31", "future", false, true],
  ] as const)(
    "evaluates eligibility for %s",
    (dateKey, position, timing, progress) => {
      expect(
        getDailyScheduleEligibility(
          permissions,
          {
            ...record,
            dateKey,
          },
          now,
        ),
      ).toEqual({
        position,
        finalized: false,
        canEditTiming: timing,
        canEditProgress: progress,
      });
    },
  );

  it.each([
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
  ] as const)(
    "protects finalized records for %s",
    (dateKey) => {
      const result = getDailyScheduleEligibility(
        permissions,
        {
          ...record,
          dateKey,
          finalizedAt: now.toISOString(),
        },
        now,
      );

      expect(result.finalized).toBe(true);
      expect(result.canEditTiming).toBe(false);
      expect(result.canEditProgress).toBe(false);
    },
  );

  it("isolates timing permissions", () => {
    const result = getDailyScheduleEligibility(
      {
        canCollaborate: true,
        capabilities: ["timing.edit"],
      },
      record,
      now,
    );

    expect(result.canEditTiming).toBe(true);
    expect(result.canEditProgress).toBe(false);
  });

  it("isolates progress permissions", () => {
    const result = getDailyScheduleEligibility(
      {
        canCollaborate: true,
        capabilities: ["progress.edit"],
      },
      record,
      now,
    );

    expect(result.canEditTiming).toBe(false);
    expect(result.canEditProgress).toBe(true);
  });

  it("rejects view-only daily record editing", () => {
    const result = getDailyScheduleEligibility(
      {
        ...permissions,
        canCollaborate: false,
      },
      record,
      now,
    );

    expect(result.canEditTiming).toBe(false);
    expect(result.canEditProgress).toBe(false);
  });

  it("uses the record timezone across midnight", () => {
    const boundary = new Date(
      "2026-12-30T23:30:00Z",
    );

    const result = getDailyScheduleEligibility(
      permissions,
      record,
      boundary,
    );

    expect(result.position).toBe("past");
    expect(result.canEditTiming).toBe(false);
    expect(result.canEditProgress).toBe(true);
  });

  it("handles the same instant in another timezone", () => {
    const boundary = new Date(
      "2026-12-30T23:30:00Z",
    );

    const result = getDailyScheduleEligibility(
      permissions,
      {
        ...record,
        timezone: "America/Los_Angeles",
      },
      boundary,
    );

    expect(result.position).toBe("today");
    expect(result.canEditTiming).toBe(true);
    expect(result.canEditProgress).toBe(true);
  });
});
