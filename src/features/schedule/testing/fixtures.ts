import {
  dailyScheduleRecordSchema,
  scheduleActivitySchema,
  scheduleAssignmentSchema,
  scheduleOverrideSchema,
  scheduleTemplateSchema,
} from "@/lib/validation/schedule";
import type {
  DailyScheduleRecord,
  ScheduleActivity,
  ScheduleAssignment,
  ScheduleOverride,
  ScheduleTemplate,
} from "@/types/schedule";
import { createDailyActivityRecord } from "../utils/progress";
import { getCalendarDayOfWeek } from "../utils/recurrence";
import { createOccurrenceId } from "../utils/scheduleResolver";

export const TEST_SCHEDULE_USER_ID = "schedule-test-user";
export const TEST_SCHEDULE_DATE = "2026-12-07";
export const TEST_SCHEDULE_TIMEZONE = "Europe/Berlin";

const timestamp = "2026-12-01T08:00:00.000Z";
const timestamps = { createdAt: timestamp, updatedAt: timestamp };
const templateId = "test-template";
const assignmentId = "test-assignment";

export function createTestScheduleActivity(
  overrides: Partial<ScheduleActivity> = {}
): ScheduleActivity {
  return scheduleActivitySchema.parse({
    id: "test-activity",
    title: "Morning walk",
    category: "routine",
    color: "emerald",
    icon: "calendar",
    timing: { mode: "fixed", startTime: "08:00", endTime: "08:30" },
    priority: "medium",
    optional: false,
    sortOrder: 0,
    ...timestamps,
    ...overrides,
  });
}

export function createTestScheduleTemplate(
  overrides: Partial<ScheduleTemplate> = {}
): ScheduleTemplate {
  return scheduleTemplateSchema.parse({
    id: templateId,
    userId: TEST_SCHEDULE_USER_ID,
    name: "Morning routine",
    type: "custom",
    color: "emerald",
    icon: "calendar",
    activities: [createTestScheduleActivity()],
    archived: false,
    version: 1,
    ...timestamps,
    ...overrides,
  });
}

export function createTestScheduleAssignment(
  overrides: Partial<ScheduleAssignment> = {}
): ScheduleAssignment {
  return scheduleAssignmentSchema.parse({
    id: assignmentId,
    userId: TEST_SCHEDULE_USER_ID,
    templateId,
    recurrence: { type: "daily", startDate: "2026-12-01" },
    enabled: true,
    priority: 10,
    ...timestamps,
    ...overrides,
  });
}

export function createTestScheduleOverride({
  dateKey = TEST_SCHEDULE_DATE,
  ...overrides
}: Partial<ScheduleOverride> = {}): ScheduleOverride {
  return scheduleOverrideSchema.parse({
    id: dateKey,
    dateKey,
    userId: TEST_SCHEDULE_USER_ID,
    mode: "modify",
    activityOverrides: [],
    addedActivities: [createTestScheduleActivity({ id: "extra", title: "Extra activity" })],
    ...timestamps,
    ...overrides,
  });
}

export function createTestDailyScheduleRecord({
  dateKey = TEST_SCHEDULE_DATE,
  ...overrides
}: Partial<DailyScheduleRecord> = {}): DailyScheduleRecord {
  const activity = createTestScheduleActivity();
  const sourceTemplateId = overrides.templateId ?? templateId;

  return dailyScheduleRecordSchema.parse({
    id: dateKey,
    userId: TEST_SCHEDULE_USER_ID,
    dateKey,
    dayOfWeek: getCalendarDayOfWeek(dateKey),
    timezone: TEST_SCHEDULE_TIMEZONE,
    source: "template",
    templateId,
    templateName: "Morning routine",
    templateVersion: 1,
    assignmentId,
    activities: [
      createDailyActivityRecord({
        ...activity,
        occurrenceId: createOccurrenceId(dateKey, activity.id, sourceTemplateId),
        sourceActivityId: activity.id,
        sourceTemplateId,
        isOverride: false,
      }),
    ],
    ...timestamps,
    ...overrides,
  });
}
