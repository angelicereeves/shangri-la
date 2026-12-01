"use client";

import { useId } from "react";

import {
  CalendarDays,
  CalendarPlus,
  ListTodo,
  LayoutTemplate,
  History,
  SearchX,
  Plus,
  ArrowRight,
  LoaderCircle,
  type LucideIcon,
} from "lucide-react";

/* =========================================================
   Empty state variants
========================================================= */

export type ScheduleEmptyStateVariant =
  | "no-schedule"
  | "no-activities"
  | "no-templates"
  | "no-history"
  | "no-results";

/* =========================================================
   Component properties
========================================================= */

interface EmptyStateAction {
  label: string;

  onClick: () => void;

  icon?: LucideIcon;

  disabled?: boolean;

  loading?: boolean;
}

interface ScheduleEmptyStateProps {
  variant: ScheduleEmptyStateVariant;

  title?: string;

  description?: string;

  icon?: LucideIcon;

  primaryAction?: EmptyStateAction;

  secondaryAction?: EmptyStateAction;

  compact?: boolean;

  className?: string;
}

/* =========================================================
   Empty state configuration
========================================================= */

interface EmptyStateContent {
  title: string;

  description: string;

  eyebrow: string;

  icon: LucideIcon;
}

const EMPTY_STATE_CONTENT: Record<
  ScheduleEmptyStateVariant,
  EmptyStateContent
> = {
  "no-schedule": {
    title: "A fresh start awaits.",

    description:
      "There is no schedule assigned to this day yet. Create a personalized schedule or choose an existing template to get started.",

    eyebrow: "Make today meaningful",

    icon: CalendarPlus,
  },

  "no-activities": {
    title: "Make room for what matters.",

    description:
      "Your schedule doesn't have any activities yet. Add something that supports your goals, responsibilities, or personal wellbeing.",

    eyebrow: "Build your day",

    icon: ListTodo,
  },

  "no-templates": {
    title: "Good days begin with good routines.",

    description:
      "Create reusable schedule templates to simplify your planning and build routines that fit your lifestyle.",

    eyebrow: "Create lasting habits",

    icon: LayoutTemplate,
  },

  "no-history": {
    title: "Every journey starts somewhere.",

    description:
      "Your schedule history will appear here as daily records are created. Over time, you'll be able to reflect on your consistency and progress.",

    eyebrow: "Your story is unfolding",

    icon: History,
  },

  "no-results": {
    title: "No matching results.",

    description:
      "We couldn't find anything matching your current search or filters. Try adjusting your selections.",

    eyebrow: "Nothing found",

    icon: SearchX,
  },
};

/* =========================================================
   Empty state action button
========================================================= */

interface EmptyStateActionButtonProps {
  action: EmptyStateAction;

  primary?: boolean;
}

function EmptyStateActionButton({
  action,
  primary = false,
}: EmptyStateActionButtonProps) {
  const {
    label,
    onClick,
    icon,
    disabled = false,
    loading = false,
  } = action;

  const Icon = loading
    ? LoaderCircle
    : icon ?? (primary ? Plus : ArrowRight);

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      aria-busy={loading}
      className={`
        inline-flex min-h-11
        items-center justify-center gap-2
        rounded-xl border
        px-5 py-3
        text-sm font-semibold

        transition-colors duration-200

        focus-visible:outline-2
        focus-visible:outline-offset-2
        focus-visible:outline-primary

        disabled:cursor-not-allowed
        disabled:opacity-60

        motion-reduce:transition-none

        ${
          primary
            ? `
              border-primary/25
              bg-primary/10
              text-primary
              hover:bg-primary/20
            `
            : `
              border-border
              bg-surface
              text-foreground
              hover:bg-surface-secondary
            `
        }
      `}
    >
      <Icon
        size={17}
        aria-hidden="true"
        className={
          loading
            ? "shrink-0 motion-safe:animate-spin"
            : "shrink-0"
        }
      />

      <span>{label}</span>
    </button>
  );
}

/* =========================================================
   Schedule empty state
========================================================= */

export default function ScheduleEmptyState({
  variant,
  title,
  description,
  icon,
  primaryAction,
  secondaryAction,
  compact = false,
  className = "",
}: ScheduleEmptyStateProps) {
  const headingId = useId();

  const descriptionId = useId();

  const content = EMPTY_STATE_CONTENT[variant];

  const Icon = icon ?? content.icon;

  const resolvedTitle = title ?? content.title;

  const resolvedDescription =
    description ?? content.description;

  const hasActions = Boolean(
    primaryAction || secondaryAction
  );

  return (
    <section
      aria-labelledby={headingId}
      aria-describedby={descriptionId}
      className={`
        relative isolate
        flex flex-col items-center
        justify-center
        overflow-hidden
        rounded-3xl
        border border-border
        bg-surface
        text-center
        shadow-sm

        ${
          compact
            ? "px-5 py-10 sm:px-6 sm:py-12"
            : "min-h-96 px-6 py-14 sm:px-10 sm:py-20"
        }

        ${className}
      `}
    >
      {/* ================================================
          Decorative background
      ================================================ */}

      {!compact && (
        <div
          aria-hidden="true"
          className="
            pointer-events-none
            absolute inset-0
            overflow-hidden
          "
        >
          <div
            className="
              absolute -right-24 -top-24
              h-80 w-80
              rounded-full
              bg-primary/5
              blur-3xl
            "
          />

          <div
            className="
              absolute -bottom-24 -left-24
              h-80 w-80
              rounded-full
              bg-primary/5
              blur-3xl
            "
          />

          <CalendarDays
            strokeWidth={0.5}
            className="
              absolute -bottom-16 -right-12
              h-72 w-72
              rotate-[-12deg]
              text-primary/5
              sm:h-96 sm:w-96
            "
          />
        </div>
      )}

      {/* ================================================
          Empty state content
      ================================================ */}

      <div
        className="
          relative z-10
          mx-auto flex w-full max-w-lg
          flex-col items-center
        "
      >
        {/* Decorative icon */}

        <div
          className={`
            relative
            flex items-center justify-center
            rounded-3xl
            border border-primary/15
            bg-primary/10
            text-primary

            ${
              compact
                ? "mb-5 h-16 w-16"
                : "mb-7 h-24 w-24 sm:h-28 sm:w-28"
            }
          `}
        >
          <Icon
            size={compact ? 28 : 44}
            strokeWidth={1.5}
            aria-hidden="true"
          />

          {!compact && (
            <>
              <span
                aria-hidden="true"
                className="
                  absolute -right-2 -top-2
                  h-4 w-4
                  rounded-full
                  bg-primary/20
                "
              />

              <span
                aria-hidden="true"
                className="
                  absolute -bottom-2 -left-2
                  h-3 w-3
                  rounded-full
                  bg-primary/15
                "
              />
            </>
          )}
        </div>

        {/* Eyebrow */}

        <span
          className="
            mb-3 block
            text-xs font-semibold
            uppercase tracking-widest
            text-primary
          "
        >
          {content.eyebrow}
        </span>

        {/* Heading */}

        <h2
          id={headingId}
          className={`
            font-display
            font-semibold
            tracking-tight
            text-foreground

            ${
              compact
                ? "text-xl"
                : "text-2xl sm:text-3xl"
            }
          `}
        >
          {resolvedTitle}
        </h2>

        {/* Description */}

        <p
          id={descriptionId}
          className={`
            mt-4 max-w-md
            leading-relaxed
            text-muted

            ${
              compact
                ? "text-sm"
                : "text-sm sm:text-base"
            }
          `}
        >
          {resolvedDescription}
        </p>

        {/* ==============================================
            Optional actions
        ============================================== */}

        {hasActions && (
          <div
            className="
              mt-7 flex w-full
              flex-col items-stretch
              justify-center gap-3
              sm:w-auto sm:flex-row
              sm:flex-wrap sm:items-center
            "
          >
            {primaryAction && (
              <EmptyStateActionButton
                action={primaryAction}
                primary
              />
            )}

            {secondaryAction && (
              <EmptyStateActionButton
                action={secondaryAction}
              />
            )}
          </div>
        )}
      </div>
    </section>
  );
}