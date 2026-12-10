"use client";

import {
  Bell,
  BellOff,
  CalendarClock,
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

type ReminderId = Exclude<
  keyof NotificationPreferences,
  "enabled"
>;

const REMINDER_OPTIONS: readonly {
  id: ReminderId;
  label: string;
  description: string;
}[] = [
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

function NotificationEditor({
  notifications,
}: {
  notifications: NotificationPreferences;
}) {
  const { refreshPreferences } = useAuth();

  const mutation = useSettingsMutation();

  const selectedCount = REMINDER_OPTIONS.filter(
    (option) => notifications[option.id]
  ).length;

  async function savePreferences(
    patch: Partial<NotificationPreferences>
  ) {
    await mutation.run(
      async (uid) => {
        await patchNotificationPreferences(
          uid,
          patch
        );

        await refreshPreferences();
      },
      {
        successMessage:
          "Your notification preferences have been saved.",
      }
    );
  }

  return (
    <>
      <section className="theme-gradient rounded-[2rem] p-7 text-white sm:p-9">
        {notifications.enabled ? (
          <Bell size={30} aria-hidden="true" />
        ) : (
          <BellOff size={30} aria-hidden="true" />
        )}

        <h2 className="mt-5 text-3xl text-white sm:text-4xl">
          Gentle reminders, meaningful progress.
        </h2>

        <p className="mt-4 max-w-xl text-sm leading-7 text-white/80">
          Decide which reminders you would like
          to receive as you build healthier routines
          and work toward your personal goals.
        </p>

        <div className="mt-7 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/15 bg-white/10 p-5">
            <p className="text-2xl font-semibold">
              {notifications.enabled
                ? "Enabled"
                : "Disabled"}
            </p>

            <p className="mt-2 text-sm text-white/75">
              Saved notification preference
            </p>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-5">
            <p className="text-2xl font-semibold">
              {selectedCount}/{REMINDER_OPTIONS.length}
            </p>

            <p className="mt-2 text-sm text-white/75">
              Reminder types selected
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
        title="Notification preferences"
        description="Choose whether future reminders should be enabled."
        icon={Bell}
      >
        <SettingsToggle
          label="Enable notifications"
          description="Allow reminders when notification delivery becomes available."
          checked={notifications.enabled}
          disabled={mutation.saving}
          onChange={(checked) => {
            void savePreferences({
              enabled: checked,
            });
          }}
        />

        <p className="mt-4 text-sm leading-6 text-muted">
          Turning notifications off preserves your
          individual reminder selections.
        </p>
      </SettingsCard>

      <SettingsCard
        title="Personal reminders"
        description="Choose which reminders support your daily routine."
        icon={CalendarClock}
      >
        {!notifications.enabled && (
          <p className="mb-5 rounded-xl bg-surface-secondary p-4 text-sm leading-6 text-muted">
            Your reminder selections are preserved.
            Enable notifications to change them.
          </p>
        )}

        <div className="space-y-3">
          {REMINDER_OPTIONS.map((option) => (
            <SettingsToggle
              key={option.id}
              label={option.label}
              description={option.description}
              checked={notifications[option.id]}
              disabled={
                mutation.saving ||
                !notifications.enabled
              }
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
        title="Notification availability"
        icon={BellOff}
      >
        <div className="rounded-2xl bg-surface-secondary p-5">
          <p className="font-semibold text-foreground">
            Delivery coming in a future update
          </p>

          <p className="mt-3 text-sm leading-6 text-muted">
            Your notification preferences are saved,
            but automatic reminders, browser notifications
            and email delivery are not yet available.
          </p>

          <p className="mt-3 text-sm leading-6 text-muted">
            You do not need to grant browser notification
            permissions at this time.
          </p>
        </div>
      </SettingsCard>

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
