"use client";

import { useMemo, useState } from "react";

import {
  Search,
  SlidersHorizontal,
  LayoutGrid,
  List,
  Plus,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Target,
  Star,
  Pin,
  ArrowRight,
} from "lucide-react";

import type { Goal } from "@/types/goals";

import GoalCard from "./GoalCard";
import type { useGoalCategories } from "../hooks/useGoalOrganization";

import {
  goalInputClass,
} from "./GoalMeasurementFields";

import {
  goalStatusLabels,
  goalMeasurementLabels,
  getGoalDisplayProgress,
  formatGoalProgress,
} from "../utils/goalPresentation";

import {
  filterAndSortGoals,
  initialGoalFilters,
  type GoalFilters,
  type GoalSort,
} from "../utils/goalCollection";

import {
  getGoalManagementActions,
  goalActionLabels,
  type GoalManagementAction,
} from "../utils/goalLifecycleActions";

interface GoalsManageProps {
  goals: Goal[];
  categories: Pick<ReturnType<typeof useGoalCategories>,
    "allEntities" | "entitiesById" | "loading" | "error" | "refresh">;
  busy: boolean;
  onCreate?: () => void;
  onOpen?: (goal: Goal) => void;
  onEdit: (goal: Goal) => void;
  onFavorite: (goal: Goal) => void;
  onPin: (goal: Goal) => void;
  onAction: (
    goal: Goal,
    action: GoalManagementAction,
  ) => void;
}

const PAGE_SIZE = 12;

export default function GoalsManage({
  goals,
  categories,
  busy,
  onCreate,
  onOpen,
  onEdit,
  onFavorite,
  onPin,
  onAction,
}: GoalsManageProps) {
  const [filters, setFilters] =
    useState<GoalFilters>(initialGoalFilters);

  const [layout, setLayout] =
    useState<"grid" | "list">("grid");

  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);

  const filtered = useMemo(
    () => filterAndSortGoals(goals, filters),
    [goals, filters],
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

  function updateFilter<K extends keyof GoalFilters>(
    key: K,
    value: GoalFilters[K],
  ) {
    setFilters((previous) => ({
      ...previous,
      [key]: value,
    }));

    setPage(1);
  }

  function resetFilters() {
    setFilters(initialGoalFilters);
    setPage(1);
  }

  function managementControls(goal: Goal) {
    const archived = goal.archivedAt !== undefined;

    return (
      <div className="flex flex-wrap items-center gap-2 border-t border-primary/10 px-4 py-3">
        {!archived && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onEdit(goal)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-primary/15 px-3 py-2 text-xs font-medium text-primary hover:bg-primary/10 disabled:opacity-50"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </button>
        )}

        <select
          aria-label={`Manage ${goal.title}`}
          value=""
          disabled={busy}
          onChange={(event) => {
            const action = event.target.value;

            if (action) {
              onAction(
                goal,
                action as GoalManagementAction,
              );
            }
          }}
          className="min-w-0 flex-1 rounded-lg border border-primary/15 bg-transparent px-3 py-2 text-xs disabled:opacity-50"
        >
          <option value="">Manage goal...</option>

          {getGoalManagementActions(goal).map((action) => (
            <option key={action} value={action}>
              {goalActionLabels[action]}
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <section className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">
            My Goals
          </h2>

          <p className="mt-1 text-sm text-muted">
            Organize and manage your personal goals.
          </p>
        </div>

        <button
          type="button"
          disabled={busy || !onCreate}
          onClick={onCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          New goal
        </button>
      </div>

      <div className="space-y-4 rounded-2xl border border-primary/15 bg-primary/5 p-4">
        <div className="flex flex-col gap-3 lg:flex-row">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search goals</span>

            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />

            <input
              type="search"
              value={filters.search}
              onChange={(event) =>
                updateFilter("search", event.target.value)
              }
              placeholder="Search goals..."
              className="w-full rounded-xl border border-primary/20 bg-transparent py-2.5 pl-10 pr-3 text-sm outline-none focus:border-primary"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-expanded={showFilters}
              onClick={() => setShowFilters(!showFilters)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm ${
                showFilters
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-primary/15 text-muted"
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              Filters
            </button>

            <select
              aria-label="Sort goals"
              value={filters.sort}
              onChange={(event) =>
                updateFilter(
                  "sort",
                  event.target.value as GoalSort,
                )
              }
              className="min-w-0 flex-1 rounded-xl border border-primary/15 bg-transparent px-3 py-2.5 text-sm"
            >
              <option value="custom">Custom order</option>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="title">Title A–Z</option>
              <option value="priority">Highest priority</option>
              <option value="progress">Most progress</option>
              <option value="target_date">Target date</option>
            </select>

            <div className="flex rounded-xl border border-primary/15 p-1">
              <button
                type="button"
                aria-label="Grid view"
                aria-pressed={layout === "grid"}
                onClick={() => setLayout("grid")}
                className={`rounded-lg p-2 ${
                  layout === "grid"
                    ? "bg-primary/15 text-primary"
                    : "text-muted"
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>

              <button
                type="button"
                aria-label="List view"
                aria-pressed={layout === "list"}
                onClick={() => setLayout("list")}
                className={`rounded-lg p-2 ${
                  layout === "list"
                    ? "bg-primary/15 text-primary"
                    : "text-muted"
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["current", "Current"],
              ["archived", "Archived"],
              ["all", "All goals"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filters.archive === value}
              onClick={() =>
                updateFilter("archive", value)
              }
              className={`rounded-full px-4 py-2 text-xs font-medium ${
                filters.archive === value
                  ? "bg-primary text-on-primary"
                  : "border border-primary/15 text-muted"
              }`}
            >
              {label}
            </button>
          ))}

          <button
            type="button"
            aria-pressed={filters.favoritesOnly}
            onClick={() =>
              updateFilter(
                "favoritesOnly",
                !filters.favoritesOnly,
              )
            }
            className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-medium ${
              filters.favoritesOnly
                ? "border-primary bg-primary/10 text-primary"
                : "border-primary/15 text-muted"
            }`}
          >
            <Star className="h-3.5 w-3.5" />
            Favorites
          </button>
        </div>

        {showFilters && (
          <div className="grid gap-4 border-t border-primary/10 pt-4 sm:grid-cols-3">
            <label className="text-sm font-medium">
              Status

              <select
                value={filters.status}
                onChange={(event) =>
                  updateFilter("status", event.target.value)
                }
                className={goalInputClass}
              >
                <option value="all">All statuses</option>

                {Object.entries(goalStatusLabels).map(
                  ([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ),
                )}
              </select>
            </label>

            <label className="text-sm font-medium">
              Category

              <select
                value={filters.category ?? "all"}
                onChange={(event) =>
                  updateFilter("category", event.target.value)
                }
                className={goalInputClass}
              >
                <option value="all">All categories</option>
                <option value="none">Uncategorized</option>

                {categories.allEntities.map((category) => (
                  <option
                    key={category.id}
                    value={"id:" + category.id}
                  >
                    {category.name}
                    {category.archivedAt !== undefined
                      ? " (Archived)"
                      : ""}
                  </option>
                ))}

                {Array.from(
                  new Set(
                    goals
                      .map((goal) => goal.associations.categoryId)
                      .filter(
                        (id): id is string =>
                          id !== undefined &&
                          !categories.entitiesById.has(id),
                      ),
                  ),
                ).map((id) => (
                  <option key={id} value={"id:" + id}>
                    {categories.loading
                      ? "Loading category..."
                      : "Unavailable category (" + id + ")"}
                  </option>
                ))}
              </select>

              {categories.error && (
                <button
                  type="button"
                  onClick={categories.refresh}
                  className="mt-1 text-xs text-primary"
                >
                  Retry loading categories
                </button>
              )}
            </label>

            <label className="text-sm font-medium">
              Measurement

              <select
                value={filters.measurement}
                onChange={(event) =>
                  updateFilter(
                    "measurement",
                    event.target.value,
                  )
                }
                className={goalInputClass}
              >
                <option value="all">All measurements</option>

                {Object.entries(goalMeasurementLabels).map(
                  ([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ),
                )}
              </select>
            </label>

            <label className="text-sm font-medium">
              Priority

              <select
                value={filters.priority}
                onChange={(event) =>
                  updateFilter(
                    "priority",
                    event.target.value,
                  )
                }
                className={goalInputClass}
              >
                <option value="all">All priorities</option>
                <option value="none">No priority</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 text-sm">
        <p className="text-muted">
          {filtered.length} {filtered.length === 1 ? "goal" : "goals"}
        </p>

        <button
          type="button"
          onClick={resetFilters}
          className="text-xs font-medium text-primary hover:underline"
        >
          Reset filters
        </button>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-primary/20 px-6 py-12 text-center">
          <Target className="mx-auto h-9 w-9 text-primary" />

          <h3 className="mt-4 font-semibold">
            No matching goals
          </h3>

          <p className="mt-2 text-sm text-muted">
            Try changing your filters or create a new goal.
          </p>

          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 text-sm font-medium text-primary hover:underline"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div
          className={
            layout === "grid"
              ? "grid grid-cols-1 items-start gap-4 md:grid-cols-2 2xl:grid-cols-3"
              : "space-y-3"
          }
        >
          {visible.map((goal) => {
            const progress = getGoalDisplayProgress(goal);
            const archived = goal.archivedAt !== undefined;
            const categoryName = categories.entitiesById.get(
              goal.associations.categoryId ?? "",
            )?.name;

            return (
              <div
                key={goal.id}
                className="min-w-0 overflow-hidden rounded-2xl border border-primary/15"
              >
                {layout === "grid" ? (
                  <GoalCard
                    goal={goal}
                    categoryName={categoryName}
                    onOpen={onOpen}
                    onFavorite={onFavorite}
                    onPin={onPin}
                    disabled={busy}
                  />
                ) : (
                  <div className="flex flex-wrap items-center gap-4 p-4">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Target className="h-5 w-5" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3 className="break-words font-semibold">
                        {goal.title}
                      </h3>

                      <p className="mt-1 text-xs text-muted">
                        {archived
                          ? "Archived"
                          : goalStatusLabels[goal.status]}
                        {" · "}
                        {goalMeasurementLabels[goal.measurement.type]}
                      </p>
                      {categoryName && (
                        <p className="mt-1 break-words text-xs text-muted">{categoryName}</p>
                      )}
                    </div>

                    <span className="text-sm font-semibold tabular-nums text-primary">
                      {progress === null
                        ? "—"
                        : formatGoalProgress(progress)}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Toggle favorite"
                        aria-pressed={goal.isFavorite}
                        disabled={busy || archived}
                        onClick={() => onFavorite(goal)}
                        className="rounded-lg p-2 text-primary disabled:opacity-50"
                      >
                        <Star
                          className="h-4 w-4"
                          fill={
                            goal.isFavorite
                              ? "currentColor"
                              : "none"
                          }
                        />
                      </button>

                      <button
                        type="button"
                        aria-label="Toggle pin"
                        aria-pressed={goal.isPinned}
                        disabled={busy || archived}
                        onClick={() => onPin(goal)}
                        className="rounded-lg p-2 text-primary disabled:opacity-50"
                      >
                        <Pin
                          className="h-4 w-4"
                          fill={
                            goal.isPinned
                              ? "currentColor"
                              : "none"
                          }
                        />
                      </button>

                      <button
                        type="button"
                        aria-label={`View ${goal.title}`}
                        disabled={busy || !onOpen}
                        onClick={() => onOpen?.(goal)}
                        className="rounded-lg p-2 text-primary disabled:opacity-50"
                      >
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}

                {managementControls(goal)}
              </div>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-4 pt-3">
          <button
            type="button"
            aria-label="Previous page"
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
            className="rounded-xl border border-primary/15 p-2 text-primary disabled:opacity-40"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <span className="text-sm text-muted">
            Page {currentPage} of {totalPages}
          </span>

          <button
            type="button"
            aria-label="Next page"
            disabled={currentPage === totalPages}
            onClick={() => setPage(currentPage + 1)}
            className="rounded-xl border border-primary/15 p-2 text-primary disabled:opacity-40"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      )}
    </section>
  );
}
