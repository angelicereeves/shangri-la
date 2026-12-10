"use client";

import {
  useState,
  type FormEvent,
} from "react";

import {
  UserRound,
  Mail,
  Check,
  RotateCcw,
  Camera,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import { getInitials } from "@/lib/utils/profile";

import {
  editableProfileSchema,
  type EditableProfilePatch,
} from "@/lib/validation/user";

import type { UserProfile } from "@/types/user";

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

function ProfileEditor({
  profile,
}: {
  profile: UserProfile;
}) {
  const { saveProfile } = useAuth();

  const mutation = useSettingsMutation();

  const [displayName, setDisplayName] =
    useState<string | null>(null);

  const [firstName, setFirstName] =
    useState<string | null>(null);

  const currentDisplayName =
    displayName ?? profile.displayName;

  const currentFirstName =
    firstName ?? profile.firstName;

  const [validationError, setValidationError] =
    useState<string | null>(null);

  const hasChanges =
    currentDisplayName.trim() !== profile.displayName ||
    currentFirstName.trim() !== profile.firstName;

  function discardChanges() {
    setDisplayName(null);
    setFirstName(null);
    setValidationError(null);
    mutation.clearFeedback();
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setValidationError(null);
    mutation.clearFeedback();

    const result = editableProfileSchema.safeParse({
      displayName: currentDisplayName,
      firstName: currentFirstName,
    });

    if (!result.success) {
      setValidationError(
        result.error.issues[0]?.message ??
          "Please check your profile information."
      );

      return;
    }

    const patch: EditableProfilePatch = {};

    if (
      result.data.displayName !== profile.displayName
    ) {
      patch.displayName = result.data.displayName;
    }

    if (
      result.data.firstName !== profile.firstName
    ) {
      patch.firstName = result.data.firstName;
    }

    if (Object.keys(patch).length === 0) {
      discardChanges();
      return;
    }

    const saved = await mutation.run(
      () => saveProfile(patch),
      {
        successMessage:
          "Your profile has been updated.",
      }
    );

    if (saved) {
      setDisplayName(null);
      setFirstName(null);
    }
  }

  return (
    <>
      <section className="theme-gradient rounded-[2rem] p-6 text-white sm:p-9">
        <div className="flex items-center gap-5">
          <div
            aria-hidden="true"
            className="
              flex size-20 shrink-0 items-center
              justify-center rounded-full border-2
              border-white/25 bg-white/15
              font-heading text-2xl font-semibold
            "
          >
            {getInitials(profile.displayName, "SL")}
          </div>

          <div className="min-w-0">
            <p className="text-sm text-white/75">
              Your personal sanctuary
            </p>

            <h2 className="mt-2 wrap-break-word text-3xl text-white">
              {profile.displayName}
            </h2>

            <p className="mt-2 break-all text-sm text-white/75">
              {profile.email}
            </p>
          </div>
        </div>
      </section>

      <SettingsCard
        title="Personal information"
        description="Choose how Shangri-La addresses you."
        icon={UserRound}
      >
        <form
          onSubmit={handleSubmit}
          className="space-y-6"
        >
          <div className="grid gap-6 sm:grid-cols-2">
            <SettingsField
              label="Display name"
              description="Your name throughout your personal account."
            >
              {(props) => (
                <input
                  {...props}
                  className="input-field"
                  value={currentDisplayName}
                  autoComplete="name"
                  maxLength={80}
                  required
                  disabled={mutation.saving}
                  onChange={(event) => {
                    setDisplayName(event.target.value);
                    setValidationError(null);
                    mutation.clearFeedback();
                  }}
                />
              )}
            </SettingsField>

            <SettingsField
              label="Preferred name"
              description="The name used in greetings and personalized messages."
            >
              {(props) => (
                <input
                  {...props}
                  className="input-field"
                  value={currentFirstName}
                  autoComplete="given-name"
                  maxLength={80}
                  required
                  disabled={mutation.saving}
                  onChange={(event) => {
                    setFirstName(event.target.value);
                    setValidationError(null);
                    mutation.clearFeedback();
                  }}
                />
              )}
            </SettingsField>
          </div>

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
              Save profile
            </button>

            <button
              type="button"
              className="button-secondary"
              disabled={!hasChanges || mutation.saving}
              onClick={discardChanges}
            >
              <RotateCcw size={17} aria-hidden="true" />
              Discard changes
            </button>
          </div>
        </form>
      </SettingsCard>

      <SettingsCard
        title="Account email"
        icon={Mail}
        description="The email address associated with your account."
      >
        <p className="break-all rounded-xl bg-surface-secondary p-4 text-sm">
          {profile.email}
        </p>

        <p className="mt-3 text-sm text-muted">
          You can change your email address in Account settings.
        </p>
      </SettingsCard>

      <SettingsCard
        title="Profile picture"
        icon={Camera}
        description="Personalize how your profile appears."
      >
        <p className="text-sm leading-6 text-muted">
          Your profile currently uses your initials.
          Photo uploads will be available in a future update.
        </p>
      </SettingsCard>
    </>
  );
}

export default function ProfileSettingsPage() {
  const { profile } = useAuth();

  return (
    <SettingsPageLayout section="profile">
      {profile ? (
        <ProfileEditor
          key={profile.uid}
          profile={profile}
        />
      ) : (
        <SettingsCard title="Profile unavailable">
          <p className="text-sm text-muted">
            Your profile could not be loaded.
            Please try again.
          </p>
        </SettingsCard>
      )}
    </SettingsPageLayout>
  );
}
