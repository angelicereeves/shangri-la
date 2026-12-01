/* =========================================================
   Skeleton primitive
========================================================= */

interface SkeletonProps {
  className?: string;
}

function Skeleton({
  className = "",
}: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`
        bg-primary/10
        ${className}
      `}
    />
  );
}

/* =========================================================
   Schedule status skeleton
========================================================= */

function StatusSkeleton() {
  return (
    <div
      className="
        flex items-center gap-4
        rounded-2xl
        border border-border
        bg-surface
        p-4 shadow-sm
        sm:p-5
      "
    >
      <Skeleton
        className="
          h-11 w-11 shrink-0
          rounded-xl
        "
      />

      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton
          className="
            h-4 w-36 max-w-full
            rounded-md
          "
        />

        <Skeleton
          className="
            h-3 w-64 max-w-full
            rounded-md
          "
        />
      </div>

      <Skeleton
        className="
          hidden h-7 w-24 shrink-0
          rounded-full
          sm:block
        "
      />
    </div>
  );
}

/* =========================================================
   Schedule actions skeleton
========================================================= */

function ActionsSkeleton() {
  return (
    <div
      className="
        flex flex-col gap-4
        rounded-2xl
        border border-border
        bg-surface
        p-4 shadow-sm
        sm:p-5
        lg:flex-row
        lg:items-center
        lg:justify-between
      "
    >
      <div className="space-y-2">
        <Skeleton className="h-5 w-40 rounded-md" />

        <Skeleton
          className="
            h-3 w-56 max-w-full
            rounded-md
          "
        />
      </div>

      <div
        className="
          grid grid-cols-2 gap-2
          sm:flex sm:flex-wrap
        "
      >
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton
            key={index}
            className="
              h-11 w-full rounded-xl
              sm:w-32
            "
          />
        ))}
      </div>
    </div>
  );
}

/* =========================================================
   Daily progress skeleton
========================================================= */

function ProgressSkeleton() {
  return (
    <div
      className="
        min-w-0
        rounded-2xl
        border border-border
        bg-surface
        p-6 shadow-sm
        xl:col-start-3
        xl:row-start-1
      "
    >
      {/* Section heading */}

      <div className="flex items-center gap-3">
        <Skeleton
          className="
            h-11 w-11 shrink-0
            rounded-xl
          "
        />

        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-5 w-32 rounded-md" />

          <Skeleton
            className="
              h-3 w-40 max-w-full
              rounded-md
            "
          />
        </div>
      </div>

      {/* Circular progress visualization */}

      <div className="flex justify-center py-8">
        <div
          className="
            flex h-36 w-36
            items-center justify-center
            rounded-full
            border-12 border-primary/10
            sm:h-40 sm:w-40
          "
        >
          <div className="space-y-3">
            <Skeleton className="h-9 w-16 rounded-lg" />

            <Skeleton
              className="
                mx-auto h-3 w-12
                rounded-md
              "
            />
          </div>
        </div>
      </div>

      {/* Progress summary */}

      <Skeleton
        className="
          mx-auto h-4 w-44
          max-w-full rounded-md
        "
      />

      <Skeleton
        className="
          mx-auto mt-3 h-3 w-32
          max-w-full rounded-md
        "
      />

      {/* Statistics cards */}

      <div className="mt-6 grid grid-cols-2 gap-3">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="
              min-w-0 space-y-3
              rounded-xl
              border border-border
              bg-surface-secondary
              p-4
            "
          >
            <Skeleton className="h-8 w-8 rounded-lg" />

            <Skeleton className="h-7 w-10 rounded-md" />

            <Skeleton
              className="
                h-3 w-20 max-w-full
                rounded-md
              "
            />
          </div>
        ))}
      </div>

      {/* Progress bar */}

      <Skeleton
        className="
          mt-6 h-2.5 w-full
          rounded-full
        "
      />

      <Skeleton
        className="
          mt-3 h-3 w-36
          max-w-full rounded-md
        "
      />
    </div>
  );
}

/* =========================================================
   Activity skeleton
========================================================= */

function ActivitySkeleton() {
  return (
    <div
      className="
        flex items-start gap-3
        sm:gap-4
      "
    >
      {/* Activity time */}

      <div
        className="
          w-12 shrink-0
          space-y-2 pt-4
          sm:w-16
        "
      >
        <Skeleton
          className="
            h-4 w-full
            rounded-md
          "
        />

        <Skeleton
          className="
            h-3 w-8
            rounded-md
          "
        />
      </div>

      {/* Timeline marker */}

      <div
        className="
          relative hidden
          w-4 shrink-0
          self-stretch
          sm:block
        "
      >
        <div
          className="
            absolute left-1/2
            top-0 bottom-0
            w-px -translate-x-1/2
            bg-border
          "
        />

        <div
          className="
            absolute left-1/2 top-5
            h-3 w-3
            -translate-x-1/2
            rounded-full
            border-2 border-surface
            bg-primary/25
          "
        />
      </div>

      {/* Activity card */}

      <div
        className="
          flex min-w-0 flex-1
          items-center gap-3
          rounded-xl
          border border-border
          bg-surface-secondary
          p-3 sm:p-4
        "
      >
        {/* Activity icon */}

        <Skeleton
          className="
            h-10 w-10 shrink-0
            rounded-xl
            sm:h-12 sm:w-12
          "
        />

        {/* Activity details */}

        <div className="min-w-0 flex-1 space-y-3">
          <Skeleton
            className="
              h-4 w-3/4 max-w-48
              rounded-md
            "
          />

          <Skeleton
            className="
              h-3 w-full max-w-56
              rounded-md
            "
          />

          <div className="flex flex-wrap gap-2">
            <Skeleton
              className="
                h-5 w-20 max-w-full
                rounded-full
              "
            />

            <Skeleton
              className="
                hidden h-5 w-14
                rounded-full
                sm:block
              "
            />
          </div>
        </div>

        {/* Completion control */}

        <Skeleton
          className="
            h-8 w-8 shrink-0
            rounded-full
          "
        />
      </div>
    </div>
  );
}

/* =========================================================
   Daily timeline skeleton
========================================================= */

function TimelineSkeleton() {
  return (
    <div
      className="
        min-w-0
        rounded-2xl
        border border-border
        bg-surface
        p-5 shadow-sm
        sm:p-6
        xl:col-span-2
        xl:col-start-1
        xl:row-start-1
      "
    >
      {/* Timeline heading */}

      <div
        className="
          mb-6 flex items-center
          justify-between gap-4
        "
      >
        <div className="flex min-w-0 items-center gap-3">
          <Skeleton
            className="
              h-11 w-11 shrink-0
              rounded-xl
            "
          />

          <div className="min-w-0 space-y-2">
            <Skeleton
              className="
                h-5 w-36 max-w-full
                rounded-md
              "
            />

            <Skeleton
              className="
                h-3 w-48 max-w-full
                rounded-md
              "
            />
          </div>
        </div>

        <Skeleton
          className="
            hidden h-9 w-24 shrink-0
            rounded-xl
            sm:block
          "
        />
      </div>

      {/* Timeline activities */}

      <div className="space-y-4">
        {Array.from({ length: 5 }, (_, index) => (
          <ActivitySkeleton key={index} />
        ))}
      </div>
    </div>
  );
}

/* =========================================================
   Daily schedule skeleton
========================================================= */

export default function DailyScheduleSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-w-0"
    >
      <span className="sr-only">
        Loading the selected day&apos;s schedule.
      </span>

      <div
        aria-hidden="true"
        className="
          space-y-6
          motion-safe:animate-pulse
        "
      >
        {/* Schedule status */}

        <StatusSkeleton />

        {/* Schedule management actions */}

        <ActionsSkeleton />

        {/* Daily content */}

        <div
          className="
            grid grid-cols-1
            items-start gap-6
            xl:grid-cols-3
          "
        >
          <ProgressSkeleton />

          <TimelineSkeleton />
        </div>
      </div>
    </div>
  );
}