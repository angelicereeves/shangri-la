import {
  CheckCircle2,
  Circle,
  CircleMinus,
  CirclePlay,
  SkipForward,
  XCircle,
} from "lucide-react";

import type { LucideIcon } from "lucide-react";

import type {
  ActivityStatus,
} from "@/types/common";

/* =========================================================
   Component types
========================================================= */

interface ActivityStatusBadgeProps {
  status: ActivityStatus;

  size?: "sm" | "md";

  showIcon?: boolean;

  className?: string;
}

interface ActivityStatusAppearance {
  label: string;

  description: string;

  icon: LucideIcon;

  className: string;
}

/* =========================================================
   Activity status appearance

   Semantic colors remain consistent across application
   themes and are independent of individual activity colors.
========================================================= */

const STATUS_APPEARANCE: Record<
  ActivityStatus,
  ActivityStatusAppearance
> = {
  pending: {
    label: "Pending",

    description:
      "This activity has not been started.",

    icon: Circle,

    className:
      "border-border bg-surface-secondary text-muted",
  },

  "in-progress": {
    label: "In Progress",

    description:
      "This activity is currently underway.",

    icon: CirclePlay,

    className:
      "border-info/20 bg-info/10 text-info",
  },

  completed: {
    label: "Completed",

    description:
      "This activity has been fully completed.",

    icon: CheckCircle2,

    className:
      "border-success/20 bg-success/10 text-success",
  },

  "partially-completed": {
    label: "Partially Completed",

    description:
      "This activity has been finished with partial completion.",

    icon: CircleMinus,

    className:
      "border-warning/20 bg-warning/10 text-warning",
  },

  skipped: {
    label: "Skipped",

    description:
      "This activity was intentionally skipped.",

    icon: SkipForward,

    className:
      "border-warning/20 bg-warning/5 text-warning",
  },

  cancelled: {
    label: "Cancelled",

    description:
      "This activity was cancelled.",

    icon: XCircle,

    className:
      "border-danger/20 bg-danger/10 text-danger",
  },
};

/* =========================================================
   Badge size configuration
========================================================= */

const BADGE_SIZES = {
  sm: {
    className:
      "gap-1 px-2 py-1 text-[10px]",

    iconSize: 12,
  },

  md: {
    className:
      "gap-1.5 px-2.5 py-1.5 text-xs",

    iconSize: 14,
  },
} as const;

/* =========================================================
   Shared status appearance helper

   Allows other schedule components to reuse the same
   status labels, descriptions, icons, and semantic colors.
========================================================= */

export function getActivityStatusAppearance(
  status: ActivityStatus
): ActivityStatusAppearance {
  return STATUS_APPEARANCE[status];
}

/* =========================================================
   Activity status badge
========================================================= */

export default function ActivityStatusBadge({
  status,
  size = "sm",
  showIcon = true,
  className = "",
}: ActivityStatusBadgeProps) {
  const appearance =
    getActivityStatusAppearance(status);

  const sizeConfiguration =
    BADGE_SIZES[size];

  const Icon = appearance.icon;

  return (
    <span
      title={appearance.description}
      className={[
        "inline-flex max-w-full items-center",
        "rounded-full border font-semibold",
        "leading-none",
        appearance.className,
        sizeConfiguration.className,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {showIcon && (
        <Icon
          size={sizeConfiguration.iconSize}
          strokeWidth={2}
          className="shrink-0"
          aria-hidden="true"
        />
      )}

      <span className="min-w-0">
        {appearance.label}
      </span>
    </span>
  );
}