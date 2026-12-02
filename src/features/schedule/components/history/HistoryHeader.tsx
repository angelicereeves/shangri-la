"use client";

import {
  History,
  RefreshCw,
} from "lucide-react";

import ScheduleDateNavigator from "../shared/ScheduleDateNavigator";

/* =========================================================
   Component props
========================================================= */

interface Props {
  refreshing?: boolean;

  refreshDisabled?: boolean;

  onRefresh: () => void;
}

/* =========================================================
   History header
========================================================= */

export default function HistoryHeader({
  refreshing = false,
  refreshDisabled = false,
  onRefresh,
}: Props) {
  return (
    <header className="min-w-0 space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-4">
          <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <History
              size={27}
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <h2 className="text-2xl font-bold tracking-tight text-foreground">
              Schedule history
            </h2>

            <p className="max-w-xl text-sm leading-relaxed text-muted">
              Reflect on your accomplishments,
              explore your daily routines and
              discover how your consistency
              develops over time.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={
            refreshing ||
            refreshDisabled
          }
          className="button-secondary inline-flex shrink-0 items-center justify-center gap-2"
        >
          <RefreshCw
            size={17}
            className={
              refreshing
                ? "animate-spin"
                : undefined
            }
            aria-hidden="true"
          />

          {refreshing
            ? "Refreshing..."
            : "Refresh history"}
        </button>
      </div>

      <ScheduleDateNavigator />
    </header>
  );
}