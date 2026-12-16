import { isDeepStrictEqual } from "node:util";

import type {
  GrowthPracticeSession,
} from "@/types/growth/practice";

import type {
  GrowthPracticeRequestFor,
} from "@/lib/validation/growth/practiceMutations";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

export type GrowthPracticeSessionChanges =
  GrowthPracticeRequestFor<
    "practice.correctSession"
  >["payload"]["changes"];

/* =========================================================
   Session correction
========================================================= */

export function applyGrowthPracticeSessionChanges(
  stored: GrowthPracticeSession,
  changes: GrowthPracticeSessionChanges,
): {
  candidate: GrowthPracticeSession;
  changed: boolean;
} {
  if (stored.status !== "recorded") {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "A voided practice session must be restored before correction.",
    );
  }

  const candidate = { ...stored };

  if (changes.title !== undefined) {
    candidate.title = changes.title;
  }

  if (changes.tagIds !== undefined) {
    candidate.tagIds = [...changes.tagIds];
  }

  if (changes.skillIds !== undefined) {
    candidate.skillIds = [...changes.skillIds];
  }

  if (changes.organization === null) {
    delete candidate.organization;
  } else if (changes.organization !== undefined) {
    candidate.organization = {
      ...changes.organization,
    };
  }

  if (changes.learningItemId === null) {
    delete candidate.learningItemId;
  } else if (changes.learningItemId !== undefined) {
    candidate.learningItemId =
      changes.learningItemId;
  }

  if (changes.notes === null) {
    delete candidate.notes;
  } else if (changes.notes !== undefined) {
    candidate.notes = changes.notes;
  }

  if (changes.reflection === null) {
    delete candidate.reflection;
  } else if (changes.reflection !== undefined) {
    candidate.reflection = changes.reflection;
  }

  if (changes.startedAt !== undefined) {
    candidate.startedAt = changes.startedAt;
  }

  if (changes.endedAt !== undefined) {
    candidate.endedAt = changes.endedAt;
  }

  if (changes.durationMs !== undefined) {
    candidate.durationMs = changes.durationMs;
  }

  return {
    candidate,
    changed: !isDeepStrictEqual(
      stored,
      candidate,
    ),
  };
}

/* =========================================================
   Session lifecycle
========================================================= */

export function voidGrowthPracticeSession(
  stored: GrowthPracticeSession,
): GrowthPracticeSession {
  if (stored.status !== "recorded") {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Practice session is already voided.",
    );
  }

  return {
    ...stored,
    status: "voided",
  };
}

export function restoreGrowthPracticeSession(
  stored: GrowthPracticeSession,
): GrowthPracticeSession {
  if (stored.status !== "voided") {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Practice session is already recorded.",
    );
  }

  return {
    ...stored,
    status: "recorded",
  };
}
