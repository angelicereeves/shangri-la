import { describe, expect, it } from "vitest";

import {
  parseHabitProgressValue,
  createHabitConfigurationDraft,
} from "./habitForms";

describe("Habit collaboration forms", () => {
  const booleanTracking = {
    type: "boolean",
  } as const;

  describe("boolean progress validation", () => {
    it.each([
      ["0", 0],
      ["1", 1],
    ])("accepts %s", (raw, expected) => {
      expect(
        parseHabitProgressValue(raw, booleanTracking),
      ).toBe(expected);
    });

    it.each([
      "",
      " ",
      "-1",
      "2",
      "0.5",
      "NaN",
      "Infinity",
      "abc",
    ])("rejects invalid progress: %s", (raw) => {
      expect(() =>
        parseHabitProgressValue(raw, booleanTracking),
      ).toThrow();
    });
  });

  describe("configuration mutation", () => {
    it("creates a presentation-only mutation", () => {
      expect(
        createHabitConfigurationDraft({
          expectedVersion: 1,
          updates: {
            name: "Read every day",
          },
        }),
      ).toMatchObject({
        operation: "configuration.update",
        payload: {
          expectedVersion: 1,
          updates: {
            name: "Read every day",
          },
        },
      });
    });

    it("rejects an empty update", () => {
      expect(() =>
        createHabitConfigurationDraft({
          expectedVersion: 1,
          updates: {},
        }),
      ).toThrow();
    });

    it.each([
      { status: "archived" },
      { timezone: "UTC" },
      { tracking: { type: "boolean" } },
      { startDate: "2026-12-01" },
      { endDate: null },
      { recurrence: { type: "daily" } },
      { ownerId: "another-user" },
    ])("rejects protected fields: %j", (updates) => {
      expect(() =>
        createHabitConfigurationDraft({
          expectedVersion: 1,
          updates: {
            name: "Updated habit",
            ...updates,
          },
        }),
      ).toThrow();
    });
  });
});

import {
  createHabitProgressDraft,
  createHabitCorrectionDraft,
} from "./habitForms";

describe("Habit collaboration progress mutations", () => {
  const tracking = {
    type: "boolean",
  } as const;

  const expectedRecord = {
    version: 3,
    createdAt: "2026-12-29T12:00:00.000Z",
  };

  it("creates an unrecorded daily check-in", () => {
    const payload = {
      dateKey: "2026-12-30",
      value: 1,
      expectedRecord: null,
    };

    expect(
      createHabitProgressDraft(payload, tracking),
    ).toEqual({
      operation: "progress.update",
      payload,
    });
  });

  it("preserves zero as an explicit recorded value", () => {
    const payload = {
      dateKey: "2026-12-30",
      value: 0,
      expectedRecord: null,
    };

    expect(
      createHabitProgressDraft(payload, tracking),
    ).toEqual({
      operation: "progress.update",
      payload,
    });
  });

  it("preserves concurrency information for updates", () => {
    const payload = {
      dateKey: "2026-12-30",
      value: 1,
      expectedRecord,
    };

    expect(
      createHabitProgressDraft(payload, tracking),
    ).toEqual({
      operation: "progress.update",
      payload,
    });
  });

  it("creates a historical correction", () => {
    const payload = {
      dateKey: "2026-12-29",
      value: 0,
      expectedRecord,
    };

    expect(
      createHabitCorrectionDraft(payload, tracking),
    ).toEqual({
      operation: "progress.correct",
      payload,
    });
  });

  it.each([-1, 2, 0.5, NaN, Infinity])(
    "rejects invalid boolean value %s",
    (value) => {
      expect(() =>
        createHabitProgressDraft(
          {
            dateKey: "2026-12-30",
            value,
            expectedRecord: null,
          },
          tracking,
        ),
      ).toThrow();

      expect(() =>
        createHabitCorrectionDraft(
          {
            dateKey: "2026-12-29",
            value,
            expectedRecord,
          },
          tracking,
        ),
      ).toThrow();
    },
  );

  it.each([
    { notes: "Private notes" },
    { source: "schedule" },
    { ownerId: "another-user" },
    { version: 100 },
  ])("rejects protected record fields: %j", (extra) => {
    const payload = {
      dateKey: "2026-12-29",
      value: 1,
      expectedRecord,
      ...extra,
    };

    expect(() =>
      createHabitProgressDraft(payload, tracking),
    ).toThrow();

    expect(() =>
      createHabitCorrectionDraft(payload, tracking),
    ).toThrow();
  });
});
