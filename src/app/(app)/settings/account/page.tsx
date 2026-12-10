"use client";

import {
  useState,
  type FormEvent,
} from "react";

import {
  Mail,
  ShieldCheck,
  KeyRound,
  RefreshCw,
  Send,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import {
  changePasswordFormSchema,
  changeEmailSchema,
} from "@/lib/validation/auth";

import {
  changeAccountPassword,
  requestAccountEmailChange,
} from "@/services/accountSecurityService";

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

function AccountEditor() {
  const {
    user,
    profile,
    isEmailVerified,
    resendVerification,
    refreshUser,
  } = useAuth();

  const mutation = useSettingsMutation();

  const [currentPassword, setCurrentPassword] =
    useState("");

  const [newPassword, setNewPassword] =
    useState("");

  const [confirmPassword, setConfirmPassword] =
    useState("");

  const [newEmail, setNewEmail] =
    useState("");

  const [emailPassword, setEmailPassword] =
    useState("");

  const [validationError, setValidationError] =
    useState<string | null>(null);

  const [activeSection, setActiveSection] =
    useState<"verification" | "email" | "password">(
      "verification"
    );

  const supportsPassword =
    user?.providerData.some(
      (provider) =>
        provider.providerId === "password"
    ) ?? false;

  function prepare(
    section: typeof activeSection
  ) {
    setActiveSection(section);
    setValidationError(null);
    mutation.clearFeedback();
  }

  function feedback(
    section: typeof activeSection
  ) {
    if (activeSection !== section) {
      return null;
    }

    return (
      <SettingsFeedback
        saving={mutation.saving}
        error={validationError ?? mutation.error}
        success={mutation.success}
      />
    );
  }

  async function handlePasswordChange(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (mutation.saving) return;

    prepare("password");

    const result =
      changePasswordFormSchema.safeParse({
        currentPassword,
        newPassword,
        confirmPassword,
      });

    if (!result.success) {
      setValidationError(
        result.error.issues[0]?.message ??
          "Please check your passwords."
      );

      return;
    }

    await mutation.run(
      (uid) =>
        changeAccountPassword(uid, {
          currentPassword:
            result.data.currentPassword,
          newPassword:
            result.data.newPassword,
        }),
      {
        successMessage:
          "Your password has been changed successfully.",
      }
    );

    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }

  async function handleEmailChange(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (mutation.saving) return;

    prepare("email");

    const result = changeEmailSchema.safeParse({
      currentPassword: emailPassword,
      newEmail,
    });

    if (!result.success) {
      setValidationError(
        result.error.issues[0]?.message ??
          "Please check your email information."
      );

      return;
    }

    if (
      result.data.newEmail.toLowerCase() ===
      user?.email?.toLowerCase()
    ) {
      setValidationError(
        "Please enter a different email address."
      );

      return;
    }

    const saved = await mutation.run(
      (uid) =>
        requestAccountEmailChange(
          uid,
          result.data
        ),
      {
        successMessage:
          "A verification link has been requested for your new email address. Your current email remains active until verification is complete.",
      }
    );

    setEmailPassword("");

    if (saved) {
      setNewEmail("");
    }
  }

  async function handleRefresh() {
    if (mutation.saving) return;

    prepare("verification");

    await mutation.run(
      () => refreshUser(),
      {
        successMessage:
          "Your account information has been refreshed.",
      }
    );
  }

  async function handleResendVerification() {
    if (mutation.saving) return;

    prepare("verification");

    await mutation.run(
      () => resendVerification(),
      {
        successMessage:
          "A verification email has been requested.",
      }
    );
  }

  return (
    <>
      <SettingsCard
        title="Account information"
        description="Review your current sign-in information."
        icon={ShieldCheck}
      >
        <div className="space-y-5">
          <div className="rounded-2xl bg-surface-secondary p-5">
            <p className="text-sm text-muted">
              Current email address
            </p>

            <p className="mt-2 break-all font-semibold">
              {user?.email ?? profile?.email}
            </p>

            <span
              className={`
                mt-3 inline-flex rounded-full
                px-3 py-1 text-xs font-semibold
                ${
                  isEmailVerified
                    ? "bg-success/10 text-success"
                    : "bg-warning/10 text-warning"
                }
              `}
            >
              {isEmailVerified
                ? "Email verified"
                : "Email not verified"}
            </span>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="button-secondary"
              disabled={mutation.saving}
              onClick={handleRefresh}
            >
              <RefreshCw size={17} aria-hidden="true" />
              Refresh account status
            </button>

            {!isEmailVerified && (
              <button
                type="button"
                className="button-primary"
                disabled={mutation.saving}
                onClick={handleResendVerification}
              >
                <Send size={17} aria-hidden="true" />
                Resend verification
              </button>
            )}
          </div>

          {feedback("verification")}
        </div>
      </SettingsCard>

      <SettingsCard
        title="Change email address"
        description="Your existing email remains active until you verify your new address."
        icon={Mail}
      >
        {supportsPassword ? (
          <form
            onSubmit={handleEmailChange}
            className="space-y-5"
          >
            <SettingsField label="New email address">
              {(props) => (
                <input
                  {...props}
                  type="email"
                  className="input-field"
                  autoComplete="email"
                  maxLength={320}
                  required
                  value={newEmail}
                  disabled={mutation.saving}
                  onChange={(event) =>
                    setNewEmail(event.target.value)
                  }
                />
              )}
            </SettingsField>

            <SettingsField
              label="Current password"
              description="Confirm your identity before requesting an email change."
            >
              {(props) => (
                <input
                  {...props}
                  type="password"
                  className="input-field"
                  autoComplete="current-password"
                  required
                  value={emailPassword}
                  disabled={mutation.saving}
                  onChange={(event) =>
                    setEmailPassword(event.target.value)
                  }
                />
              )}
            </SettingsField>

            {feedback("email")}

            <button
              type="submit"
              className="button-primary"
              disabled={
                mutation.saving ||
                !newEmail.trim() ||
                !emailPassword
              }
            >
              Request email change
            </button>

            <p className="text-xs leading-6 text-muted">
              After completing verification, return here
              and select Refresh account status.
            </p>
          </form>
        ) : (
          <p className="text-sm text-muted">
            Email changes through password confirmation
            are unavailable for your current sign-in method.
          </p>
        )}
      </SettingsCard>

      <SettingsCard
        title="Change password"
        description="Keep your personal sanctuary secure."
        icon={KeyRound}
      >
        {supportsPassword ? (
          <form
            onSubmit={handlePasswordChange}
            className="space-y-5"
          >
            <SettingsField label="Current password">
              {(props) => (
                <input
                  {...props}
                  type="password"
                  className="input-field"
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  disabled={mutation.saving}
                  onChange={(event) =>
                    setCurrentPassword(event.target.value)
                  }
                />
              )}
            </SettingsField>

            <div className="grid gap-5 sm:grid-cols-2">
              <SettingsField
                label="New password"
                description="Use at least eight characters."
              >
                {(props) => (
                  <input
                    {...props}
                    type="password"
                    className="input-field"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    required
                    value={newPassword}
                    disabled={mutation.saving}
                    onChange={(event) =>
                      setNewPassword(event.target.value)
                    }
                  />
                )}
              </SettingsField>

              <SettingsField label="Confirm new password">
                {(props) => (
                  <input
                    {...props}
                    type="password"
                    className="input-field"
                    autoComplete="new-password"
                    maxLength={128}
                    required
                    value={confirmPassword}
                    disabled={mutation.saving}
                    onChange={(event) =>
                      setConfirmPassword(event.target.value)
                    }
                  />
                )}
              </SettingsField>
            </div>

            {feedback("password")}

            <button
              type="submit"
              className="button-primary"
              disabled={
                mutation.saving ||
                !currentPassword ||
                !newPassword ||
                !confirmPassword
              }
            >
              Update password
            </button>
          </form>
        ) : (
          <p className="text-sm text-muted">
            Password changes are unavailable for
            your current sign-in method.
          </p>
        )}
      </SettingsCard>
    </>
  );
}

export default function AccountSettingsPage() {
  const { user } = useAuth();

  return (
    <SettingsPageLayout section="account">
      {user ? (
        <AccountEditor key={user.uid} />
      ) : (
        <SettingsCard title="Account unavailable">
          <p className="text-sm text-muted">
            Please sign in to manage your account.
          </p>
        </SettingsCard>
      )}
    </SettingsPageLayout>
  );
}
