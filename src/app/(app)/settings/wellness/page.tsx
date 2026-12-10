"use client";

import {
  useState,
  type FormEvent,
} from "react";

import {
  Droplets,
  Moon,
  Check,
  HeartPulse,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import {
  patchWellnessPreferences,
} from "@/services/preferencesService";

import {
  wellnessPreferencePatchSchema,
} from "@/lib/validation/preferences";

import type {
  WellnessPreferences,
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

function WellnessEditor({
  wellness,
  imperial,
}: {
  wellness: WellnessPreferences;
  imperial: boolean;
}) {
  const { refreshPreferences } = useAuth();

  const mutation = useSettingsMutation();

  const [hydrationDraft, setHydrationDraft] =
    useState<string | null>(null);

  const [sleepDraft, setSleepDraft] =
    useState<string | null>(null);

  const [validationError, setValidationError] =
    useState<string | null>(null);

  const hydration =
    hydrationDraft ?? String(wellness.hydrationGoalMl);

  const sleep =
    sleepDraft ?? String(wellness.sleepGoalMinutes);

  const hasChanges =
    hydration !== String(wellness.hydrationGoalMl) ||
    sleep !== String(wellness.sleepGoalMinutes);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setValidationError(null);
    mutation.clearFeedback();

    if (!hydration.trim() || !sleep.trim()) {
      setValidationError(
        "Please enter both wellness targets."
      );
      return;
    }

    const patch: Partial<WellnessPreferences> = {};

    if (
      Number(hydration) !== wellness.hydrationGoalMl
    ) {
      patch.hydrationGoalMl = Number(hydration);
    }

    if (
      Number(sleep) !== wellness.sleepGoalMinutes
    ) {
      patch.sleepGoalMinutes = Number(sleep);
    }

    if (Object.keys(patch).length === 0) {
      setHydrationDraft(null);
      setSleepDraft(null);
      return;
    }

    const result =
      wellnessPreferencePatchSchema.safeParse(patch);

    if (!result.success) {
      setValidationError(
        "Enter a positive whole number for hydration and a sleep target between 0 and 1440 minutes."
      );
      return;
    }

    const saved = await mutation.run(
      async (uid) => {
        await patchWellnessPreferences(
          uid,
          result.data
        );

        await refreshPreferences();
      },
      {
        successMessage:
          "Your wellness targets have been saved.",
      }
    );

    if (saved) {
      setHydrationDraft(null);
      setSleepDraft(null);
    }
  }

  const hours = Math.floor(
    wellness.sleepGoalMinutes / 60
  );

  const minutes =
    wellness.sleepGoalMinutes % 60;

  return (
    <>
      <section className="theme-gradient rounded-[2rem] p-7 text-white sm:p-9">
        <HeartPulse
          size={30}
          aria-hidden="true"
        />

        <h2 className="mt-5 text-3xl text-white sm:text-4xl">
          Care for yourself intentionally.
        </h2>

        <p className="mt-4 max-w-xl text-sm leading-7 text-white/80">
          Set personal wellness targets that reflect
          your individual needs and circumstances.
        </p>

        <div className="mt-7 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/15 bg-white/10 p-5">
            <Droplets size={23} aria-hidden="true" />

            <p className="mt-4 text-3xl font-semibold">
              {imperial
                ? `${(wellness.hydrationGoalMl / 29.5735295625).toFixed(1)} fl oz`
                : `${wellness.hydrationGoalMl.toLocaleString()} ml`}
            </p>

            <p className="mt-2 text-sm text-white/75">
              Daily hydration target
            </p>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-5">
            <Moon size={23} aria-hidden="true" />

            <p className="mt-4 text-3xl font-semibold">
              {hours}h {minutes}m
            </p>

            <p className="mt-2 text-sm text-white/75">
              Daily sleep target
            </p>
          </div>
        </div>
      </section>

      <form
        onSubmit={handleSubmit}
        className="space-y-6"
      >
        <SettingsCard
          title="Hydration target"
          description="Choose your personal daily water intake target."
          icon={Droplets}
        >
          <SettingsField
            label="Daily hydration (milliliters)"
            description="Enter your target in milliliters. Your overview respects your preferred measurement system."
          >
            {(props) => (
              <input
                {...props}
                type="number"
                min={1}
                step={1}
                required
                className="input-field"
                value={hydration}
                disabled={mutation.saving}
                onChange={(event) => {
                  setHydrationDraft(event.target.value);
                  setValidationError(null);
                  mutation.clearFeedback();
                }}
              />
            )}
          </SettingsField>
        </SettingsCard>

        <SettingsCard
          title="Sleep target"
          description="Choose the amount of sleep you aim to get each day."
          icon={Moon}
        >
          <SettingsField
            label="Daily sleep (minutes)"
            description="For example, 480 minutes equals 8 hours."
          >
            {(props) => (
              <input
                {...props}
                type="number"
                min={0}
                max={1440}
                step={1}
                required
                className="input-field"
                value={sleep}
                disabled={mutation.saving}
                onChange={(event) => {
                  setSleepDraft(event.target.value);
                  setValidationError(null);
                  mutation.clearFeedback();
                }}
              />
            )}
          </SettingsField>
        </SettingsCard>

        <SettingsFeedback
          saving={mutation.saving}
          error={validationError ?? mutation.error}
          success={mutation.success}
        />

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            className="button-primary"
            disabled={!hasChanges || mutation.saving}
          >
            <Check size={17} aria-hidden="true" />
            Save wellness targets
          </button>

          <button
            type="button"
            className="button-secondary"
            disabled={!hasChanges || mutation.saving}
            onClick={() => {
              setHydrationDraft(null);
              setSleepDraft(null);
              setValidationError(null);
              mutation.clearFeedback();
            }}
          >
            Discard changes
          </button>
        </div>
      </form>

      <SettingsCard title="About your wellness targets">
        <p className="text-sm leading-7 text-muted">
          These are personal preferences, not medical
          recommendations. Your saved targets will be
          used by the hydration and sleep tracking
          tools when those integrations become available.
        </p>
      </SettingsCard>
    </>
  );
}

export default function WellnessSettingsPage() {
  const { user, preferences } = useAuth();

  return (
    <SettingsPageLayout section="wellness">
      {user && preferences ? (
        <WellnessEditor
          key={user.uid}
          wellness={preferences.wellness}
          imperial={
            preferences.regional.measurementSystem ===
            "imperial"
          }
        />
      ) : (
        <SettingsCard title="Preferences unavailable">
          <p className="text-sm text-muted">
            Your wellness preferences could not be loaded.
          </p>
        </SettingsCard>
      )}
    </SettingsPageLayout>
  );
}
