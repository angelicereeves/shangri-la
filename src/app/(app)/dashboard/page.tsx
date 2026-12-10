"use client";

import Link from "next/link";

import {
  ArrowRight,
  CalendarDays,
  Leaf,
  Sparkles,
  Compass,
  Settings,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import { useTheme } from "@/hooks/useTheme";

import {
  useNavigation,
} from "@/hooks/useNavigation";

import {
  useRegionalClock,
} from "@/hooks/useRegionalClock";

import { ROUTES } from "@/config/routes";

export default function DashboardPage() {
  const { profile, preferences } = useAuth();

  const dashboardPreferences = preferences?.dashboard;

  const { activeTheme } = useTheme();

  const {
    groups,
    items,
  } = useNavigation();

  const {
    greeting,
    fullDate,
  } = useRegionalClock();

  const availableGroups = groups
    .filter((group) => group.id !== "account")
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => item.id !== "today"
      ),
    }))
    .filter((group) => group.items.length > 0);

  const availableFeatures = items.filter(
    (item) => item.feature
  );

  return (
    <div className="dashboard-container py-6 sm:py-10">

      {/* Personalized welcome banner */}

      <section
        className="
          theme-gradient relative
          isolate overflow-hidden
          rounded-[2rem]
          p-7 text-white
          sm:p-10 xl:p-12
        "
      >
        {/* Decorative elements */}

        <div
          aria-hidden="true"
          className="
            pointer-events-none absolute
            -right-32 -top-32 size-96
            rounded-full border border-white/10
          "
        />

        <div
          aria-hidden="true"
          className="
            pointer-events-none absolute
            -right-16 -top-16 size-72
            rounded-full border border-white/10
          "
        />

        <div
          aria-hidden="true"
          className="
            pointer-events-none absolute
            -bottom-32 -left-20 size-80
            rounded-full bg-accent/10 blur-3xl
          "
        />

        <div className="relative">

          {fullDate && (
            <div
              className="
                mb-6 inline-flex items-center
                gap-2 rounded-full
                border border-white/15
                bg-white/10 px-4 py-2
                text-xs font-medium
                text-white/85
              "
            >
              <CalendarDays
                size={15}
                className="text-accent"
              />

              {fullDate}
            </div>
          )}

          <p
            className="
              text-xs font-semibold uppercase
              tracking-[0.2em] text-white/70
            "
          >
            Welcome to your sanctuary
          </p>

          <h1
            className="
              mt-4 text-4xl leading-tight
              text-white sm:text-5xl
              xl:text-6xl
            "
          >
            {greeting || "Welcome"},{" "}
            {profile?.firstName || "friend"}.
          </h1>

          <p
            className="
              mt-5 max-w-2xl
              text-sm leading-7 text-white/80
              sm:text-base
            "
          >
            Every day is another opportunity
            to learn, grow and become a little
            more of the person you want to be.
          </p>

          <div
            className="
              mt-8 flex items-center gap-3
            "
          >
            <Leaf
              size={22}
              strokeWidth={1.6}
              className="shrink-0 text-accent"
            />

            <p className="font-serif text-lg italic sm:text-xl">
              Grow independently.
              Flourish together.
            </p>
          </div>
        </div>
      </section>

      {/* Sanctuary overview */}

      {dashboardPreferences?.showSanctuaryOverview !== false && (
        <section
        aria-label="Your sanctuary overview"
        className="
          mt-6 grid gap-4
          sm:grid-cols-2
        "
      >
        <div
          className="
            surface-card flex items-center
            gap-4 p-5 sm:p-6
          "
        >
          <div
            className="
              flex size-12 shrink-0
              items-center justify-center
              rounded-2xl bg-primary-light
              text-primary
            "
          >
            <Sparkles size={24} />
          </div>

          <div className="min-w-0">
            <p className="text-xs text-muted">
              Your sanctuary
            </p>

            <h2 className="mt-1 text-lg">
              {activeTheme.name}
            </h2>
          </div>
        </div>

        <div
          className="
            surface-card flex items-center
            gap-4 p-5 sm:p-6
          "
        >
          <div
            className="
              flex size-12 shrink-0
              items-center justify-center
              rounded-2xl bg-primary-light
              text-primary
            "
          >
            <Compass size={24} />
          </div>

          <div className="min-w-0">
            <p className="text-xs text-muted">
              Your personalized experience
            </p>

            <h2 className="mt-1 text-lg">
              {availableFeatures.length}{" "}
              available modules
            </h2>
          </div>
        </div>
      </section>
      )}

      {/* Personalized module directory */}

      {dashboardPreferences?.showModuleDirectory !== false && (
        <section className="mt-10">
        <p className="eyebrow">
          Your personal development
        </p>

        <h2 className="mt-3 text-3xl">
          Make room for what matters.
        </h2>

        <p
          className="
            mt-3 max-w-2xl text-sm
            leading-7 text-muted
          "
        >
          Explore the areas of your sanctuary
          that support your intentions,
          interests and personal growth.
        </p>

        {availableGroups.length > 0 ? (
          <div className="mt-8 space-y-9">
            {availableGroups.map((group) => (
              <section key={group.id}>
                <h3
                  className="
                    mb-4 text-xs font-semibold
                    uppercase tracking-[0.15em]
                    text-muted
                  "
                >
                  {group.label}
                </h3>

                <div
                  className="
                    grid gap-4 sm:grid-cols-2
                    2xl:grid-cols-3
                  "
                >
                  {group.items.map((item) => {
                    const Icon = item.icon;

                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        className="
                          surface-card group
                          flex min-w-0 flex-col
                          p-6 transition-colors
                          hover:border-primary/40
                        "
                      >
                        <div
                          className="
                            flex items-center
                            justify-between gap-3
                          "
                        >
                          <div
                            className="
                              flex size-12
                              items-center
                              justify-center
                              rounded-2xl
                              bg-primary-light
                              text-primary
                              transition-colors
                              group-hover:bg-primary
                              group-hover:text-white
                            "
                          >
                            <Icon
                              size={23}
                              strokeWidth={1.8}
                            />
                          </div>

                          <ArrowRight
                            size={19}
                            className="
                              shrink-0 text-muted
                              transition-transform
                              group-hover:translate-x-1
                              group-hover:text-primary
                            "
                          />
                        </div>

                        <h4 className="mt-5 text-lg">
                          {item.label}
                        </h4>

                        <p
                          className="
                            mt-3 flex-1 text-sm
                            leading-6 text-muted
                          "
                        >
                          {item.description}
                        </p>
                      </Link>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="surface-card mt-6 p-8">
            <h3 className="text-xl">
              A sanctuary at your own pace.
            </h3>

            <p className="mt-3 text-sm leading-7 text-muted">
              You can enable additional features
              whenever you feel ready to explore
              them.
            </p>
          </div>
        )}
      </section>
      )}

      {/* Personalization */}

      {dashboardPreferences?.showAppearanceShortcut !== false && (
        <section
        className="
          surface-card mt-10
          flex flex-col gap-6 p-6
          sm:flex-row sm:items-center
          sm:justify-between sm:p-8
        "
      >
        <div className="flex items-start gap-4">
          <div
            className="
              flex size-12 shrink-0
              items-center justify-center
              rounded-2xl bg-primary-light
              text-primary
            "
          >
            <Settings size={24} />
          </div>

          <div>
            <h2 className="text-xl">
              Make it yours.
            </h2>

            <p
              className="
                mt-2 max-w-lg text-sm
                leading-6 text-muted
              "
            >
              Your sanctuary should reflect
              who you are and what you need.
              Personalize its appearance and
              preferences as your journey evolves.
            </p>
          </div>
        </div>

        <Link
          href={ROUTES.SETTINGS.APPEARANCE}
          className="button-secondary shrink-0"
        >
          Personalize appearance

          <ArrowRight size={17} />
        </Link>
      </section>
      )}

      {/* Closing reminder */}

      {dashboardPreferences?.showClosingMessage !== false && (
        <div className="py-12 text-center">
        <Leaf
          size={25}
          strokeWidth={1.5}
          className="mx-auto text-primary"
        />

        <p
          className="
            mt-4 font-serif text-xl
            italic text-muted
          "
        >
          Progress, not perfection.
        </p>
      </div>
      )}

    </div>
  );
}