"use client";

import { useId } from "react";

import {
  ChevronDown,
  Flame,
  Trophy,
  CheckCircle2,
  CalendarCheck,
  Target,
  Info,
  BarChart3,
  type LucideIcon,
} from "lucide-react";

import type {
  HabitStatisticsItem,
} from "../hooks/useHabitStatistics";

import {
  formatHabitStatisticNumber,
  formatHabitStatisticPercentage,
  formatHabitStatisticStreak,
  getHabitStatisticsTrackingLabel,
  getHabitMeasurementStatistics,
  hasHistoricalMeasurementDifference,
  hasHabitStatisticsMeasurements,
} from "../utils/statisticsFormatting";

import HabitVisual from "./HabitVisual";

/* =========================================================
   Component properties
========================================================= */

interface HabitIndividualStatisticsCardProps {
  item: HabitStatisticsItem;
  locale: string;
  expanded: boolean;
  onToggle: () => void;
}

/* =========================================================
   Lifecycle status presentation
========================================================= */

const STATUS_PRESENTATION = {
  active: {
    label: "Active",
    className:
      "border-primary/20 bg-primary/10 text-primary",
  },

  paused: {
    label: "Paused",
    className:
      "border-amber-500/20 bg-amber-500/10 text-amber-500",
  },

  archived: {
    label: "Archived",
    className:
      "border-current/10 bg-current/5 text-muted",
  },
} as const;

/* =========================================================
   Reusable detail statistic
========================================================= */

interface DetailStatisticProps {
  label: string;
  value: string;
  description?: string;
  icon?: LucideIcon;
}

function DetailStatistic({
  label,
  value,
  description,
  icon: Icon,
}: DetailStatisticProps) {
  return (
    <div
      className="
        min-w-0 rounded-xl border
        border-primary/10 bg-primary/5
        p-4
      "
    >
      <div className="flex items-center gap-2">
        {Icon && (
          <Icon
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-primary"
          />
        )}

        <p className="text-xs font-medium text-muted">
          {label}
        </p>
      </div>

      <p
        className="
          mt-2 break-words text-xl
          font-semibold tabular-nums
        "
      >
        {value}
      </p>

      {description && (
        <p className="mt-2 text-xs leading-relaxed text-muted">
          {description}
        </p>
      )}
    </div>
  );
}

/* =========================================================
   Completion progress
========================================================= */

interface CompletionProgressProps {
  rate: number | null;
  locale: string;
  habitName: string;
}

function CompletionProgress({
  rate,
  locale,
  habitName,
}: CompletionProgressProps) {
  const available =
    rate !== null &&
    Number.isFinite(rate) &&
    rate >= 0 &&
    rate <= 100;

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-muted">
          Completion rate
        </span>

        <span className="font-semibold tabular-nums text-primary">
          {formatHabitStatisticPercentage(
            rate,
            locale
          )}
        </span>
      </div>

      {available ? (
        <div
          role="progressbar"
          aria-label={`${habitName} completion rate`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={rate}
          className="
            h-2 overflow-hidden rounded-full
            bg-primary/10
          "
        >
          <div
            className="
              h-full rounded-full bg-primary
              transition-[width] duration-300
              motion-reduce:transition-none
            "
            style={{
              width: `${rate}%`,
            }}
          />
        </div>
      ) : (
        <div
          aria-label="No eligible reporting periods"
          className="
            h-2 rounded-full border
            border-dashed border-primary/30
          "
        />
      )}
    </div>
  );
}

/* =========================================================
   Individual habit statistics card
========================================================= */

export default function HabitIndividualStatisticsCard({
  item,
  locale,
  expanded,
  onToggle,
}: HabitIndividualStatisticsCardProps) {
  const panelId = useId();
  const buttonId = useId();

  const {
    habit,
    referenceRevision,
    statistics,
  } = item;

  const status =
    STATUS_PRESENTATION[habit.status];

  const tracking =
    referenceRevision?.tracking ??
    habit.tracking;

  const trackingLabel =
    getHabitStatisticsTrackingLabel(tracking);

  const historicalDifference =
    hasHistoricalMeasurementDifference(item);

  const measurements =
    expanded
      ? getHabitMeasurementStatistics(
          item,
          locale
        )
      : [];

  const hasMeasurements =
    hasHabitStatisticsMeasurements(item);

  const currentStreak =
    formatHabitStatisticStreak(
      statistics.streaks.current,
      statistics.streaks.unit,
      locale
    );

  const longestStreak =
    formatHabitStatisticStreak(
      statistics.streaks.longest,
      statistics.streaks.unit,
      locale
    );

  const formatNumber = (value: number) =>
    formatHabitStatisticNumber(
      value,
      locale
    );

  return (
    <article
      className={`
        min-w-0 overflow-hidden rounded-2xl
        border bg-primary/5
        transition-colors
        ${
          expanded
            ? "border-primary/30"
            : "border-primary/15 hover:border-primary/30"
        }
      `}
    >
      {/* ================================================
          Collapsed summary
      ================================================ */}

      <h3>
        <button
          id={buttonId}
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={onToggle}
          className="
            group block w-full min-w-0
            cursor-pointer rounded-2xl
            p-4 text-left sm:p-5
            focus-visible:outline-2
            focus-visible:-outline-offset-2
            focus-visible:outline-primary
          "
        >
          <span
            className="
              flex min-w-0 items-start
              justify-between gap-3
            "
          >
            <span className="flex min-w-0 items-center gap-3">
              <HabitVisual
                color={habit.color}
                icon={habit.icon}
                size="md"
              />

              <span className="min-w-0">
                <span
                  className="
                    block break-words text-base
                    font-semibold sm:text-lg
                  "
                >
                  {habit.name}
                </span>

                <span className="mt-1.5 flex flex-wrap items-center gap-2">
                  <span
                    className={`
                      rounded-full border px-2 py-0.5
                      text-[11px] font-medium
                      ${status.className}
                    `}
                  >
                    {status.label}
                  </span>

                  <span className="text-xs font-normal text-muted">
                    {trackingLabel}
                  </span>
                </span>
              </span>
            </span>

            <span
              className="
                flex h-9 w-9 shrink-0 items-center
                justify-center rounded-xl
                bg-primary/10 text-primary
                transition-colors
                group-hover:bg-primary/20
              "
            >
              <ChevronDown
                aria-hidden="true"
                className={`
                  h-5 w-5 transition-transform
                  duration-200
                  motion-reduce:transition-none
                  ${expanded ? "rotate-180" : ""}
                `}
              />
            </span>
          </span>
        </button>
      </h3>

      {/* ================================================
          Summary metrics
      ================================================ */}

      <div
        className="
          grid min-w-0 grid-cols-1 gap-4
          px-4 pb-5
          sm:grid-cols-[minmax(0,1fr)_auto]
          sm:items-center sm:px-5
        "
      >
        <CompletionProgress
          rate={statistics.completionRate}
          locale={locale}
          habitName={habit.name}
        />

        <div
          className="
            flex items-center gap-2
            rounded-xl border border-primary/10
            bg-primary/5 px-3 py-2
          "
        >
          <Flame
            aria-hidden="true"
            className="h-5 w-5 shrink-0 text-primary"
          />

          <div className="min-w-0">
            <p className="text-[11px] text-muted">
              Current streak
            </p>

            <p className="text-sm font-semibold tabular-nums">
              {currentStreak}
            </p>
          </div>
        </div>
      </div>

      {/* ================================================
          Expanded statistics
      ================================================ */}

      <div
        id={panelId}
        role="region"
        aria-labelledby={buttonId}
        hidden={!expanded}
      >
        {expanded && (
          <div
            className="
              space-y-5 border-t border-primary/15
              p-4 sm:p-5
            "
          >
            {/* ------------------------------------------
                Historical availability
            ------------------------------------------ */}

            {!referenceRevision && (
              <div
                className="
                  flex items-start gap-3 rounded-xl
                  border border-primary/15
                  bg-primary/5 p-4
                "
              >
                <Info
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                />

                <p className="text-sm leading-relaxed text-muted">
                  This habit did not have an effective
                  configuration during the selected
                  reporting period.
                </p>
              </div>
            )}

            {/* ------------------------------------------
                Completion statistics
            ------------------------------------------ */}

            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <CheckCircle2
                  aria-hidden="true"
                  className="h-4 w-4 text-primary"
                />

                <h4 className="text-sm font-semibold">
                  Completion and activity
                </h4>
              </div>

              <div
                className="
                  grid min-w-0 grid-cols-2 gap-3
                  xl:grid-cols-4
                "
              >
                <DetailStatistic
                  label="Completed periods"
                  value={formatNumber(
                    statistics.completedPeriods
                  )}
                />

                <DetailStatistic
                  label="Missed periods"
                  value={formatNumber(
                    statistics.missedPeriods
                  )}
                />

                <DetailStatistic
                  label="Eligible periods"
                  value={formatNumber(
                    statistics.eligiblePeriods
                  )}
                  icon={Target}
                />

                <DetailStatistic
                  label="Total check-ins"
                  value={formatNumber(
                    statistics.totalRecords
                  )}
                  icon={CalendarCheck}
                />
              </div>

              <p className="text-xs leading-relaxed text-muted">
                Completion is calculated from completed
                and missed eligible periods. Pending
                and excluded periods do not reduce
                your completion rate.
              </p>
            </section>

            {/* ------------------------------------------
                Streak statistics
            ------------------------------------------ */}

            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Flame
                  aria-hidden="true"
                  className="h-4 w-4 text-primary"
                />

                <h4 className="text-sm font-semibold">
                  Streaks
                </h4>
              </div>

              <div className="grid min-w-0 grid-cols-2 gap-3">
                <DetailStatistic
                  label="Current streak"
                  value={currentStreak}
                  icon={Flame}
                />

                <DetailStatistic
                  label="Longest streak"
                  value={longestStreak}
                  icon={Trophy}
                />
              </div>

              <p className="text-xs leading-relaxed text-muted">
                Streaks reflect the selected reporting
                period, rather than your lifetime history.
              </p>
            </section>

            {/* ------------------------------------------
                Historical measurement notice
            ------------------------------------------ */}

            {historicalDifference && (
              <div
                className="
                  flex items-start gap-3 rounded-xl
                  border border-primary/20
                  bg-primary/10 p-4
                "
              >
                <Info
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                />

                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    Historical measurement configuration
                  </p>

                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    This report uses the tracking type
                    and measurement units effective at
                    the end of the selected reporting
                    period, rather than the habit&apos;s
                    current configuration.
                  </p>
                </div>
              </div>
            )}

            {/* ------------------------------------------
                Tracking-specific measurements
            ------------------------------------------ */}

            {measurements.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <BarChart3
                    aria-hidden="true"
                    className="h-4 w-4 text-primary"
                  />

                  <h4 className="text-sm font-semibold">
                    Recorded measurements
                  </h4>
                </div>

                <div
                  className="
                    grid min-w-0 grid-cols-1 gap-3
                    sm:grid-cols-3
                  "
                >
                  {measurements.map((measurement) => (
                    <DetailStatistic
                      key={measurement.key}
                      label={measurement.label}
                      value={measurement.value}
                      description={measurement.description}
                    />
                  ))}
                </div>

                {!hasMeasurements && (
                  <p className="text-xs leading-relaxed text-muted">
                    No compatible measurement records
                    are available for this reporting
                    period.
                  </p>
                )}

                <p className="text-xs leading-relaxed text-muted">
                  Measurement statistics include only
                  recorded values compatible with the
                  reporting period&apos;s reference
                  configuration.
                </p>
              </section>
            )}
          </div>
        )}
      </div>
    </article>
  );
}