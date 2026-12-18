import {
  GROWTH_LEARNING_COMPLETE_PROGRESS,
} from "@/types/growth/learning";

import type {
  GrowthLearningItem,
  GrowthLearningUnit,
  GrowthLearningProgressMode,
  GrowthLearningProgressSnapshot,
} from "@/types/growth/learning";

import type {
  GrowthLearningItemStatus,
} from "@/types/growth/lifecycle";

import {
  calculateGrowthUnitProgress,
  growthLearningProgressBasisPointsSchema,
} from "@/lib/validation/growth/learning";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Historical progress snapshots
========================================================= */

export function getGrowthLearningProgressSnapshot(
  item: GrowthLearningItem,
): GrowthLearningProgressSnapshot {
  return {
    status: item.status,
    progressMode: item.progressMode,
    progressBasisPoints: item.progressBasisPoints,
    totalUnits: item.totalUnits,
    completedUnits: item.completedUnits,
  };
}

/* =========================================================
   Authoritative unit counts
========================================================= */

export function calculateGrowthLearningUnitCounts(
  item: GrowthLearningItem,
  units: readonly GrowthLearningUnit[],
): {
  totalUnits: number;
  completedUnits: number;
} {
  const seen = new Set<string>();

  let totalUnits = 0;
  let completedUnits = 0;

  for (const unit of units) {
    if (
      unit.learningItemId !== item.id ||
      unit.userId !== item.userId ||
      seen.has(unit.id)
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Invalid learning unit collection.",
      );
    }

    seen.add(unit.id);

    if (unit.archivedAt !== undefined) {
      continue;
    }

    totalUnits++;

    if (unit.status === "completed") {
      completedUnits++;
    }
  }

  return {
    totalUnits,
    completedUnits,
  };
}

/* =========================================================
   Stored progress integrity
========================================================= */

export function assertGrowthLearningUnitProjection(
  item: GrowthLearningItem,
  units: readonly GrowthLearningUnit[],
): void {
  const counts =
    calculateGrowthLearningUnitCounts(item, units);

  if (
    item.totalUnits !== counts.totalUnits ||
    item.completedUnits !== counts.completedUnits ||
    (
      item.progressMode === "units" &&
      item.progressBasisPoints !==
        calculateGrowthUnitProgress(
          counts.completedUnits,
          counts.totalUnits,
        )
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Stored learning progress is inconsistent.",
    );
  }
}

/* =========================================================
   Progress-driven lifecycle
========================================================= */

function reconcileProgressStatus(
  item: GrowthLearningItem,
  timestamp: string,
): GrowthLearningItem {
  const candidate = { ...item };

  if (
    candidate.progressBasisPoints ===
    GROWTH_LEARNING_COMPLETE_PROGRESS
  ) {
    candidate.status = "completed";
    candidate.startedAt ??= timestamp;
    candidate.completedAt ??= timestamp;

    return candidate;
  }

  if (candidate.status === "completed") {
    candidate.status = "in-progress";
  }

  delete candidate.completedAt;

  if (
    candidate.status === "planned" &&
    candidate.progressBasisPoints > 0
  ) {
    candidate.status = "in-progress";
  }

  if (
    candidate.status === "in-progress" ||
    candidate.status === "paused"
  ) {
    candidate.startedAt ??= timestamp;
  }

  return candidate;
}

/* =========================================================
   Manual progress changes
========================================================= */

export function setGrowthLearningManualProgress(
  item: GrowthLearningItem,
  progressBasisPoints: number,
  timestamp: string,
): GrowthLearningItem {
  if (
    !growthLearningProgressBasisPointsSchema
      .safeParse(progressBasisPoints).success
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid learning progress.",
    );
  }

  if (item.progressMode !== "manual") {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Unit-based progress cannot be set manually.",
    );
  }

  if (item.status === "abandoned") {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Resume abandoned learning before updating progress.",
    );
  }

  return reconcileProgressStatus(
    {
      ...item,
      progressBasisPoints,
    },
    timestamp,
  );
}

/* =========================================================
   Unit-derived progress
========================================================= */

export function projectGrowthLearningUnits(
  item: GrowthLearningItem,
  units: readonly GrowthLearningUnit[],
  timestamp: string,
): GrowthLearningItem {
  const counts =
    calculateGrowthLearningUnitCounts(item, units);

  const candidate = {
    ...item,
    ...counts,
  };

  if (candidate.progressMode === "units") {
    candidate.progressBasisPoints =
      calculateGrowthUnitProgress(
        counts.completedUnits,
        counts.totalUnits,
      );
  }

  return reconcileProgressStatus(
    candidate,
    timestamp,
  );
}

/* =========================================================
   Measurement mode changes
========================================================= */

export function setGrowthLearningProgressMode(
  item: GrowthLearningItem,
  progressMode: GrowthLearningProgressMode,
  units: readonly GrowthLearningUnit[],
  timestamp: string,
): GrowthLearningItem {
  if (item.status === "abandoned") {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "Resume abandoned learning before changing progress mode.",
    );
  }

  assertGrowthLearningUnitProjection(item, units);

  if (item.progressMode === progressMode) {
    return { ...item };
  }

  return projectGrowthLearningUnits(
    {
      ...item,
      progressMode,
    },
    units,
    timestamp,
  );
}

/* =========================================================
   Explicit lifecycle changes
========================================================= */

export function setGrowthLearningStatus(
  item: GrowthLearningItem,
  status: GrowthLearningItemStatus,
  timestamp: string,
): GrowthLearningItem {
  if (item.status === status) {
    return { ...item };
  }

  const candidate = { ...item };

  switch (status) {
    case "planned": {
      if (
        item.startedAt !== undefined ||
        item.progressBasisPoints !== 0
      ) {
        throw new GrowthDomainError(
          "INVALID_TRANSITION",
          "Started learning cannot return to planned.",
        );
      }

      candidate.status = "planned";
      delete candidate.completedAt;

      return candidate;
    }

    case "in-progress": {
      if (
        item.progressBasisPoints ===
        GROWTH_LEARNING_COMPLETE_PROGRESS
      ) {
        throw new GrowthDomainError(
          "INVALID_TRANSITION",
          "Reduce completion progress before reopening.",
        );
      }

      candidate.status = "in-progress";
      candidate.startedAt ??= timestamp;
      delete candidate.completedAt;

      return candidate;
    }

    case "paused": {
      if (item.status !== "in-progress") {
        throw new GrowthDomainError(
          "INVALID_TRANSITION",
          "Only in-progress learning can be paused.",
        );
      }

      candidate.status = "paused";

      return candidate;
    }

    case "completed": {
      if (item.status === "abandoned") {
        throw new GrowthDomainError(
          "INVALID_TRANSITION",
          "Resume abandoned learning before completing it.",
        );
      }

      if (
        item.progressMode === "units" &&
        item.progressBasisPoints !==
          GROWTH_LEARNING_COMPLETE_PROGRESS
      ) {
        throw new GrowthDomainError(
          "INVALID_TRANSITION",
          "Complete all active learning units first.",
        );
      }

      candidate.progressBasisPoints =
        GROWTH_LEARNING_COMPLETE_PROGRESS;

      return reconcileProgressStatus(
        candidate,
        timestamp,
      );
    }

    case "abandoned": {
      if (item.status === "completed") {
        throw new GrowthDomainError(
          "INVALID_TRANSITION",
          "Completed learning cannot be abandoned.",
        );
      }

      candidate.status = "abandoned";

      return candidate;
    }
  }
}
