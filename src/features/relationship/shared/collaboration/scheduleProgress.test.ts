import {
  describe,
  expect,
  it,
} from "vitest";

import {
  applyCollaborativeScheduleProgress,
  collaborativeScheduleProgressSchema,
} from "./scheduleProgress";

import {
  createActivityProgress,
} from "@/features/schedule/utils/progress";

const occurrenceId = "activity-1";
const now = "2026-12-28T10:00:00.000Z";

function existingProgress() {
  return createActivityProgress(occurrenceId);
}

describe("collaborative Schedule progress", () => {
  it("starts an activity using the transaction timestamp", () => {
    const result = applyCollaborativeScheduleProgress(
      existingProgress(),
      { occurrenceId, status: "in-progress" },
      now,
    );

    expect(result.status).toBe("in-progress");
    expect(result.startedAt).toBe(now);
    expect(result.statusUpdatedAt).toBe(now);
  });

  it("completes an activity", () => {
    const result = applyCollaborativeScheduleProgress(
      existingProgress(),
      { occurrenceId, status: "completed" },
      now,
    );

    expect(result.completionPercentage).toBe(100);
    expect(result.completedAt).toBe(now);
  });

  it("supports partial completion", () => {
    const result = applyCollaborativeScheduleProgress(
      existingProgress(),
      {
        occurrenceId,
        status: "partially-completed",
        completionPercentage: 65,
      },
      now,
    );

    expect(result.completionPercentage).toBe(65);
  });

  it.each(["skipped", "cancelled"] as const)(
    "supports the %s status",
    (status) => {
      const result = applyCollaborativeScheduleProgress(
        existingProgress(),
        { occurrenceId, status },
        now,
      );

      expect(result.status).toBe(status);
      expect(result.completionPercentage).toBe(0);
    },
  );

  it("preserves private information when returning to pending", () => {
    const existing = {
      ...existingProgress(),
      status: "completed" as const,
      completionPercentage: 100,
      completedAt: now,
      notes: "Private owner notes",
      linkedRecordId: "private-record",
    };

    const result = applyCollaborativeScheduleProgress(
      existing,
      { occurrenceId, status: "pending" },
      now,
    );

    expect(result.status).toBe("pending");
    expect(result.completionPercentage).toBe(0);
    expect(result.completedAt).toBeUndefined();
    expect(result.notes).toBe(existing.notes);
    expect(result.linkedRecordId).toBe(existing.linkedRecordId);
  });

  it("does not mutate the original progress", () => {
    const existing = existingProgress();
    const original = structuredClone(existing);

    applyCollaborativeScheduleProgress(
      existing,
      { occurrenceId, status: "completed" },
      now,
    );

    expect(existing).toEqual(original);
  });

  it("rejects a mismatched occurrence", () => {
    expect(() =>
      applyCollaborativeScheduleProgress(
        existingProgress(),
        {
          occurrenceId: "different-activity",
          status: "completed",
        },
        now,
      ),
    ).toThrow();
  });

  it.each([
    "notes",
    "linkedRecordId",
    "userId",
    "startedAt",
    "completedAt",
    "actualDurationMinutes",
    "statusUpdatedAt",
  ])("rejects unauthorized field %s", (field) => {
    expect(
      collaborativeScheduleProgressSchema.safeParse({
        occurrenceId,
        status: "completed",
        [field]: "unauthorized",
      }).success,
    ).toBe(false);
  });

  it.each([-1, 0, 100, 101])(
    "rejects invalid partial completion %s",
    (completionPercentage) => {
      expect(
        collaborativeScheduleProgressSchema.safeParse({
          occurrenceId,
          status: "partially-completed",
          completionPercentage,
        }).success,
      ).toBe(false);
    },
  );

  it("requires a partial completion percentage", () => {
    expect(
      collaborativeScheduleProgressSchema.safeParse({
        occurrenceId,
        status: "partially-completed",
      }).success,
    ).toBe(false);
  });

  it("rejects unsupported statuses", () => {
    expect(
      collaborativeScheduleProgressSchema.safeParse({
        occurrenceId,
        status: "unknown",
      }).success,
    ).toBe(false);
  });
});
