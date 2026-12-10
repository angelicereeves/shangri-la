import type { ReactNode } from "react";

export function StatisticsCard({
  label,
  value,
  description,
  icon,
}: {
  label: string;
  value: string | number;
  description?: string;
  icon?: ReactNode;
}) {
  return (
    <article className="min-w-0 rounded-2xl border border-primary/15 p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-muted">
          {label}
        </p>

        {icon && (
          <div className="rounded-xl bg-primary/10 p-2.5 text-primary">
            {icon}
          </div>
        )}
      </div>

      <p className="mt-4 text-3xl font-semibold tabular-nums">
        {value}
      </p>

      {description && (
        <p className="mt-2 text-xs text-muted">
          {description}
        </p>
      )}
    </article>
  );
}

export function StatisticsSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-2xl border border-primary/15 p-5 sm:p-6">
      <h3 className="text-lg font-semibold">
        {title}
      </h3>

      {description && (
        <p className="mt-1 text-sm text-muted">
          {description}
        </p>
      )}

      <div className="mt-5">
        {children}
      </div>
    </section>
  );
}

export function StatisticsProgressBar({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  const percentage = Math.max(0, Math.min(100, value));

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percentage}
      className="h-2.5 overflow-hidden rounded-full bg-primary/10"
    >
      <div
        className="h-full rounded-full bg-primary transition-all duration-300"
        style={{ width: `${percentage}%` }}
      />
    </div>
  );
}

export function DistributionChart({
  values,
  labels,
}: {
  values: Record<string, number>;
  labels?: Record<string, string>;
}) {
  const entries = Object.entries(values)
    .sort((left, right) => right[1] - left[1]);

  const total = entries.reduce(
    (sum, [, count]) => sum + count,
    0,
  );

  if (!total) {
    return (
      <p className="py-6 text-center text-sm text-muted">
        No data available yet.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {entries.map(([key, count]) => (
        <div key={key} className="space-y-2">
          <div className="flex justify-between gap-3 text-sm">
            <span className="capitalize">
              {labels?.[key] ?? key.replaceAll("_", " ")}
            </span>

            <span className="tabular-nums text-muted">
              {count} · {Math.round(count / total * 100)}%
            </span>
          </div>

          <StatisticsProgressBar
            label={labels?.[key] ?? key.replaceAll("_", " ")}
            value={count / total * 100}
          />
        </div>
      ))}
    </div>
  );
}

export function formatStatisticPercentage(
  value: number | null,
) {
  return value === null
    ? "—"
    : `${new Intl.NumberFormat(undefined, {
        maximumFractionDigits: 1,
      }).format(value)}%`;
}
