"use client";

import {
  Search,
  X,
} from "lucide-react";

interface OrganizationSearchProps {
  value: string;
  resultCount: number;
  onChange: (value: string) => void;
}

export default function OrganizationSearch({
  value,
  resultCount,
  onChange,
}: OrganizationSearchProps) {
  const searching = value.trim() !== "";

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted"
        />

        <input
          type="search"
          value={value}
          onChange={(event) =>
            onChange(event.target.value)
          }
          placeholder="Search domains, categories, subcategories and tags..."
          aria-label="Search organization"
          className="input-field w-full pl-10 pr-12 [&::-webkit-search-cancel-button]:hidden"
        />

        {value !== "" && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label="Clear organization search"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-muted hover:bg-primary/10 hover:text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <p
        aria-live="polite"
        className="text-xs text-muted"
      >
        {searching
          ? `${resultCount} visible ${resultCount === 1 ? "entity" : "entities"}, including hierarchy context`
          : "Search by name or description."}
      </p>
    </div>
  );
}
