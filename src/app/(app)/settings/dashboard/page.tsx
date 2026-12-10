"use client";

import Link from "next/link";

import {
  PanelsTopLeft,
  LayoutGrid,
  Sparkles,
  ArrowRight,
  RotateCcw,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import { ROUTES } from "@/config/routes";

import {
  patchDashboardPreferences,
} from "@/services/preferencesService";

import type {
  DashboardPreferences,
} from "@/types/user";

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
  DASHBOARD_LAYOUT_OPTIONS,
  DASHBOARD_WIDGET_OPTIONS,
} from "@/features/settings/utils/dashboardOptions";

function DashboardEditor({
  dashboard,
}: {
  dashboard: DashboardPreferences;
}) {
  const { refreshPreferences } = useAuth();

  const mutation = useSettingsMutation();

  const visibleSections =
    DASHBOARD_LAYOUT_OPTIONS.filter(
      (option) => dashboard[option.id]
    ).length;

  const enabledWidgets =
    DASHBOARD_WIDGET_OPTIONS.filter(
      (option) => dashboard[option.id]
    ).length;

  async function savePreferences(
    patch: Partial<DashboardPreferences>
  ) {
    if (mutation.saving) return;

    await mutation.run(
      async (uid) => {
        await patchDashboardPreferences(
          uid,
          patch
        );

        await refreshPreferences();
      },
      {
        successMessage:
          "Your dashboard preferences have been saved.",
      }
    );
  }

  async function restoreLayout() {
    const patch: Partial<DashboardPreferences> = {};

    for (const option of DASHBOARD_LAYOUT_OPTIONS) {
      if (!dashboard[option.id]) {
        patch[option.id] = true;
      }
    }

    if (Object.keys(patch).length > 0) {
      await savePreferences(patch);
    }
  }

  return (
    <>
      <section className="theme-gradient rounded-[2rem] p-7 text-white sm:p-9">
        <PanelsTopLeft
          size={30}
          aria-hidden="true"
        />

        <h2 className="mt-5 text-3xl text-white sm:text-4xl">
          Your day, your way.
        </h2>

        <p className="mt-4 max-w-xl text-sm leading-7 text-white/80">
          Create a daily overview that reflects
          what matters most to you, without
          unnecessary distractions.
        </p>

        <div className="mt-7 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/15 bg-white/10 p-5">
            <p className="text-3xl font-semibold">
              {visibleSections}/{DASHBOARD_LAYOUT_OPTIONS.length}
            </p>

            <p className="mt-2 text-sm text-white/75">
              Optional dashboard sections visible
            </p>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-5">
            <p className="text-3xl font-semibold">
              {enabledWidgets}/{DASHBOARD_WIDGET_OPTIONS.length}
            </p>

            <p className="mt-2 text-sm text-white/75">
              Future widgets selected
            </p>
          </div>
        </div>
      </section>

      <SettingsFeedback
        saving={mutation.saving}
        error={mutation.error}
        success={mutation.success}
      />

      <SettingsCard
        title="Dashboard layout"
        description="Choose which optional sections appear on your dashboard today."
        icon={LayoutGrid}
      >
        <div className="space-y-3">
          {DASHBOARD_LAYOUT_OPTIONS.map((option) => (
            <SettingsToggle
              key={option.id}
              label={option.label}
              description={option.description}
              checked={dashboard[option.id]}
              disabled={mutation.saving}
              onChange={(checked) => {
                void savePreferences({
                  [option.id]: checked,
                });
              }}
            />
          ))}
        </div>

        <p className="mt-5 text-sm leading-6 text-muted">
          Your personalized welcome banner
          always remains visible.
        </p>

        <button
          type="button"
          className="button-secondary mt-5"
          disabled={
            mutation.saving ||
            visibleSections ===
              DASHBOARD_LAYOUT_OPTIONS.length
          }
          onClick={restoreLayout}
        >
          <RotateCcw
            size={17}
            aria-hidden="true"
          />
          Restore default layout
        </button>
      </SettingsCard>

      <SettingsCard
        title="Daily overview widgets"
        description="Prepare your personalized daily overview for future dashboard integrations."
        icon={Sparkles}
      >
        <div className="mb-5 rounded-2xl border border-primary/20 bg-primary-light p-4">
          <p className="text-sm font-semibold text-primary">
            Coming in a future update
          </p>

          <p className="mt-2 text-sm leading-6 text-muted">
            Your selections are saved now.
            These widgets will appear when their
            dashboard integrations are implemented.
          </p>
        </div>

        <div className="space-y-3">
          {DASHBOARD_WIDGET_OPTIONS.map((option) => (
            <SettingsToggle
              key={option.id}
              label={option.label}
              description={option.description}
              checked={dashboard[option.id]}
              disabled={mutation.saving}
              onChange={(checked) => {
                void savePreferences({
                  [option.id]: checked,
                });
              }}
            />
          ))}
        </div>
      </SettingsCard>

      <SettingsCard
        title="Explore your dashboard"
        description="See how your saved layout looks."
      >
        <Link
          href={ROUTES.DASHBOARD}
          className="button-primary"
        >
          View dashboard
          <ArrowRight
            size={17}
            aria-hidden="true"
          />
        </Link>
      </SettingsCard>

      <p className="text-center text-sm text-muted">
        Your dashboard preferences are saved automatically.
      </p>
    </>
  );
}

export default function DashboardSettingsPage() {
  const { user, preferences } = useAuth();

  return (
    <SettingsPageLayout section="dashboard">
      {user && preferences ? (
        <DashboardEditor
          key={user.uid}
          dashboard={preferences.dashboard}
        />
      ) : (
        <SettingsCard title="Preferences unavailable">
          <p className="text-sm text-muted">
            Your dashboard preferences could not be loaded.
          </p>
        </SettingsCard>
      )}
    </SettingsPageLayout>
  );
}
