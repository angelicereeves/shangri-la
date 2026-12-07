import { describe, expect, it } from "vitest";
import {
  createTestDailyScheduleRecord,
  createTestScheduleActivity,
  createTestScheduleAssignment,
  createTestScheduleTemplate,
  TEST_SCHEDULE_DATE,
  TEST_SCHEDULE_TIMEZONE,
} from "../testing/fixtures";
import type { DailyActivityRecord, ScheduleTemplate } from "@/types/schedule";
import { resolveDailySchedule } from "./scheduleResolver";
import {
  previewScheduleReconciliation,
  reconcileDailySchedule,
} from "./scheduleReconciliation";

const primary = createTestScheduleTemplate({
  activities: [
    createTestScheduleActivity({ id: "walk" }),
    createTestScheduleActivity({ id: "focus", title: "Focus block", sortOrder: 1 }),
    createTestScheduleActivity({ id: "read", title: "Read", sortOrder: 2 }),
  ],
});

function resolveTemplate(template: ScheduleTemplate) {
  return resolveDailySchedule({
    dateKey: TEST_SCHEDULE_DATE,
    timezone: TEST_SCHEDULE_TIMEZONE,
    templates: [template],
    assignments: [createTestScheduleAssignment({ templateId: template.id })],
  });
}

const originalSchedule = resolveTemplate(primary);
const [walk, focus, read] = originalSchedule.activities;
const startedAt = "2026-12-07T07:00:00.000Z";
const completedAt = "2026-12-07T07:25:00.000Z";
const removalTime = "2026-12-07T12:00:00.000Z";
const restorationTime = "2026-12-07T13:00:00.000Z";
const options = { scope: "this-day", now: removalTime } as const;

const completedWalk: DailyActivityRecord = {
  activity: walk,
  progress: {
    occurrenceId: walk.occurrenceId,
    status: "completed",
    startedAt,
    completedAt,
    statusUpdatedAt: completedAt,
    actualDurationMinutes: 25,
    completionPercentage: 100,
    notes: "Walked outside",
    linkedRecordId: "optional-linked-record",
  },
};

const startedFocus: DailyActivityRecord = {
  activity: focus,
  progress: {
    occurrenceId: focus.occurrenceId,
    status: "in-progress",
    startedAt: "2026-12-07T08:00:00.000Z",
    actualDurationMinutes: 15,
    completionPercentage: 25,
    notes: "Finished the outline",
  },
};

const pendingRead: DailyActivityRecord = {
  activity: read,
  progress: { occurrenceId: read.occurrenceId, status: "pending", completionPercentage: 0 },
};

function recordWithProgress() {
  return createTestDailyScheduleRecord({
    activities: [completedWalk, startedFocus, pendingRead],
    notes: "Keep the daily note",
  });
}

describe("Schedule progress reconciliation", () => {
  it("retains all saved progress and the original creation time when a matching activity changes", () => {
    const record = recordWithProgress();
    const renamedWalk = {
      ...walk,
      title: "Longer morning walk",
      createdAt: removalTime,
      updatedAt: removalTime,
    };
    const schedule = {
      ...originalSchedule,
      activities: [renamedWalk, focus, read],
    };

    const result = reconcileDailySchedule({ record, schedule, options });

    expect(result.changed).toBe(true);
    expect(result.record.activities).toEqual([
      { activity: { ...renamedWalk, createdAt: walk.createdAt }, progress: completedWalk.progress },
      startedFocus,
      pendingRead,
    ]);
    expect(result.record.notes).toBe(record.notes);
    expect(result.preview.changes[0]).toMatchObject({
      type: "updated",
      occurrenceId: walk.occurrenceId,
      preservesProgress: true,
    });
    expect(record.activities[0]).toEqual(completedWalk);
  });

  it("starts a new occurrence clean even when a replacement template reuses the same activity ID and title", () => {
    const replacement = createTestScheduleTemplate({
      id: "replacement",
      activities: [primary.activities[0]],
    });
    const schedule = resolveTemplate(replacement);
    const [newWalk] = schedule.activities;
    const record = createTestDailyScheduleRecord({ activities: [completedWalk] });

    const result = reconcileDailySchedule({ record, schedule, options });

    expect(newWalk).toMatchObject({ id: walk.id, title: walk.title });
    expect(newWalk.occurrenceId).not.toBe(walk.occurrenceId);
    expect(result.record.activities).toEqual([{
      activity: newWalk,
      progress: {
        occurrenceId: newWalk.occurrenceId,
        status: "pending",
        completionPercentage: 0,
      },
    }]);
    expect(result.record.removedActivities).toEqual([
      { record: completedWalk, removedAt: removalTime },
    ]);
    expect(result.preview.statistics).toMatchObject({ added: 1, preserved: 1 });
  });

  it("preserves recorded removals while dropping an untouched pending activity", () => {
    const record = recordWithProgress();
    const schedule = { ...originalSchedule, activities: [focus] };

    const result = reconcileDailySchedule({
      record,
      schedule,
      options: { ...options, reason: "Schedule changed" },
    });

    expect(result.record.activities).toEqual([startedFocus]);
    expect(result.record.removedActivities).toEqual([
      { record: completedWalk, removedAt: removalTime, reason: "Schedule changed" },
    ]);
    expect(result.preview.requiredConfirmationIds).toEqual([]);
    expect(result.preview.statistics).toMatchObject({ removed: 1, preserved: 1 });
  });

  it("requires confirmation to remove in-progress work and restores its full progress when re-added", () => {
    const record = recordWithProgress();
    const schedule = { ...originalSchedule, activities: [read] };
    const input = { record, schedule, options };

    const preview = previewScheduleReconciliation(input);
    expect(preview.canApply).toBe(false);
    expect(preview.requiredConfirmationIds).toEqual([focus.occurrenceId]);
    expect(preview.warnings).toContainEqual(expect.objectContaining({
      code: "in-progress-removal",
      occurrenceId: focus.occurrenceId,
      requiresConfirmation: true,
    }));
    expect(() => reconcileDailySchedule(input)).toThrow(
      "Confirm the removal of in-progress activities"
    );

    const removed = reconcileDailySchedule({
      ...input,
      options: { ...options, confirmedRemovalIds: [focus.occurrenceId] },
    });
    expect(removed.record.activities).toEqual([pendingRead]);
    expect(removed.record.removedActivities).toEqual([
      { record: completedWalk, removedAt: removalTime },
      { record: startedFocus, removedAt: removalTime },
    ]);

    const revisedFocus = { ...focus, title: "Resumed focus block", updatedAt: restorationTime };
    const restored = reconcileDailySchedule({
      record: removed.record,
      schedule: { ...originalSchedule, activities: [revisedFocus, read] },
      options: { ...options, now: restorationTime },
    });
    expect(restored.record.activities).toEqual([
      { activity: revisedFocus, progress: startedFocus.progress },
      pendingRead,
    ]);
    expect(restored.record.removedActivities).toEqual([
      { record: completedWalk, removedAt: removalTime },
    ]);
    expect(restored.preview.changes[0]).toMatchObject({
      type: "restored",
      occurrenceId: focus.occurrenceId,
      preservesProgress: true,
    });
    expect(restored.record.reconciliation?.revision).toBe(2);
  });
});
