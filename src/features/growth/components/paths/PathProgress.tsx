import type {
  GrowthPathProgress,
} from "@/types/growth/paths";

import {
  getPathProgressPercent,
} from "../../shared/pathPresentation";

interface Props {
  progress: GrowthPathProgress;
}

export default function PathProgress({
  progress,
}: Props) {
  const percent = getPathProgressPercent(progress);

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-muted">
          {progress.completedSteps} of {progress.totalSteps} steps completed
        </span>

        <span className="font-semibold text-primary">
          {Math.round(percent)}%
        </span>
      </div>

      <div
        role="progressbar"
        aria-label="Development path progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2.5 overflow-hidden rounded-full bg-primary/10"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
