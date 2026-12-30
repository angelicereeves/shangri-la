import type { z } from "zod";

import type {
  SharedHabitTracking,
} from "@/lib/validation/relationship/projections/habits";

import {
  validateHabitRecordValue,
} from "@/lib/validation/habits";

import {
  HABIT_CONFIGURATION_OPERATION,
  collaborativeHabitConfigurationSchema,
} from "../../shared/collaboration/habitConfiguration";

import {
  HABIT_PROGRESS_OPERATION,
  HABIT_CORRECTION_OPERATION,
  collaborativeHabitProgressSchema,
  collaborativeHabitCorrectionSchema,
} from "../../shared/collaboration/habitProgress";

import type {
  CollaborativeMutationDraft,
} from "./collaborativeRequest";

export type HabitConfigurationPayload = z.input<
  typeof collaborativeHabitConfigurationSchema
>;

export type HabitProgressPayload = z.input<
  typeof collaborativeHabitProgressSchema
>;

export type HabitCorrectionPayload = z.input<
  typeof collaborativeHabitCorrectionSchema
>;

export function parseHabitProgressValue(
  rawValue: string,
  tracking: SharedHabitTracking,
): number {
  if (rawValue.trim() === "") {
    throw new Error("Enter a progress value.");
  }

  const value = Number(rawValue);

  if (!Number.isFinite(value)) {
    throw new Error("Enter a valid number.");
  }

  return validateHabitRecordValue(value, tracking);
}

export function createHabitConfigurationDraft(
  payload: HabitConfigurationPayload,
): CollaborativeMutationDraft {
  return {
    operation: HABIT_CONFIGURATION_OPERATION,
    payload:
      collaborativeHabitConfigurationSchema.parse(payload),
  };
}

export function createHabitProgressDraft(
  payload: HabitProgressPayload,
  tracking: SharedHabitTracking,
): CollaborativeMutationDraft {
  const validated = collaborativeHabitProgressSchema.parse(
    payload,
  );

  validateHabitRecordValue(validated.value, tracking);

  return {
    operation: HABIT_PROGRESS_OPERATION,
    payload: validated,
  };
}

export function createHabitCorrectionDraft(
  payload: HabitCorrectionPayload,
  tracking: SharedHabitTracking,
): CollaborativeMutationDraft {
  const validated = collaborativeHabitCorrectionSchema.parse(
    payload,
  );

  validateHabitRecordValue(validated.value, tracking);

  return {
    operation: HABIT_CORRECTION_OPERATION,
    payload: validated,
  };
}
