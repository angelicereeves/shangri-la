"use client";

import {
  Globe,
  Clock,
  CalendarDays,
  Ruler,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import {
  useRegionalClock,
} from "@/hooks/useRegionalClock";

import {
  patchRegionalPreferences,
} from "@/services/preferencesService";

import {
  regionalPreferencePatchSchema,
} from "@/lib/validation/preferences";

import type {
  RegionalPreferences,
} from "@/types/user";

import SettingsPageLayout from
  "@/features/settings/components/SettingsPageLayout";

import SettingsCard from
  "@/features/settings/components/SettingsCard";

import SettingsField from
  "@/features/settings/components/SettingsField";

import SettingsFeedback from
  "@/features/settings/components/SettingsFeedback";

import {
  useSettingsMutation,
} from "@/features/settings/hooks/useSettingsMutation";

import {
  getTimezoneOptions,
  getLocaleOptions,
  WEEK_START_OPTIONS,
} from "@/features/settings/utils/regionalOptions";

function RegionalEditor({
  regional,
}: {
  regional: RegionalPreferences;
}) {
  const { refreshPreferences } = useAuth();

  const clock = useRegionalClock();

  const mutation = useSettingsMutation();

  const timezoneOptions =
    getTimezoneOptions(regional.timezone);

  const localeOptions =
    getLocaleOptions(regional.locale);

  async function savePreference(
    patch: Partial<RegionalPreferences>
  ) {
    if (mutation.saving) return;

    await mutation.run(
      async (uid) => {
        const validated =
          regionalPreferencePatchSchema.parse(patch);

        await patchRegionalPreferences(
          uid,
          validated
        );

        await refreshPreferences();
      },
      {
        successMessage:
          "Your regional preferences have been saved.",
      }
    );
  }

  return (
    <>
      <section className="theme-gradient rounded-[2rem] p-7 text-white sm:p-9">
        <p className="text-sm text-white/75">
          Your regional clock
        </p>

        <p className="mt-4 font-heading text-5xl font-semibold sm:text-6xl">
          {clock.ready ? clock.time : "—"}
        </p>

        <p className="mt-4 text-lg text-white">
          {clock.fullDate}
        </p>

        <p className="mt-2 text-sm text-white/75">
          {regional.timezone}
        </p>
      </section>

      <SettingsFeedback
        saving={mutation.saving}
        error={mutation.error}
        success={mutation.success}
      />

      <SettingsCard
        title="Language and regional formatting"
        description="Customize how dates and times are presented."
        icon={Globe}
      >
        <div className="grid gap-6 sm:grid-cols-2">
          <SettingsField
            label="Regional format"
            description="Controls regional formatting. The application interface currently remains in English."
          >
            {(props) => (
              <select
                {...props}
                className="input-field"
                value={regional.locale}
                disabled={mutation.saving}
                onChange={(event) =>
                  savePreference({
                    locale: event.target.value,
                  })
                }
              >
                {localeOptions.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            )}
          </SettingsField>

          <SettingsField
            label="Timezone"
            description="Used for your regional clock and date-sensitive features."
          >
            {(props) => (
              <select
                {...props}
                className="input-field"
                value={regional.timezone}
                disabled={mutation.saving}
                onChange={(event) =>
                  savePreference({
                    timezone: event.target.value,
                  })
                }
              >
                {timezoneOptions.map((timezone) => (
                  <option
                    key={timezone}
                    value={timezone}
                  >
                    {timezone.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            )}
          </SettingsField>
        </div>
      </SettingsCard>

      <SettingsCard
        title="Time preferences"
        description="Choose how time is displayed."
        icon={Clock}
      >
        <SettingsField label="Time format">
          {(props) => (
            <select
              {...props}
              className="input-field"
              value={regional.timeFormat}
              disabled={mutation.saving}
              onChange={(event) => {
                const value = event.target.value;

                if (
                  value === "12-hour" ||
                  value === "24-hour"
                ) {
                  void savePreference({
                    timeFormat: value,
                  });
                }
              }}
            >
              <option value="12-hour">
                12-hour — 3:30 PM
              </option>

              <option value="24-hour">
                24-hour — 15:30
              </option>
            </select>
          )}
        </SettingsField>
      </SettingsCard>

      <SettingsCard
        title="Calendar preferences"
        description="Organize your weeks around your personal routine."
        icon={CalendarDays}
      >
        <SettingsField label="First day of the week">
          {(props) => (
            <select
              {...props}
              className="input-field"
              value={regional.weekStartsOn}
              disabled={mutation.saving}
              onChange={(event) => {
                const option =
                  WEEK_START_OPTIONS.find(
                    (entry) =>
                      entry.value === event.target.value
                  );

                if (option) {
                  void savePreference({
                    weekStartsOn: option.value,
                  });
                }
              }}
            >
              {WEEK_START_OPTIONS.map((option) => (
                <option
                  key={option.value}
                  value={option.value}
                >
                  {option.label}
                </option>
              ))}
            </select>
          )}
        </SettingsField>
      </SettingsCard>

      <SettingsCard
        title="Measurement preferences"
        description="Choose your preferred measurement system."
        icon={Ruler}
      >
        <SettingsField
          label="Measurement system"
          description="This preference is saved for measurement-aware features as they become available."
        >
          {(props) => (
            <select
              {...props}
              className="input-field"
              value={regional.measurementSystem}
              disabled={mutation.saving}
              onChange={(event) => {
                const value = event.target.value;

                if (
                  value === "metric" ||
                  value === "imperial"
                ) {
                  void savePreference({
                    measurementSystem: value,
                  });
                }
              }}
            >
              <option value="metric">
                Metric — kilograms, kilometers, liters
              </option>

              <option value="imperial">
                Imperial — pounds, miles, fluid ounces
              </option>
            </select>
          )}
        </SettingsField>
      </SettingsCard>

      <p className="text-center text-sm text-muted">
        Your regional preferences are saved automatically.
      </p>
    </>
  );
}

export default function RegionalSettingsPage() {
  const { user, preferences } = useAuth();

  return (
    <SettingsPageLayout section="regional">
      {user && preferences ? (
        <RegionalEditor
          key={user.uid}
          regional={preferences.regional}
        />
      ) : (
        <SettingsCard title="Preferences unavailable">
          <p className="text-sm text-muted">
            Your regional preferences could not be loaded.
          </p>
        </SettingsCard>
      )}
    </SettingsPageLayout>
  );
}
