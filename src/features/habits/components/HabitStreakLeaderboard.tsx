"use client";

import { useMemo, useState } from "react";

import {
  Trophy,
  Flame,
  Medal,
  CalendarDays,
  CalendarRange,
  Sprout,
  Info,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

import type {
  HabitStatisticsItem,
} from "../hooks/useHabitStatistics";

import {
  HABIT_STREAK_LEADERBOARD_MODES,
  DEFAULT_HABIT_STREAK_LEADERBOARD_MODE,
  buildHabitStreakLeaderboard,
  getHabitStreakLeaderboardTier,
  hasHabitStreakLeaderboardEntries,
  type HabitStreakLeaderboardMode,
  type HabitStreakLeaderboardEntry,
  type HabitStreakLeaderboardGroup,
} from "../utils/streakLeaderboard";

import {
  formatHabitStatisticStreak,
} from "../utils/statisticsFormatting";

import HabitVisual from "./HabitVisual";

/* =========================================================
   Component properties
========================================================= */

interface HabitStreakLeaderboardProps {
  items: readonly HabitStatisticsItem[];
  locale: string;
}

/* =========================================================
   Achievement tier styling
========================================================= */

const TIER_PRESENTATION = {
  gold: {
    badge:
      "border-yellow-500/30 bg-yellow-500/15 text-yellow-600 dark:text-yellow-400",
    row:
      "border-yellow-500/20 bg-yellow-500/5",
    progress:
      "bg-yellow-500/70",
  },

  silver: {
    badge:
      "border-current/20 bg-current/5",
    row:
      "border-primary/15 bg-primary/5",
    progress:
      "bg-primary/60",
  },

  bronze: {
    badge:
      "border-orange-500/30 bg-orange-500/15 text-orange-600 dark:text-orange-400",
    row:
      "border-orange-500/20 bg-orange-500/5",
    progress:
      "bg-orange-500/70",
  },

  standard: {
    badge:
      "border-primary/15 bg-primary/10 text-primary",
    row:
      "border-primary/10 bg-primary/5",
    progress:
      "bg-primary/50",
  },
} as const;

/* =========================================================
   Leaderboard entry
========================================================= */

interface LeaderboardEntryProps {
  entry: HabitStreakLeaderboardEntry;
  highestStreak: number;
  mode: HabitStreakLeaderboardMode;
  locale: string;
}

function LeaderboardEntry({
  entry,
  highestStreak,
  mode,
  locale,
}: LeaderboardEntryProps) {
  const { habit, statistics } = entry.item;

  const tier = getHabitStreakLeaderboardTier(
    entry.rank
  );

  const presentation =
    TIER_PRESENTATION[tier];

  const progress =
    highestStreak > 0
      ? Math.min(
          100,
          (entry.value / highestStreak) * 100
        )
      : 0;

  const formattedRank =
    new Intl.NumberFormat(locale).format(
      entry.rank
    );

  const formattedStreak =
    formatHabitStatisticStreak(
      entry.value,
      entry.unit,
      locale
    );

  const showPersonalBest =
    mode === "current" &&
    entry.isPersonalBest;

  return (
    <li
      className={`
        min-w-0 rounded-xl border p-3
        transition-colors sm:p-4
        ${presentation.row}
      `}
    >
      <div className="flex min-w-0 items-center gap-3">
        {/* Ranking position */}

        <div
          aria-label={`Rank ${formattedRank}`}
          className={`
            flex h-9 w-9 shrink-0
            flex-col items-center justify-center
            rounded-xl border
            ${presentation.badge}
          `}
        >
          {entry.rank <= 3 && (
            <Medal
              aria-hidden="true"
              className="h-3.5 w-3.5"
            />
          )}

          <span className="text-xs font-bold tabular-nums">
            {formattedRank}
          </span>
        </div>

        {/* Habit appearance */}

        <HabitVisual
          color={habit.color}
          icon={habit.icon}
          size="md"
        />

        {/* Habit information */}

        <div className="min-w-0 flex-1">
          <p className="wrap-break-word text-sm font-semibold">
            {habit.name}
          </p>

          <div className="mt-1 flex flex-wrap items-center gap-2">
            {habit.status !== "active" && (
              <span
                className="
                  rounded-full border
                  border-primary/15 px-2 py-0.5
                  text-[10px] capitalize text-muted
                "
              >
                {habit.status}
              </span>
            )}

            {showPersonalBest && (
              <span
                className="
                  inline-flex items-center gap-1
                  rounded-full bg-primary/10
                  px-2 py-0.5 text-[10px]
                  font-medium text-primary
                "
              >
                <Sparkles
                  aria-hidden="true"
                  className="h-3 w-3"
                />

                Period best
              </span>
            )}
          </div>
        </div>

        {/* Streak value */}

        <div className="shrink-0 text-right">
          <p className="text-sm font-bold tabular-nums text-primary sm:text-base">
            {formattedStreak}
          </p>

          <p className="mt-1 text-[10px] text-muted">
            {mode === "current"
              ? "Current"
              : "Longest"}
          </p>
        </div>
      </div>

      {/* Relative ranking indicator */}

      <div
        aria-hidden="true"
        className="
          mt-3 h-1.5 overflow-hidden
          rounded-full bg-primary/10
        "
      >
        <div
          className={`
            h-full rounded-full
            transition-[width] duration-300
            motion-reduce:transition-none
            ${presentation.progress}
          `}
          style={{
            width: `${progress}%`,
          }}
        />
      </div>

      {/* Secondary streak information */}

      <div className="mt-2 flex flex-wrap justify-between gap-2 text-[11px] text-muted">
        <span>
          {mode === "current"
            ? "Longest streak"
            : "Current streak"}
        </span>

        <span className="font-medium tabular-nums">
          {formatHabitStatisticStreak(
            mode === "current"
              ? statistics.streaks.longest
              : statistics.streaks.current,
            entry.unit,
            locale
          )}
        </span>
      </div>
    </li>
  );
}

/* =========================================================
   Individual leaderboard group
========================================================= */

const LEADERBOARD_INITIAL_LIMIT = 5;
const LEADERBOARD_DISPLAY_INCREMENT = 5;

interface LeaderboardGroupProps {
  group: HabitStreakLeaderboardGroup;
  mode: HabitStreakLeaderboardMode;
  locale: string;
}

function LeaderboardGroup({
  group,
  mode,
  locale,
}: LeaderboardGroupProps) {
  const [visibleLimit, setVisibleLimit] =
    useState(LEADERBOARD_INITIAL_LIMIT);

  const visibleEntries = group.entries.slice(
    0,
    visibleLimit
  );

  const remainingEntries =
    group.entries.length - visibleEntries.length;

  const canShowMore = remainingEntries > 0;

  const canShowLess =
    visibleLimit > LEADERBOARD_INITIAL_LIMIT;

  const daily = group.unit === "days";

  const Icon = daily
    ? CalendarDays
    : CalendarRange;

  const numberFormatter =
    new Intl.NumberFormat(locale);

  return (
    <section
      className="
        min-w-0 space-y-4 rounded-2xl
        border border-primary/15
        bg-primary/5 p-4 sm:p-5
      "
    >
      {/* Group heading */}

      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="
              flex h-10 w-10 shrink-0
              items-center justify-center
              rounded-xl bg-primary/10
              text-primary
            "
          >
            <Icon
              aria-hidden="true"
              className="h-5 w-5"
            />
          </div>

          <div className="min-w-0">
            <h3 className="font-semibold">
              {daily
                ? "Daily streaks"
                : "Weekly streaks"}
            </h3>

            <p className="mt-1 text-xs text-muted">
              {numberFormatter.format(
                group.rankedHabits
              )}{" "}
              {group.rankedHabits === 1
                ? "ranked habit"
                : "ranked habits"}
            </p>
          </div>
        </div>

        <span
          className="
            shrink-0 rounded-full
            border border-primary/15
            bg-primary/10 px-2.5 py-1
            text-[11px] font-medium text-primary
          "
        >
          {daily ? "Days" : "Weeks"}
        </span>
      </div>

      {/* Leading streak summary */}

      {group.entries.length > 0 && (
        <div
          className="
            flex items-center gap-3
            rounded-xl border border-primary/15
            bg-linear-to-br from-primary/10
            to-transparent p-4
          "
        >
          <Flame
            aria-hidden="true"
            className="h-7 w-7 shrink-0 text-primary"
          />

          <div className="min-w-0">
            <p className="text-xs text-muted">
              Leading {mode} streak
            </p>

            <p className="mt-1 text-2xl font-bold tabular-nums text-primary">
              {formatHabitStatisticStreak(
                group.highestStreak,
                group.unit,
                locale
              )}
            </p>
          </div>
        </div>
      )}

      {/* Ranked habits */}

      {group.entries.length > 0 ? (
        <ol
          aria-label={
            daily
              ? "Daily habit streak rankings"
              : "Weekly habit streak rankings"
          }
          className="min-w-0 space-y-3"
        >
          {visibleEntries.map((entry) => (
            <LeaderboardEntry
              key={entry.item.habit.id}
              entry={entry}
              highestStreak={group.highestStreak}
              mode={mode}
              locale={locale}
            />
          ))}
        </ol>
      ) : (
        /* Empty group */

        <div
          className="
            flex min-h-52 flex-col
            items-center justify-center
            rounded-xl border border-dashed
            border-primary/20 px-5 py-8
            text-center
          "
        >
          <div
            className="
              mb-4 flex h-12 w-12
              items-center justify-center
              rounded-2xl bg-primary/10
              text-primary
            "
          >
            <Sprout
              aria-hidden="true"
              className="h-6 w-6"
            />
          </div>

          <h4 className="text-sm font-semibold">
            No {daily ? "daily" : "weekly"} streaks yet
          </h4>

          <p className="mt-2 max-w-xs text-xs leading-relaxed text-muted">
            {mode === "current"
              ? "Every completed habit period is an opportunity to begin a new streak."
              : "Keep building your routines. Your longest streaks will appear here as you make progress."}
          </p>
        </div>
      )}

      {group.entries.length > 0 && (
        <div className="space-y-3 border-t border-primary/10 pt-3">
          <p
            role="status"
            aria-live="polite"
            className="text-center text-xs text-muted"
          >
            Showing{" "}
            <span className="font-semibold text-primary">
              {numberFormatter.format(visibleEntries.length)}
            </span>
            {" "}of{" "}
            {numberFormatter.format(group.entries.length)}
            {" "}ranked habits
          </p>

          {(canShowMore || canShowLess) && (
            <div className="flex flex-wrap justify-center gap-2">
              {canShowMore && (
                <button
                  type="button"
                  onClick={() =>
                    setVisibleLimit((previous) =>
                      previous + LEADERBOARD_DISPLAY_INCREMENT
                    )
                  }
                  className="
                    inline-flex min-h-10 cursor-pointer
                    items-center justify-center gap-2
                    rounded-xl border border-primary/20
                    bg-primary/10 px-4 py-2
                    text-xs font-medium text-primary
                    transition-colors hover:bg-primary/20
                    focus-visible:outline-2
                    focus-visible:outline-primary
                  "
                >
                  <ChevronDown
                    aria-hidden="true"
                    className="h-4 w-4"
                  />

                  Show{" "}
                  {numberFormatter.format(
                    Math.min(
                      remainingEntries,
                      LEADERBOARD_DISPLAY_INCREMENT
                    )
                  )}{" "}more
                </button>
              )}

              {canShowLess && (
                <button
                  type="button"
                  onClick={() =>
                    setVisibleLimit(LEADERBOARD_INITIAL_LIMIT)
                  }
                  className="
                    inline-flex min-h-10 cursor-pointer
                    items-center justify-center gap-2
                    rounded-xl border border-primary/15
                    bg-primary/5 px-4 py-2
                    text-xs font-medium text-muted
                    transition-colors hover:bg-primary/10
                    hover:text-primary
                    focus-visible:outline-2
                    focus-visible:outline-primary
                  "
                >
                  <ChevronUp
                    aria-hidden="true"
                    className="h-4 w-4"
                  />

                  Show less
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <p className="text-xs leading-relaxed text-muted">
        {daily
          ? "Daily streaks count consecutive eligible daily tracking periods, including habits scheduled on selected days."
          : "Weekly streaks count consecutive eligible weekly tracking periods."}
      </p>
    </section>
  );
}

/* =========================================================
   Streak leaderboard
========================================================= */

export default function HabitStreakLeaderboard({
  items,
  locale,
}: HabitStreakLeaderboardProps) {
  const [mode, setMode] =
    useState<HabitStreakLeaderboardMode>(
      DEFAULT_HABIT_STREAK_LEADERBOARD_MODE
    );

  const leaderboard = useMemo(
    () =>
      buildHabitStreakLeaderboard(
        items,
        mode,
        locale
      ),
    [items, mode, locale]
  );

  const hasEntries =
    hasHabitStreakLeaderboardEntries(
      leaderboard
    );

  const numberFormatter = useMemo(
    () => new Intl.NumberFormat(locale),
    [locale]
  );

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex justify-end">
        {/* Ranking mode controls */}

        <div
          role="group"
          aria-label="Streak ranking mode"
          className="
            grid shrink-0 grid-cols-2 gap-1
            rounded-xl border border-primary/15
            bg-primary/5 p-1
          "
        >
          {HABIT_STREAK_LEADERBOARD_MODES.map(
            (option) => {
              const selected =
                mode === option.value;

              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    setMode(option.value)
                  }
                  className={`
                    inline-flex min-h-10
                    cursor-pointer items-center
                    justify-center gap-2
                    rounded-lg px-3 py-2
                    text-xs font-medium
                    transition-colors
                    focus-visible:outline-2
                    focus-visible:outline-primary
                    ${
                      selected
                        ? "bg-primary/15 text-primary"
                        : "text-muted hover:bg-primary/10 hover:text-primary"
                    }
                  `}
                >
                  {option.value === "current" ? (
                    <Flame
                      aria-hidden="true"
                      className="h-4 w-4"
                    />
                  ) : (
                    <Trophy
                      aria-hidden="true"
                      className="h-4 w-4"
                    />
                  )}

                  {option.label}
                </button>
              );
            }
          )}
        </div>
      </div>

      {/* ================================================
          Ranking summary
      ================================================ */}

      <div
        className="
          flex flex-wrap items-center
          justify-between gap-3
          border-b border-primary/10 pb-4
        "
      >
        <p
          role="status"
          aria-live="polite"
          className="text-sm text-muted"
        >
          <span className="font-semibold text-primary">
            {numberFormatter.format(
              leaderboard.totalRankedHabits
            )}
          </span>{" "}
          {leaderboard.totalRankedHabits === 1
            ? "habit"
            : "habits"}{" "}
          with a positive {mode} streak
        </p>

        <span
          className="
            inline-flex items-center gap-1.5
            rounded-full border border-primary/15
            bg-primary/5 px-3 py-1.5
            text-xs font-medium text-primary
          "
        >
          <Trophy
            aria-hidden="true"
            className="h-3.5 w-3.5"
          />

          Personal rankings
        </span>
      </div>

      {/* ================================================
          Encouraging empty state
      ================================================ */}

      {!hasEntries && (
        <div
          className="
            flex items-start gap-3
            rounded-xl border border-primary/15
            bg-primary/10 p-4
          "
        >
          <Sprout
            aria-hidden="true"
            className="mt-0.5 h-5 w-5 shrink-0 text-primary"
          />

          <div className="min-w-0">
            <p className="text-sm font-medium">
              Every streak begins with one step
            </p>

            <p className="mt-1 text-xs leading-relaxed text-muted">
              There are no positive {mode} streaks
              in this reporting period. Keep showing
              up for the habits that matter to you.
            </p>
          </div>
        </div>
      )}

      {/* ================================================
          Independent leaderboards
      ================================================ */}

      <div
        className="
          grid min-w-0 grid-cols-1
          items-start gap-4 xl:grid-cols-2
        "
      >
        <LeaderboardGroup
          key={mode + "-daily"}
          group={leaderboard.daily}
          mode={mode}
          locale={locale}
        />

        <LeaderboardGroup
          key={mode + "-weekly"}
          group={leaderboard.weekly}
          mode={mode}
          locale={locale}
        />
      </div>

      {/* ================================================
          Reporting explanation
      ================================================ */}

      <div
        className="
          flex items-start gap-2
          rounded-xl border border-primary/10
          bg-primary/5 p-3
        "
      >
        <Info
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0 text-primary"
        />

        <p className="text-xs leading-relaxed text-muted">
          Rankings reflect the selected reporting
          period, not lifetime achievements.
          Daily and weekly streaks are ranked
          separately. Equal streak lengths share
          the same rank, and paused or archived
          habits retain their historical achievements.
          Progress bars compare each streak with the
          leading streak in its group.
        </p>
      </div>
    </div>
  );
}
