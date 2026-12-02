"use client";

import { useId } from "react";

import {
  Check,
  Palette,
} from "lucide-react";

import type {
  ScheduleColorId,
  ScheduleIconId,
} from "@/types/schedule";

import {
  ACTIVITY_COLORS,
  ACTIVITY_ICONS,
} from "@/features/schedule/utils/activityAppearance";

/* =========================================================
   Component types
========================================================= */

interface TemplateAppearancePickerProps {
  color: ScheduleColorId;

  icon: ScheduleIconId;

  disabled?: boolean;

  onColorChange: (
    color: ScheduleColorId
  ) => void;

  onIconChange: (
    icon: ScheduleIconId
  ) => void;
}

/* =========================================================
   Template appearance picker
========================================================= */

export default function TemplateAppearancePicker({
  color,
  icon,
  disabled = false,
  onColorChange,
  onIconChange,
}: TemplateAppearancePickerProps) {
  const id = useId();

  return (
    <section className="space-y-6 rounded-2xl border border-border bg-surface p-4 sm:p-6">

      {/* Section heading */}

      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Palette
            size={20}
            aria-hidden="true"
          />
        </div>

        <div>
          <h3 className="font-semibold text-foreground">
            Template appearance
          </h3>

          <p className="mt-1 text-sm leading-relaxed text-muted">
            Give your routine a personality of its own.
          </p>
        </div>
      </div>

      {/* Color selection */}

      <fieldset
        disabled={disabled}
        className="space-y-3 disabled:opacity-60"
      >
        <legend className="text-sm font-medium text-foreground">
          Template color
        </legend>

        <div className="flex flex-wrap gap-2.5">
          {Object.entries(ACTIVITY_COLORS).map(
            ([colorId, appearance]) => {
              const selected = color === colorId;

              return (
                <label
                  key={colorId}
                  title={appearance.label}
                  className={`relative flex size-11 cursor-pointer items-center justify-center rounded-full border-2 transition-colors focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 focus-within:ring-offset-surface ${
                    selected
                      ? "border-foreground"
                      : "border-transparent hover:border-border"
                  }`}
                >
                  <input
                    type="radio"
                    name={`${id}-color`}
                    value={colorId}
                    checked={selected}
                    onChange={() =>
                      onColorChange(
                        colorId as ScheduleColorId
                      )
                    }
                    aria-label={appearance.label}
                    className="sr-only"
                  />

                  <span
                    className="flex size-8 items-center justify-center rounded-full"
                    style={{
                      backgroundColor: appearance.hex,
                    }}
                  >
                    {selected && (
                      <Check
                        size={18}
                        strokeWidth={2.5}
                        className="text-white drop-shadow-sm"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                </label>
              );
            }
          )}
        </div>

        <p className="text-xs text-muted">
          Selected color: {ACTIVITY_COLORS[color].label}
        </p>
      </fieldset>

      {/* Icon selection */}

      <fieldset
        disabled={disabled}
        className="space-y-3 disabled:opacity-60"
      >
        <legend className="text-sm font-medium text-foreground">
          Template icon
        </legend>

        <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
          {Object.entries(ACTIVITY_ICONS).map(
            ([iconId, definition]) => {
              const Icon = definition.icon;

              const selected = icon === iconId;

              return (
                <label
                  key={iconId}
                  title={definition.label}
                  className={`relative flex aspect-square min-h-11 cursor-pointer items-center justify-center rounded-xl border transition-colors focus-within:ring-2 focus-within:ring-primary ${
                    selected
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background text-muted hover:border-primary/30 hover:text-foreground"
                  }`}
                >
                  <input
                    type="radio"
                    name={`${id}-icon`}
                    value={iconId}
                    checked={selected}
                    onChange={() =>
                      onIconChange(
                        iconId as ScheduleIconId
                      )
                    }
                    aria-label={definition.label}
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                  />

                  <Icon
                    size={21}
                    aria-hidden="true"
                  />
                </label>
              );
            }
          )}
        </div>

        <p className="text-xs text-muted">
          Selected icon: {ACTIVITY_ICONS[icon].label}
        </p>
      </fieldset>
    </section>
  );
}