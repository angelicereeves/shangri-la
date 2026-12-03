"use client";

import {
  BookOpen,
  Flame,
  PenLine,
  Trophy,
  type LucideIcon,
} from "lucide-react";

import type {
  JournalStatistics as JournalStatisticsData,
} from "@/types/journal";

interface JournalStatisticsProps {
  statistics: JournalStatisticsData;
  loading?: boolean;
  historyComplete?: boolean;
  locale?: string;
}

interface StatisticCardProps {
  label: string;
  value: string;
  description: string;
  icon: LucideIcon;
  loading: boolean;
}

function StatisticCard({
  label,
  value,
  description,
  icon: Icon,
  loading,
}: StatisticCardProps) {
  return (
    <div className="surface-card relative overflow-hidden p-5 sm:p-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-primary/5"
      />

      <div className="relative">
        <div className="mb-5 flex items-center justify-between gap-3">
          <span className="text-sm font-medium text-muted">
            {label}
          </span>

          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="h-5 w-5" />
          </div>
        </div>

        {loading ? (
          <div
            aria-label="Loading statistic"
            className="mb-2 h-9 w-20 animate-pulse rounded-lg bg-surface-secondary"
          />
        ) : (
          <p className="mb-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            {value}
          </p>
        )}

        <p className="text-xs leading-relaxed text-muted sm:text-sm">
          {description}
        </p>
      </div>
    </div>
  );
}

export default function JournalStatistics({
  statistics,
  loading = false,
  historyComplete = true,
  locale = "en-US",
}: JournalStatisticsProps) {
  const formatter = new Intl.NumberFormat(locale);

  const cards = [
    {
      label: "Journal entries",
      value: formatter.format(
        statistics.publishedEntries
      ),
      description: "Moments captured and reflected on",
      icon: BookOpen,
    },
    {
      label: "Current streak",
      value: `${statistics.currentStreak} ${
        statistics.currentStreak === 1
          ? "day"
          : "days"
      }`,
      description: "Showing up for yourself",
      icon: Flame,
    },
    {
      label: "Words written",
      value: formatter.format(
        statistics.totalWords
      ),
      description: "Thoughts given a voice",
      icon: PenLine,
    },
    {
      label: "Longest streak",
      value: `${statistics.longestStreak} ${
        statistics.longestStreak === 1
          ? "day"
          : "days"
      }`,
      description: "Your personal writing record",
      icon: Trophy,
    },
  ];

  return (
    <section
      aria-label="Journal statistics"
      aria-busy={loading}
      className="space-y-3"
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {cards.map((card) => (
          <StatisticCard
            key={card.label}
            {...card}
            loading={loading}
          />
        ))}
      </div>

      {!historyComplete && !loading && (
        <p className="text-xs text-muted">
          Statistics reflect the journal entries
          currently available.
        </p>
      )}
    </section>
  );
}