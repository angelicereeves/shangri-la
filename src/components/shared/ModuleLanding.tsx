import Link from "next/link";

import {
  ArrowLeft,
  ArrowRight,
  Construction,
  Leaf,
} from "lucide-react";

import {
  getModule,
  type ModuleId,
} from "@/config/modules";

import { ROUTES } from "@/config/routes";

import FeatureGate from "./FeatureGate";

interface ModuleLandingProps {
  moduleId: ModuleId;
}

export default function ModuleLanding({
  moduleId,
}: ModuleLandingProps) {
  const moduleDefinition = getModule(moduleId);

  const Icon = moduleDefinition.icon;

  return (
    <FeatureGate feature={moduleDefinition.id}>
      <div className="dashboard-container py-6 sm:py-10">

        {/* Module introduction */}

        <section
          className="
            theme-gradient relative isolate
            overflow-hidden rounded-[2rem]
            p-7 text-white
            sm:p-10 xl:p-12
          "
        >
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
            <div
              className="
                mb-7 flex size-16
                items-center justify-center
                rounded-2xl border
                border-white/15 bg-white/10
              "
            >
              <Icon
                size={32}
                strokeWidth={1.6}
                className="text-accent"
                aria-hidden="true"
              />
            </div>

            <p
              className="
                text-xs font-semibold uppercase
                tracking-[0.2em] text-white/70
              "
            >
              {moduleDefinition.eyebrow}
            </p>

            <h1
              className="
                mt-4 max-w-3xl text-4xl
                leading-tight text-white
                sm:text-5xl xl:text-6xl
              "
            >
              {moduleDefinition.title}
            </h1>

            <p
              className="
                mt-5 max-w-2xl text-sm
                leading-7 text-white/80
                sm:text-base
              "
            >
              {moduleDefinition.description}
            </p>

            <div className="mt-8 flex items-start gap-3">
              <Leaf
                size={20}
                className="mt-1 shrink-0 text-accent"
                aria-hidden="true"
              />

              <p className="font-serif text-lg italic sm:text-xl">
                {moduleDefinition.philosophy}
              </p>
            </div>
          </div>
        </section>

        {/* Development status */}

        <section
          className="
            surface-card mt-6 flex
            items-start gap-4 p-5 sm:p-6
          "
        >
          <div
            className="
              flex size-11 shrink-0
              items-center justify-center
              rounded-xl bg-primary-light
              text-primary
            "
          >
            <Construction
              size={22}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>

          <div>
            <h2 className="text-lg">
              A space still growing.
            </h2>

            <p className="mt-2 text-sm leading-6 text-muted">
              This area is currently under development.
              The capabilities below describe what
              will become available as Shangri-La
              continues to grow.
            </p>
          </div>
        </section>

        {/* Planned capabilities */}

        <section className="mt-10">
          <p className="eyebrow">
            Looking ahead
          </p>

          <h2 className="mt-3 text-3xl">
            What you will find here.
          </h2>

          <div
            className="
              mt-7 grid gap-4
              sm:grid-cols-2
            "
          >
            {moduleDefinition.capabilities.map(
              (capability, index) => (
                <article
                  key={capability.title}
                  className="surface-card p-6 sm:p-7"
                >
                  <span
                    className="
                      inline-flex size-10
                      items-center justify-center
                      rounded-xl bg-primary-light
                      font-heading text-sm
                      font-semibold text-primary
                    "
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>

                  <h3 className="mt-5 text-xl">
                    {capability.title}
                  </h3>

                  <p
                    className="
                      mt-3 text-sm
                      leading-7 text-muted
                    "
                  >
                    {capability.description}
                  </p>
                </article>
              )
            )}
          </div>
        </section>

        {/* Navigation */}

        <div
          className="
            mt-10 flex flex-wrap
            items-center justify-between
            gap-4 border-t border-border pt-7
          "
        >
          <Link
            href={ROUTES.DASHBOARD}
            className="button-secondary"
          >
            <ArrowLeft size={17} />

            Back to Today
          </Link>

          <Link
            href={ROUTES.SETTINGS.ROOT}
            className="button-ghost"
          >
            Personalize your experience

            <ArrowRight size={17} />
          </Link>
        </div>

        <p
          className="
            py-12 text-center font-serif
            text-lg italic text-muted
          "
        >
          Progress, not perfection.
        </p>
      </div>
    </FeatureGate>
  );
}