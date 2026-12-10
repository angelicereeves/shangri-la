"use client";

import {
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import {
  AlertCircle,
  BarChart3,
  ChartNoAxesCombined,
  CalendarDays,
  Loader2,
  RefreshCw,
  Sprout,
  Trophy,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useRegionalClock } from "@/hooks/useRegionalClock";

import {
  useHabitStatistics,
} from "../hooks/useHabitStatistics";

import {
  createDefaultHabitStatisticsSelection,
  resolveHabitStatisticsSelection,
  type HabitStatisticsSelection,
} from "../utils/statisticsFilters";

import HabitStatisticsFilters from "./HabitStatisticsFilters";
import HabitStatisticsOverview from "./HabitStatisticsOverview";
import HabitCompletionTrendChart from "./HabitCompletionTrendChart";
import HabitCompletionHeatmap from "./HabitCompletionHeatmap";
import HabitIndividualStatistics from "./HabitIndividualStatistics";
import HabitStreakLeaderboard from "./HabitStreakLeaderboard";
import CollapsibleSection from "@/components/shared/CollapsibleSection";

/* =========================================================
   Component properties
========================================================= */

function subscribeToSavedPeriod(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function getServerSavedPeriod() {
  return null;
}

interface HabitsStatisticsProps {
  onCreate?: () => void;
}

/* =========================================================
   Statistics workspace
========================================================= */

export default function HabitsStatistics({
  onCreate,
}: HabitsStatisticsProps) {
  const {
    dateKey,
    locale,
  } = useRegionalClock();

  const { user } = useAuth();
  const storageKey = user
    ? "shangri-la:habits:statistics-period:" + user.uid
    : null;

  const [localSelection, setLocalSelection] = useState<{
    storageKey: string | null;
    selection: HabitStatisticsSelection;
  } | null>(null);

  const getSavedPeriod = useCallback(() => {
    if (!storageKey) return null;

    try {
      return window.localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  }, [storageKey]);

  const savedPeriod = useSyncExternalStore(
    subscribeToSavedPeriod,
    getSavedPeriod,
    getServerSavedPeriod
  );

  function changeSelectedPeriod(selection: HabitStatisticsSelection) {
    setLocalSelection({ storageKey, selection });

    if (!storageKey) return;

    try {
      window.localStorage.setItem(storageKey, JSON.stringify(selection));
    } catch {
      // Keep the selection usable when browser storage is unavailable.
    }
  }

  /* -------------------------------------------------------
     Resolve the reporting selection
  ------------------------------------------------------- */

  const selection = useMemo(() => {
    if (!dateKey) {
      return null;
    }

    try {
      const selectedPeriod =
        localSelection?.storageKey === storageKey
          ? localSelection.selection
          : savedPeriod
            ? (JSON.parse(savedPeriod) as HabitStatisticsSelection)
            : null;

      if (selectedPeriod) {
        return resolveHabitStatisticsSelection(selectedPeriod, dateKey);
      }
    } catch {
      // Use the default if the stored selection is invalid.
    }

    return createDefaultHabitStatisticsSelection(dateKey);
  }, [dateKey, localSelection, savedPeriod, storageKey]);

  /* -------------------------------------------------------
     Statistics report
  ------------------------------------------------------- */

  const {
    report,
    summary,
    loading,
    isReady,
    isEmpty,
    hasRecords,
    error,
    refresh,
  } = useHabitStatistics(selection);

  /* -------------------------------------------------------
     Workspace
  ------------------------------------------------------- */

  return (
    <div className="min-w-0 space-y-6">
      {/* Dashboard introduction */}

      <header className="relative overflow-hidden rounded-3xl border border-primary/15 bg-linear-to-br from-primary/10 via-primary/5 to-transparent p-5 sm:p-7 lg:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-primary/5 blur-3xl"
        />

        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary sm:h-14 sm:w-14">
              <ChartNoAxesCombined className="h-6 w-6 sm:h-7 sm:w-7" />
            </div>

            <div className="min-w-0">
              <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-primary">
                Your growth journey
              </p>

              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Progress worth celebrating
              </h2>

              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
                Discover how your daily choices are
                shaping your long-term growth.
                Explore your consistency, celebrate
                your milestones, and see how far
                you have come.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loading || !selection}
            onClick={refresh}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 self-start rounded-xl border border-primary/20 px-4 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              className={[
                "h-4 w-4",
                loading
                  ? "animate-spin motion-reduce:animate-none"
                  : "",
              ].join(" ")}
            />

            Refresh
          </button>
        </div>
      </header>

      {/* Reporting controls */}

      {selection && dateKey && (
        <HabitStatisticsFilters
          selection={selection}
          today={dateKey}
          locale={locale}
          onChange={changeSelectedPeriod}
        />
      )}

      {/* Loading state */}

      {(!selection || loading) && (
        <section
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-primary/10 px-5 py-16 text-center"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Loader2 className="h-7 w-7 animate-spin motion-reduce:animate-none" />
          </div>

          <h3 className="mt-5 font-semibold">
            Preparing your insights
          </h3>

          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
            Gathering your habit history and
            calculating your progress.
          </p>
        </section>
      )}

      {/* Error state */}

      {error && (
        <section
          role="alert"
          className="rounded-2xl border border-danger/20 bg-danger/5 p-5 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger">
              <AlertCircle className="h-5 w-5" />
            </div>

            <div className="min-w-0">
              <h3 className="font-semibold">
                Unable to load your statistics
              </h3>

              <p className="mt-2 wrap-break-word text-sm leading-relaxed text-muted">
                {error}
              </p>

              <button
                type="button"
                onClick={refresh}
                className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
              >
                <RefreshCw className="h-4 w-4" />

                Try again
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Empty account */}

      {isReady && isEmpty && (
        <section className="rounded-2xl border border-primary/10 bg-primary/5 px-5 py-14 text-center sm:py-20">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Sprout className="h-8 w-8" />
          </div>

          <h3 className="mt-5 text-xl font-semibold">
            Every journey starts somewhere
          </h3>

          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted">
            Create your first habit and start
            building the routines that matter to
            you. Your progress and insights will
            grow alongside you.
          </p>

          {onCreate && (
            <button
              type="button"
              onClick={onCreate}
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-medium text-on-primary transition-opacity hover:opacity-90"
            >
              <Sprout className="h-4 w-4" />

              Create a habit
            </button>
          )}
        </section>
      )}

      {/* Statistics dashboard */}

      {isReady && !isEmpty && report && (
        <div className="space-y-6">
          {/* No check-ins in selected period */}

          {!hasRecords && (
            <section className="flex items-start gap-3 rounded-2xl border border-primary/15 bg-primary/5 p-4 sm:p-5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <BarChart3 className="h-5 w-5" />
              </div>

              <div className="min-w-0">
                <h3 className="text-sm font-semibold">
                  No check-ins for this period
                </h3>

                <p className="mt-1 text-sm leading-relaxed text-muted">
                  There are no recorded check-ins
                  in the selected date range.
                  Try another reporting period
                  or start tracking your habits
                  today.
                </p>
              </div>
            </section>
          )}

          {/* Overview cards — 13G.7 */}

          <HabitStatisticsOverview
            summary={summary}
            locale={locale}
          />

          {/* Completion trends — 13G.8 */}

          <CollapsibleSection
            title="Completion trends"
            description="Track your habit completion and consistency over time."
            icon={ChartNoAxesCombined}
          >
            <HabitCompletionTrendChart
              key={JSON.stringify([
                selection?.period,
                report.startDate,
                report.endDate,
                report.today,
              ])}
              trend={report.completionTrend}
              locale={locale}
            />
          </CollapsibleSection>

          {/* Individual habit statistics — 13G.9 */}

          <CollapsibleSection
            title="Individual habit statistics"
            description="Explore your progress, consistency, streaks, and recorded achievements for each habit."
            icon={ChartNoAxesCombined}
          >
            <HabitIndividualStatistics
              items={report.items}
              locale={locale}
            />
          </CollapsibleSection>

          {/* Streak leaderboard — 13G.10 */}

<CollapsibleSection
            title="Streak leaderboard"
            description="Celebrate your consistency and recognize your personal achievements."
            icon={Trophy}
          >
            <HabitStreakLeaderboard
              items={report.items}
              locale={locale}
            />
          </CollapsibleSection>

          {/* Calendar heatmap — 13G.11 */}

          <CollapsibleSection
            title="Completion calendar"
            description="Explore your daily consistency and see how your habits add up over time."
            icon={CalendarDays}
          >
            <HabitCompletionHeatmap
              key={JSON.stringify([
                selection?.period,
                report.startDate,
                report.endDate,
                report.today,
              ])}
              heatmap={report.completionHeatmap}
              locale={locale}
            />
          </CollapsibleSection>

        </div>
      )}
    </div>
  );
}