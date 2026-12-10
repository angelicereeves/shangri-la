"use client";

import { useState } from "react";

import {
  History,
  RefreshCw,
  LoaderCircle,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
} from "lucide-react";

import type { Goal } from "@/types/goals";

import { useGoalActivity } from "../hooks/useGoalActivity";

import {
  formatGoalDate,
} from "../utils/goalPresentation";

interface GoalsHistoryProps {
  goals: Goal[];
  onOpen: (goal: Goal) => void;
}

const PAGE_SIZE = 15;

const eventLabels: Record<string, string> = {
  goal_created: "Goal created",
  goal_status_changed: "Goal status changed",
  goal_completed: "Goal completed",
  goal_reopened: "Goal reopened",
  milestone_status_changed: "Milestone status changed",
  milestone_completed: "Milestone completed",
  action_status_changed: "Action status changed",
  progress_recorded: "Progress recorded",
  progress_corrected: "Progress corrected",
  configuration_changed: "Configuration updated",
  measurement_changed: "Measurement updated",
  planning_changed: "Planning updated",
  structure_changed: "Goal structure updated",
  action_moved: "Action moved",
  goal_archived: "Goal archived",
  goal_restored: "Goal restored",
  reflection_recorded: "Reflection recorded",
  check_in_recorded: "Check-in recorded",
  review_recorded: "Review recorded",
  occurrence_generated: "Occurrence generated",
};

function humanize(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

const inputClass =
  "min-h-11 w-full rounded-xl border border-primary/20 bg-background px-3 py-2 text-sm text-foreground";

export default function GoalsHistory({
  goals,
  onOpen,
}: GoalsHistoryProps) {
  const activity = useGoalActivity();

  const [goalId, setGoalId] = useState("all");
  const [category, setCategory] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(1);

  const items = activity.data ?? [];

  const categories = [
    ...new Set(items.map(({ event }) => event.category)),
  ].sort();

  const invalidRange = Boolean(
    startDate && endDate && startDate > endDate,
  );

  const filtered = invalidRange
    ? []
    : items.filter(({ goal, event }) =>
        (goalId === "all" || goal.id === goalId) &&
        (category === "all" || event.category === category) &&
        (!startDate || event.effectiveDateKey >= startDate) &&
        (!endDate || event.effectiveDateKey <= endDate),
      );

  const totalPages = Math.max(
    1,
    Math.ceil(filtered.length / PAGE_SIZE),
  );

  const currentPage = Math.min(page, totalPages);

  const visible = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  function resetFilters() {
    setGoalId("all");
    setCategory("all");
    setStartDate("");
    setEndDate("");
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-primary/15 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-primary/10 p-3 text-primary">
              <History className="h-5 w-5" />
            </div>

            <div>
              <h2 className="text-lg font-semibold">
                Goal activity
              </h2>
              <p className="text-sm text-muted">
                Explore your progress and accomplishments.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={activity.refresh}
            disabled={activity.loading}
            className="inline-flex items-center gap-2 rounded-xl border border-primary/20 px-4 py-2 text-sm text-primary disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <label className="space-y-2 text-sm">
            <span className="font-medium">Goal</span>
            <select
              className={inputClass}
              value={goalId}
              onChange={(event) => {
                setGoalId(event.target.value);
                setPage(1);
              }}
            >
              <option value="all">All goals</option>
              {goals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                  {goal.archivedAt ? " (Archived)" : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-2 text-sm">
            <span className="font-medium">Activity</span>
            <select
              className={inputClass}
              value={category}
              onChange={(event) => {
                setCategory(event.target.value);
                setPage(1);
              }}
            >
              <option value="all">All activity</option>
              {categories.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-2 text-sm">
            <span className="font-medium">From</span>
            <input
              type="date"
              className={inputClass}
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value);
                setPage(1);
              }}
            />
          </label>

          <label className="space-y-2 text-sm">
            <span className="font-medium">To</span>
            <input
              type="date"
              className={inputClass}
              value={endDate}
              onChange={(event) => {
                setEndDate(event.target.value);
                setPage(1);
              }}
            />
          </label>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-sm text-muted">
            {activity.loading
              ? "Loading activity..."
              : `${filtered.length} activities`}
          </p>

          <button
            type="button"
            onClick={resetFilters}
            className="text-sm font-medium text-primary"
          >
            Reset filters
          </button>
        </div>

        {invalidRange && (
          <p role="alert" className="mt-3 text-sm text-danger">
            The start date must not be after the end date.
          </p>
        )}
      </section>

      {activity.loading ? (
        <div
          role="status"
          className="flex min-h-48 items-center justify-center gap-3 text-muted"
        >
          <LoaderCircle className="h-5 w-5 animate-spin text-primary" />
          Loading goal history...
        </div>
      ) : activity.error ? (
        <section
          role="alert"
          className="rounded-2xl border border-danger/20 p-6 text-center"
        >
          <AlertCircle className="mx-auto h-6 w-6 text-danger" />
          <p className="mt-3 font-medium">
            Unable to load goal history
          </p>
          <p className="mt-2 text-sm text-muted">
            {activity.error}
          </p>
          <button
            type="button"
            onClick={activity.refresh}
            className="mt-4 text-sm font-medium text-primary"
          >
            Try again
          </button>
        </section>
      ) : visible.length === 0 ? (
        <section className="rounded-2xl border border-primary/15 p-10 text-center">
          <History className="mx-auto h-8 w-8 text-primary" />
          <h3 className="mt-4 font-semibold">
            No matching activity
          </h3>
          <p className="mt-2 text-sm text-muted">
            Goal activity will appear here as you work toward
            your goals.
          </p>
        </section>
      ) : (
        <>
          <div className="space-y-3">
            {visible.map(({ goal, event }) => (
              <article
                key={`${goal.id}:${event.id}`}
                className="flex items-start gap-4 rounded-2xl border border-primary/15 p-4 sm:p-5"
              >
                <div className="shrink-0 rounded-xl bg-primary/10 p-3 text-primary">
                  <History className="h-4 w-4" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">
                      {eventLabels[event.type] ??
                        humanize(event.type)}
                    </h3>

                    <span className="rounded-full bg-primary/10 px-2 py-1 text-xs text-primary">
                      {humanize(event.category)}
                    </span>
                  </div>

                  <p className="mt-1 break-words text-sm text-muted">
                    {goal.title}
                    {goal.archivedAt ? " · Archived" : ""}
                  </p>

                  {event.resultingStatus && (
                    <p className="mt-2 text-sm">
                      {event.previousStatus
                        ? `${humanize(event.previousStatus)} → `
                        : ""}
                      {humanize(event.resultingStatus)}
                    </p>
                  )}

                  <p className="mt-2 text-xs text-muted">
                    {formatGoalDate(event.effectiveDateKey)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onOpen(goal)}
                  aria-label={`Open ${goal.title}`}
                  className="shrink-0 rounded-xl p-2 text-primary hover:bg-primary/10"
                >
                  <ArrowUpRight className="h-5 w-5" />
                </button>
              </article>
            ))}
          </div>

          <nav
            aria-label="Goal history pages"
            className="flex items-center justify-between gap-3"
          >
            <button
              type="button"
              disabled={currentPage === 1}
              onClick={() => setPage(currentPage - 1)}
              className="inline-flex items-center gap-1 rounded-xl border border-primary/20 px-3 py-2 text-sm disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </button>

            <span className="text-sm text-muted">
              {currentPage} of {totalPages}
            </span>

            <button
              type="button"
              disabled={currentPage === totalPages}
              onClick={() => setPage(currentPage + 1)}
              className="inline-flex items-center gap-1 rounded-xl border border-primary/20 px-3 py-2 text-sm disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </nav>
        </>
      )}
    </div>
  );
}
