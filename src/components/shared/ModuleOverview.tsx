"use client";

import Link from "next/link";

import {
  ArrowRight,
  HeartPulse,
  Sprout,
  Settings,
} from "lucide-react";

import PageHeader from "@/components/layout/PageHeader";

import { useNavigation } from "@/hooks/useNavigation";

import { ROUTES } from "@/config/routes";

interface ModuleOverviewProps {
  category: "wellness" | "growth";
}

const overviewConfiguration = {
  wellness: {
    title: "Care for yourself.",
    eyebrow: "Your wellbeing",
    description:
      "Make intentional space for your physical and emotional wellbeing.",
    icon: HeartPulse,
  },

  growth: {
    title: "Keep becoming.",
    eyebrow: "Your development",
    description:
      "Explore your potential, develop meaningful skills and make space for the things that matter to you.",
    icon: Sprout,
  },
};

export default function ModuleOverview({
  category,
}: ModuleOverviewProps) {
  const { groups } = useNavigation();

  const configuration =
    overviewConfiguration[category];

  const availableItems =
    groups.find(
      (group) => group.id === category
    )?.items ?? [];

  return (
    <div className="dashboard-container py-6 sm:py-10">
      <PageHeader
        title={configuration.title}
        eyebrow={configuration.eyebrow}
        description={configuration.description}
        icon={configuration.icon}
      />

      {availableItems.length > 0 ? (
        <div
          className="
            grid gap-5 sm:grid-cols-2
            2xl:grid-cols-3
          "
        >
          {availableItems.map((item) => {
            const Icon = item.icon;

            return (
              <Link
                key={item.id}
                href={item.href}
                className="
                  surface-card group flex
                  min-w-0 flex-col
                  p-6 transition-colors
                  hover:border-primary/40
                  sm:p-8
                "
              >
                <div
                  className="
                    flex items-center
                    justify-between gap-4
                  "
                >
                  <div
                    className="
                      flex size-14
                      items-center justify-center
                      rounded-2xl bg-primary-light
                      text-primary transition-colors
                      group-hover:bg-primary
                      group-hover:text-white
                    "
                  >
                    <Icon
                      size={27}
                      strokeWidth={1.7}
                      aria-hidden="true"
                    />
                  </div>

                  <ArrowRight
                    size={21}
                    className="
                      shrink-0 text-muted
                      transition-transform
                      group-hover:translate-x-1
                      group-hover:text-primary
                    "
                  />
                </div>

                <h2 className="mt-6 text-2xl">
                  {item.label}
                </h2>

                <p
                  className="
                    mt-3 flex-1 text-sm
                    leading-7 text-muted
                  "
                >
                  {item.description}
                </p>

                <span
                  className="
                    mt-6 text-sm font-semibold
                    text-primary
                  "
                >
                  Explore this area
                </span>
              </Link>
            );
          })}
        </div>
      ) : (
        <section className="surface-card p-8 text-center sm:p-12">
          <div
            className="
              mx-auto flex size-16
              items-center justify-center
              rounded-2xl bg-primary-light
              text-primary
            "
          >
            <Settings
              size={28}
              strokeWidth={1.7}
            />
          </div>

          <h2 className="mt-6 text-2xl">
            This space is yours to shape.
          </h2>

          <p
            className="
              mx-auto mt-3 max-w-lg
              text-sm leading-7 text-muted
            "
          >
            You currently have no features
            enabled in this category. You can
            adjust your preferences whenever
            you are ready.
          </p>

          <Link
            href={ROUTES.SETTINGS.ROOT}
            className="button-primary mt-7"
          >
            Manage your preferences
          </Link>
        </section>
      )}

      <p
        className="
          py-12 text-center font-serif
          text-lg italic text-muted
        "
      >
        Grow independently. Flourish together.
      </p>
    </div>
  );
}