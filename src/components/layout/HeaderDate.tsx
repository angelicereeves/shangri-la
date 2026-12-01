"use client";

import {
  CalendarDays,
  Clock3,
} from "lucide-react";

import {
  useRegionalClock,
} from "@/hooks/useRegionalClock";

export default function HeaderDate() {
  const {
    ready,
    now,
    fullDate,
    compactDate,
    time,
    timezoneName,
  } = useRegionalClock();

  if (!ready || !now) {
    return (
      <div
        aria-hidden="true"
        className="
          hidden h-10 w-32 rounded-xl
          bg-surface-secondary sm:block
          xl:w-52
        "
      />
    );
  }

  return (
    <div
      className="
        hidden items-center gap-3
        sm:flex
      "
      title={`Timezone: ${timezoneName}`}
    >
      <div
        className="
          hidden size-10 shrink-0
          items-center justify-center
          rounded-xl bg-primary-light
          text-primary xl:flex
        "
      >
        <CalendarDays
          size={19}
          strokeWidth={1.8}
          aria-hidden="true"
        />
      </div>

      <div className="text-right xl:text-left">
        <time
          dateTime={now.toISOString()}
          className="
            hidden whitespace-nowrap
            text-sm font-semibold
            text-foreground xl:block
          "
        >
          {fullDate}
        </time>

        <time
          dateTime={now.toISOString()}
          className="
            whitespace-nowrap text-xs
            font-semibold text-foreground
            xl:hidden
          "
        >
          {compactDate}
        </time>

        <div
          className="
            mt-1 flex items-center
            justify-end gap-1.5
            text-xs text-muted
            xl:justify-start
          "
        >
          <Clock3
            size={12}
            strokeWidth={1.8}
            aria-hidden="true"
          />

          <time
            dateTime={now.toISOString()}
            className="tabular-nums"
          >
            {time}
          </time>
        </div>
      </div>
    </div>
  );
}