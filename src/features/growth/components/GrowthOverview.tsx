import {
  ArrowRight,
  Sprout,
} from "lucide-react";

import {
  GROWTH_NAVIGATION,
  type GrowthView,
} from "./GrowthNavigation";

interface GrowthOverviewProps {
  onNavigate: (view: GrowthView) => void;
}

export default function GrowthOverview({
  onNavigate,
}: GrowthOverviewProps) {
  return (
    <div className="min-w-0 space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-primary/15 bg-primary/5 p-6 sm:p-8">
        <div className="relative z-10 max-w-2xl">
          <p className="eyebrow mb-3 text-primary">
            Your development journey
          </p>

          <h2 className="text-2xl font-semibold sm:text-3xl">
            Become who you want to be.
          </h2>

          <p className="mt-3 text-sm leading-relaxed text-muted sm:text-base">
            Make room for curiosity, strengthen your skills,
            and take intentional steps toward your personal
            and professional aspirations.
          </p>
        </div>

        <Sprout
          className="pointer-events-none absolute -bottom-10 -right-8 h-48 w-48 text-primary/10 sm:h-64 sm:w-64"
          strokeWidth={1}
          aria-hidden="true"
        />
      </section>

      <section aria-labelledby="growth-explore-heading">
        <div className="mb-4">
          <h2
            id="growth-explore-heading"
            className="text-xl font-semibold"
          >
            Explore your growth
          </h2>

          <p className="mt-1 text-sm text-muted">
            Choose an area of development to get started.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {GROWTH_NAVIGATION.filter(
            (item) => item.id !== "overview",
          ).map(({ id, label, description, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className="group flex min-w-0 flex-col items-start rounded-2xl border border-border bg-surface p-5 text-left shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/5"
            >
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon
                  className="h-5 w-5"
                  aria-hidden="true"
                />
              </div>

              <h3 className="text-lg font-semibold">
                {label}
              </h3>

              <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">
                {description}
              </p>

              <span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-primary">
                Explore
                <ArrowRight
                  className="h-4 w-4"
                  aria-hidden="true"
                />
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
