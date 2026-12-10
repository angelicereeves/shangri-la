"use client";

import Link from "next/link";

import {
  ShieldCheck,
  LockKeyhole,
  UserRoundPlus,
  Database,
  KeyRound,
  ArrowRight,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import { ROUTES } from "@/config/routes";

import {
  patchPrivacyPreferences,
} from "@/services/preferencesService";

import type {
  PrivacyPreferences,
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

function PrivacyEditor({
  privacy,
}: {
  privacy: PrivacyPreferences;
}) {
  const { refreshPreferences } = useAuth();

  const mutation = useSettingsMutation();

  async function saveConnectionPreference(
    checked: boolean
  ) {
    await mutation.run(
      async (uid) => {
        await patchPrivacyPreferences(uid, {
          allowConnectionRequests: checked,
        });

        await refreshPreferences();
      },
      {
        successMessage:
          "Your privacy preferences have been saved.",
      }
    );
  }

  return (
    <>
      <section className="theme-gradient rounded-[2rem] p-7 text-white sm:p-9">
        <ShieldCheck
          size={32}
          aria-hidden="true"
        />

        <h2 className="mt-5 text-3xl text-white sm:text-4xl">
          Your sanctuary, your boundaries.
        </h2>

        <p className="mt-4 max-w-xl text-sm leading-7 text-white/80">
          Personal growth is personal.
          Manage your privacy preferences,
          account security and access to your
          personal information.
        </p>
      </section>

      <SettingsFeedback
        saving={mutation.saving}
        error={mutation.error}
        success={mutation.success}
      />

      <SettingsCard
        title="Relationship and connections"
        description="Choose your preference for future relationship connections."
        icon={UserRoundPlus}
      >
        <SettingsToggle
          label="Allow connection requests"
          description="Allow other users to request a connection when relationship functionality becomes available."
          checked={privacy.allowConnectionRequests}
          disabled={mutation.saving}
          onChange={(checked) => {
            void saveConnectionPreference(checked);
          }}
        />

        <div className="mt-5 rounded-2xl bg-surface-secondary p-4">
          <p className="text-sm font-semibold text-foreground">
            Future relationship integration
          </p>

          <p className="mt-2 text-sm leading-6 text-muted">
            This preference is saved now.
            Connection requests and their privacy
            enforcement are not yet implemented.
            Enabling this setting does not currently
            share any personal information.
          </p>
        </div>
      </SettingsCard>

      <SettingsCard
        title="Account security"
        description="Manage the credentials used to access your sanctuary."
        icon={LockKeyhole}
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-surface-secondary p-5">
            <h3 className="font-semibold">
              Authentication
            </h3>

            <p className="mt-2 text-sm leading-6 text-muted">
              Your account provides authenticated access
              to your personal workspace.
              Keep your sign-in credentials private.
            </p>
          </div>

          <div className="rounded-2xl bg-surface-secondary p-5">
            <h3 className="font-semibold">
              Sensitive account changes
            </h3>

            <p className="mt-2 text-sm leading-6 text-muted">
              Password and email changes require
              confirmation of your current credentials.
            </p>
          </div>

          <Link
            href={ROUTES.SETTINGS.ACCOUNT}
            className="button-secondary"
          >
            <KeyRound size={17} aria-hidden="true" />
            Manage account security
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>
      </SettingsCard>

      <SettingsCard
        title="Your personal information"
        description="Access and manage the personal information stored in your account."
        icon={Database}
      >
        <p className="text-sm leading-6 text-muted">
          You can request a downloadable copy
          of your supported personal records
          through Data Management.
        </p>

        <Link
          href={ROUTES.SETTINGS.DATA}
          className="button-secondary mt-5"
        >
          Manage personal data
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </SettingsCard>

      <p className="text-center text-sm text-muted">
        Your privacy preferences are saved automatically.
      </p>
    </>
  );
}

export default function PrivacySettingsPage() {
  const { user, preferences } = useAuth();

  return (
    <SettingsPageLayout section="privacy">
      {user && preferences ? (
        <PrivacyEditor
          key={user.uid}
          privacy={preferences.privacy}
        />
      ) : (
        <SettingsCard title="Preferences unavailable">
          <p className="text-sm text-muted">
            Your privacy preferences could not be loaded.
          </p>
        </SettingsCard>
      )}
    </SettingsPageLayout>
  );
}
