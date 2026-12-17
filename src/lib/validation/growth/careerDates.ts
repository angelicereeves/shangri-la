import { z } from "zod";

import type {
  DateKey,
} from "@/types/common";

import type {
  GrowthCareerDate,
} from "@/types/growth/career";

import {
  growthDateKeySchema,
} from "./primitives";

/* =========================================================
   Partial calendar date validation
========================================================= */

export const growthCareerYearSchema = z
  .string()
  .length(4)
  .regex(/^[0-9]{4}$/)
  .refine(
    (value) => value !== "0000",
    "Invalid calendar year.",
  );

export const growthCareerMonthSchema = z
  .string()
  .length(7)
  .regex(/^[0-9]{4}-[0-9]{2}$/)
  .refine(
    (value) =>
      growthDateKeySchema.safeParse(
        `${value}-01`,
      ).success,
    "Invalid calendar month.",
  );

/* =========================================================
   Precision-aware career dates
========================================================= */

export const growthCareerDateSchema =
  z.discriminatedUnion("precision", [
    z.strictObject({
      precision: z.literal("year"),
      value: growthCareerYearSchema,
    }),

    z.strictObject({
      precision: z.literal("month"),
      value: growthCareerMonthSchema,
    }),

    z.strictObject({
      precision: z.literal("day"),
      value: growthDateKeySchema.length(10),
    }),
  ]);

/* =========================================================
   Calendar date bounds
========================================================= */

export interface GrowthCareerDateBounds {
  readonly earliest: DateKey;

  readonly latest: DateKey;
}

function isLeapYear(year: number): boolean {
  return (
    year % 4 === 0 &&
    (year % 100 !== 0 || year % 400 === 0)
  );
}

function daysInMonth(
  year: number,
  month: number,
): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;

    case 4:
    case 6:
    case 9:
    case 11:
      return 30;

    default:
      return 31;
  }
}

/**
 * Resolves the inclusive calendar interval represented
 * by a validated career date.
 *
 * Bounds are derived values only. They must not replace
 * the original precision-aware date in persistence.
 */
export function getGrowthCareerDateBounds(
  date: GrowthCareerDate,
): GrowthCareerDateBounds {
  const validated =
    growthCareerDateSchema.parse(date);

  switch (validated.precision) {
    case "year":
      return {
        earliest: `${validated.value}-01-01`,
        latest: `${validated.value}-12-31`,
      };

    case "month": {
      const year = Number(
        validated.value.slice(0, 4),
      );

      const month = Number(
        validated.value.slice(5, 7),
      );

      const finalDay = String(
        daysInMonth(year, month),
      ).padStart(2, "0");

      return {
        earliest: `${validated.value}-01`,
        latest: `${validated.value}-${finalDay}`,
      };
    }

    case "day":
      return {
        earliest: validated.value,
        latest: validated.value,
      };
  }
}

/* =========================================================
   Chronological compatibility
========================================================= */

/**
 * Determines whether at least one chronological ordering
 * is possible within the supplied date intervals.
 *
 * Overlapping intervals are accepted because the exact
 * dates may be unknown.
 *
 * Missing boundaries represent unknown dates rather
 * than invented minimum or maximum dates.
 */
export function isGrowthCareerDateRangeValid(
  startDate?: GrowthCareerDate,
  endDate?: GrowthCareerDate,
): boolean {
  const startBounds =
    startDate === undefined
      ? undefined
      : getGrowthCareerDateBounds(startDate);

  const endBounds =
    endDate === undefined
      ? undefined
      : getGrowthCareerDateBounds(endDate);

  if (
    startBounds === undefined ||
    endBounds === undefined
  ) {
    return true;
  }

  return (
    startBounds.earliest <= endBounds.latest
  );
}
