import { z } from "zod";

import type {
  GoalLifecycleDates,
  GoalStatus,
} from "@/types/goals";

import {
  goalDateKeySchema,
  goalTimestampSchema,
} from "./goalPrimitives";

/* =========================================================
   Lifecycle date schema
   ========================================================= */

export const goalLifecycleDatesSchema =
  z.strictObject({
    firstActivatedAt:
      goalTimestampSchema.optional(),

    firstActivationDateKey:
      goalDateKeySchema.optional(),

    statusChangedAt:
      goalTimestampSchema,

    statusChangedDateKey:
      goalDateKeySchema,

    activeSince:
      goalTimestampSchema.optional(),

    pausedSince:
      goalTimestampSchema.optional(),

    completedAt:
      goalTimestampSchema.optional(),

    completionDateKey:
      goalDateKeySchema.optional(),

    abandonedAt:
      goalTimestampSchema.optional(),

    abandonmentDateKey:
      goalDateKeySchema.optional(),

    intendedResumeDate:
      goalDateKeySchema.optional(),
  }).superRefine((dates, context) => {
    const pairs = [
      [
        "firstActivatedAt",
        "firstActivationDateKey",
      ],
      [
        "completedAt",
        "completionDateKey",
      ],
      [
        "abandonedAt",
        "abandonmentDateKey",
      ],
    ] as const;

    for (const [timestampField, dateField] of pairs) {
      const hasTimestamp =
        dates[timestampField] !== undefined;

      const hasDate =
        dates[dateField] !== undefined;

      if (hasTimestamp !== hasDate) {
        context.addIssue({
          code: "custom",
          path: [dateField],
          message:
            "Lifecycle timestamp and date key must exist together.",
        });
      }
    }

    const statusChangedAt =
      Date.parse(dates.statusChangedAt);

    if (
      dates.firstActivatedAt !== undefined &&
      Date.parse(dates.firstActivatedAt) >
        statusChangedAt
    ) {
      context.addIssue({
        code: "custom",
        path: ["firstActivatedAt"],
        message:
          "First activation cannot follow the latest status change.",
      });
    }
  });

/* =========================================================
   Lifecycle consistency
   ========================================================= */

export function validateGoalLifecycleConsistency(
  status: GoalStatus,
  dates: GoalLifecycleDates,
  context: z.RefinementCtx,
): void {
  function requireField(
    field: keyof GoalLifecycleDates,
  ): void {
    if (dates[field] === undefined) {
      context.addIssue({
        code: "custom",
        path: ["lifecycleDates", field],
        message:
          `Field ${field} is required for status ${status}.`,
      });
    }
  }

  function prohibitField(
    field: keyof GoalLifecycleDates,
  ): void {
    if (dates[field] !== undefined) {
      context.addIssue({
        code: "custom",
        path: ["lifecycleDates", field],
        message:
          `Field ${field} is incompatible with status ${status}.`,
      });
    }
  }

  /* -------------------------------------------------------
     Current active interval
     ------------------------------------------------------- */

  if (status === "active") {
    requireField("firstActivatedAt");
    requireField("firstActivationDateKey");
    requireField("activeSince");
  } else {
    prohibitField("activeSince");
  }

  /* -------------------------------------------------------
     Current paused interval
     ------------------------------------------------------- */

  if (status === "paused") {
    requireField("firstActivatedAt");
    requireField("firstActivationDateKey");
    requireField("pausedSince");
  } else {
    prohibitField("pausedSince");
    prohibitField("intendedResumeDate");
  }

  /* -------------------------------------------------------
     Current completion
     ------------------------------------------------------- */

  if (status === "completed") {
    requireField("completedAt");
    requireField("completionDateKey");
  } else {
    prohibitField("completedAt");
    prohibitField("completionDateKey");
  }

  /* -------------------------------------------------------
     Current abandonment
     ------------------------------------------------------- */

  if (status === "abandoned") {
    requireField("abandonedAt");
    requireField("abandonmentDateKey");
  } else {
    prohibitField("abandonedAt");
    prohibitField("abandonmentDateKey");
  }

  /* -------------------------------------------------------
     Goals that have never started
     ------------------------------------------------------- */

  if (status === "not_started") {
    prohibitField("firstActivatedAt");
    prohibitField("firstActivationDateKey");
  }

  /* -------------------------------------------------------
     Current status timestamps
     ------------------------------------------------------- */

  const currentTimestampFields = [
    "activeSince",
    "pausedSince",
    "completedAt",
    "abandonedAt",
  ] as const;

  const statusChangedAt =
    Date.parse(dates.statusChangedAt);

  for (const field of currentTimestampFields) {
    const value = dates[field];

    if (value === undefined) {
      continue;
    }

    const timestamp = Date.parse(value);

    if (timestamp !== statusChangedAt) {
      context.addIssue({
        code: "custom",
        path: ["lifecycleDates", field],
        message:
          "Current lifecycle timestamp must match the latest status change.",
      });
    }

    if (
      dates.firstActivatedAt !== undefined &&
      timestamp < Date.parse(dates.firstActivatedAt)
    ) {
      context.addIssue({
        code: "custom",
        path: ["lifecycleDates", field],
        message:
          "Current lifecycle timestamp cannot precede first activation.",
      });
    }
  }

  /* -------------------------------------------------------
     Intended resume date
     ------------------------------------------------------- */

  if (
    status === "paused" &&
    dates.intendedResumeDate !== undefined &&
    dates.intendedResumeDate <
      dates.statusChangedDateKey
  ) {
    context.addIssue({
      code: "custom",
      path: [
        "lifecycleDates",
        "intendedResumeDate",
      ],
      message:
        "Intended resume date cannot precede the pause date.",
    });
  }
}