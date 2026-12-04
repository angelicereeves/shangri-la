"use client";

import {
  CalendarDays,
  CalendarRange,
  LayoutTemplate,
  History,
  type LucideIcon,
} from "lucide-react";

import type { ScheduleViewId } from "@/types/schedule";

/* =========================================================
   Component properties
========================================================= */

interface ScheduleNavigationProps {
  activeView: ScheduleViewId;

  onViewChange: (view: ScheduleViewId) => void;
}

/* =========================================================
   Navigation configuration
========================================================= */

interface ScheduleNavigationItem {
  id: ScheduleViewId;

  label: string;

  description: string;

  icon: LucideIcon;
}

const NAVIGATION_ITEMS: readonly ScheduleNavigationItem[] = [
  {
    id: "today",
    label: "Daily",
    description: "Your day at a glance",
    icon: CalendarDays,
  },
  {
    id: "weekly",
    label: "Weekly",
    description: "Plan your week",
    icon: CalendarRange,
  },
  {
    id: "templates",
    label: "Templates",
    description: "Build your routines",
    icon: LayoutTemplate,
  },
  {
    id: "history",
    label: "History",
    description: "Reflect on progress",
    icon: History,
  },
];

/* =========================================================
   Schedule navigation
========================================================= */

export default function ScheduleNavigation({
  activeView,
  onViewChange,
}: ScheduleNavigationProps) {
  return (
    <nav
      aria-label="Schedule navigation"
      className="
        rounded-2xl
        border border-border
        bg-surface
        p-2
        shadow-sm
        sm:p-2
      "
    >
      <div
        className="
          grid grid-cols-4
          gap-1
          sm:gap-2
        "
      >
        {NAVIGATION_ITEMS.map((item) => {
          const Icon = item.icon;

          const isActive = activeView === item.id;

          return (
            <button
              key={item.id}
              type="button"
              aria-current={
                isActive ? "true" : undefined
              }
              onClick={() => {
                if (!isActive) {
                  onViewChange(item.id);
                }
              }}
              className={`
                group relative isolate
                flex min-h-16 min-w-0
                flex-col items-center
                justify-center gap-2
                overflow-hidden
                rounded-xl border
                px-1 py-2
                text-center
                transition-colors duration-200

                focus-visible:outline-2
                focus-visible:outline-offset-2
                focus-visible:outline-primary

                motion-reduce:transition-none

                sm:min-h-18
                sm:px-3

                lg:min-h-16
                lg:flex-row
                lg:justify-start
                lg:gap-3
                lg:px-3
                lg:text-left

                ${
                  isActive
                    ? `
                      border-primary/30
                      bg-primary-light
                      text-primary
                    `
                    : `
                      border-transparent
                      text-muted
                      hover:border-border
                      hover:bg-surface-secondary
                      hover:text-foreground
                    `
                }
              `}
            >
              {/* Active selection indicator */}

              {isActive && (
                <span
                  aria-hidden="true"
                  className="
                    absolute inset-x-3 bottom-0
                    h-0.5
                    rounded-t-full
                    bg-primary

                    lg:inset-y-3
                    lg:left-0
                    lg:right-auto
                    lg:h-auto
                    lg:w-0.5
                    lg:rounded-r-full
                  "
                />
              )}

              {/* Navigation icon */}

              <span
                className={`
                  flex h-9 w-9 shrink-0
                  items-center justify-center
                  rounded-xl
                  transition-colors

                  motion-reduce:transition-none

                  sm:h-10 sm:w-10

                  ${
                    isActive
                      ? `
                        bg-primary/15
                        text-primary
                      `
                      : `
                        bg-surface-secondary
                        text-muted
                        group-hover:text-foreground
                      `
                  }
                `}
              >
                <Icon
                  size={20}
                  strokeWidth={isActive ? 2 : 1.7}
                  aria-hidden="true"
                />
              </span>

              {/* Navigation content */}

              <span className="min-w-0">
                <span
                  className={`
                    block
                    text-[11px]
                    font-semibold
                    leading-tight

                    sm:text-sm

                    ${
                      isActive
                        ? "text-primary"
                        : "text-foreground"
                    }
                  `}
                >
                  {item.label}
                </span>

                <span
                  className="
                    mt-1 hidden
                    text-xs
                    leading-snug
                    text-muted
                    lg:block
                  "
                >
                  {item.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}