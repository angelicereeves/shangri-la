import type { ReactNode } from "react";

import Link from "next/link";

import {
  ArrowLeft,
  Leaf,
  Sparkles,
  ShieldCheck,
} from "lucide-react";

import Brand from "@/components/shared/Brand";

interface AuthShellProps {
  children: ReactNode;
  title: string;
  description: string;
  eyebrow?: string;
}

export default function AuthShell({
  children,
  title,
  description,
  eyebrow = "Your sanctuary awaits",
}: AuthShellProps) {
  return (
    <main className="grid min-h-dvh bg-background lg:grid-cols-[0.9fr_1.1fr]">

      {/* Desktop brand panel */}

      <aside className="theme-gradient relative hidden min-h-dvh flex-col justify-between overflow-hidden p-12 text-white lg:flex xl:p-16">

        <div
          aria-hidden="true"
          className="absolute -right-40 -top-40 size-[500px] rounded-full border border-white/10"
        />

        <div
          aria-hidden="true"
          className="absolute -bottom-40 -left-40 size-[500px] rounded-full bg-accent/10 blur-3xl"
        />

        <div className="relative">
          <Brand light showTagline />
        </div>

        <div className="relative max-w-lg">

          <div className="mb-8 flex size-20 items-center justify-center rounded-3xl border border-white/15 bg-white/10">
            <Leaf size={40} strokeWidth={1.5} />
          </div>

          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/65">
            A more intentional life
          </p>

          <h2 className="mt-5 text-5xl leading-tight text-white xl:text-6xl">
            Grow independently.
            <br />
            <span className="text-accent">
              Flourish together.
            </span>
          </h2>

          <p className="mt-7 max-w-md text-base leading-8 text-white/75">
            A space to understand yourself, pursue
            your aspirations and build a life that
            feels meaningful to you.
          </p>

          <div className="mt-9 flex items-center gap-3 text-sm text-white/80">
            <Sparkles size={19} />
            Small steps. Meaningful change.
          </div>

        </div>

        <div className="relative flex items-center gap-3 text-sm text-white/65">
          <ShieldCheck size={19} />
          Your personal information stays yours.
        </div>

      </aside>

      {/* Authentication form */}

      <section className="flex min-h-dvh flex-col px-6 py-7 sm:px-12">

        <div className="flex items-center justify-between gap-4">

          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-muted transition-colors hover:text-primary"
          >
            <ArrowLeft size={17} />
            Home
          </Link>

          <div className="lg:hidden">
            <Brand />
          </div>

        </div>

        <div className="flex flex-1 items-center justify-center py-12">

          <div className="w-full max-w-md">

            <p className="eyebrow text-primary">
              {eyebrow}
            </p>

            <h1 className="mt-4 text-4xl sm:text-5xl">
              {title}
            </h1>

            <p className="mt-4 text-sm leading-7 text-muted">
              {description}
            </p>

            <div className="mt-8">
              {children}
            </div>

          </div>

        </div>

        <p className="text-center font-serif text-sm italic text-muted">
          Progress, not perfection.
        </p>

      </section>

    </main>
  );
}