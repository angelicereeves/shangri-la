"use client";

import {
  Settings2,
  Globe,
  Clock3,
  Ruler,
  CalendarDays,
  Droplets,
  Moon,
  LocateFixed,
} from "lucide-react";

import OnboardingStepHeader from "../components/OnboardingStepHeader";

import type {
  OnboardingStepProps,
} from "./types";

import type {
  DayOfWeek,
} from "@/types/common";

function getTimezones(
  currentTimezone: string
): string[] {
  let supportedTimezones: string[] = [];

  try {
    supportedTimezones =
      Intl.supportedValuesOf("timeZone");
  } catch {
    supportedTimezones = [
      "Europe/Tirane",
      "Europe/London",
      "Europe/Paris",
      "Europe/Berlin",
      "America/New_York",
      "America/Chicago",
      "America/Denver",
      "America/Los_Angeles",
      "Asia/Tokyo",
      "Australia/Sydney",
    ];
  }

  return Array.from(
    new Set([
      "UTC",
      currentTimezone,
      ...supportedTimezones,
    ])
  ).sort();
}

const days: {
  value: DayOfWeek;
  label: string;
}[] = [
  { value: "monday", label: "Monday" },
  { value: "tuesday", label: "Tuesday" },
  { value: "wednesday", label: "Wednesday" },
  { value: "thursday", label: "Thursday" },
  { value: "friday", label: "Friday" },
  { value: "saturday", label: "Saturday" },
  { value: "sunday", label: "Sunday" },
];

export default function PreferencesStep({
  data,
  onChange,
  disabled = false,
}: OnboardingStepProps) {
  const timezones = getTimezones(
    data.regional.timezone
  );

  const showHydration =
    data.features.hydration;

  const showSleep =
    data.features.sleep;

  const useMetric =
    data.regional.measurementSystem === "metric";

  const hydrationPresets = useMetric
    ? [1000, 1500, 2000, 2500, 3000]
    : [32, 48, 64, 80, 96].map(
        (ounces) =>
          Math.round(ounces * 29.5735295625)
      );

  const sleepPresets = [
    360,
    420,
    450,
    480,
    510,
    540,
  ];

  function detectTimezone() {
    const timezone =
      Intl.DateTimeFormat()
        .resolvedOptions()
        .timeZone || "UTC";

    onChange({
      regional: {
        ...data.regional,
        timezone,
      },
    });
  }

  function formatHydration(ml: number) {
    if (useMetric) {
      return `${ml / 1000} L`;
    }

    return `${Math.round(
      ml / 29.5735295625
    )} fl oz`;
  }

  function formatSleep(minutes: number) {
    return `${minutes / 60} hours`;
  }

  return (
    <div>
      <OnboardingStepHeader
        icon={Settings2}
        eyebrow="Your preferences"
        title="The little details."
        description="Make your sanctuary work naturally with your everyday life."
        optional
      />

      {/* Regional preferences */}

      <section className="surface-card p-6 sm:p-8">
        <div className="mb-7 flex items-center gap-3">
          <div className="flex size-12 items-center justify-center rounded-xl bg-primary-light text-primary">
            <Globe size={23} />
          </div>

          <div>
            <h2 className="text-xl">
              Regional preferences
            </h2>

            <p className="mt-1 text-xs text-muted">
              Make time and measurements familiar.
            </p>
          </div>
        </div>

        <div className="space-y-7">
          {/* Timezone */}

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="onboarding-timezone"
                className="field-label"
              >
                Timezone
              </label>

              <button
                type="button"
                onClick={detectTimezone}
                disabled={disabled}
                className="flex items-center gap-1.5 text-xs font-semibold text-primary disabled:opacity-50"
              >
                <LocateFixed size={14} />
                Detect automatically
              </button>
            </div>

            <select
              id="onboarding-timezone"
              className="input-field w-full"
              value={data.regional.timezone}
              disabled={disabled}
              onChange={(event) =>
                onChange({
                  regional: {
                    ...data.regional,

                    timezone: event.target.value,
                  },
                })
              }
            >
              {timezones.map((timezone) => (
                <option
                  key={timezone}
                  value={timezone}
                >
                  {timezone.replaceAll("_", " ")}
                </option>
              ))}
            </select>

            <p className="mt-2 text-xs text-muted">
              Used for schedules, daily records
              and reminders.
            </p>
          </div>

          {/* Time format */}

          <div>
            <div className="mb-3 flex items-center gap-2">
              <Clock3
                size={17}
                className="text-primary"
              />

              <p className="field-label">
                Time format
              </p>
            </div>

            <div
              role="group"
              aria-label="Time format"
              className="grid grid-cols-2 gap-3"
            >
              {[
                {
                  value: "12-hour",
                  example: "2:30 PM",
                },
                {
                  value: "24-hour",
                  example: "14:30",
                },
              ].map((option) => (
                <button
                  key={option.value}
                  type="button"
                  disabled={disabled}
                  aria-pressed={
                    data.regional.timeFormat ===
                    option.value
                  }
                  onClick={() =>
                    onChange({
                      regional: {
                        ...data.regional,

                        timeFormat:
                          option.value as
                            | "12-hour"
                            | "24-hour",
                      },
                    })
                  }
                  className={`
                    rounded-2xl border-2
                    p-4 text-left transition-colors

                    ${
                      data.regional.timeFormat ===
                      option.value
                        ? "border-primary bg-primary-light"
                        : "border-border bg-surface"
                    }

                    disabled:opacity-50
                  `}
                >
                  <p className="text-xl font-semibold">
                    {option.example}
                  </p>

                  <p className="mt-1 text-xs text-muted">
                    {option.value}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Measurements */}

          <div>
            <div className="mb-3 flex items-center gap-2">
              <Ruler
                size={17}
                className="text-primary"
              />

              <p className="field-label">
                Measurement system
              </p>
            </div>

            <div
              role="group"
              aria-label="Measurement system"
              className="grid grid-cols-2 gap-3"
            >
              {[
                {
                  value: "metric",
                  title: "Metric",
                  example: "km, kg, ml",
                },
                {
                  value: "imperial",
                  title: "Imperial",
                  example: "mi, lb, fl oz",
                },
              ].map((option) => (
                <button
                  key={option.value}
                  type="button"
                  disabled={disabled}
                  aria-pressed={
                    data.regional.measurementSystem ===
                    option.value
                  }
                  onClick={() =>
                    onChange({
                      regional: {
                        ...data.regional,

                        measurementSystem:
                          option.value as
                            | "metric"
                            | "imperial",
                      },
                    })
                  }
                  className={`
                    rounded-2xl border-2
                    p-4 text-left transition-colors

                    ${
                      data.regional.measurementSystem ===
                      option.value
                        ? "border-primary bg-primary-light"
                        : "border-border bg-surface"
                    }

                    disabled:opacity-50
                  `}
                >
                  <p className="font-semibold">
                    {option.title}
                  </p>

                  <p className="mt-1 text-xs text-muted">
                    {option.example}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* First day of week */}

          <div>
            <div className="mb-3 flex items-center gap-2">
              <CalendarDays
                size={17}
                className="text-primary"
              />

              <label
                htmlFor="week-start"
                className="field-label"
              >
                First day of the week
              </label>
            </div>

            <select
              id="week-start"
              className="input-field w-full"
              disabled={disabled}
              value={data.regional.weekStartsOn}
              onChange={(event) =>
                onChange({
                  regional: {
                    ...data.regional,

                    weekStartsOn:
                      event.target.value as DayOfWeek,
                  },
                })
              }
            >
              {days.map((day) => (
                <option
                  key={day.value}
                  value={day.value}
                >
                  {day.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Wellness preferences */}

      {(showHydration || showSleep) && (
        <section className="surface-card mt-6 p-6 sm:p-8">
          <div className="mb-7">
            <h2 className="text-xl">
              Wellness tracking
            </h2>

            <p className="mt-2 text-sm leading-6 text-muted">
              Choose optional tracking targets
              that suit your individual needs.
            </p>
          </div>

          <div className="space-y-8">
            {/* Hydration */}

            {showHydration && (
              <div>
                <div className="mb-4 flex items-center gap-3">
                  <div className="flex size-10 items-center justify-center rounded-xl bg-primary-light text-primary">
                    <Droplets size={21} />
                  </div>

                  <div>
                    <p className="font-semibold">
                      Daily hydration target
                    </p>

                    <p className="mt-1 text-xs text-muted">
                      {formatHydration(
                        data.wellness.hydrationGoalMl
                      )}{" "}
                      per day
                    </p>
                  </div>
                </div>

                <div
                  role="group"
                  aria-label="Daily hydration target"
                  className="grid grid-cols-2 gap-2 sm:grid-cols-5"
                >
                  {hydrationPresets.map((amount) => (
                    <button
                      key={amount}
                      type="button"
                      disabled={disabled}
                      aria-pressed={
                        data.wellness.hydrationGoalMl ===
                        amount
                      }
                      onClick={() =>
                        onChange({
                          wellness: {
                            ...data.wellness,

                            hydrationGoalMl: amount,
                          },
                        })
                      }
                      className={`
                        min-h-12 rounded-xl border-2
                        px-3 py-3 text-sm font-medium
                        transition-colors

                        ${
                          data.wellness.hydrationGoalMl ===
                          amount
                            ? "border-primary bg-primary-light text-primary"
                            : "border-border bg-surface"
                        }

                        disabled:opacity-50
                      `}
                    >
                      {formatHydration(amount)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Sleep */}

            {showSleep && (
              <div>
                <div className="mb-4 flex items-center gap-3">
                  <div className="flex size-10 items-center justify-center rounded-xl bg-primary-light text-primary">
                    <Moon size={21} />
                  </div>

                  <div>
                    <p className="font-semibold">
                      Nightly sleep target
                    </p>

                    <p className="mt-1 text-xs text-muted">
                      {formatSleep(
                        data.wellness.sleepGoalMinutes
                      )}{" "}
                      per night
                    </p>
                  </div>
                </div>

                <div
                  role="group"
                  aria-label="Nightly sleep target"
                  className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6"
                >
                  {sleepPresets.map((minutes) => (
                    <button
                      key={minutes}
                      type="button"
                      disabled={disabled}
                      aria-pressed={
                        data.wellness.sleepGoalMinutes ===
                        minutes
                      }
                      onClick={() =>
                        onChange({
                          wellness: {
                            ...data.wellness,

                            sleepGoalMinutes: minutes,
                          },
                        })
                      }
                      className={`
                        min-h-12 rounded-xl border-2
                        px-3 py-3 text-sm font-medium
                        transition-colors

                        ${
                          data.wellness.sleepGoalMinutes ===
                          minutes
                            ? "border-primary bg-primary-light text-primary"
                            : "border-border bg-surface"
                        }

                        disabled:opacity-50
                      `}
                    >
                      {minutes / 60} hrs
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <p className="mt-7 border-t border-border pt-5 text-xs leading-5 text-muted">
            These are personal tracking preferences,
            not medical recommendations. Individual
            hydration and sleep needs vary. Choose
            targets appropriate for you, including
            any guidance from your healthcare provider.
            Custom targets will be available in Settings.
          </p>
        </section>
      )}
    </div>
  );
}