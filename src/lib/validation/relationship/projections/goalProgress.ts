import { z } from "zod";

import {
  goalMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  goalTimestampSchema,
} from "@/lib/validation/goalPrimitives";

export const sharedGoalProgressSchema =
  z.discriminatedUnion("status", [
    z.strictObject({
      status: z.literal("ready"),
      available: z.literal(true),
      state: goalMeasurementStateSchema,
      calculatedAt: goalTimestampSchema,
    }),

    z.strictObject({
      status: z.enum([
        "pending",
        "recalculating",
        "interrupted",
        "integrity_error",
      ]),
      available: z.literal(false),
      state: z.null(),
      calculatedAt: z.null(),
    }),
  ]);

export type SharedGoalProgress =
  z.output<typeof sharedGoalProgressSchema>;
