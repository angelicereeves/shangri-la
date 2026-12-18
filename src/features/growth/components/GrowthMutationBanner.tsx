"use client";

import {
  AlertCircle,
  AlertTriangle,
  LoaderCircle,
  RefreshCw,
  X,
} from "lucide-react";

import {
  useGrowthMutationContext,
} from "../providers/GrowthMutationProvider";

export default function GrowthMutationBanner() {
  const {
    isSaving,
    feedback,
    hasPendingRetry,
    retryOriginal,
    clearError,
  } = useGrowthMutationContext();

  if (isSaving) {
    return (
      <div
        role="status"
        className="flex items-center gap-3 rounded-xl border border-border bg-surface p-4 text-sm"
      >
        <LoaderCircle
          className="h-5 w-5 shrink-0 animate-spin text-primary"
          aria-hidden="true"
        />

        <span>
          Saving your Growth changes...
        </span>
      </div>
    );
  }

  if (!feedback) {
    return null;
  }

  const Icon = hasPendingRetry
    ? AlertTriangle
    : AlertCircle;

  return (
    <div
      role="alert"
      className={`rounded-2xl border p-4 ${
        hasPendingRetry
          ? "border-warning/30 bg-warning/10"
          : "border-danger/30 bg-danger/5"
      }`}
    >
      <div className="flex items-start gap-3">
        <Icon
          className={`mt-0.5 h-5 w-5 shrink-0 ${
            hasPendingRetry
              ? "text-warning"
              : "text-danger"
          }`}
          aria-hidden="true"
        />

        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">
            {hasPendingRetry
              ? "Operation needs confirmation"
              : "Unable to complete operation"}
          </h3>

          <p className="mt-1 break-words text-sm text-muted">
            {feedback.message}
          </p>

          {feedback.fieldErrors.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm text-muted">
              {feedback.fieldErrors.map(
                (error, index) => (
                  <li
                    key={`${error.path.join(".")}-${index}`}
                  >
                    {error.path.length > 0 && (
                      <span className="font-medium">
                        {error.path.join(".")}:{" "}
                      </span>
                    )}

                    {error.message}
                  </li>
                ),
              )}
            </ul>
          )}

          {hasPendingRetry && (
            <>
              <p className="mt-3 text-sm text-muted">
                The original operation may already
                have been saved. Retry it to confirm
                the result without creating a
                duplicate operation.
              </p>

              <p className="mt-2 text-xs text-muted">
                Avoid refreshing or closing this page
                until the operation is resolved.
              </p>

              <button
                type="button"
                onClick={() => {
                  void retryOriginal();
                }}
                className="button-primary mt-4 inline-flex items-center gap-2"
              >
                <RefreshCw
                  className="h-4 w-4"
                  aria-hidden="true"
                />

                Retry original operation
              </button>
            </>
          )}
        </div>

        {!hasPendingRetry && (
          <button
            type="button"
            onClick={clearError}
            aria-label="Dismiss operation error"
            className="rounded-lg p-2 text-muted hover:bg-surface-secondary"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
