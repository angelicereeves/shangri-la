import type {
  SharedResourceViewResponse,
} from "@/lib/validation/relationship/sharedResourceResponses";

import {
  sharedDailyScheduleRecordContentSchema,
  type SharedDailyActivityRecord,
} from "@/lib/validation/relationship/projections/schedule";

export interface OverviewTodaySchedule {
  grantId: string;
  ownerUserId: string;
  connectionId: string;
  title: string;
  timezone: string;
  activities: SharedDailyActivityRecord[];
  total: number;
  completed: number;
  percentage: number | null;
}

export function getOverviewTodaySchedules(
  details: readonly SharedResourceViewResponse[],
  todayKey: string,
): OverviewTodaySchedule[] {
  const schedules: OverviewTodaySchedule[] = [];

  for (const detail of details) {
    if (
      !detail.permissions.canView ||
      detail.summary.archived ||
      detail.resource.module !== "schedule" ||
      detail.resource.resourceType !== "daily-record"
    ) {
      continue;
    }

    const result =
      sharedDailyScheduleRecordContentSchema.safeParse(
        detail.content,
      );

    if (!result.success) continue;

    const content = result.data;

    if (content.dateKey !== todayKey) continue;

    const total = content.activities.length;

    const completed = content.activities.filter(
      (item) => item.progress.status === "completed",
    ).length;

    schedules.push({
      grantId: detail.grantId,
      ownerUserId: detail.resource.ownerUserId,
      connectionId: detail.connectionId,
      title: detail.summary.title,
      timezone: content.timezone,
      activities: content.activities,
      total,
      completed,
      percentage: total > 0
        ? Math.round(completed / total * 100)
        : null,
    });
  }

  return schedules;
}
