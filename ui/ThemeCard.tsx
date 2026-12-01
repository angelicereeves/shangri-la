"use client";

import {
  Check,
  Leaf,
  LayoutDashboard,
  CalendarDays,
  Heart,
  BookOpen,
} from "lucide-react";

import type { Theme } from "@/config/themes";

interface ThemeCardProps {
  theme: Theme;

  selected: boolean;

  onSelect: () => void;

  disabled?: boolean;
}

export default function ThemeCard({
  theme,
  selected,
  onSelect,
  disabled = false,
}: ThemeCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={selected}
      className={`
        group relative w-full overflow-hidden
        rounded-3xl border-2 bg-surface
        text-left transition-all duration-200

        ${
          selected
            ? "border-primary shadow-md"
            : "border-border hover:border-primary/50"
        }

        disabled:cursor-not-allowed
        disabled:opacity-60
      `}
    >
      {/* Miniature dashboard preview */}

      <div
        data-theme={theme.id}
        aria-hidden="true"
        className="
          relative flex h-36 overflow-hidden
          bg-background sm:h-40
        "
      >
        {/* Miniature sidebar */}

        <div
          className="
            theme-gradient flex w-[28%]
            shrink-0 flex-col gap-3 p-3
          "
        >
          <Leaf
            size={17}
            className="text-accent"
          />

          <div
            className="
              mt-1 flex items-center gap-1.5
              rounded-md bg-white/20 p-1.5
            "
          >
            <LayoutDashboard
              size={10}
              className="shrink-0 text-white"
            />

            <div className="h-1 w-full rounded-full bg-white/60" />
          </div>

          <div className="flex items-center gap-1.5 px-1.5">
            <CalendarDays
              size={10}
              className="shrink-0 text-white/70"
            />

            <div className="h-1 w-full rounded-full bg-white/30" />
          </div>

          <div className="flex items-center gap-1.5 px-1.5">
            <Heart
              size={10}
              className="shrink-0 text-white/70"
            />

            <div className="h-1 w-full rounded-full bg-white/30" />
          </div>

          <div className="flex items-center gap-1.5 px-1.5">
            <BookOpen
              size={10}
              className="shrink-0 text-white/70"
            />

            <div className="h-1 w-full rounded-full bg-white/30" />
          </div>
        </div>

        {/* Miniature dashboard content */}

        <div className="min-w-0 flex-1 p-3">
          <div
            className="
              mb-2 h-1.5 w-16 rounded-full
              bg-muted/40
            "
          />

          {/* Miniature welcome banner */}

          <div
            className="
              theme-gradient relative
              overflow-hidden rounded-xl p-3
            "
          >
            <div className="mb-2 h-1.5 w-12 rounded-full bg-white/50" />

            <div className="h-2 w-3/4 rounded-full bg-white/90" />

            <div
              className="
                mt-3 h-1.5 w-1/3
                rounded-full bg-accent
              "
            />

            <div
              className="
                absolute -right-4 -top-4
                size-16 rounded-full
                border border-white/15
              "
            />
          </div>

          {/* Miniature dashboard cards */}

          <div className="mt-2 grid grid-cols-2 gap-2">
            {[0, 1].map((item) => (
              <div
                key={item}
                className="
                  rounded-lg border border-border
                  bg-surface p-2
                "
              >
                <div
                  className="
                    mb-2 size-3 rounded-full
                    bg-primary-soft
                  "
                />

                <div
                  className="
                    h-1 w-3/4 rounded-full
                    bg-muted/30
                  "
                />

                <div
                  className="
                    mt-1.5 h-1 w-1/2
                    rounded-full bg-muted/15
                  "
                />
              </div>
            ))}
          </div>
        </div>

        {/* Selected indicator */}

        {selected && (
          <div
            className="
              absolute right-3 top-3
              flex size-7 items-center
              justify-center rounded-full
              bg-primary-dark text-white
              shadow-md
            "
          >
            <Check
              size={16}
              strokeWidth={3}
            />
          </div>
        )}
      </div>

      {/* Theme information */}

      <div className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold">
            {theme.name}
          </h3>

          <div
            aria-hidden="true"
            className="
              flex shrink-0 items-center
              -space-x-1
            "
          >
            {theme.preview.map((color, index) => (
              <span
                key={`${theme.id}-${index}`}
                className="
                  size-4 rounded-full
                  border-2 border-surface
                  ring-1 ring-border
                "
                style={{
                  backgroundColor: color,
                }}
              />
            ))}
          </div>
        </div>

        <p className="mt-2 text-xs leading-5 text-muted">
          {theme.description}
        </p>

        {selected && (
          <span
            className="
              mt-3 inline-flex items-center
              gap-1 text-xs font-semibold
              text-primary
            "
          >
            <Check
              size={12}
              aria-hidden="true"
            />

            Selected
          </span>
        )}
      </div>
    </button>
  );
}