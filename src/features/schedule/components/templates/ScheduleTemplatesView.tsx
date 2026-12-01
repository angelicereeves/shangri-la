"use client";

import { LayoutTemplate } from "lucide-react";

export default function ScheduleTemplatesView() {
  return (
    <div className="min-w-0 space-y-6">
      <section className="flex min-h-80 flex-col items-center justify-center rounded-3xl border border-border bg-surface p-8 text-center">
        <div className="flex size-20 items-center justify-center rounded-3xl bg-primary/10 text-primary">
          <LayoutTemplate size={36} aria-hidden="true" />
        </div>

        <h2 className="mt-6 text-2xl font-semibold text-foreground">
          Build routines that work for you
        </h2>

        <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
          Create reusable schedule templates, customize your
          activities, and assign routines to different days
          of your week.
        </p>

        <span className="mt-5 rounded-full border border-border bg-surface-secondary px-3 py-1.5 text-xs font-medium text-muted">
          In development
        </span>
      </section>
    </div>
  );
}