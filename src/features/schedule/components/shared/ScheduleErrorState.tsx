"use client";

import {
  AlertCircle,
  RefreshCw,
  X,
} from "lucide-react";

/* =========================================================
   Component properties
========================================================= */

interface ScheduleErrorStateProps {
  compact?: boolean;

  title?: string;

  message?: string;

  retrying?: boolean;

  onRetry: () => Promise<void>;

  onDismiss?: () => void;
}

/* =========================================================
   Retry button
========================================================= */

interface RetryButtonProps {
  retrying: boolean;

  onRetry: () => Promise<void>;
}

function RetryButton({
  retrying,
  onRetry,
}: RetryButtonProps) {
  return (
    <button
      type="button"
      disabled={retrying}
      aria-busy={retrying}
      onClick={() => void onRetry()}
      className="
        inline-flex min-h-11
        items-center justify-center gap-2
        rounded-xl
        border border-border
        bg-surface
        px-4 py-2.5
        text-sm font-semibold
        text-foreground

        transition-colors
        hover:bg-surface-secondary

        focus-visible:outline-2
        focus-visible:outline-offset-2
        focus-visible:outline-primary

        disabled:cursor-not-allowed
        disabled:opacity-60

        motion-reduce:transition-none
      "
    >
      <RefreshCw
        size={16}
        aria-hidden="true"
        className={
          retrying
            ? "motion-safe:animate-spin"
            : undefined
        }
      />

      <span>
        {retrying ? "Retrying..." : "Try again"}
      </span>
    </button>
  );
}

/* =========================================================
   Schedule error state
========================================================= */

export default function ScheduleErrorState({
  compact = false,
  title,
  message,
  retrying = false,
  onRetry,
  onDismiss,
}: ScheduleErrorStateProps) {
  const resolvedTitle =
    title ??
    (compact
      ? "Something needs your attention"
      : "We couldn't load your schedule");

  const resolvedMessage =
    message ??
    (compact
      ? "Something went wrong while updating your schedule. Try refreshing to resolve the issue."
      : "Your schedule is temporarily unavailable. Please check your connection and try again.");

  /* =======================================================
     Compact error notification
  ======================================================= */

  if (compact) {
    return (
      <div
        className="
          relative
          rounded-2xl
          border border-danger/25
          bg-danger/5
          p-4
          sm:p-5
        "
      >
        <div
          className="
            flex flex-col gap-4
            sm:flex-row
            sm:items-center
            sm:justify-between
          "
        >
          {/* Error information */}

          <div
            className="
              flex min-w-0 flex-1
              items-start gap-3
            "
          >
            <div
              className="
                flex h-10 w-10 shrink-0
                items-center justify-center
                rounded-xl
                bg-danger/10
                text-danger
              "
            >
              <AlertCircle
                size={21}
                aria-hidden="true"
              />
            </div>

            <div
              role="alert"
              className="min-w-0 flex-1"
            >
              <h2
                className="
                  text-sm font-semibold
                  text-foreground
                "
              >
                {resolvedTitle}
              </h2>

              <p
                className="
                  mt-1
                  text-sm leading-relaxed
                  text-muted
                "
              >
                {resolvedMessage}
              </p>
            </div>
          </div>

          {/* Error actions */}

          <div
            className="
              flex shrink-0
              flex-wrap items-center
              gap-2
            "
          >
            <RetryButton
              retrying={retrying}
              onRetry={onRetry}
            />

            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                disabled={retrying}
                aria-label="Dismiss schedule error"
                className="
                  inline-flex h-11 w-11
                  items-center justify-center
                  rounded-xl
                  text-muted

                  transition-colors
                  hover:bg-surface-secondary
                  hover:text-foreground

                  focus-visible:outline-2
                  focus-visible:outline-offset-2
                  focus-visible:outline-primary

                  disabled:cursor-not-allowed
                  disabled:opacity-50

                  motion-reduce:transition-none
                "
              >
                <X
                  size={19}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  /* =======================================================
     Full-page error state
  ======================================================= */

  return (
    <div
      className="
        mx-auto w-full max-w-7xl
        pb-8
      "
    >
      <section
        aria-labelledby="schedule-error-title"
        className="
          relative isolate
          flex min-h-100
          flex-col items-center
          justify-center
          overflow-hidden
          rounded-3xl
          border border-border
          bg-surface
          px-6 py-16
          text-center
          shadow-sm
          sm:min-h-120
          sm:px-10
        "
      >
        {/* Decorative background */}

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
              h-72 w-72
              rounded-full
              bg-primary/5
              blur-3xl
            "
          />

          <div
            className="
              absolute -bottom-24 -left-24
              h-72 w-72
              rounded-full
              bg-danger/5
              blur-3xl
            "
          />
        </div>

        {/* Error icon */}

        <div
          className="
            relative
            mb-6
            flex h-24 w-24
            items-center justify-center
            rounded-3xl
            border border-danger/20
            bg-danger/10
            text-danger
          "
        >
          <AlertCircle
            size={42}
            strokeWidth={1.5}
            aria-hidden="true"
          />
        </div>

        {/* Error information */}

        <div
          role="alert"
          className="relative max-w-md"
        >
          <span
            className="
              mb-3 block
              text-xs font-semibold
              uppercase tracking-widest
              text-danger
            "
          >
            Schedule unavailable
          </span>

          <h1
            id="schedule-error-title"
            className="
              font-display
              text-2xl font-semibold
              tracking-tight
              text-foreground
              sm:text-3xl
            "
          >
            {resolvedTitle}
          </h1>

          <p
            className="
              mt-4
              text-sm leading-relaxed
              text-muted
              sm:text-base
            "
          >
            {resolvedMessage}
          </p>
        </div>

        {/* Recovery action */}

        <div className="relative mt-8">
          <RetryButton
            retrying={retrying}
            onRetry={onRetry}
          />
        </div>

        {/* Supporting information */}

        <p
          className="
            relative mt-6
            max-w-sm
            text-xs leading-relaxed
            text-muted
          "
        >
          If the problem persists, check your internet
          connection or try again in a few moments.
        </p>
      </section>
    </div>
  );
}