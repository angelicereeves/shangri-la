"use client";

import {
  LayoutTemplate,
  CalendarCheck,
  CalendarPlus,
  Archive,
} from "lucide-react";

import type {
  ScheduleTemplateSummary,
} from "@/features/schedule/hooks/useScheduleTemplates";

/* =========================================================
   Component types
========================================================= */

interface TemplateOverviewProps {
  summary: ScheduleTemplateSummary;
  usageReady: boolean;
}

/* =========================================================
   Template overview
========================================================= */

export default function TemplateOverview({
  summary,
  usageReady,
}: TemplateOverviewProps) {
  const statistics = [
    {
      label: "Active",
      value: summary.activeTemplates,
      description: "Ready to use",
      icon: LayoutTemplate,
    },
    {
      label: "Assigned",
      value: usageReady
        ? summary.assignedTemplates
        : "—",
      description: "Scheduled routines",
      icon: CalendarCheck,
    },
    {
      label: "Unassigned",
      value: usageReady
        ? summary.unassignedTemplates
        : "—",
      description: "Available routines",
      icon: CalendarPlus,
    },
    {
      label: "Archived",
      value: summary.archivedTemplates,
      description: "Stored routines",
      icon: Archive,
    },
  ];

  return (
    <section
      aria-label="Template statistics"
      className="grid grid-cols-2 gap-3 xl:grid-cols-4"
    >
      {statistics.map((statistic) => {
        const Icon = statistic.icon;

        return (
          <article
            key={statistic.label}
            className="min-w-0 rounded-2xl border border-border bg-surface p-3.5 sm:p-5"
          >
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:size-12">
                <Icon
                  size={21}
                  aria-hidden="true"
                />
              </div>

              <div className="min-w-0">
                <p className="text-xs font-medium text-muted sm:text-sm">
                  {statistic.label}
                </p>

                <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  {statistic.value}
                </p>
              </div>
            </div>

            <p className="mt-3 hidden text-xs leading-relaxed text-muted sm:block">
              {statistic.description}
            </p>
          </article>
        );
      })}
    </section>
  );
}