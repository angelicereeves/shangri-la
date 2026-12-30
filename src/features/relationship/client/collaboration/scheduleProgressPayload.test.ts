import {
  collaborativeScheduleProgressSchema,
  SCHEDULE_PROGRESS_OPERATION,
} from "../../shared/collaboration/scheduleProgress";

import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createScheduleProgressDraft,
  scheduleProgressPayloadSchema,
} from "./scheduleProgressPayload";

describe("createScheduleProgressDraft", () => {
  it.each([
    "pending",
    "in-progress",
    "completed",
    "skipped",
    "cancelled",
  ] as const)(
    "creates a valid %s progress mutation",
    (status) => {
      expect(
        createScheduleProgressDraft({
          occurrenceId: "occurrence-1",
          status,
        }),
      ).toEqual({
        operation: "progress.update",
        payload: {
          occurrenceId: "occurrence-1",
          status,
        },
      });
    },
  );

  it.each([
    1,
    25,
    50,
    75,
    99,
  ])(
    "accepts partial completion of %s percent",
    (completionPercentage) => {
      expect(
        createScheduleProgressDraft({
          occurrenceId: "occurrence-1",
          status: "partially-completed",
          completionPercentage,
        }),
      ).toEqual({
        operation: "progress.update",
        payload: {
          occurrenceId: "occurrence-1",
          status: "partially-completed",
          completionPercentage,
        },
      });
    },
  );

  it.each([
    -1,
    0,
    100,
    101,
    NaN,
    Infinity,
    -Infinity,
  ])(
    "rejects invalid completion percentage %s",
    (completionPercentage) => {
      expect(() =>
        createScheduleProgressDraft({
          occurrenceId: "occurrence-1",
          status: "partially-completed",
          completionPercentage,
        }),
      ).toThrow();
    },
  );

  it("requires a percentage for partial completion", () => {
    expect(
      scheduleProgressPayloadSchema.safeParse({
        occurrenceId: "occurrence-1",
        status: "partially-completed",
      }).success,
    ).toBe(false);
  });

  it.each([
    "pending",
    "in-progress",
    "completed",
    "skipped",
    "cancelled",
  ])(
    "rejects an explicit percentage for %s",
    (status) => {
      expect(
        scheduleProgressPayloadSchema.safeParse({
          occurrenceId: "occurrence-1",
          status,
          completionPercentage: 50,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "",
    " ",
    "unknown",
    "archived",
    "deleted",
  ])(
    "rejects unsupported status %s",
    (status) => {
      expect(
        scheduleProgressPayloadSchema.safeParse({
          occurrenceId: "occurrence-1",
          status,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "",
    "x".repeat(513),
  ])(
    "rejects an occurrence identifier outside canonical length limits",
    (occurrenceId) => {
      expect(
        scheduleProgressPayloadSchema.safeParse({
          occurrenceId,
          status: "completed",
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    ["notes", "Private notes"],
    ["startedAt", "2026-12-30T10:00:00Z"],
    ["completedAt", "2026-12-30T11:00:00Z"],
    ["actualDurationMinutes", 60],
    ["linkedResourceId", "resource-1"],
    ["ownerUserId", "another-owner"],
    ["activityId", "activity-1"],
    ["dateKey", "2026-12-30"],
    ["finalizedAt", null],
    ["expectedVersion", 1],
  ])(
    "rejects protected or unsupported field %s",
    (field, value) => {
      expect(
        scheduleProgressPayloadSchema.safeParse({
          occurrenceId: "occurrence-1",
          status: "completed",
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects numeric strings", () => {
    expect(
      scheduleProgressPayloadSchema.safeParse({
        occurrenceId: "occurrence-1",
        status: "partially-completed",
        completionPercentage: "50",
      }).success,
    ).toBe(false);
  });

  it("rejects null completion percentages", () => {
    expect(
      scheduleProgressPayloadSchema.safeParse({
        occurrenceId: "occurrence-1",
        status: "partially-completed",
        completionPercentage: null,
      }).success,
    ).toBe(false);
  });

  it("rejects missing occurrence identifiers", () => {
    expect(
      scheduleProgressPayloadSchema.safeParse({
        status: "completed",
      }).success,
    ).toBe(false);
  });
});

describe("canonical Schedule progress contract", () => {
  it("reuses the canonical schema directly", () => {
    expect(scheduleProgressPayloadSchema).toBe(
      collaborativeScheduleProgressSchema,
    );
  });

  it.each([
    "x",
    "x".repeat(512),
  ])(
    "accepts identifiers within canonical length limits",
    (occurrenceId) => {
      expect(
        createScheduleProgressDraft({
          occurrenceId,
          status: "completed",
        }),
      ).toEqual({
        operation: SCHEDULE_PROGRESS_OPERATION,
        payload: {
          occurrenceId,
          status: "completed",
        },
      });
    },
  );

  it.each([
    " occurrence-1 ",
    " ",
    "   ",
  ])(
    "preserves opaque occurrence identifiers without trimming",
    (occurrenceId) => {
      expect(
        createScheduleProgressDraft({
          occurrenceId,
          status: "completed",
        }).payload,
      ).toEqual({
        occurrenceId,
        status: "completed",
      });
    },
  );

  it("rejects the private linked record identifier", () => {
    expect(
      scheduleProgressPayloadSchema.safeParse({
        occurrenceId: "occurrence-1",
        status: "completed",
        linkedRecordId: "private-record",
      }).success,
    ).toBe(false);
  });

  it.each([
    0.01,
    12.5,
    99.99,
  ])(
    "accepts fractional completion percentage %s",
    (completionPercentage) => {
      expect(
        createScheduleProgressDraft({
          occurrenceId: "occurrence-1",
          status: "partially-completed",
          completionPercentage,
        }).payload,
      ).toEqual({
        occurrenceId: "occurrence-1",
        status: "partially-completed",
        completionPercentage,
      });
    },
  );
});
