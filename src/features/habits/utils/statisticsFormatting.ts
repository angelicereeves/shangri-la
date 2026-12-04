import type {
  HabitTracking,
  HabitStreaks,
} from "@/types/habits";

import type {
  HabitStatisticsItem,
} from "../hooks/useHabitStatistics";

/* =========================================================
   Display constants
========================================================= */

export const UNAVAILABLE_STATISTIC = "—";

/* =========================================================
   Measurement statistic types
========================================================= */

export type HabitMeasurementStatisticKey =
  | "total"
  | "average"
  | "personal-best";

export interface HabitMeasurementStatistic {
  key: HabitMeasurementStatisticKey;
  label: string;
  value: string;
  description: string;
}

/* =========================================================
   Numerical validation
========================================================= */

function isAvailableStatistic(
  value: number | null
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0
  );
}

/* =========================================================
   Number formatting
========================================================= */

export function formatHabitStatisticNumber(
  value: number | null,
  locale: string
): string {
  if (!isAvailableStatistic(value)) {
    return UNAVAILABLE_STATISTIC;
  }

  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2,
  }).format(value);
}

/* =========================================================
   Percentage formatting
========================================================= */

export function formatHabitStatisticPercentage(
  value: number | null,
  locale: string
): string {
  if (
    !isAvailableStatistic(value) ||
    value > 100
  ) {
    return UNAVAILABLE_STATISTIC;
  }

  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(value / 100);
}

/* =========================================================
   Duration formatting

   All duration values are stored in minutes.
========================================================= */

export function formatHabitStatisticDuration(
  minutes: number | null,
  locale: string
): string {
  if (!isAvailableStatistic(minutes)) {
    return UNAVAILABLE_STATISTIC;
  }

  const roundedMinutes =
    Math.round(minutes * 100) / 100;

  const hours =
    Math.floor(roundedMinutes / 60);

  const remainingMinutes =
    Math.round(
      (roundedMinutes - hours * 60) * 100
    ) / 100;

  const hourFormatter =
    new Intl.NumberFormat(locale, {
      style: "unit",
      unit: "hour",
      unitDisplay: "short",
      maximumFractionDigits: 0,
    });

  const minuteFormatter =
    new Intl.NumberFormat(locale, {
      style: "unit",
      unit: "minute",
      unitDisplay: "short",
      maximumFractionDigits: 2,
    });

  if (hours === 0) {
    return minuteFormatter.format(
      remainingMinutes
    );
  }

  if (remainingMinutes === 0) {
    return hourFormatter.format(hours);
  }

  return [
    hourFormatter.format(hours),
    minuteFormatter.format(remainingMinutes),
  ].join(" ");
}

/* =========================================================
   Measurement formatting
========================================================= */

export function formatHabitStatisticMeasurement(
  value: number | null,
  tracking: HabitTracking,
  locale: string
): string {
  if (!isAvailableStatistic(value)) {
    return UNAVAILABLE_STATISTIC;
  }

  switch (tracking.type) {
    case "boolean":
      return UNAVAILABLE_STATISTIC;

    case "duration":
      return formatHabitStatisticDuration(
        value,
        locale
      );

    case "quantity":
    case "limit": {
      const formattedValue =
        formatHabitStatisticNumber(
          value,
          locale
        );

      const unit = tracking.unit.trim();

      return unit
        ? `${formattedValue} ${unit}`
        : formattedValue;
    }
  }
}

/* =========================================================
   Streak formatting
========================================================= */

export function formatHabitStatisticStreak(
  value: number | null,
  unit: HabitStreaks["unit"],
  locale: string
): string {
  if (
    !isAvailableStatistic(value) ||
    !Number.isInteger(value)
  ) {
    return UNAVAILABLE_STATISTIC;
  }

  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: unit === "days"
      ? "day"
      : "week",
    unitDisplay: "long",
    maximumFractionDigits: 0,
  }).format(value);
}

/* =========================================================
   Tracking type labels
========================================================= */

export function getHabitStatisticsTrackingLabel(
  tracking: HabitTracking
): string {
  switch (tracking.type) {
    case "boolean":
      return "Completion";

    case "quantity":
      return "Quantity";

    case "duration":
      return "Duration";

    case "limit":
      return "Limit";
  }
}

/* =========================================================
   Historical measurement availability

   An average is null when no compatible
   measurement records are available.

   A total of zero alone cannot distinguish
   missing records from genuine zero values.
========================================================= */

export function hasHabitStatisticsMeasurements(
  item: HabitStatisticsItem
): boolean {
  const { referenceRevision, statistics } = item;

  if (
    !referenceRevision ||
    referenceRevision.tracking.type === "boolean"
  ) {
    return false;
  }

  return isAvailableStatistic(
    statistics.averageValue
  );
}

/* =========================================================
   Measurement configuration changes

   Detect whether the historical report uses
   a different measurement type or unit from
   the habit's current configuration.
========================================================= */

export function hasHistoricalMeasurementDifference(
  item: HabitStatisticsItem
): boolean {
  if (!item.referenceRevision) {
    return false;
  }

  const current = item.habit.tracking;

  const historical =
    item.referenceRevision.tracking;

  if (current.type !== historical.type) {
    return true;
  }

  if (
    current.type === "quantity" &&
    historical.type === "quantity"
  ) {
    return current.unit !== historical.unit;
  }

  if (
    current.type === "limit" &&
    historical.type === "limit"
  ) {
    return current.unit !== historical.unit;
  }

  return false;
}

/* =========================================================
   Measurement descriptions
========================================================= */

function getMeasurementDescriptions(
  tracking: HabitTracking
): {
  total: string;
  average: string;
  personalBest: string;
} {
  switch (tracking.type) {
    case "boolean":
      return {
        total: "",
        average: "",
        personalBest: "",
      };

    case "quantity":
      return {
        total:
          "Combined value across compatible recorded check-ins.",

        average:
          "Average value per compatible recorded check-in.",

        personalBest:
          "Highest compatible recorded daily value.",
      };

    case "duration":
      return {
        total:
          "Combined duration across compatible recorded check-ins.",

        average:
          "Average duration per compatible recorded check-in.",

        personalBest:
          "Longest compatible recorded daily duration.",
      };

    case "limit":
      return {
        total:
          "Combined recorded value across compatible check-ins.",

        average:
          "Average recorded value per compatible check-in.",

        personalBest:
          "Lowest compatible recorded daily value.",
      };
  }
}

/* =========================================================
   Build display-ready measurement statistics
========================================================= */

export function getHabitMeasurementStatistics(
  item: HabitStatisticsItem,
  locale: string
): HabitMeasurementStatistic[] {
  const { referenceRevision, statistics } = item;

  if (!referenceRevision) {
    return [];
  }

  const tracking =
    referenceRevision.tracking;

  if (tracking.type === "boolean") {
    return [];
  }

  const hasMeasurements =
    hasHabitStatisticsMeasurements(item);

  const descriptions =
    getMeasurementDescriptions(tracking);

  const totalLabel =
    tracking.type === "duration"
      ? "Total duration"
      : "Total recorded value";

  const averageLabel =
    tracking.type === "duration"
      ? "Average duration"
      : "Average recorded value";

  const personalBestLabel =
    tracking.type === "limit"
      ? "Lowest recorded value"
      : "Personal best";

  return [
    {
      key: "total",

      label: totalLabel,

      value: formatHabitStatisticMeasurement(
        hasMeasurements
          ? statistics.totalValue
          : null,
        tracking,
        locale
      ),

      description: descriptions.total,
    },

    {
      key: "average",

      label: averageLabel,

      value: formatHabitStatisticMeasurement(
        statistics.averageValue,
        tracking,
        locale
      ),

      description: descriptions.average,
    },

    {
      key: "personal-best",

      label: personalBestLabel,

      value: formatHabitStatisticMeasurement(
        statistics.personalBest,
        tracking,
        locale
      ),

      description: descriptions.personalBest,
    },
  ];
}