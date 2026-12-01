"use client";

/* =========================================================
   Skeleton component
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
        rounded-lg
        bg-primary/10
        ${className}
      `}
    />
  );
}

/* =========================================================
   Schedule loading state
========================================================= */

export default function ScheduleLoadingState() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="
        mx-auto w-full max-w-7xl
        space-y-6 pb-8
        sm:space-y-8
      "
    >
      <span className="sr-only">
        Loading your schedule. Please wait.
      </span>

      <div
        aria-hidden="true"
        className="
          space-y-6
          motion-safe:animate-pulse
          sm:space-y-8
        "
      >
        {/* ================================================
            Header skeleton
        ================================================ */}

        <div
          className="
            relative overflow-hidden
            rounded-3xl
            bg-[image:var(--theme-gradient)]
            p-6 shadow-lg
            sm:p-8
            lg:p-10
          "
        >
          {/* Decorative circles */}

          <div
            className="
              absolute -right-24 -top-32
              h-80 w-80 rounded-full
              border border-white/10
            "
          />

          <div
            className="
              absolute -right-10 -top-20
              h-64 w-64 rounded-full
              border border-white/10
            "
          />

          <div
            className="
              relative z-10
              flex flex-col gap-6
              lg:flex-row
              lg:items-center
              lg:justify-between
            "
          >
            <div className="w-full max-w-2xl">

              {/* Eyebrow */}

              <div
                className="
                  mb-4 h-7 w-36
                  rounded-full bg-white/15
                "
              />

              {/* Heading */}

              <div
                className="
                  h-9 w-4/5 max-w-md
                  rounded-xl bg-white/20
                  sm:h-11
                  lg:h-14
                "
              />

              {/* Description */}

              <div className="mt-4 space-y-2">
                <div
                  className="
                    h-4 w-full max-w-lg
                    rounded bg-white/15
                  "
                />

                <div
                  className="
                    h-4 w-3/5
                    rounded bg-white/15
                  "
                />
              </div>

              {/* Date */}

              <div
                className="
                  mt-6 h-5 w-48 max-w-full
                  rounded bg-white/15
                "
              />
            </div>

            {/* Refresh action */}

            <div
              className="
                h-11 w-40 shrink-0
                rounded-xl
                border border-white/20
                bg-white/10
              "
            />
          </div>
        </div>

        {/* ================================================
            Navigation skeleton
        ================================================ */}

        <div
          className="
            grid grid-cols-4 gap-1
            rounded-2xl
            border border-border
            bg-surface
            p-2 shadow-sm
            sm:gap-2 sm:p-3
          "
        >
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="
                flex min-h-20 min-w-0
                flex-col items-center
                justify-center gap-2
                rounded-xl
                px-1 py-3
                sm:min-h-24 sm:px-3
                lg:min-h-20 lg:flex-row
                lg:justify-start lg:gap-3
                lg:px-4
              "
            >
              <Skeleton
                className="
                  h-9 w-9 shrink-0
                  rounded-xl
                  sm:h-10 sm:w-10
                "
              />

              <div
                className="
                  w-full min-w-0
                  space-y-2
                "
              >
                <Skeleton
                  className="
                    mx-auto h-3 w-4/5
                    max-w-20
                    lg:mx-0
                  "
                />

                <Skeleton
                  className="
                    hidden h-2.5 w-full
                    max-w-28
                    lg:block
                  "
                />
              </div>
            </div>
          ))}
        </div>

        {/* ================================================
            Date navigation skeleton
        ================================================ */}

        <div
          className="
            flex items-center
            justify-between gap-3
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
                mx-auto h-5 w-40
                max-w-full
              "
            />

            <Skeleton
              className="
                mx-auto h-3 w-24
                max-w-full
              "
            />
          </div>

          <Skeleton
            className="
              h-11 w-11 shrink-0
              rounded-xl
            "
          />
        </div>

        {/* ================================================
            Daily content skeleton
        ================================================ */}

        <div
          className="
            grid grid-cols-1 gap-6
            xl:grid-cols-3
          "
        >
          {/* Progress overview */}

          <div
            className="
              rounded-2xl
              border border-border
              bg-surface
              p-6 shadow-sm
              xl:col-start-3 xl:row-start-1
              xl:self-start
            "
          >
            <Skeleton className="h-6 w-36" />

            <Skeleton className="mt-3 h-3 w-48 max-w-full" />

            {/* Circular progress */}

            <div className="flex justify-center py-8">
              <div
                className="
                  flex h-36 w-36
                  items-center justify-center
                  rounded-full
                  border-12 border-primary/10
                "
              >
                <div className="space-y-2">
                  <Skeleton className="h-8 w-16" />

                  <Skeleton className="mx-auto h-3 w-12" />
                </div>
              </div>
            </div>

            {/* Progress statistics */}

            <div className="grid grid-cols-2 gap-3">
              {Array.from({ length: 2 }, (_, index) => (
                <div
                  key={index}
                  className="
                    space-y-3 rounded-xl
                    bg-surface-secondary
                    p-4
                  "
                >
                  <Skeleton className="h-3 w-16 max-w-full" />

                  <Skeleton className="h-7 w-10" />
                </div>
              ))}
            </div>

            <Skeleton
              className="
                mt-5 h-2.5 w-full
                rounded-full
              "
            />
          </div>

          {/* Daily timeline */}

          <div
            className="
              rounded-2xl
              border border-border
              bg-surface
              p-5 shadow-sm
              sm:p-6
              xl:col-span-2
              xl:col-start-1 xl:row-start-1
            "
          >
            <div className="mb-6 space-y-3">
              <Skeleton className="h-6 w-44" />

              <Skeleton className="h-3 w-56 max-w-full" />
            </div>

            {/* Activity placeholders */}

            <div className="space-y-4">
              {Array.from({ length: 5 }, (_, index) => (
                <div
                  key={index}
                  className="
                    flex items-start
                    gap-3 sm:gap-4
                  "
                >
                  {/* Activity time */}

                  <div className="w-12 shrink-0 pt-4 sm:w-16">
                    <Skeleton className="h-4 w-full" />

                    <Skeleton className="mt-2 h-3 w-8" />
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
                    {/* Category icon */}

                    <Skeleton
                      className="
                        h-10 w-10 shrink-0
                        rounded-xl
                        sm:h-12 sm:w-12
                      "
                    />

                    {/* Activity information */}

                    <div className="min-w-0 flex-1 space-y-3">
                      <Skeleton className="h-4 w-3/4 max-w-48" />

                      <Skeleton className="h-3 w-full max-w-56" />

                      <Skeleton
                        className="
                          h-5 w-20 max-w-full
                          rounded-full
                        "
                      />
                    </div>

                    {/* Completion control */}

                    <Skeleton
                      className="
                        h-7 w-7 shrink-0
                        rounded-full
                      "
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}