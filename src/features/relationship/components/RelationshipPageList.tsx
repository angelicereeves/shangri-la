"use client";

import type { ReactNode } from "react";

import {
  LoaderCircle,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";

interface PageListProps<T> {
  title: string;
  emptyMessage: string;
  items: T[];
  loading: boolean;
  error: string | null;
  page: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  nextPage: () => void;
  previousPage: () => void;
  refresh: () => void;
  disabled?: boolean;
  renderItem: (item: T) => ReactNode;
}

export default function RelationshipPageList<
  T extends { id: string },
>({
  title,
  emptyMessage,
  items,
  loading,
  error,
  page,
  hasNextPage,
  hasPreviousPage,
  nextPage,
  previousPage,
  refresh,
  disabled = false,
  renderItem,
}: PageListProps<T>) {
  return (
    <section className="surface-card space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-heading text-xl font-semibold">
          {title}
        </h3>

        <button
          type="button"
          className="button-ghost"
          disabled={loading || disabled}
          onClick={refresh}
          aria-label={`Refresh ${title.toLowerCase()}`}
        >
          <RefreshCw size={17} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {loading ? (
        <div
          role="status"
          className="flex items-center justify-center gap-3 py-10 text-muted"
        >
          <LoaderCircle
            size={20}
            className="animate-spin"
            aria-hidden="true"
          />
          Loading...
        </div>
      ) : error ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>

          <button
            type="button"
            className="button-secondary"
            disabled={disabled}
            onClick={refresh}
          >
            Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="rounded-xl bg-surface-secondary p-5 text-sm text-muted">
          {emptyMessage}
        </p>
      ) : (
        <div className="space-y-3">
          {items.map(renderItem)}
        </div>
      )}

      {(hasPreviousPage || hasNextPage) && (
        <div className="flex flex-wrap items-center justify-center gap-3 border-t border-border pt-4">
          <button
            type="button"
            className="button-secondary"
            disabled={
              disabled || loading || !hasPreviousPage
            }
            onClick={previousPage}
          >
            <ChevronLeft size={16} aria-hidden="true" />
            Previous
          </button>

          <span className="text-sm text-muted">
            Page {page}
          </span>

          <button
            type="button"
            className="button-secondary"
            disabled={
              disabled || loading || !hasNextPage
            }
            onClick={nextPage}
          >
            Next
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
