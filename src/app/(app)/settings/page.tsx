"use client";

import {
  Palette,
  Settings,
  Globe,
  Leaf,
} from "lucide-react";

import PageHeader from "@/components/layout/PageHeader";

import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";

import { getInitials } from "@/lib/utils/profile";
import {
  SETTINGS_GROUPS,
  SETTINGS_SECTIONS,
} from "@/config/settings";

import SettingsDirectoryCard from
  "@/features/settings/components/SettingsDirectoryCard";

export default function SettingsPage() {
  const { profile, preferences } = useAuth();

  const { activeTheme } = useTheme();

  const initials = getInitials(
    profile?.displayName ?? "",
    "SL"
  );

  return (
    <div className="dashboard-container py-6 sm:py-10">
      <PageHeader
        title="Make it yours."
        eyebrow="Your settings"
        description="Personalize Shangri-La to reflect your needs, preferences and evolving personal journey."
        icon={Settings}
      />

      {/* Account overview */}

      <section
        className="
          theme-gradient relative isolate
          overflow-hidden rounded-[2rem]
          p-6 text-white sm:p-9
        "
      >
        <div
          aria-hidden="true"
          className="
            pointer-events-none absolute
            -right-24 -top-24 size-80
            rounded-full border border-white/10
          "
        />

        <div
          aria-hidden="true"
          className="
            pointer-events-none absolute
            -right-12 -top-12 size-60
            rounded-full border border-white/10
          "
        />

        <div className="relative flex items-center gap-5">
          <div
            aria-hidden="true"
            className="
              flex size-20 shrink-0
              items-center justify-center
              rounded-full border-2
              border-white/25 bg-white/15
              font-heading text-2xl
              font-semibold text-white
              backdrop-blur-sm
            "
          >
            {initials}
          </div>

          <div className="min-w-0">
            <p className="text-xs text-white/70">
              Your personal account
            </p>

            <h2 className="mt-2 wrap-break-word text-2xl text-white">
              {profile?.displayName}
            </h2>

            <p className="mt-2 break-all text-sm text-white/75">
              {profile?.email}
            </p>
          </div>
        </div>

        <div
          className="
            relative mt-7 flex flex-wrap
            items-center gap-3
          "
        >
          <span
            className="
              inline-flex items-center gap-2
              rounded-full bg-white/10
              px-4 py-2 text-xs
            "
          >
            <Palette
              size={15}
              className="text-accent"
              aria-hidden="true"
            />

            {activeTheme.name}
          </span>

          <span
            className="
              inline-flex items-center gap-2
              rounded-full bg-white/10
              px-4 py-2 text-xs
            "
          >
            <Globe
              size={15}
              className="text-accent"
              aria-hidden="true"
            />

            {preferences?.regional.timezone}
          </span>
        </div>
      </section>

      {/* Settings directory */}

      <div className="mt-10 space-y-10">
        {SETTINGS_GROUPS.map((group) => (
          <section
            key={group.id}
            aria-labelledby={`settings-${group.id}`}
          >
            <p className="eyebrow text-primary">
              Your sanctuary
            </p>

            <h2
              id={`settings-${group.id}`}
              className="mt-3 text-2xl sm:text-3xl"
            >
              {group.title}
            </h2>

            <p className="mt-3 text-sm leading-6 text-muted">
              {group.description}
            </p>

            <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {SETTINGS_SECTIONS
                .filter(
                  (section) =>
                    section.group === group.id
                )
                .map((section) => (
                  <SettingsDirectoryCard
                    key={section.id}
                    section={section}
                  />
                ))}
            </div>
          </section>
        ))}
      </div>

      {/* Closing reminder */}

      <div className="py-12 text-center">
        <Leaf
          size={25}
          strokeWidth={1.5}
          className="mx-auto text-primary"
          aria-hidden="true"
        />

        <p
          className="
            mt-4 font-serif text-lg
            italic text-muted
          "
        >
          Your sanctuary. Your journey.
        </p>
      </div>
    </div>
  );
}