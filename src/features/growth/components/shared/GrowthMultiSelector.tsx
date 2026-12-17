"use client";

import {
  useId,
  useState,
} from "react";

import {
  Check,
  Search,
  X,
} from "lucide-react";

import {
  toggleGrowthSelection,
} from "../../shared/organizationSelection";

export interface GrowthMultiSelectionOption {
  id: string;
  label: string;
  description?: string;
  color?: string;
  available: boolean;
}

interface Props {
  label: string;
  description?: string;
  options: readonly GrowthMultiSelectionOption[];
  selected: readonly string[];
  disabled?: boolean;
  emptyMessage?: string;
  onChange: (selected: string[]) => void;
}

export default function GrowthMultiSelector({
  label,
  description,
  options,
  selected,
  disabled = false,
  emptyMessage = "No options available.",
  onChange,
}: Props) {
  const id = useId();

  const [search, setSearch] = useState("");

  const normalizedSearch =
    search.trim().toLowerCase();

  const visibleOptions = options.filter(
    (option) =>
      option.available &&
      (
        !normalizedSearch ||
        option.label
          .toLowerCase()
          .includes(normalizedSearch) ||
        option.description
          ?.toLowerCase()
          .includes(normalizedSearch)
      ),
  );

  const optionsById = new Map(
    options.map((option) => [
      option.id,
      option,
    ]),
  );

  return (
    <fieldset
      disabled={disabled}
      className="min-w-0 space-y-3"
    >
      <legend className="text-sm font-medium">
        {label}
        <span className="ml-2 text-xs font-normal text-muted">
          {selected.length} selected
        </span>
      </legend>

      {description && (
        <p className="text-xs leading-relaxed text-muted">
          {description}
        </p>
      )}

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selected.map((selectedId) => {
            const option =
              optionsById.get(selectedId);

            const available =
              option?.available === true;

            return (
              <span
                key={selectedId}
                className={`inline-flex max-w-full items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${
                  available
                    ? "border-primary/20 bg-primary/10 text-primary"
                    : "border-warning/30 bg-warning/10 text-warning"
                }`}
              >
                <span className="break-all">
                  {option?.label ??
                    "Unavailable association"}

                  {!available && " (unavailable)"}
                </span>

                <button
                  type="button"
                  aria-label={`Remove ${option?.label ?? "association"}`}
                  onClick={() =>
                    onChange(
                      selected.filter(
                        (value) =>
                          value !== selectedId,
                      ),
                    )
                  }
                  className="shrink-0 rounded p-0.5 hover:bg-background disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-border">
        <div className="relative border-b border-border p-2">
          <Search className="pointer-events-none absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />

          <input
            id={id}
            type="search"
            aria-label={`Search ${label.toLowerCase()}`}
            value={search}
            onChange={(event) =>
              setSearch(event.target.value)
            }
            placeholder={`Search ${label.toLowerCase()}...`}
            className="input-field w-full !pl-10"
          />
        </div>

        <div className="max-h-52 overflow-y-auto p-2">
          {visibleOptions.length === 0 ? (
            <p className="px-3 py-5 text-center text-xs text-muted">
              {normalizedSearch
                ? "No matching options."
                : emptyMessage}
            </p>
          ) : (
            visibleOptions.map((option) => {
              const checked =
                selected.includes(option.id);

              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={checked}
                  onClick={() =>
                    onChange(
                      toggleGrowthSelection(
                        selected,
                        option.id,
                      ),
                    )
                  }
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                    checked
                      ? "bg-primary/10 text-primary"
                      : "hover:bg-surface-secondary"
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                      checked
                        ? "border-primary bg-primary text-on-primary"
                        : "border-border"
                    }`}
                  >
                    {checked && (
                      <Check className="h-3.5 w-3.5" />
                    )}
                  </span>

                  {option.color &&
                    /^#[0-9a-f]{6}$/i.test(
                      option.color,
                    ) && (
                      <span
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{
                          backgroundColor:
                            option.color,
                        }}
                      />
                    )}

                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-medium">
                      {option.label}
                    </span>

                    {option.description && (
                      <span className="mt-0.5 block break-words text-xs text-muted">
                        {option.description}
                      </span>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </fieldset>
  );
}
