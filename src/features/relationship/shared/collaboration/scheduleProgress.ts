import { z } from "zod";

import {
  applyActivityProgressUpdate,
} from "@/features/schedule/utils/progress";

import type {
  ScheduleActivityProgress,
} from "@/types/schedule";

export const SCHEDULE_PROGRESS_OPERATION =
  "progress.update";

export const SCHEDULE_PROGRESS_CAPABILITY =
  "progress.edit";

export const collaborativeScheduleProgressSchema =
  z.discriminatedUnion("status", [
    z.object({
      occurrenceId: z.string().min(1).max(512),
      status: z.enum([
        "pending",
        "in-progress",
        "completed",
        "skipped",
        "cancelled",
      ]),
    }).strict(),

    z.object({
      occurrenceId: z.string().min(1).max(512),
      status: z.literal("partially-completed"),
      completionPercentage: z.number().gt(0).lt(100),
    }).strict(),
  ]);

export type CollaborativeScheduleProgressInput =
  z.infer<typeof collaborativeScheduleProgressSchema>;

export function applyCollaborativeScheduleProgress(
  existing: ScheduleActivityProgress,
  input: CollaborativeScheduleProgressInput,
  occurredAt: string,
): ScheduleActivityProgress {
  const validated =
    collaborativeScheduleProgressSchema.parse(input);

  if (existing.occurrenceId !== validated.occurrenceId) {
    throw new Error("Activity occurrence does not match.");
  }

  const changes =
    validated.status === "partially-completed"
      ? {
          status: validated.status,
          completionPercentage:
            validated.completionPercentage,
        }
      : {
          status: validated.status,
        };

  const updated = applyActivityProgressUpdate(
    existing,
    changes,
    occurredAt,
  );

  // Collaborative status changes must never remove
  // private owner information.
  if (existing.notes !== undefined) {
    updated.notes = existing.notes;
  }

  if (existing.linkedRecordId !== undefined) {
    updated.linkedRecordId = existing.linkedRecordId;
  }

  return updated;
}
