import {
  sharedGoalContentSchema,
} from "@/lib/validation/relationship/projections/goals";

import type {
  SharedResourceViewResponse,
} from "@/lib/validation/relationship/sharedResourceResponses";

export interface OverviewProgress {
  grantId: string;
  title: string;
  module: string;
  percentage: number;
}

export interface OverviewDeadline {
  grantId: string;
  resourceGrantId?: string;
  connectionId?: string;
  ownerUserId?: string;
  title: string;
  module: string;
  date: string;
  daysUntil: number;
}

function objectValue(
  value: unknown,
): Record<string, unknown> | null {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
      ? value as Record<string, unknown>
      : null;
}

export function basisPointsToPercentage(
  value: unknown,
): number | null {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 10_000
  ) {
    return null;
  }

  return value / 100;
}

export function getOverviewProgress(
  details: readonly SharedResourceViewResponse[],
): OverviewProgress[] {
  return details.flatMap((detail) => {
    if (
      !detail.permissions.canView ||
      detail.summary.archived ||
      !["goals", "growth"].includes(detail.resource.module)
    ) {
      return [];
    }

    const content = objectValue(detail.content);
    const progress = objectValue(content?.progress);

    let percentage: number | null = null;

    if (detail.resource.module === "goals") {
      const result = sharedGoalContentSchema.safeParse(
        detail.content,
      );

      if (
        result.success &&
        result.data.calculatedProgress.status !== "unavailable"
      ) {
        percentage =
          result.data.calculatedProgress.displayPercentage;
      }
    } else {
      percentage = basisPointsToPercentage(
        progress?.progressBasisPoints,
      );
    }

    if (percentage === null) return [];

    return [{
      grantId: detail.grantId,
      title: detail.summary.title,
      module: detail.resource.module,
      percentage,
    }];
  });
}

function dateTimestamp(value: unknown): number | null {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return null;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    return null;
  }

  return date.getTime();
}

export function getOverviewMilestoneDeadlines(
  details: readonly SharedResourceViewResponse[],
  todayKey: string,
  horizon = 30,
): OverviewDeadline[] {
  const today = dateTimestamp(todayKey);

  if (today === null) return [];

  return details.flatMap((detail) => {
    if (
      !detail.permissions.canView ||
      detail.summary.archived ||
      detail.resource.module !== "goals"
    ) {
      return [];
    }

    const result = sharedGoalContentSchema.safeParse(
      detail.content,
    );

    if (
      !result.success ||
      result.data.goal.status !== "active"
    ) {
      return [];
    }

    return result.data.milestones.items.flatMap((milestone) => {
      if (
        milestone.status === "completed" ||
        milestone.status === "cancelled"
      ) {
        return [];
      }

      const date = milestone.targetDate;
      const timestamp = dateTimestamp(date);

      if (timestamp === null || date === null) return [];

      const daysUntil = (timestamp - today) / 86_400_000;

      if (daysUntil < 0 || daysUntil > horizon) {
        return [];
      }

      return [{
        grantId: detail.grantId + ":milestone:" + milestone.id,
        resourceGrantId: detail.grantId,
        connectionId: detail.connectionId,
        ownerUserId: detail.resource.ownerUserId,
        title: result.data.goal.title + " — " + milestone.title,
        module: "goals",
        date,
        daysUntil,
      }];
    });
  });
}

export function getOverviewDeadlines(
  details: readonly SharedResourceViewResponse[],
  todayKey: string,
  horizon = 30,
): OverviewDeadline[] {
  const today = dateTimestamp(todayKey);

  if (today === null) return [];

  return details.flatMap((detail) => {
    if (
      !detail.permissions.canView ||
      detail.summary.archived ||
      !["goals", "growth"].includes(detail.resource.module)
    ) {
      return [];
    }

    const content = objectValue(detail.content);

    if (!content) return [];

    if (
      content.status === "completed" ||
      content.status === "abandoned" ||
      content.status === "cancelled"
    ) {
      return [];
    }

    let date: unknown;

    if (detail.resource.module === "goals") {
      const result = sharedGoalContentSchema.safeParse(
        detail.content,
      );

      if (
        !result.success ||
        result.data.goal.status !== "active"
      ) {
        return [];
      }

      date = result.data.planning.targetDate;
    } else {
      date =
        content.targetCompletionDate ??
        content.targetDate;
    }

    const timestamp = dateTimestamp(date);

    if (timestamp === null || typeof date !== "string") {
      return [];
    }

    const daysUntil =
      (timestamp - today) / 86_400_000;

    if (daysUntil < 0 || daysUntil > horizon) {
      return [];
    }

    return [{
      grantId: detail.grantId,
      title: detail.summary.title,
      module: detail.resource.module,
      date,
      daysUntil,
    }];
  }).sort(
    (left, right) =>
      left.daysUntil - right.daysUntil ||
      left.title.localeCompare(right.title),
  );
}
