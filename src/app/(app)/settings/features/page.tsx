"use client";

import {
  LayoutGrid,
  Puzzle,
  ShieldCheck,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import {
  patchFeaturePreferences,
} from "@/services/preferencesService";

import type {
  FeatureId,
  FeaturePreferences,
} from "@/types/features";

import SettingsPageLayout from
  "@/features/settings/components/SettingsPageLayout";

import SettingsCard from
  "@/features/settings/components/SettingsCard";

import SettingsToggle from
  "@/features/settings/components/SettingsToggle";

import SettingsFeedback from
  "@/features/settings/components/SettingsFeedback";

import {
  useSettingsMutation,
} from "@/features/settings/hooks/useSettingsMutation";

import {
  FEATURE_SETTING_GROUPS,
  MAIN_MODULE_IDS,
} from "@/features/settings/utils/featureOptions";

function FeatureEditor({
  preferences,
}: {
  preferences: FeaturePreferences;
}) {
  const { refreshPreferences } = useAuth();

  const mutation = useSettingsMutation();

  const enabledModules = MAIN_MODULE_IDS.filter(
    (id) => preferences[id]
  ).length;

  const enabledFeatures = Object.values(
    preferences
  ).filter(Boolean).length;

  async function updateFeature(
    feature: FeatureId,
    enabled: boolean
  ) {
    if (
      mutation.saving ||
      preferences[feature] === enabled
    ) {
      return;
    }

    await mutation.run(
      async (uid) => {
        await patchFeaturePreferences(uid, {
          [feature]: enabled,
        });

        await refreshPreferences();
      },
      {
        successMessage:
          "Your feature preferences have been saved.",
      }
    );
  }

  return (
    <>
      <section className="theme-gradient rounded-[2rem] p-7 text-white sm:p-9">
        <p className="text-sm text-white/75">
          Your personalized experience
        </p>

        <h2 className="mt-3 text-3xl text-white sm:text-4xl">
          Make room for what matters.
        </h2>

        <p className="mt-4 max-w-xl text-sm leading-7 text-white/80">
          Your sanctuary should support your needs.
          Choose the areas that belong in your life
          and adjust them whenever your priorities change.
        </p>

        <div className="mt-7 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/15 bg-white/10 p-5">
            <p className="text-3xl font-semibold">
              {enabledModules}/{MAIN_MODULE_IDS.length}
            </p>

            <p className="mt-2 text-sm text-white/75">
              Main modules enabled
            </p>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-5">
            <p className="text-3xl font-semibold">
              {enabledFeatures}/{Object.keys(preferences).length}
            </p>

            <p className="mt-2 text-sm text-white/75">
              Total features enabled
            </p>
          </div>
        </div>
      </section>

      <SettingsFeedback
        saving={mutation.saving}
        error={mutation.error}
        success={mutation.success}
      />

      {FEATURE_SETTING_GROUPS.map((group) => (
        <SettingsCard
          key={group.id}
          title={group.title}
          description={group.description}
          icon={
            group.id === "modules"
              ? LayoutGrid
              : Puzzle
          }
        >
          <div className="space-y-3">
            {group.features.map((feature) => (
              <SettingsToggle
                key={feature.id}
                label={feature.name}
                description={feature.description}
                checked={preferences[feature.id]}
                disabled={mutation.saving}
                onChange={(enabled) => {
                  void updateFeature(
                    feature.id,
                    enabled
                  );
                }}
              />
            ))}
          </div>
        </SettingsCard>
      ))}

      <SettingsCard
        title="Your information stays yours"
        icon={ShieldCheck}
      >
        <p className="text-sm leading-7 text-muted">
          Turning off a module does not delete your
          existing information. You can enable it again
          whenever you are ready.
        </p>

        <p className="mt-3 text-sm leading-7 text-muted">
          Main module preferences control navigation
          and access to their respective areas.
          Additional tool preferences are saved for
          their future integrations.
        </p>

        <p className="mt-3 text-sm leading-7 text-muted">
          Today and Settings remain available regardless
          of your feature selections.
        </p>
      </SettingsCard>

      <p className="text-center text-sm text-muted">
        Your feature preferences are saved automatically.
      </p>
    </>
  );
}

export default function FeatureSettingsPage() {
  const { user, preferences } = useAuth();

  return (
    <SettingsPageLayout section="features">
      {user && preferences ? (
        <FeatureEditor
          key={user.uid}
          preferences={preferences.features}
        />
      ) : (
        <SettingsCard title="Preferences unavailable">
          <p className="text-sm text-muted">
            Your feature preferences could not be loaded.
          </p>
        </SettingsCard>
      )}
    </SettingsPageLayout>
  );
}
