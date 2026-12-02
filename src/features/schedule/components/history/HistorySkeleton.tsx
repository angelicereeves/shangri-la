/* =========================================================
   History loading skeleton
========================================================= */

export default function HistorySkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading schedule history"
      aria-busy="true"
      className="min-w-0 space-y-6 sm:space-y-8"
    >
      <span className="sr-only">
        Loading your historical schedule records.
      </span>

      <div
        aria-hidden="true"
        className="space-y-6 motion-safe:animate-pulse sm:space-y-8"
      >
        {/* Monthly overview */}

        <section className="space-y-4">
          <div className="space-y-2">
            <div className="h-6 w-44 rounded-lg bg-surface-secondary" />

            <div className="h-4 w-64 max-w-full rounded-lg bg-surface-secondary" />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <div
                key={index}
                className="space-y-4 rounded-2xl border border-border bg-surface p-5"
              >
                <div className="flex items-center gap-3">
                  <div className="size-10 rounded-xl bg-surface-secondary" />

                  <div className="h-4 w-28 rounded-md bg-surface-secondary" />
                </div>

                <div className="h-9 w-24 rounded-lg bg-surface-secondary" />

                <div className="h-3 w-full max-w-48 rounded-md bg-surface-secondary" />
              </div>
            ))}
          </div>
        </section>

        {/* Secondary statistics */}

        <div className="grid gap-4 lg:grid-cols-2">
          {Array.from({ length: 2 }, (_, index) => (
            <div
              key={index}
              className="space-y-5 rounded-2xl border border-border bg-surface p-5"
            >
              <div className="h-5 w-40 rounded-md bg-surface-secondary" />

              <div className="h-4 w-full max-w-64 rounded-md bg-surface-secondary" />

              <div className="h-3 rounded-full bg-surface-secondary" />

              <div className="grid grid-cols-2 gap-3">
                <div className="h-20 rounded-xl bg-surface-secondary" />

                <div className="h-20 rounded-xl bg-surface-secondary" />
              </div>
            </div>
          ))}
        </div>

        {/* Monthly calendar */}

        <section className="space-y-5 rounded-3xl border border-border bg-surface p-3 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="size-11 rounded-xl bg-surface-secondary" />

            <div className="space-y-2">
              <div className="h-5 w-36 rounded-md bg-surface-secondary" />

              <div className="h-3 w-48 max-w-full rounded-md bg-surface-secondary" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {Array.from({ length: 3 }, (_, index) => (
              <div
                key={index}
                className="h-20 rounded-xl bg-surface-secondary"
              />
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {Array.from({ length: 7 }, (_, index) => (
              <div
                key={index}
                className="mx-auto my-2 h-3 w-5 rounded bg-surface-secondary sm:w-8"
              />
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {Array.from({ length: 35 }, (_, index) => (
              <div
                key={index}
                className="min-h-16 min-w-0 rounded-xl bg-surface-secondary sm:min-h-24"
              />
            ))}
          </div>

          <div className="flex flex-wrap gap-4 border-t border-border pt-4">
            {Array.from({ length: 5 }, (_, index) => (
              <div
                key={index}
                className="flex items-center gap-2"
              >
                <div className="size-3 rounded bg-surface-secondary" />

                <div className="h-3 w-20 rounded bg-surface-secondary" />
              </div>
            ))}
          </div>
        </section>

        {/* Historical record library */}

        <section className="space-y-4">
          <div className="h-6 w-36 rounded-lg bg-surface-secondary" />

          <div className="h-12 rounded-xl border border-border bg-surface" />

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }, (_, index) => (
              <div
                key={index}
                className="space-y-5 rounded-3xl border border-border bg-surface p-5"
              >
                <div className="flex items-center gap-3">
                  <div className="size-12 rounded-2xl bg-surface-secondary" />

                  <div className="space-y-2">
                    <div className="h-4 w-28 rounded bg-surface-secondary" />

                    <div className="h-3 w-16 rounded bg-surface-secondary" />
                  </div>
                </div>

                <div className="h-6 w-40 max-w-full rounded bg-surface-secondary" />

                <div className="h-28 rounded-2xl bg-surface-secondary" />

                <div className="grid grid-cols-2 gap-2">
                  {Array.from({ length: 4 }, (_, itemIndex) => (
                    <div
                      key={itemIndex}
                      className="h-16 rounded-xl bg-surface-secondary"
                    />
                  ))}
                </div>

                <div className="h-11 rounded-xl bg-surface-secondary" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}