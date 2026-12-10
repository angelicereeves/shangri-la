"use client";

import {
  Check,
  type LucideIcon,
} from "lucide-react";

interface SelectionCardProps {
  title: string;

  description?: string;

  icon?: LucideIcon;

  selected: boolean;

  onSelect: () => void;

  disabled?: boolean;

  selectionType?: "single" | "multiple";

  badge?: string;
}

export default function SelectionCard({
  title,
  description,
  icon: Icon,
  selected,
  onSelect,
  disabled = false,
  selectionType = "multiple",
  badge,
}: SelectionCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={selected}
      className={`
        group relative flex h-full w-full
        flex-col rounded-3xl border-2
        p-5 text-left transition-all
        duration-200 sm:p-6

        ${
          selected
            ? "border-primary bg-primary-light shadow-sm"
            : "border-border bg-surface hover:border-primary/40 hover:shadow-sm"
        }

        disabled:cursor-not-allowed
        disabled:opacity-50
      `}
    >
      <div className="mb-5 flex items-start justify-between gap-4">
        {Icon ? (
          <div
            className={`
              flex size-12 shrink-0
              items-center justify-center
              rounded-2xl transition-colors

              ${
                selected
                  ? "bg-primary text-on-primary"
                  : "bg-surface-secondary text-primary"
              }
            `}
          >
            <Icon
              size={24}
              strokeWidth={1.8}
            />
          </div>
        ) : (
          <div />
        )}

        <div
          aria-hidden="true"
          className={`
            flex size-6 shrink-0
            items-center justify-center
            border-2 transition-colors

            ${
              selectionType === "single"
                ? "rounded-full"
                : "rounded-lg"
            }

            ${
              selected
                ? "border-primary bg-primary text-on-primary"
                : "border-border bg-surface"
            }
          `}
        >
          {selected && (
            <Check
              size={15}
              strokeWidth={3}
            />
          )}
        </div>
      </div>

      {badge && (
        <span className="mb-3 w-fit rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-foreground">
          {badge}
        </span>
      )}

      <h3 className="text-lg font-semibold">
        {title}
      </h3>

      {description && (
        <p className="mt-2 text-sm leading-6 text-muted">
          {description}
        </p>
      )}
    </button>
  );
}