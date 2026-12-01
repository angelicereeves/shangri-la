"use client";

import {
  CalendarDays,
  CalendarRange,
  LayoutTemplate,
  History,
  RefreshCw,
  Sparkles,
  LoaderCircle,
} from "lucide-react";

import { useScheduleSelection } from "@/features/schedule/hooks/useScheduleSelection";

import type { ScheduleViewId } from "@/types/schedule";

/* =========================================================
   Component properties
========================================================= */

interface ScheduleHeaderProps {
  activeView: ScheduleViewId;

  saving: boolean;

  refreshing: boolean;

  onRefresh: () => Promise<void>;
}

/* =========================================================
   View configuration
========================================================= */

const VIEW_CONTENT = {
  today: {
    title: "Your Daily Schedule",

    eyebrow: "Intentional living",

    description:
      "Create balance in your day, stay connected to your goals, and make every moment meaningful.",

    icon: CalendarDays,
  },

  weekly: {
    title: "Your Week",

    eyebrow: "Plan with purpose",

    description:
      "See the bigger picture, organize your priorities, and create a balanced week ahead.",

    icon: CalendarRange,
  },

  templates: {
    title: "Schedule Templates",

    eyebrow: "Build better routines",

    description:
      "Design reusable routines that support your lifestyle, personal growth, and long-term goals.",

    icon: LayoutTemplate,
  },

  history: {
    title: "Your Journey",

    eyebrow: "Reflect and grow",

    description:
      "Celebrate your consistency, reflect on your progress, and discover how far you have come.",

    icon: History,
  },
} satisfies Record<
  ScheduleViewId,
  {
    title: string;
    eyebrow: string;
    description: string;
    icon: typeof CalendarDays;
  }
>;

/* =========================================================
   Schedule header
========================================================= */

export default function ScheduleHeader({
  activeView,
  saving,
  refreshing,
  onRefresh,
}: ScheduleHeaderProps) {
  const { today } = useScheduleSelection();

  const content = VIEW_CONTENT[activeView];

  const Icon = content.icon;

  const busy = saving || refreshing;

  /* =======================================================
     Regional date formatting
  ======================================================= */

  const formattedDate = new Intl.DateTimeFormat(
    undefined,
    {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }
  ).format(
    new Date(`${today}T12:00:00Z`)
  );

  /* =======================================================
     Header
  ======================================================= */

  return (
    <header
      className="
        relative isolate overflow-hidden
        rounded-3xl
        bg-[image:var(--theme-gradient)]
        text-white
        shadow-lg
      "
    >
      {/* Decorative background */}

      <div
        aria-hidden="true"
        className="
          pointer-events-none
          absolute inset-0
          overflow-hidden
        "
      >
        <div
          className="
            absolute -right-24 -top-32
            h-80 w-80
            rounded-full
            border border-white/10
          "
        />

        <div
          className="
            absolute -right-10 -top-20
            h-64 w-64
            rounded-full
            border border-white/10
          "
        />

        <div
          className="
            absolute -bottom-32 right-24
            h-72 w-72
            rounded-full
            bg-white/5
            blur-3xl
          "
        />

        <Icon
          strokeWidth={0.8}
          className="
            absolute -bottom-12 -right-8
            h-64 w-64
            rotate-[-12deg]
            text-white/5
            sm:h-80 sm:w-80
          "
        />
      </div>

      {/* Header content */}

      <div
        className="
          relative z-10
          flex flex-col gap-6
          p-6
          sm:p-8
          lg:flex-row
          lg:items-center
          lg:justify-between
          lg:p-10
        "
      >
        {/* Main content */}

        <div className="min-w-0 max-w-2xl">

          {/* Eyebrow */}

          <div
            className="
              mb-4
              inline-flex items-center gap-2
              rounded-full
              border border-white/20
              bg-white/10
              px-3 py-1.5
              text-xs font-semibold
              uppercase tracking-widest
              backdrop-blur-sm
            "
          >
            <Sparkles
              size={13}
              aria-hidden="true"
            />

            {content.eyebrow}
          </div>

          {/* Title */}

          <h1
            className="
              font-display
              text-3xl font-semibold
              leading-tight
              tracking-tight
              sm:text-4xl
              lg:text-5xl
            "
          >
            {content.title}
          </h1>

          {/* Description */}

          <p
            className="
              mt-3
              max-w-xl
              text-sm
              leading-relaxed
              text-white/90
              sm:text-base
            "
          >
            {content.description}
          </p>

          {/* Current date */}

          <div
            className="
              mt-6
              flex items-center gap-2.5
              text-sm font-medium
              text-white
            "
          >
            <CalendarDays
              size={17}
              aria-hidden="true"
              className="shrink-0"
            />

            <time dateTime={today}>
              {formattedDate}
            </time>
          </div>
        </div>

        {/* Header actions */}

        <div
          className="
            flex shrink-0
            flex-wrap items-center gap-3
            lg:flex-col
            lg:items-end
          "
        >
          {/* Refresh button */}

          <button
            type="button"
            disabled={busy}
            onClick={() => void onRefresh()}
            aria-label={
              refreshing
                ? "Refreshing schedule"
                : "Refresh schedule"
            }
            aria-busy={refreshing}
            className="
              inline-flex min-h-11
              items-center justify-center gap-2
              rounded-xl
              border border-white/25
              bg-white/10
              px-4 py-3
              text-sm font-semibold
              text-white
              backdrop-blur-sm
              transition-colors
              hover:bg-white/20
              focus-visible:outline-2
              focus-visible:outline-offset-4
              focus-visible:outline-white
              disabled:cursor-not-allowed
              disabled:opacity-70
              motion-reduce:transition-none
            "
          >
            <RefreshCw
              size={16}
              aria-hidden="true"
              className={
                refreshing
                  ? "motion-safe:animate-spin"
                  : undefined
              }
            />

            <span>
              {refreshing
                ? "Refreshing..."
                : "Refresh schedule"}
            </span>
          </button>

          {/* Saving indicator */}

          {saving && (
            <div
              className="
                inline-flex items-center gap-2
                rounded-full
                bg-black/20
                px-3 py-1.5
                text-xs font-medium
                text-white
              "
            >
              <LoaderCircle
                size={14}
                aria-hidden="true"
                className="motion-safe:animate-spin"
              />

              Saving changes...
            </div>
          )}
        </div>
      </div>
    </header>
  );
}