"use client";

import {
  Bell,
  BellOff,
  CalendarClock,
  UsersRound,
  ShieldCheck,
  Info,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import {
  patchNotificationPreferences,
} from "@/services/preferencesService";

import type {
  NotificationPreferences,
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

type ReminderId =
  | "scheduleReminders"
  | "habitReminders"
  | "hydrationReminders"
  | "journalReminders"
  | "weeklyReviewReminders";

type RelationshipPreferenceId =
  | "relationshipNotifications"
  | "sharingNotifications";

type PreferenceOption<T extends keyof NotificationPreferences> = {
  readonly id: T;
  readonly label: string;
  readonly description: string;
};

const REMINDER_OPTIONS: readonly PreferenceOption<ReminderId>[] = [
  {
    id: "scheduleReminders",
    label: "Schedule reminders",
    description:
      "Reminders for planned activities and daily routines.",
  },
  {
    id: "habitReminders",
    label: "Habit reminders",
    description:
      "Gentle reminders to maintain your daily habits.",
  },
  {
    id: "hydrationReminders",
    label: "Hydration reminders",
    description:
      "Reminders to work toward your daily hydration target.",
  },
  {
    id: "journalReminders",
    label: "Journal reminders",
    description:
      "Encouragement to make time for personal reflection.",
  },
  {
    id: "weeklyReviewReminders",
    label: "Weekly review reminders",
    description:
      "Reminders to reflect on your week and prepare for the next.",
  },
];

const RELATIONSHIP_OPTIONS:
  readonly PreferenceOption<RelationshipPreferenceId>[] = [
    {
      id: "relationshipNotifications",
      label: "Relationship updates",
      description:
        "Connection invitations, accepted invitations and disconnection updates.",
    },
    {
      id: "sharingNotifications",
      label: "Sharing and permission updates",
      description:
        "Resources shared with you and changes to your collaboration permissions.",
    },
  ];

function NotificationEditor({
  notifications,
}: {
  notifications: NotificationPreferences;
}) {
  const mutation = useSettingsMutation();

  const optionalOptions = [
    ...REMINDER_OPTIONS,
    ...RELATIONSHIP_OPTIONS,
  ];

  const selectedCount = optionalOptions.filter(
    (option) => notifications[option.id],
  ).length;

  async function savePreferences(
    patch: Partial<NotificationPreferences>,
  ) {
    await mutation.run(
      async (uid) => {
        await patchNotificationPreferences(
          uid,
          patch,
        );
      },
      {
        successMessage:
          "Your notification preferences have been saved.",
      },
    );
  }

  const optionalControlsDisabled =
    mutation.saving || !notifications.enabled;

  return (
    <>
      <section className="theme-gradient rounded-[2rem] p-6 text-white sm:p-8">
        {notifications.enabled ? (
          <Bell size={28} aria-hidden="true" />
        ) : (
          <BellOff size={28} aria-hidden="true" />
        )}

        <h2 className="mt-4 text-2xl text-white sm:text-3xl">
          Stay informed, on your terms.
        </h2>

        <p className="mt-3 max-w-xl text-sm leading-7 text-white/80">
          Choose the updates that matter to you while
          staying informed about changes to the resources
          you own.
        </p>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/15 bg-white/10 p-4">
            <p className="text-xl font-semibold">
              {notifications.enabled
                ? "Enabled"
                : "Disabled"}
            </p>

            <p className="mt-1 text-sm text-white/75">
              Optional notifications
            </p>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-4">
            <p className="text-xl font-semibold">
              {selectedCount}/{optionalOptions.length}
            </p>

            <p className="mt-1 text-sm text-white/75">
              Optional preferences selected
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
        title="General preferences"
        description="Manage optional notification delivery."
        icon={Bell}
      >
        <SettingsToggle
          label="Enable optional notifications"
          description="Allow optional relationship, sharing and personal reminder notifications."
          checked={notifications.enabled}
          disabled={mutation.saving}
          onChange={(checked) => {
            void savePreferences({
              enabled: checked,
            });
          }}
        />

        <p className="mt-4 text-sm leading-6 text-muted">
          Turning optional notifications off preserves
          your individual selections. Mandatory account
          activity notifications remain enabled.
        </p>
      </SettingsCard>

      <SettingsCard
        title="Relationships and sharing"
        description="Choose which updates about connections and shared resources you receive."
        icon={UsersRound}
      >
        {!notifications.enabled && (
          <p className="mb-4 rounded-xl bg-surface-secondary p-4 text-sm leading-6 text-muted">
            Optional notifications are disabled.
            Your selections are preserved.
          </p>
        )}

        <div className="space-y-3">
          {RELATIONSHIP_OPTIONS.map((option) => (
            <SettingsToggle
              key={option.id}
              label={option.label}
              description={option.description}
              checked={notifications[option.id]}
              disabled={optionalControlsDisabled}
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
        title="Account activity"
        description="Stay informed about changes to your own resources."
        icon={ShieldCheck}
      >
        <div className="rounded-2xl border border-border bg-surface-secondary p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
                <ShieldCheck
                  size={20}
                  aria-hidden="true"
                />
              </div>

              <p className="font-semibold text-foreground">
                Collaborative changes
              </p>
            </div>

            <span className="rounded-full bg-primary-light px-3 py-1.5 text-xs font-medium text-primary">
              Always enabled
            </span>
          </div>

          <p className="mt-4 text-sm leading-6 text-muted">
            Whenever another person successfully changes
            a resource that you own, you receive an
            account activity notification.
          </p>

          <p className="mt-3 text-sm leading-6 text-muted">
            These notifications cannot be disabled.
            They help you maintain awareness and control
            over your shared resources.
          </p>

          <p className="mt-3 text-sm leading-6 text-muted">
            Viewing a resource does not generate a
            collaborative change notification.
          </p>
        </div>
      </SettingsCard>

      <SettingsCard
        title="Personal reminders"
        description="Prepare your reminder preferences for future automatic delivery."
        icon={CalendarClock}
      >
        <div className="mb-4 flex items-start gap-3 rounded-xl bg-surface-secondary p-4">
          <Info
            size={18}
            className="mt-0.5 shrink-0 text-primary"
            aria-hidden="true"
          />

          <p className="text-sm leading-6 text-muted">
            Automatic personal reminders are not yet
            available. Your selections will be saved
            for when reminder delivery is introduced.
          </p>
        </div>

        {!notifications.enabled && (
          <p className="mb-4 text-sm leading-6 text-muted">
            Enable optional notifications to change
            your reminder selections.
          </p>
        )}

        <div className="space-y-3">
          {REMINDER_OPTIONS.map((option) => (
            <SettingsToggle
              key={option.id}
              label={option.label}
              description={option.description}
              checked={notifications[option.id]}
              disabled={optionalControlsDisabled}
              onChange={(checked) => {
                void savePreferences({
                  [option.id]: checked,
                });
              }}
            />
          ))}
        </div>
      </SettingsCard>

      <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <p className="text-sm font-medium text-foreground">
          Notification delivery
        </p>

        <p className="mt-2 text-sm leading-6 text-muted">
          Account activity and relationship notifications
          are delivered within Shangri-La when the
          corresponding features are available.
          Browser push notifications and email delivery
          are not currently supported.
        </p>
      </div>

      <p className="text-center text-sm text-muted">
        Your notification preferences are saved automatically.
      </p>
    </>
  );
}

export default function NotificationsSettingsPage() {
  const { user, preferences } = useAuth();

  return (
    <SettingsPageLayout section="notifications">
      {user && preferences ? (
        <NotificationEditor
          key={user.uid}
          notifications={preferences.notifications}
        />
      ) : (
        <SettingsCard title="Preferences unavailable">
          <p className="text-sm text-muted">
            Your notification preferences could not be loaded.
          </p>
        </SettingsCard>
      )}
    </SettingsPageLayout>
  );
}
