import type {
  GrowthPracticeTimer,
} from "@/types/growth/practice";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthPracticeAccumulatedDurationSchema,
} from "@/lib/validation/growth/practice";

import {
  assertCanonicalGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

/* =========================================================
   Authoritative timer clock
========================================================= */

export function assertGrowthTimerTimestamp(
  timer: GrowthPracticeTimer,
  timestamp: string,
): void {
  assertCanonicalGrowthTimestamp(timestamp);

  if (timestamp < timer.updatedAt) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Timer timestamp precedes its last update.",
    );
  }
}

/* =========================================================
   Active duration calculation
========================================================= */

export function calculateGrowthTimerDuration(
  timer: GrowthPracticeTimer,
  timestamp: string,
): number {
  assertGrowthTimerTimestamp(
    timer,
    timestamp,
  );

  let duration =
    timer.accumulatedDurationMs;

  if (timer.status === "running") {
    if (timer.runningSince === undefined) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Running timer is missing its start boundary.",
      );
    }

    const elapsed =
      Date.parse(timestamp) -
      Date.parse(timer.runningSince);

    if (elapsed < 0) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Timer has a negative running interval.",
      );
    }

    duration += elapsed;
  } else if (timer.runningSince !== undefined) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Paused timer contains a running boundary.",
    );
  }

  const totalElapsed =
    Date.parse(timestamp) -
    Date.parse(timer.startedAt);

  if (
    !growthPracticeAccumulatedDurationSchema
      .safeParse(duration).success ||
    duration > totalElapsed
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid accumulated practice duration.",
    );
  }

  return duration;
}

/* =========================================================
   Pause transition
========================================================= */

export function pauseGrowthPracticeTimer(
  timer: GrowthPracticeTimer,
  timestamp: string,
): GrowthPracticeTimer {
  if (timer.status !== "running") {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Practice timer is already paused.",
    );
  }

  const candidate: GrowthPracticeTimer = {
    ...timer,

    status: "paused",

    accumulatedDurationMs:
      calculateGrowthTimerDuration(
        timer,
        timestamp,
      ),
  };

  delete candidate.runningSince;

  return candidate;
}

/* =========================================================
   Resume transition
========================================================= */

export function resumeGrowthPracticeTimer(
  timer: GrowthPracticeTimer,
  timestamp: string,
): GrowthPracticeTimer {
  if (timer.status !== "paused") {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Practice timer is already running.",
    );
  }

  calculateGrowthTimerDuration(
    timer,
    timestamp,
  );

  return {
    ...timer,
    status: "running",
    runningSince: timestamp,
  };
}

/* =========================================================
   Finish duration
========================================================= */

export function calculateGrowthTimerFinishDuration(
  timer: GrowthPracticeTimer,
  timestamp: string,
): number {
  const duration =
    calculateGrowthTimerDuration(
      timer,
      timestamp,
    );

  if (duration === 0) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "A practice session requires positive active duration.",
    );
  }

  return duration;
}
