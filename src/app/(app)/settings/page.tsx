"use client";

import Link from "next/link";

import {
  ArrowRight,
  Palette,
  UserRound,
  SlidersHorizontal,
  LayoutGrid,
  ShieldCheck,
  Bell,
  Settings,
  Globe,
  Leaf,
} from "lucide-react";

import PageHeader from "@/components/layout/PageHeader";

import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";

import { getInitials } from "@/lib/utils/profile";
import { ROUTES } from "@/config/routes";

const settingsSections = [
  {
    title: "Your profile",
    description:
      "Manage your preferred name and personal account information.",
    icon: UserRound,
    href: ROUTES.SETTINGS.PROFILE,
    available: false,
  },
  {
    title: "Appearance",
    description:
      "Personalize your sanctuary with themes and motion preferences.",
    icon: Palette,
    href: ROUTES.SETTINGS.APPEARANCE,
    available: true,
  },
  {
    title: "Regional preferences",
    description:
      "Manage your timezone, time format, measurement system and regional preferences.",
    icon: SlidersHorizontal,
    href: ROUTES.SETTINGS.PREFERENCES,
    available: false,
  },
  {
    title: "Your features",
    description:
      "Choose which areas of Shangri-La are available in your personal experience.",
    icon: LayoutGrid,
    href: ROUTES.SETTINGS.FEATURES,
    available: false,
  },
  {
    title: "Privacy and connections",
    description:
      "Manage your privacy, connected accounts and sharing preferences.",
    icon: ShieldCheck,
    href: ROUTES.SETTINGS.PRIVACY,
    available: false,
  },
  {
    title: "Notifications",
    description:
      "Personalize reminders for routines, habits and personal development.",
    icon: Bell,
    href: ROUTES.SETTINGS.NOTIFICATIONS,
    available: false,
  },
];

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

      <section className="mt-9">
        <p className="eyebrow">
          Your experience
        </p>

        <h2 className="mt-3 text-2xl">
          Personalization and preferences
        </h2>

        <p className="mt-3 text-sm leading-6 text-muted">
          Your sanctuary should evolve alongside you.
          Manage your account and shape your experience
          around what matters most.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {settingsSections.map((section) => {
            const Icon = section.icon;

            const content = (
              <>
                <div className="flex items-start justify-between gap-4">
                  <div
                    className="
                      flex size-12 shrink-0
                      items-center justify-center
                      rounded-2xl bg-primary-light
                      text-primary transition-colors
                      group-hover:bg-primary
                      group-hover:text-white
                    "
                  >
                    <Icon
                      size={24}
                      strokeWidth={1.7}
                      aria-hidden="true"
                    />
                  </div>

                  {section.available ? (
                    <ArrowRight
                      size={20}
                      className="
                        shrink-0 text-muted
                        transition-transform
                        group-hover:translate-x-1
                        group-hover:text-primary
                      "
                      aria-hidden="true"
                    />
                  ) : (
                    <span
                      className="
                        rounded-full bg-surface-secondary
                        px-3 py-1 text-[10px]
                        font-medium text-muted
                      "
                    >
                      Coming soon
                    </span>
                  )}
                </div>

                <h3 className="mt-5 text-xl">
                  {section.title}
                </h3>

                <p className="mt-3 flex-1 text-sm leading-6 text-muted">
                  {section.description}
                </p>

                {section.available && (
                  <span className="mt-5 text-sm font-semibold text-primary">
                    Manage settings
                  </span>
                )}
              </>
            );

            if (section.available) {
              return (
                <Link
                  key={section.title}
                  href={section.href}
                  className="
                    surface-card group flex
                    min-w-0 flex-col p-6
                    transition-colors
                    hover:border-primary/40
                  "
                >
                  {content}
                </Link>
              );
            }

            return (
              <article
                key={section.title}
                className="
                  surface-card flex
                  min-w-0 flex-col p-6
                "
              >
                {content}
              </article>
            );
          })}
        </div>
      </section>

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