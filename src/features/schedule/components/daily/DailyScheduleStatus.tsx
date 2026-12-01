import {
  CalendarClock,
  CalendarCheck,
  CalendarDays,
  History,
  LockKeyhole,
  RefreshCw,
  LoaderCircle,
  type LucideIcon,
} from "lucide-react";

import type {
  UseDailyScheduleResult,
} from "@/features/schedule/hooks/useDailySchedule";

/* =========================================================
   Component properties
========================================================= */

interface DailyScheduleStatusProps {
  daily: UseDailyScheduleResult;
}

/* =========================================================
   Status configuration
========================================================= */

type DailyStatusTone =
  | "primary"
  | "success"
  | "neutral";

interface DailyStatusContent {
  title: string;

  description: string;

  badge: string;

  icon: LucideIcon;

  tone: DailyStatusTone;
}

/* =========================================================
   Resolve presentation status
========================================================= */

function resolveStatus(
  daily: UseDailyScheduleResult
): DailyStatusContent {
  /* =======================================================
     Finalized daily record
  ======================================================= */

  if (daily.isFinalized) {
    return {
      title: "This day is complete",

      description:
        "Your daily record has been finalized and preserved for future reflection.",

      badge: "Finalized",

      icon: LockKeyhole,

      tone: "success",
    };
  }

  /* =======================================================
     Future schedule
  ======================================================= */

  if (daily.isFuture) {
    return {
      title: "A day to look forward to",

      description:
        "Review your planned activities and prepare for the day ahead.",

      badge: "Upcoming",

      icon: CalendarClock,

      tone: "primary",
    };
  }

  /* =======================================================
     Historical daily record
  ======================================================= */

  if (daily.isPast && daily.hasRecord) {
    return {
      title: "A moment to reflect",

      description:
        "Review your recorded activities and progress from this day.",

      badge: "Historical record",

      icon: History,

      tone: "neutral",
    };
  }

  /* =======================================================
     Historical schedule projection
  ======================================================= */

  if (daily.isPast && daily.isProjection) {
    return {
      title: "An unrecorded day",

      description:
        "This schedule is based on available planning information. No daily activity record has been saved for this date.",

      badge: "Not recorded",

      icon: History,

      tone: "neutral",
    };
  }

  /* =======================================================
     Current daily record
  ======================================================= */

  if (daily.isToday && daily.hasRecord) {
    return {
      title: "Your day is underway",

      description:
        "Stay connected to your intentions and celebrate your progress, one activity at a time.",

      badge: "In progress",

      icon: CalendarCheck,

      tone: "primary",
    };
  }

  /* =======================================================
     Current schedule projection
  ======================================================= */

  if (daily.isToday && daily.isProjection) {
    return {
      title: "Today is full of possibilities",

      description:
        "Your planned routine is ready. Take the day one activity at a time.",

      badge: "Planned",

      icon: CalendarDays,

      tone: "primary",
    };
  }

  /* =======================================================
     Fallback
  ======================================================= */

  return {
    title: "Your daily schedule",

    description:
      "Review your activities and make time for what matters.",

    badge: "Schedule",

    icon: CalendarDays,

    tone: "neutral",
  };
}

/* =========================================================
   Theme-aware status styles
========================================================= */

const STATUS_STYLES = {
  primary: {
    icon: `
      border-primary/15
      bg-primary/10
      text-primary
    `,

    badge: `
      border-primary/20
      bg-primary/10
      text-primary
    `,

    dot: "bg-primary",
  },

  success: {
    icon: `
      border-success/15
      bg-success/10
      text-success
    `,

    badge: `
      border-success/20
      bg-success/10
      text-success
    `,

    dot: "bg-success",
  },

  neutral: {
    icon: `
      border-border
      bg-surface-secondary
      text-muted
    `,

    badge: `
      border-border
      bg-surface-secondary
      text-muted
    `,

    dot: "bg-muted",
  },
} satisfies Record<
  DailyStatusTone,
  {
    icon: string;
    badge: string;
    dot: string;
  }
>;

/* =========================================================
   Synchronization indicator
========================================================= */

interface SynchronizationIndicatorProps {
  saving: boolean;

  refreshing: boolean;
}

function SynchronizationIndicator({
  saving,
  refreshing,
}: SynchronizationIndicatorProps) {
  if (!saving && !refreshing) {
    return null;
  }

  const Icon = saving
    ? LoaderCircle
    : RefreshCw;

  return (
    <span
      className="
        inline-flex items-center gap-2
        rounded-full
        border border-border
        bg-surface-secondary
        px-3 py-1.5
        text-xs font-medium
        text-muted
      "
    >
      <Icon
        size={13}
        aria-hidden="true"
        className="shrink-0 motion-safe:animate-spin"
      />

      {saving
        ? "Saving changes..."
        : "Refreshing..."}
    </span>
  );
}

/* =========================================================
   Daily schedule status
========================================================= */

export default function DailyScheduleStatus({
  daily,
}: DailyScheduleStatusProps) {
  const status = resolveStatus(daily);

  const styles = STATUS_STYLES[status.tone];

  const Icon = status.icon;

  return (
    <section
      aria-label="Daily schedule status"
      className="
        relative overflow-hidden
        rounded-2xl
        border border-border
        bg-surface
        p-4 shadow-sm
        sm:p-5
      "
    >
      <div
        className="
          flex flex-col gap-4
          sm:flex-row
          sm:items-center
          sm:justify-between
        "
      >
        {/* ================================================
            Status information
        ================================================ */}

        <div
          className="
            flex min-w-0 flex-1
            items-start gap-4
            sm:items-center
          "
        >
          {/* Status icon */}

          <div
            className={`
              flex h-11 w-11 shrink-0
              items-center justify-center
              rounded-xl border
              ${styles.icon}
            `}
          >
            <Icon
              size={22}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>

          {/* Status description */}

          <div className="min-w-0">
            <h2
              className="
                text-sm font-semibold
                text-foreground
                sm:text-base
              "
            >
              {status.title}
            </h2>

            <p
              className="
                mt-1 text-sm
                leading-relaxed
                text-muted
              "
            >
              {status.description}
            </p>
          </div>
        </div>

        {/* ================================================
            Status badges
        ================================================ */}

        <div
          className="
            flex shrink-0 flex-wrap
            items-center gap-2
            sm:justify-end
          "
        >
          {/* Primary schedule status */}

          <span
            className={`
              inline-flex items-center gap-2
              rounded-full border
              px-3 py-1.5
              text-xs font-semibold
              ${styles.badge}
            `}
          >
            <span
              aria-hidden="true"
              className={`
                h-1.5 w-1.5
                shrink-0 rounded-full
                ${styles.dot}
              `}
            />

            {status.badge}
          </span>

          {/* Background synchronization */}

          <SynchronizationIndicator
            saving={daily.saving}
            refreshing={daily.refreshing}
          />
        </div>
      </div>
    </section>
  );
}