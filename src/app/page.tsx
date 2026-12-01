"use client";

import Link from "next/link";

import {
  ArrowRight,
  Brain,
  Check,
  Dumbbell,
  Heart,
  Sprout,
  Sparkles,
  ShieldCheck,
  ChevronRight,
  Leaf,
} from "lucide-react";

import Brand from "@/components/shared/Brand";

import { useAuth } from "@/hooks/useAuth";

const sanctuaryItems = [
  {
    icon: Dumbbell,
    title: "Move with intention",
    subtitle: "Physical wellness",
  },
  {
    icon: Brain,
    title: "Understand yourself",
    subtitle: "Mental wellness",
  },
  {
    icon: Sprout,
    title: "Make time to grow",
    subtitle: "Personal development",
  },
];

export default function HomePage() {
  const {
    isAuthenticated,
    isOnboarded,
    initializing,
  } = useAuth();

  const destination = isAuthenticated
    ? isOnboarded
      ? "/dashboard"
      : "/onboarding"
    : "/register";

  return (
    <main className="paradise-background flex min-h-dvh flex-col">

      {/* Navigation */}

      <header className="relative z-20 border-b border-border/70 bg-background/90">

        <div className="section-container flex min-h-20 items-center justify-between gap-4">

          <Brand showTagline />

          <nav
            aria-label="Main navigation"
            className="flex items-center gap-3"
          >

            {!initializing && (
              isAuthenticated ? (
                <Link
                  href={destination}
                  className="button-primary"
                >
                  My sanctuary
                  <ArrowRight size={16} />
                </Link>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="button-ghost hidden sm:inline-flex"
                  >
                    Sign in
                  </Link>

                  <Link
                    href="/register"
                    className="button-primary"
                  >
                    Get started
                  </Link>
                </>
              )
            )}

          </nav>

        </div>

      </header>

      {/* Hero */}

      <section className="relative flex flex-1 items-center overflow-hidden">

        <div className="section-container relative grid w-full items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16 lg:py-16">

          {/* Introduction */}

          <div className="animate-fade-in">

            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary-light px-4 py-2 text-xs font-semibold text-primary-dark">

              <Sparkles size={14} />

              A more intentional way to live

            </div>

            <h1 className="max-w-3xl text-5xl leading-[1.06] sm:text-6xl lg:text-7xl">

              Become who you

              <span className="text-gradient block">
                want to be.
              </span>

            </h1>

            <p className="mt-7 max-w-xl font-serif text-2xl italic leading-relaxed text-primary-dark">

              Grow independently.
              Flourish together.

            </p>

            <p className="mt-5 max-w-xl text-base leading-8 text-muted sm:text-lg">

              Shangri-La is your personal sanctuary
              for intentional living, wellness,
              self-discovery and meaningful growth.
              Build a life that feels like your own,
              one day at a time.

            </p>

            {/* Primary actions */}

            <div className="mt-9 flex min-h-12 flex-wrap gap-3">

              {!initializing && (
                <>
                  <Link
                    href={destination}
                    className="button-primary"
                  >

                    {isAuthenticated
                      ? "Enter your sanctuary"
                      : "Begin your journey"}

                    <ArrowRight size={18} />

                  </Link>

                  {!isAuthenticated && (
                    <Link
                      href="/login"
                      className="button-secondary"
                    >
                      I have an account
                    </Link>
                  )}
                </>
              )}

            </div>

            {/* Core principles */}

            <div className="mt-7 flex flex-wrap gap-x-6 gap-y-3 text-xs font-medium text-muted">

              <span className="flex items-center gap-2">

                <ShieldCheck
                  size={15}
                  className="text-primary"
                />

                Private by design

              </span>

              <span className="flex items-center gap-2">

                <Check
                  size={15}
                  className="text-primary"
                />

                Personalized to you

              </span>

              <span className="flex items-center gap-2">

                <Heart
                  size={15}
                  className="text-primary"
                />

                No comparisons

              </span>

            </div>

          </div>

          {/* Sanctuary card */}

          <div className="theme-gradient relative isolate overflow-hidden rounded-[2.5rem] p-8 text-white shadow-xl sm:p-10">

            {/* Decorative elements */}

            <div
              aria-hidden="true"
              className="absolute -right-20 -top-20 size-80 rounded-full border border-white/10"
            />

            <div
              aria-hidden="true"
              className="absolute -right-8 -top-8 size-64 rounded-full border border-white/10"
            />

            <div
              aria-hidden="true"
              className="absolute -bottom-28 -left-20 size-80 rounded-full bg-accent/10 blur-3xl"
            />

            <div className="relative">

              <div className="flex items-center justify-between">

                <span className="text-xs font-semibold uppercase tracking-[0.2em] text-white/70">

                  Your sanctuary

                </span>

                <Leaf size={28} />

              </div>

              <h2 className="mt-8 text-4xl text-white sm:text-5xl">

                A little better
                <br />
                every day.

              </h2>

              <p className="mt-4 max-w-sm text-sm leading-6 text-white/75">

                Small, meaningful actions create
                extraordinary change over time.

              </p>

              {/* Sanctuary features */}

              <div className="mt-8 space-y-3">

                {sanctuaryItems.map((item) => {
                  const Icon = item.icon;

                  return (
                    <div
                      key={item.title}
                      className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/10 p-4 backdrop-blur-sm"
                    >

                      <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/15">

                        <Icon size={21} />

                      </div>

                      <div className="flex-1">

                        <p className="text-sm font-semibold">

                          {item.title}

                        </p>

                        <p className="mt-1 text-xs text-white/65">

                          {item.subtitle}

                        </p>

                      </div>

                      <ChevronRight
                        size={17}
                        className="text-white/60"
                        aria-hidden="true"
                      />

                    </div>
                  );
                })}

              </div>

              <p className="mt-8 font-serif text-xl italic text-white/80">

                Progress, not perfection.

              </p>

            </div>

          </div>

        </div>

      </section>

    </main>
  );
}