import {
  progressPayload,
} from "../../shared/collaboration/growthLearningCollaboration";

export function formatGrowthLearningPercentage(
  basisPoints: number,
): string {
  return String(basisPoints / 100);
}

export function parseGrowthLearningPercentage(
  value: string,
): number {
  const normalized = value.trim();

  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    throw new Error(
      "Enter a percentage with up to two decimal places.",
    );
  }

  const percentage = Number(normalized);

  if (percentage < 0 || percentage > 100) {
    throw new Error(
      "Progress must be between 0 and 100 percent.",
    );
  }

  return Math.round(percentage * 100);
}

export function buildGrowthLearningProgressDraft(
  expectedVersion: number,
  currentBasisPoints: number,
  percentage: string,
) {
  const progressBasisPoints =
    parseGrowthLearningPercentage(percentage);

  if (progressBasisPoints === currentBasisPoints) {
    throw new Error("Enter a different progress value.");
  }

  return {
    operation: "progress.update",
    payload: progressPayload.parse({
      expectedVersion,
      progressBasisPoints,
    }),
  };
}
