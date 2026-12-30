"use client";

import type {
  NotificationFilters,
  NotificationStatusFilter,
  NotificationCategoryFilter,
} from "../shared/notificationFilters";

const statusOptions: readonly {
  value: NotificationStatusFilter;
  label: string;
}[] = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
  { value: "read", label: "Read" },
];

const categoryOptions: readonly {
  value: NotificationCategoryFilter;
  label: string;
}[] = [
  { value: "all", label: "All categories" },
  { value: "relationship", label: "Relationships" },
  { value: "sharing", label: "Sharing" },
  { value: "collaboration", label: "Collaborative activity" },
];

export function NotificationFilterControls({
  filters,
  onChange,
}: {
  filters: NotificationFilters;
  onChange: (
    filters: NotificationFilters,
  ) => void;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-5">
      <fieldset className="min-w-0">
        <legend className="mb-2 text-xs font-medium text-muted">
          Read status
        </legend>

        <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-background p-1">
          {statusOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={
                filters.status === option.value
              }
              onClick={() =>
                onChange({
                  ...filters,
                  status: option.value,
                })
              }
              className={[
                "min-h-9 flex-1 rounded-lg px-4",
                "text-sm font-medium transition-colors",
                "focus-visible:outline-2",
                "focus-visible:outline-primary",
                filters.status === option.value
                  ? "bg-primary-light text-primary"
                  : "text-muted hover:bg-current/5",
              ].join(" ")}
            >
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="flex min-w-0 flex-col gap-2">
        <span className="text-xs font-medium text-muted">
          Category
        </span>

        <select
          value={filters.category}
          onChange={(event) =>
            onChange({
              ...filters,
              category:
                event.target.value as NotificationCategoryFilter,
            })
          }
          className="
            min-h-11 w-full rounded-xl
            border border-border
            bg-background px-3
            text-sm text-foreground
            focus-visible:outline-2
            focus-visible:outline-primary
            sm:min-w-48
          "
        >
          {categoryOptions.map((option) => (
            <option
              key={option.value}
              value={option.value}
            >
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
