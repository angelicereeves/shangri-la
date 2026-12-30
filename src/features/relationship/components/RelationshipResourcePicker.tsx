"use client";

import { useState } from "react";

import {
  CalendarDays,
  ListChecks,
  Target,
  Sprout,
  HeartPulse,
  Check,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
} from "lucide-react";

import type {
  RelationshipResourceModule,
  RelationshipResourceSummary,
  ResourceDefinition,
} from "@/types/relationship/resources";

import {
  MAX_BULK_SHARING_ITEMS,
} from "@/lib/validation/relationship/sharing";

const moduleDetails = {
  schedule: {
    label: "Schedule",
    icon: CalendarDays,
  },
  habits: {
    label: "Habits",
    icon: ListChecks,
  },
  goals: {
    label: "Goals",
    icon: Target,
  },
  growth: {
    label: "Growth",
    icon: Sprout,
  },
  wellness: {
    label: "Wellness",
    icon: HeartPulse,
  },
} as const;

export function resourceDefinitionKey(
  definition: Pick<ResourceDefinition, "module" | "resourceType">,
): string {
  return `${definition.module}:${definition.resourceType}`;
}

interface Props {
  definitions: readonly ResourceDefinition[];
  definition: ResourceDefinition | null;
  resources: readonly RelationshipResourceSummary[];
  selected: readonly RelationshipResourceSummary[];
  loading: boolean;
  error: string | null;
  disabled?: boolean;
  page: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
  onDefinitionChange: (definition: ResourceDefinition) => void;
  onSelectionChange: (
    resources: RelationshipResourceSummary[],
  ) => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
  onRetry: () => void;
}

export default function RelationshipResourcePicker({
  definitions,
  definition,
  resources,
  selected,
  loading,
  error,
  disabled = false,
  page,
  hasPreviousPage,
  hasNextPage,
  onDefinitionChange,
  onSelectionChange,
  onPreviousPage,
  onNextPage,
  onRetry,
}: Props) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");

  const modules = (
    Object.keys(moduleDetails) as RelationshipResourceModule[]
  ).filter((module) =>
    definitions.some((item) => item.module === module),
  );

  const categories = Array.from(
    new Map(
      resources
        .filter((resource) => resource.categoryId !== null)
        .map((resource) => [
          resource.categoryId as string,
          resource.categoryLabel || "Unnamed category",
        ]),
    ).entries(),
  );

  const visibleResources = resources.filter((resource) => {
    const matchesCategory =
      !category || resource.categoryId === category;

    const query = search.trim().toLowerCase();

    const matchesSearch =
      !query ||
      [
        resource.title,
        resource.description,
        resource.categoryLabel,
      ].some((value) => value?.toLowerCase().includes(query));

    return matchesCategory && matchesSearch;
  });

  function changeDefinition(next: ResourceDefinition) {
    if (
      definition &&
      resourceDefinitionKey(definition) ===
        resourceDefinitionKey(next)
    ) {
      return;
    }

    setSearch("");
    setCategory("");
    onDefinitionChange(next);
  }

  function isSelected(resource: RelationshipResourceSummary) {
    return selected.some(
      (item) =>
        item.reference.module === resource.reference.module &&
        item.reference.resourceType ===
          resource.reference.resourceType &&
        item.reference.resourceId === resource.reference.resourceId,
    );
  }

  function toggleResource(resource: RelationshipResourceSummary) {
    if (disabled || loading || resource.archived) return;

    if (isSelected(resource)) {
      onSelectionChange(
        selected.filter(
          (item) =>
            !(
              item.reference.module === resource.reference.module &&
              item.reference.resourceType ===
                resource.reference.resourceType &&
              item.reference.resourceId ===
                resource.reference.resourceId
            ),
        ),
      );

      return;
    }

    if (selected.length >= MAX_BULK_SHARING_ITEMS) return;

    onSelectionChange([...selected, resource]);
  }

  function selectVisible() {
    const available = visibleResources.filter(
      (resource) => !resource.archived && !isSelected(resource),
    );

    onSelectionChange(
      [...selected, ...available].slice(
        0,
        MAX_BULK_SHARING_ITEMS,
      ),
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-heading text-xl">
          Choose resources
        </h3>

        <p className="muted-text mt-1 text-sm">
          Select resources from one resource type at a time.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {modules.map((module) => {
          const details = moduleDetails[module];
          const Icon = details.icon;
          const active = definition?.module === module;

          return (
            <button
              key={module}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => {
                const next = definitions.find(
                  (item) => item.module === module,
                );

                if (next && !active) changeDefinition(next);
              }}
              className={[
                "flex items-center gap-3 rounded-xl border p-4",
                active
                  ? "border-primary bg-primary-soft"
                  : "border-border bg-surface",
              ].join(" ")}
            >
              <Icon size={20} aria-hidden="true" />

              <span className="font-medium">
                {details.label}
              </span>
            </button>
          );
        })}
      </div>

      {definition && (
        <>
          <div className="flex flex-wrap gap-2">
            {definitions
              .filter((item) => item.module === definition.module)
              .map((item) => (
                <button
                  key={resourceDefinitionKey(item)}
                  type="button"
                  disabled={disabled}
                  aria-pressed={
                    item.resourceType === definition.resourceType
                  }
                  className={
                    item.resourceType === definition.resourceType
                      ? "button-primary"
                      : "button-secondary"
                  }
                  onClick={() => changeDefinition(item)}
                >
                  {item.pluralLabel}
                </button>
              ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-2">
              <span className="field-label">
                Search current page
              </span>

              <input
                className="input-field"
                value={search}
                disabled={disabled}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search resources..."
              />
            </label>

            <label className="space-y-2">
              <span className="field-label">
                Category on current page
              </span>

              <select
                className="input-field"
                value={category}
                disabled={disabled}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="">All categories</option>

                {categories.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium">
              {selected.length} / {MAX_BULK_SHARING_ITEMS} selected
            </span>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="button-secondary"
                disabled={
                  disabled ||
                  loading ||
                  Boolean(error) ||
                  selected.length >= MAX_BULK_SHARING_ITEMS ||
                  !visibleResources.some(
                    (resource) =>
                      !resource.archived && !isSelected(resource),
                  )
                }
                onClick={selectVisible}
              >
                Select visible
              </button>

              <button
                type="button"
                className="button-ghost"
                disabled={disabled || selected.length === 0}
                onClick={() => onSelectionChange([])}
              >
                Clear selection
              </button>
            </div>
          </div>

          {loading ? (
            <div
              role="status"
              className="flex items-center justify-center gap-3 p-8 text-muted"
            >
              <LoaderCircle
                size={20}
                className="animate-spin"
                aria-hidden="true"
              />
              Loading resources...
            </div>
          ) : error ? (
            <div role="alert" className="space-y-3 p-4">
              <p className="text-danger">{error}</p>

              <button
                type="button"
                className="button-secondary"
                disabled={disabled}
                onClick={onRetry}
              >
                Try again
              </button>
            </div>
          ) : visibleResources.length === 0 ? (
            <p className="muted-text rounded-xl border border-border p-6 text-center">
              No matching resources on this page.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visibleResources.map((resource) => {
                const checked = isSelected(resource);

                return (
                  <button
                    key={resource.reference.resourceId}
                    type="button"
                    aria-pressed={checked}
                    disabled={
                      disabled ||
                      resource.archived ||
                      (!checked &&
                        selected.length >= MAX_BULK_SHARING_ITEMS)
                    }
                    onClick={() => toggleResource(resource)}
                    className={[
                      "rounded-xl border p-4 text-left",
                      checked
                        ? "border-primary bg-primary-soft"
                        : "border-border bg-surface",
                      resource.archived ? "opacity-50" : "",
                    ].join(" ")}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 break-words font-semibold">
                        {resource.title}
                      </span>

                      {checked && (
                        <Check
                          size={20}
                          className="shrink-0 text-primary"
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    {resource.categoryLabel && (
                      <span className="badge mt-2">
                        {resource.categoryLabel}
                      </span>
                    )}

                    {resource.description && (
                      <p className="muted-text mt-2 line-clamp-3 text-sm">
                        {resource.description}
                      </p>
                    )}

                    {resource.archived && (
                      <p className="muted-text mt-2 text-xs">
                        Archived — unavailable for sharing
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              className="button-secondary"
              disabled={disabled || loading || !hasPreviousPage}
              onClick={() => {
                setCategory("");
                onPreviousPage();
              }}
            >
              <ChevronLeft size={16} aria-hidden="true" />
              Previous
            </button>

            <span className="muted-text text-sm">
              Page {page}
            </span>

            <button
              type="button"
              className="button-secondary"
              disabled={disabled || loading || !hasNextPage}
              onClick={() => {
                setCategory("");
                onNextPage();
              }}
            >
              Next
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
