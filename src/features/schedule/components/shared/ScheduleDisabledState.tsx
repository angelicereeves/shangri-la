import {
  CalendarDays,
  CalendarRange,
  LayoutTemplate,
  ChartNoAxesCombined,
  Settings2,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

/* =========================================================
   Feature configuration
========================================================= */

interface ScheduleFeature {
  title: string;

  description: string;

  icon: LucideIcon;
}

const SCHEDULE_FEATURES: readonly ScheduleFeature[] = [
  {
    title: "Daily schedules",
    description:
      "Organize your activities and create structure throughout your day.",
    icon: CalendarDays,
  },
  {
    title: "Weekly planning",
    description:
      "Balance your responsibilities, priorities, and personal goals.",
    icon: CalendarRange,
  },
  {
    title: "Reusable routines",
    description:
      "Create schedule templates that adapt to your lifestyle.",
    icon: LayoutTemplate,
  },
  {
    title: "Progress tracking",
    description:
      "Build consistency and reflect on your accomplishments over time.",
    icon: ChartNoAxesCombined,
  },
];

/* =========================================================
   Schedule disabled state
========================================================= */

export default function ScheduleDisabledState() {
  return (
    <div
      className="
        mx-auto w-full max-w-7xl
        space-y-6 pb-8
        sm:space-y-8
      "
    >
      {/* ================================================
          Disabled module introduction
      ================================================ */}

      <section
        aria-labelledby="schedule-disabled-title"
        className="
          relative isolate overflow-hidden
          rounded-3xl
          border border-border
          bg-surface
          px-6 py-12
          text-center
          shadow-sm
          sm:px-10 sm:py-16
          lg:py-20
        "
      >
        {/* Decorative background */}

        <div
          aria-hidden="true"
          className="
            pointer-events-none
            absolute inset-0
            overflow-hidden
          "
        >
          <div
            className="
              absolute -right-32 -top-32
              h-96 w-96
              rounded-full
              bg-primary/5
              blur-3xl
            "
          />

          <div
            className="
              absolute -bottom-32 -left-32
              h-96 w-96
              rounded-full
              bg-primary/5
              blur-3xl
            "
          />

          <CalendarDays
            strokeWidth={0.5}
            className="
              absolute -bottom-20 -right-16
              h-80 w-80
              rotate-[-12deg]
              text-primary/5
              sm:h-96 sm:w-96
            "
          />
        </div>

        {/* Main content */}

        <div
          className="
            relative z-10
            mx-auto flex max-w-2xl
            flex-col items-center
          "
        >
          {/* Module icon */}

          <div
            className="
              relative mb-6
              flex h-24 w-24
              items-center justify-center
              rounded-3xl
              border border-primary/15
              bg-primary/10
              text-primary
              sm:h-28 sm:w-28
            "
          >
            <CalendarDays
              size={46}
              strokeWidth={1.5}
              aria-hidden="true"
            />

            <span
              className="
                absolute -bottom-2 -right-2
                flex h-9 w-9
                items-center justify-center
                rounded-xl
                border border-border
                bg-surface
                text-muted
                shadow-sm
              "
            >
              <Settings2
                size={18}
                aria-hidden="true"
              />
            </span>
          </div>

          {/* Status badge */}

          <span
            className="
              mb-4 inline-flex
              items-center gap-2
              rounded-full
              border border-border
              bg-surface-secondary
              px-3 py-1.5
              text-xs font-semibold
              uppercase tracking-widest
              text-muted
            "
          >
            <span
              aria-hidden="true"
              className="
                h-1.5 w-1.5
                rounded-full bg-muted
              "
            />

            Module disabled
          </span>

          {/* Heading */}

          <h1
            id="schedule-disabled-title"
            className="
              font-display
              text-3xl font-semibold
              tracking-tight
              text-foreground
              sm:text-4xl
            "
          >
            Make time for what matters.
          </h1>

          {/* Description */}

          <p
            className="
              mt-4 max-w-lg
              text-sm leading-relaxed
              text-muted
              sm:text-base
            "
          >
            Your schedule module is currently disabled.
            Shangri-La is designed to adapt to your needs,
            giving you the freedom to choose which tools
            support your personal journey.
          </p>

          {/* Enable guidance */}

          <div
            className="
              mt-8 flex w-full max-w-lg
              items-start gap-4
              rounded-2xl
              border border-primary/15
              bg-primary/5
              p-5 text-left
            "
          >
            <div
              className="
                flex h-11 w-11 shrink-0
                items-center justify-center
                rounded-xl
                bg-primary/10
                text-primary
              "
            >
              <Settings2
                size={21}
                aria-hidden="true"
              />
            </div>

            <div className="min-w-0">
              <h2
                className="
                  text-sm font-semibold
                  text-foreground
                "
              >
                Ready to start planning?
              </h2>

              <p
                className="
                  mt-1 text-sm
                  leading-relaxed
                  text-muted
                "
              >
                Open your account settings and enable the
                schedule module in your feature preferences.
                You can change this preference whenever
                you like.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================
          Module feature overview
      ================================================ */}

      <section
        aria-labelledby="schedule-features-title"
        className="
          rounded-3xl
          border border-border
          bg-surface
          p-6 shadow-sm
          sm:p-8
        "
      >
        {/* Section heading */}

        <div className="mb-6">
          <div
            className="
              mb-3 flex items-center gap-2
              text-xs font-semibold
              uppercase tracking-widest
              text-primary
            "
          >
            <Sparkles
              size={15}
              aria-hidden="true"
            />

            Discover what&apos;s possible
          </div>

          <h2
            id="schedule-features-title"
            className="
              font-display
              text-xl font-semibold
              tracking-tight
              text-foreground
              sm:text-2xl
            "
          >
            A little structure goes a long way.
          </h2>

          <p
            className="
              mt-2 max-w-2xl
              text-sm leading-relaxed
              text-muted
            "
          >
            The schedule module brings your routines,
            responsibilities, and personal goals together
            in one intentional workspace.
          </p>
        </div>

        {/* Feature cards */}

        <div
          className="
            grid grid-cols-1 gap-4
            sm:grid-cols-2
            xl:grid-cols-4
          "
        >
          {SCHEDULE_FEATURES.map((feature) => {
            const Icon = feature.icon;

            return (
              <article
                key={feature.title}
                className="
                  rounded-2xl
                  border border-border
                  bg-surface-secondary
                  p-5
                "
              >
                <div
                  className="
                    mb-4 flex h-12 w-12
                    items-center justify-center
                    rounded-xl
                    bg-primary/10
                    text-primary
                  "
                >
                  <Icon
                    size={23}
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </div>

                <h3
                  className="
                    text-sm font-semibold
                    text-foreground
                  "
                >
                  {feature.title}
                </h3>

                <p
                  className="
                    mt-2 text-sm
                    leading-relaxed
                    text-muted
                  "
                >
                  {feature.description}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      {/* ================================================
          Supporting message
      ================================================ */}

      <p
        className="
          mx-auto max-w-lg
          px-4 text-center
          text-xs leading-relaxed
          text-muted
        "
      >
        Your journey is yours to design. Use the tools
        that serve you, at a pace that feels right for you.
      </p>
    </div>
  );
}