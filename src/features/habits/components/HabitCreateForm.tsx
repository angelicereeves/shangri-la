"use client";

import { useState } from "react";
import type { FormEvent } from "react";

import {
  AlertCircle,
  CalendarDays,
  Check,
  ClipboardList,
  LoaderCircle,
  Palette,
  Plus,
  Save,
  Target,
  X,
} from "lucide-react";

import { createHabitSchema } from "@/lib/validation/habits";

import type {
  CreateHabitInput,
  Habit,
  HabitTracking,
  HabitRecurrence,
} from "@/types/habits";

import type { DayOfWeek } from "@/types/common";

interface HabitCreateFormProps {
  today: string;
  timezone: string;
  initialHabit?: Habit;
  onSubmit: (input: CreateHabitInput) => Promise<void>;
  onCancel: () => void;
}

const categories = [
  { value: "personal-growth", label: "Personal growth" },
  { value: "professional-growth", label: "Professional growth" },
  { value: "physical-wellness", label: "Physical wellness" },
  { value: "mental-wellness", label: "Mental wellness" },
  { value: "productivity", label: "Productivity" },
  { value: "relationships", label: "Relationships" },
  { value: "nutrition", label: "Nutrition" },
  { value: "sleep", label: "Sleep" },
  { value: "household", label: "Household" },
  { value: "financial", label: "Financial" },
  { value: "custom", label: "Custom" },
] as const;

const colors = [
  { id: "emerald", hex: "#10b981" },
  { id: "teal", hex: "#14b8a6" },
  { id: "cyan", hex: "#06b6d4" },
  { id: "sky", hex: "#0ea5e9" },
  { id: "blue", hex: "#3b82f6" },
  { id: "indigo", hex: "#6366f1" },
  { id: "violet", hex: "#8b5cf6" },
  { id: "purple", hex: "#a855f7" },
  { id: "fuchsia", hex: "#d946ef" },
  { id: "pink", hex: "#ec4899" },
  { id: "rose", hex: "#f43f5e" },
  { id: "red", hex: "#ef4444" },
  { id: "amber", hex: "#f59e0b" },
  { id: "yellow", hex: "#eab308" },
  { id: "lime", hex: "#84cc16" },
  { id: "green", hex: "#22c55e" },
  { id: "slate", hex: "#64748b" },
] as const;

const icons = [
  { value: "target", label: "Target" },
  { value: "activity", label: "Activity" },
  { value: "dumbbell", label: "Exercise" },
  { value: "brain", label: "Mindfulness" },
  { value: "book", label: "Reading" },
  { value: "droplets", label: "Water" },
  { value: "footprints", label: "Walking" },
  { value: "heart", label: "Heart" },
  { value: "leaf", label: "Nature" },
  { value: "moon", label: "Sleep" },
  { value: "sun", label: "Morning" },
  { value: "guitar", label: "Guitar" },
  { value: "music", label: "Music" },
  { value: "pen", label: "Writing" },
  { value: "briefcase", label: "Work" },
  { value: "graduation-cap", label: "Learning" },
  { value: "apple", label: "Nutrition" },
  { value: "home", label: "Home" },
  { value: "users", label: "Relationships" },
  { value: "wallet", label: "Finances" },
  { value: "sparkles", label: "Personal care" },
  { value: "timer", label: "Time" },
  { value: "alarm-clock", label: "Alarm clock" },
  { value: "bed", label: "Bed" },
  { value: "calendar", label: "Calendar" },
  { value: "check-circle", label: "Check circle" },
  { value: "coffee", label: "Coffee" },
  { value: "computer", label: "Computer" },
  { value: "notebook", label: "Notebook" },
  { value: "palette", label: "Art" },
  { value: "shopping-bag", label: "Shopping" },
  { value: "utensils", label: "Cooking" },
] as const;

const weekdays: {
  value: DayOfWeek;
  label: string;
  short: string;
}[] = [
  { value: "monday", label: "Monday", short: "Mon" },
  { value: "tuesday", label: "Tuesday", short: "Tue" },
  { value: "wednesday", label: "Wednesday", short: "Wed" },
  { value: "thursday", label: "Thursday", short: "Thu" },
  { value: "friday", label: "Friday", short: "Fri" },
  { value: "saturday", label: "Saturday", short: "Sat" },
  { value: "sunday", label: "Sunday", short: "Sun" },
];

const trackingOptions = [
  {
    value: "boolean",
    label: "Yes or no",
    description: "Simply mark a habit as completed.",
  },
  {
    value: "quantity",
    label: "Quantity",
    description: "Reach a measurable numerical target.",
  },
  {
    value: "duration",
    label: "Duration",
    description: "Track time spent in minutes.",
  },
  {
    value: "limit",
    label: "Limit",
    description: "Stay at or below a maximum amount.",
  },
] as const;

const recurrenceOptions = [
  {
    value: "daily",
    label: "Every day",
    description: "Repeat this habit every day.",
  },
  {
    value: "selected-days",
    label: "Specific days",
    description: "Choose particular days of the week.",
  },
  {
    value: "weekly-frequency",
    label: "Times per week",
    description: "Complete this habit on a target number of days.",
  },
  {
    value: "weekly-total",
    label: "Weekly total",
    description: "Work toward a cumulative weekly target.",
  },
] as const;

const sectionClass =
  "space-y-5 rounded-2xl border border-primary/10 bg-primary/5 p-5 sm:p-6";

export default function HabitCreateForm({
  today,
  timezone,
  initialHabit,
  onSubmit,
  onCancel,
}: HabitCreateFormProps) {
  const isEditing = initialHabit !== undefined;

  const initialTracking = initialHabit?.tracking;
  const initialRecurrence = initialHabit?.recurrence;

  const habitTimezone =
    initialHabit?.timezone ?? timezone;

  const [name, setName] =
    useState(initialHabit?.name ?? "");

  const [description, setDescription] =
    useState(initialHabit?.description ?? "");

  const [category, setCategory] =
    useState<CreateHabitInput["category"]>(
      initialHabit?.category ?? "personal-growth"
    );

  const [customCategory, setCustomCategory] =
    useState(initialHabit?.customCategory ?? "");

  const [color, setColor] =
    useState<CreateHabitInput["color"]>(
      initialHabit?.color ?? "emerald"
    );

  const [icon, setIcon] =
    useState<CreateHabitInput["icon"]>(
      initialHabit?.icon ?? "target"
    );

  const [trackingType, setTrackingType] =
    useState<HabitTracking["type"]>(
      initialTracking?.type ?? "boolean"
    );

  const [target, setTarget] = useState(
    initialTracking &&
      initialTracking.type !== "boolean"
      ? String(initialTracking.target)
      : "1"
  );

  const [unit, setUnit] = useState(
    initialTracking?.type === "quantity" ||
      initialTracking?.type === "limit"
      ? initialTracking.unit
      : ""
  );

  const [recurrenceType, setRecurrenceType] =
    useState<HabitRecurrence["type"]>(
      initialRecurrence?.type ?? "daily"
    );

  const [selectedDays, setSelectedDays] =
    useState<DayOfWeek[]>(
      initialRecurrence?.type === "selected-days"
        ? [...initialRecurrence.days]
        : ["monday", "wednesday", "friday"]
    );

  const [targetDays, setTargetDays] =
    useState(
      initialRecurrence?.type === "weekly-frequency"
        ? String(initialRecurrence.targetDays)
        : "3"
    );

  const [weekStartsOn, setWeekStartsOn] =
    useState<DayOfWeek>(
      initialRecurrence?.type === "weekly-frequency" ||
        initialRecurrence?.type === "weekly-total"
        ? initialRecurrence.weekStartsOn
        : "monday"
    );

  const [startDate, setStartDate] =
    useState(initialHabit?.startDate ?? today);

  const [endDate, setEndDate] =
    useState(initialHabit?.endDate ?? "");

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  function changeTrackingType(
    value: HabitTracking["type"]
  ) {
    setTrackingType(value);

    if (value === "boolean") {
      if (recurrenceType === "weekly-total") {
        setRecurrenceType("daily");
      }

      setTarget("1");
    } else if (value === "duration") {
      setTarget("30");
    } else if (value === "limit") {
      setTarget("0");
    } else {
      setTarget("1");
    }

    setError(null);
  }

  function toggleDay(day: DayOfWeek) {
    setSelectedDays((previous) =>
      previous.includes(day)
        ? previous.filter((value) => value !== day)
        : [...previous, day]
    );
  }

  function buildTracking(): HabitTracking {
    switch (trackingType) {
      case "boolean":
        return { type: "boolean" };

      case "quantity":
        return {
          type: "quantity",
          target: Number(target),
          unit: unit.trim(),
        };

      case "duration":
        return {
          type: "duration",
          target: Number(target),
        };

      case "limit":
        return {
          type: "limit",
          target: Number(target),
          unit: unit.trim(),
        };
    }
  }

  function buildRecurrence(): HabitRecurrence {
    switch (recurrenceType) {
      case "daily":
        return { type: "daily" };

      case "selected-days":
        return {
          type: "selected-days",
          days: selectedDays,
        };

      case "weekly-frequency":
        return {
          type: "weekly-frequency",
          targetDays: Number(targetDays),
          weekStartsOn,
        };

      case "weekly-total":
        return {
          type: "weekly-total",
          weekStartsOn,
        };
    }
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (saving) {
      return;
    }

    setError(null);

    if (
      trackingType !== "boolean" &&
      !target.trim()
    ) {
      setError("Please enter a tracking target.");
      return;
    }

    const result = createHabitSchema.safeParse({
      name: name.trim(),
      description: description.trim(),
      category,
      customCategory:
        category === "custom"
          ? customCategory.trim()
          : null,
      color,
      icon,
      tracking: buildTracking(),
      recurrence: buildRecurrence(),
      startDate,
      endDate: endDate || null,
      timezone: habitTimezone,
    });

    if (!result.success) {
      setError(
        result.error.issues
          .map((issue) => issue.message)
          .join(" ")
      );

      return;
    }

    setSaving(true);

    try {
      await onSubmit(result.data);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : isEditing
            ? "Unable to update your habit."
            : "Unable to create your habit."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-6">
      {/* Form heading */}

      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            {isEditing
              ? "Refine your routine"
              : "Make a positive change"}
          </p>

          <h2 className="mt-2 text-2xl font-semibold">
            {isEditing
              ? "Edit habit"
              : "Create a new habit"}
          </h2>

          <p className="mt-2 text-sm text-muted">
            {isEditing
              ? "Adjust your routine as your goals and needs evolve."
              : "Start small, stay consistent, and make progress at your own pace."}
          </p>
        </div>

        <button
          type="button"
          aria-label="Close habit form"
          onClick={onCancel}
          disabled={saving}
          className="rounded-xl p-3 text-muted transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-50"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {isEditing && (
        <div className="flex items-start gap-3 rounded-2xl border border-primary/15 bg-primary/5 p-4 sm:p-5">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-primary" />

          <div className="min-w-0 space-y-2">
            <h3 className="text-sm font-semibold">
              Your previous progress is protected
            </h3>

            <p className="text-sm leading-relaxed text-muted">
              Changes to your tracking targets or recurrence
              may take effect during a future tracking period.
              Your previous check-ins remain associated with
              their original habit configuration.
            </p>

            <p className="text-xs leading-relaxed text-muted">
              The original start date and timezone are preserved.
              Changing the starting weekday of an existing
              weekly habit may also be restricted.
            </p>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-6"
      >
        <fieldset
          disabled={saving}
          className="min-w-0 space-y-6"
        >
          {/* Basic information */}

          <section className={sectionClass}>
            <div className="flex items-center gap-3">
              <ClipboardList className="h-5 w-5 text-primary" />

              <h3 className="text-lg font-semibold">
                The basics
              </h3>
            </div>

            <label className="block space-y-2">
              <span className="field-label">
                Habit name
              </span>

              <input
                type="text"
                value={name}
                onChange={(event) =>
                  setName(event.target.value)
                }
                maxLength={100}
                required
                placeholder="e.g. Read every day"
                className="input-field w-full"
              />
            </label>

            <label className="block space-y-2">
              <span className="field-label">
                Description (optional)
              </span>

              <textarea
                value={description}
                onChange={(event) =>
                  setDescription(event.target.value)
                }
                maxLength={1000}
                rows={3}
                placeholder="Why is this habit important to you?"
                className="input-field w-full resize-y"
              />
            </label>

            <label className="block space-y-2">
              <span className="field-label">
                Category
              </span>

              <select
                value={category}
                onChange={(event) =>
                  setCategory(
                    event.target
                      .value as CreateHabitInput["category"]
                  )
                }
                className="input-field w-full"
              >
                {categories.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            {category === "custom" && (
              <label className="block space-y-2">
                <span className="field-label">
                  Custom category
                </span>

                <input
                  type="text"
                  value={customCategory}
                  onChange={(event) =>
                    setCustomCategory(event.target.value)
                  }
                  maxLength={50}
                  required
                  placeholder="Your category name"
                  className="input-field w-full"
                />
              </label>
            )}
          </section>

          {/* Appearance */}

          <section className={sectionClass}>
            <div className="flex items-center gap-3">
              <Palette className="h-5 w-5 text-primary" />

              <h3 className="text-lg font-semibold">
                Make it yours
              </h3>
            </div>

            <div className="space-y-3">
              <p className="field-label">
                Habit color
              </p>

              <div className="flex flex-wrap gap-3">
                {colors.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-label={`${option.id} color`}
                    aria-pressed={color === option.id}
                    onClick={() => setColor(option.id)}
                    style={{
                      backgroundColor: option.hex,
                    }}
                    className={[
                      "flex h-10 w-10 items-center justify-center",
                      "rounded-full text-white transition-transform",
                      "hover:scale-105 motion-reduce:transform-none",
                      color === option.id
                        ? "ring-2 ring-primary ring-offset-2"
                        : "",
                    ].join(" ")}
                  >
                    {color === option.id && (
                      <Check className="h-5 w-5 drop-shadow-sm" />
                    )}
                  </button>
                ))}
              </div>
            </div>

            <label className="block space-y-2">
              <span className="field-label">
                Habit icon
              </span>

              <select
                value={icon}
                onChange={(event) =>
                  setIcon(
                    event.target
                      .value as CreateHabitInput["icon"]
                  )
                }
                className="input-field w-full"
              >
                {icons.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </section>

          {/* Tracking configuration */}

          <section className={sectionClass}>
            <div className="flex items-center gap-3">
              <Target className="h-5 w-5 text-primary" />

              <h3 className="text-lg font-semibold">
                How will you track it?
              </h3>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {trackingOptions.map((option) => {
                const active =
                  trackingType === option.value;

                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      changeTrackingType(option.value)
                    }
                    className={[
                      "rounded-xl border p-4 text-left",
                      "transition-colors",
                      active
                        ? "border-primary bg-primary/10"
                        : "border-primary/10 hover:bg-primary/5",
                    ].join(" ")}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">
                        {option.label}
                      </span>

                      {active && (
                        <Check className="h-4 w-4 shrink-0 text-primary" />
                      )}
                    </div>

                    <p className="mt-2 text-sm leading-relaxed text-muted">
                      {option.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {trackingType !== "boolean" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-2">
                  <span className="field-label">
                    {trackingType === "limit"
                      ? "Maximum allowed"
                      : trackingType === "duration"
                        ? "Target minutes"
                        : "Target amount"}
                  </span>

                  <input
                    type="number"
                    min={
                      trackingType === "limit"
                        ? 0
                        : 0.01
                    }
                    max={1000000}
                    step="any"
                    value={target}
                    onChange={(event) =>
                      setTarget(event.target.value)
                    }
                    required
                    className="input-field w-full"
                  />
                </label>

                {(trackingType === "quantity" ||
                  trackingType === "limit") && (
                  <label className="block space-y-2">
                    <span className="field-label">
                      Measurement unit
                    </span>

                    <input
                      type="text"
                      value={unit}
                      onChange={(event) =>
                        setUnit(event.target.value)
                      }
                      maxLength={30}
                      required
                      placeholder="e.g. pages, glasses, cups"
                      className="input-field w-full"
                    />
                  </label>
                )}
              </div>
            )}

            {trackingType === "limit" && (
              <p className="rounded-xl bg-primary/10 p-4 text-sm leading-relaxed text-muted">
                Limit habits require an explicit
                check-in, including when your value
                is zero. Missing a check-in does not
                automatically count as success.
              </p>
            )}
          </section>

          {/* Recurrence configuration */}

          <section className={sectionClass}>
            <div className="flex items-center gap-3">
              <CalendarDays className="h-5 w-5 text-primary" />

              <h3 className="text-lg font-semibold">
                Build your routine
              </h3>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {recurrenceOptions
                .filter(
                  (option) =>
                    trackingType !== "boolean" ||
                    option.value !== "weekly-total"
                )
                .map((option) => {
                  const active =
                    recurrenceType === option.value;

                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setRecurrenceType(option.value)
                      }
                      className={[
                        "rounded-xl border p-4 text-left",
                        "transition-colors",
                        active
                          ? "border-primary bg-primary/10"
                          : "border-primary/10 hover:bg-primary/5",
                      ].join(" ")}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">
                          {option.label}
                        </span>

                        {active && (
                          <Check className="h-4 w-4 shrink-0 text-primary" />
                        )}
                      </div>

                      <p className="mt-2 text-sm leading-relaxed text-muted">
                        {option.description}
                      </p>
                    </button>
                  );
                })}
            </div>

            {recurrenceType === "selected-days" && (
              <div className="space-y-3">
                <p className="field-label">
                  Choose your days
                </p>

                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                  {weekdays.map((day) => {
                    const active =
                      selectedDays.includes(day.value);

                    return (
                      <button
                        key={day.value}
                        type="button"
                        aria-label={day.label}
                        aria-pressed={active}
                        onClick={() =>
                          toggleDay(day.value)
                        }
                        className={[
                          "rounded-xl border px-2 py-3",
                          "text-sm font-medium transition-colors",
                          active
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-primary/10 text-muted",
                        ].join(" ")}
                      >
                        {day.short}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {recurrenceType === "weekly-frequency" && (
              <label className="block space-y-2">
                <span className="field-label">
                  Successful days per week
                </span>

                <select
                  value={targetDays}
                  onChange={(event) =>
                    setTargetDays(event.target.value)
                  }
                  className="input-field w-full"
                >
                  {Array.from(
                    { length: 7 },
                    (_, index) => index + 1
                  ).map((value) => (
                    <option key={value} value={value}>
                      {value}{" "}
                      {value === 1 ? "day" : "days"}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {(recurrenceType === "weekly-frequency" ||
              recurrenceType === "weekly-total") && (
              <label className="block space-y-2">
                <span className="field-label">
                  Week starts on
                </span>

                <select
                  value={weekStartsOn}
                  onChange={(event) =>
                    setWeekStartsOn(
                      event.target.value as DayOfWeek
                    )
                  }
                  className="input-field w-full"
                >
                  {weekdays.map((day) => (
                    <option
                      key={day.value}
                      value={day.value}
                    >
                      {day.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-2">
                <span className="field-label">
                  Start date
                  {isEditing && " (original)"}
                </span>

                <input
                  type="date"
                  value={startDate}
                  disabled={isEditing}
                  onChange={(event) =>
                    setStartDate(event.target.value)
                  }
                  required
                  className="input-field w-full"
                />
              </label>

              <label className="block space-y-2">
                <span className="field-label">
                  End date (optional)
                </span>

                <input
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(event) =>
                    setEndDate(event.target.value)
                  }
                  className="input-field w-full"
                />
              </label>
            </div>

            <p className="text-xs text-muted">
              Habit timezone: {habitTimezone}
            </p>
          </section>
        </fieldset>

        {/* Validation errors */}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 p-4"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />

            <p className="text-sm leading-relaxed">
              {error}
            </p>
          </div>
        )}

        {/* Form actions */}

        <div className="flex flex-col-reverse gap-3 border-t border-primary/10 pt-6 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="rounded-xl border border-primary/15 px-6 py-3 font-medium text-muted transition-colors hover:bg-primary/5 disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={saving}
            className="flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 font-medium text-on-primary transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {saving ? (
              <>
                <LoaderCircle className="h-5 w-5 animate-spin motion-reduce:animate-none" />
                {isEditing
                  ? "Saving changes..."
                  : "Creating habit..."}
              </>
            ) : (
              <>
                {isEditing ? (
                  <Save className="h-5 w-5" />
                ) : (
                  <Plus className="h-5 w-5" />
                )}

                {isEditing
                  ? "Save changes"
                  : "Create habit"}
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}