"use client";

import {
  LayoutTemplate,
  SearchX,
  Archive,
  Plus,
} from "lucide-react";

interface TemplateEmptyStateProps {
  variant: "empty" | "filtered" | "archived";
  onCreate: () => void;
  onClearFilters: () => void;
}

export default function TemplateEmptyState({
  variant,
  onCreate,
  onClearFilters,
}: TemplateEmptyStateProps) {
  const content = {
    empty: {
      icon: LayoutTemplate,
      title: "Build routines that work for you",
      description:
        "Create reusable schedule templates that reflect your priorities, goals, and everyday routines.",
      action: "Create your first template",
    },

    filtered: {
      icon: SearchX,
      title: "No matching templates",
      description:
        "Try changing your search or filters to find the routine you're looking for.",
      action: "Clear filters",
    },

    archived: {
      icon: Archive,
      title: "No archived templates",
      description:
        "Templates you archive will appear here, ready to restore whenever you need them.",
      action: null,
    },
  }[variant];

  const Icon = content.icon;

  return (
    <section className="flex min-h-80 flex-col items-center justify-center rounded-3xl border border-border bg-surface p-8 text-center">
      <div className="flex size-20 items-center justify-center rounded-3xl bg-primary/10 text-primary">
        <Icon
          size={34}
          aria-hidden="true"
        />
      </div>

      <h2 className="mt-6 text-2xl font-semibold text-foreground">
        {content.title}
      </h2>

      <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
        {content.description}
      </p>

      {content.action && (
        <button
          type="button"
          onClick={
            variant === "empty"
              ? onCreate
              : onClearFilters
          }
          className="button-primary mt-6"
        >
          {variant === "empty" && (
            <Plus
              size={18}
              aria-hidden="true"
            />
          )}

          {content.action}
        </button>
      )}
    </section>
  );
}