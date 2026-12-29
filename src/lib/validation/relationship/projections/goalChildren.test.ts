import { describe, expect, it } from "vitest";

import {
  sharedGoalMilestoneSchema,
  sharedGoalActionSchema,
  sharedGoalMilestonesSchema,
  sharedGoalActionsSchema,
  sharedGoalProgressRecordSchema,
  sharedGoalProgressHistorySchema,
} from "./goalChildren";

import {
  sharedGoalProgressSchema,
} from "./goalProgress";

const timestamp = "2026-12-04T08:00:00.000Z";

const milestone = {
  id: "milestone-001",
  title: "First milestone",
  status: "not_started",
  order: 0,
  priority: null,
  weight: null,
  plannedStartDate: null,
  targetDate: null,
  completedAt: null,
  version: 1,
};

const action = {
  id: "action-001",
  milestoneId: null,
  title: "First action",
  status: "pending",
  order: 0,
  priority: null,
  isRequired: true,
  targetDate: null,
  estimatedDurationMinutes: null,
  completedAt: null,
  version: 1,
};

const record = {
  id: "record-001",
  sequence: 1,
  version: 1,
  currentRevision: 1,
  measurementRevision: 1,
  effectiveDateKey: "2026-12-04",
  recordedAt: timestamp,
  status: "effective",
  operation: {
    type: "set_value",
    value: 100,
  },
  formattedValue: null,
};

describe("shared Goal progress", () => {
  it("preserves ready measurement state", () => {
    const progress = {
      status: "ready",
      available: true,
      state: {
        type: "completion",
        isComplete: false,
      },
      calculatedAt: timestamp,
    };

    expect(
      sharedGoalProgressSchema.parse(progress),
    ).toEqual(progress);
  });

  it.each([
    "pending",
    "recalculating",
    "interrupted",
    "integrity_error",
  ])("accepts unavailable %s progress", (status) => {
    expect(
      sharedGoalProgressSchema.safeParse({
        status,
        available: false,
        state: null,
        calculatedAt: null,
      }).success,
    ).toBe(true);
  });

  it("rejects inconsistent availability", () => {
    expect(
      sharedGoalProgressSchema.safeParse({
        status: "pending",
        available: true,
        state: null,
        calculatedAt: null,
      }).success,
    ).toBe(false);
  });

  it("rejects private calculation metadata", () => {
    expect(
      sharedGoalProgressSchema.safeParse({
        status: "integrity_error",
        available: false,
        state: null,
        calculatedAt: null,
        errorCode: "private-error",
      }).success,
    ).toBe(false);
  });
});

describe("shared Goal children", () => {
  it("accepts empty child collections", () => {
    for (const schema of [
      sharedGoalMilestonesSchema,
      sharedGoalActionsSchema,
    ]) {
      expect(
        schema.safeParse({
          items: [],
          hasMore: false,
        }).success,
      ).toBe(true);
    }
  });

  it("rejects incomplete truncated collections", () => {
    for (const schema of [
      sharedGoalMilestonesSchema,
      sharedGoalActionsSchema,
    ]) {
      expect(
        schema.safeParse({
          items: [],
          hasMore: true,
        }).success,
      ).toBe(false);
    }
  });

  it("rejects private milestone fields", () => {
    expect(
      sharedGoalMilestoneSchema.safeParse({
        ...milestone,
        ownerUserId: "private-owner",
      }).success,
    ).toBe(false);
  });

  it("rejects private action fields", () => {
    expect(
      sharedGoalActionSchema.safeParse({
        ...action,
        notes: "private notes",
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate milestone identifiers", () => {
    expect(
      sharedGoalMilestonesSchema.safeParse({
        items: [milestone, milestone],
        hasMore: false,
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate action identifiers", () => {
    expect(
      sharedGoalActionsSchema.safeParse({
        items: [action, action],
        hasMore: false,
      }).success,
    ).toBe(false);
  });
});

describe("shared Goal progress history", () => {
  it("accepts empty history", () => {
    expect(
      sharedGoalProgressHistorySchema.safeParse({
        items: [],
        hasMore: false,
        limit: 50,
      }).success,
    ).toBe(true);
  });

  it("rejects incorrect history limits", () => {
    expect(
      sharedGoalProgressHistorySchema.safeParse({
        items: [],
        hasMore: false,
        limit: 100,
      }).success,
    ).toBe(false);
  });

  it("rejects incomplete truncated history", () => {
    expect(
      sharedGoalProgressHistorySchema.safeParse({
        items: [],
        hasMore: true,
        limit: 50,
      }).success,
    ).toBe(false);
  });

  it("rejects private progress record fields", () => {
    expect(
      sharedGoalProgressRecordSchema.safeParse({
        ...record,
        notes: "private history",
      }).success,
    ).toBe(false);
  });

  it("rejects private operation fields", () => {
    expect(
      sharedGoalProgressRecordSchema.safeParse({
        ...record,
        operation: {
          ...record.operation,
          notes: "private operation",
        },
      }).success,
    ).toBe(false);
  });
});

describe("shared Goal child positive controls", () => {
  it("accepts and preserves a valid milestone", () => {
    expect(
      sharedGoalMilestoneSchema.parse(milestone),
    ).toEqual(milestone);
  });

  it("accepts and preserves a valid action", () => {
    expect(
      sharedGoalActionSchema.parse(action),
    ).toEqual(action);
  });

  it("accepts and preserves a valid historical record", () => {
    expect(
      sharedGoalProgressRecordSchema.parse(record),
    ).toEqual(record);
  });

  it("accepts populated milestone collections", () => {
    const page = {
      items: [
        milestone,
        {
          ...milestone,
          id: "milestone-002",
          order: 1,
        },
      ],
      hasMore: false,
    };

    expect(
      sharedGoalMilestonesSchema.parse(page),
    ).toEqual(page);
  });

  it("rejects descending milestone order", () => {
    expect(
      sharedGoalMilestonesSchema.safeParse({
        items: [
          { ...milestone, order: 2 },
          {
            ...milestone,
            id: "milestone-002",
            order: 1,
          },
        ],
        hasMore: false,
      }).success,
    ).toBe(false);
  });

  it("accepts descending historical sequences", () => {
    const page = {
      items: [
        {
          ...record,
          id: "record-002",
          sequence: 2,
        },
        record,
      ],
      hasMore: false,
      limit: 50,
    };

    expect(
      sharedGoalProgressHistorySchema.parse(page),
    ).toEqual(page);
  });

  it("rejects ascending historical sequences", () => {
    expect(
      sharedGoalProgressHistorySchema.safeParse({
        items: [
          record,
          {
            ...record,
            id: "record-002",
            sequence: 2,
          },
        ],
        hasMore: false,
        limit: 50,
      }).success,
    ).toBe(false);
  });
});

describe("shared Goal historical record lifecycle", () => {
  it.each(["effective", "voided"])(
    "preserves %s historical records",
    (status) => {
      const value = { ...record, status };

      expect(
        sharedGoalProgressRecordSchema.parse(value),
      ).toEqual(value);
    },
  );

  it("rejects unsupported historical record statuses", () => {
    expect(
      sharedGoalProgressRecordSchema.safeParse({
        ...record,
        status: "active",
      }).success,
    ).toBe(false);
  });

  it("preserves mixed effective and voided history", () => {
    const page = {
      items: [
        {
          ...record,
          id: "record-002",
          sequence: 2,
          status: "voided",
        },
        record,
      ],
      hasMore: false,
      limit: 50,
    };

    expect(
      sharedGoalProgressHistorySchema.parse(page),
    ).toEqual(page);
  });
});
