import Link from "next/link";

import {
  Leaf,
  Heart,
  Compass,
  Sprout,
  ShieldCheck,
  Sparkles,
  Info,
  ArrowRight,
} from "lucide-react";

import { ROUTES } from "@/config/routes";

import packageInfo from "../../../../../package.json";

import SettingsPageLayout from
  "@/features/settings/components/SettingsPageLayout";

import SettingsCard from
  "@/features/settings/components/SettingsCard";

const principles = [
  {
    title: "Intentional living",
    description:
      "Make conscious choices about how you spend your time, energy and attention.",
    icon: Compass,
  },
  {
    title: "Progress over perfection",
    description:
      "Celebrate small improvements and build meaningful change through consistency.",
    icon: Sprout,
  },
  {
    title: "Personal wellbeing",
    description:
      "Make space for your physical, emotional and mental wellbeing.",
    icon: Heart,
  },
  {
    title: "Personal ownership",
    description:
      "Shape your experience around your needs, preferences and personal boundaries.",
    icon: ShieldCheck,
  },
];

export default function AboutSettingsPage() {
  return (
    <SettingsPageLayout section="about">
      <section className="theme-gradient rounded-[2rem] p-8 text-white sm:p-12">
        <div className="flex size-16 items-center justify-center rounded-3xl border border-white/20 bg-white/10">
          <Leaf
            size={34}
            strokeWidth={1.6}
            aria-hidden="true"
          />
        </div>

        <p className="mt-8 text-xs font-semibold uppercase tracking-widest text-white/75">
          Your personal sanctuary
        </p>

        <h2 className="mt-4 text-4xl text-white sm:text-6xl">
          Shangri-La
        </h2>

        <p className="mt-5 max-w-2xl text-lg leading-8 text-white/85">
          A space to live intentionally,
          discover yourself and become
          the person you want to be.
        </p>

        <div className="mt-7 flex flex-wrap gap-3">
          <span className="rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm">
            Version {packageInfo.version}
          </span>

          <span className="rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm">
            In development
          </span>
        </div>
      </section>

      <SettingsCard
        title="Why Shangri-La exists"
        icon={Leaf}
      >
        <div className="space-y-4 text-sm leading-7 text-muted">
          <p>
            Life is more than completing tasks
            and meeting deadlines. It is also
            about understanding ourselves,
            nurturing our relationships and
            finding meaning in the everyday.
          </p>

          <p>
            Shangri-La was created to bring
            personal organization, wellbeing,
            reflection and growth together
            in one intentional space.
          </p>

          <p>
            Rather than expecting everyone
            to follow the same path,
            Shangri-La encourages you to
            create routines and pursue goals
            that reflect your own priorities.
          </p>
        </div>
      </SettingsCard>

      <SettingsCard
        title="Our guiding principles"
        icon={Sparkles}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {principles.map((principle) => {
            const Icon = principle.icon;

            return (
              <article
                key={principle.title}
                className="rounded-2xl bg-surface-secondary p-5"
              >
                <div className="flex size-11 items-center justify-center rounded-xl bg-primary-light text-primary">
                  <Icon
                    size={23}
                    aria-hidden="true"
                  />
                </div>

                <h3 className="mt-4 font-semibold">
                  {principle.title}
                </h3>

                <p className="mt-3 text-sm leading-6 text-muted">
                  {principle.description}
                </p>
              </article>
            );
          })}
        </div>
      </SettingsCard>

      <SettingsCard
        title="Application information"
        icon={Info}
      >
        <dl className="divide-y divide-border">
          {[
            {
              label: "Application",
              value: "Shangri-La",
            },
            {
              label: "Version",
              value: packageInfo.version,
            },
            {
              label: "Development status",
              value: "In active development",
            },
            {
              label: "Application type",
              value: "Personal growth and wellbeing",
            },
            {
              label: "Interface language",
              value: "English",
            },
          ].map((item) => (
            <div
              key={item.label}
              className="flex flex-wrap items-center justify-between gap-3 py-4"
            >
              <dt className="text-sm text-muted">
                {item.label}
              </dt>

              <dd className="text-sm font-semibold">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      </SettingsCard>

      <SettingsCard
        title="Make Shangri-La your own"
        icon={Heart}
      >
        <p className="text-sm leading-7 text-muted">
          Your sanctuary should reflect who you
          are. Explore different themes,
          personalize your modules and shape
          your daily experience around what
          matters to you.
        </p>

        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href={ROUTES.SETTINGS.APPEARANCE}
            className="button-secondary"
          >
            Explore themes
            <ArrowRight
              size={17}
              aria-hidden="true"
            />
          </Link>

          <Link
            href={ROUTES.SETTINGS.FEATURES}
            className="button-secondary"
          >
            Personalize modules
            <ArrowRight
              size={17}
              aria-hidden="true"
            />
          </Link>
        </div>
      </SettingsCard>

      <div className="py-8 text-center">
        <Leaf
          size={28}
          className="mx-auto text-primary"
          aria-hidden="true"
        />

        <p className="mt-4 text-xl text-foreground">
          Growth is a journey, not a destination.
        </p>

        <p className="mt-3 text-sm text-muted">
          Make every day a little more meaningful.
        </p>
      </div>
    </SettingsPageLayout>
  );
}
