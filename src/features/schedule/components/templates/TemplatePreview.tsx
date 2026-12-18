"use client";

import {
  Clock,
  ListChecks,
  Sparkles,
} from "lucide-react";

import type {
  ScheduleColorId,
  ScheduleIconId,
  ScheduleTemplateType,
} from "@/types/schedule";

import {
  ACTIVITY_ICONS,
  getActivityColorAppearance,
} from "@/features/schedule/utils/activityAppearance";

import {
  getTemplateTypeLabel,
} from "@/features/schedule/utils/templateOptions";

import {
  formatScheduleDuration,
} from "@/features/schedule/utils/statistics";

/* =========================================================
   Component types
========================================================= */

interface TemplatePreviewProps {
  name: string;

  description: string;

  type: ScheduleTemplateType;

  color: ScheduleColorId;

  icon: ScheduleIconId;

  activityCount?: number;

  requiredActivityCount?: number;

  optionalActivityCount?: number;

  plannedMinutes?: number;
}

/* =========================================================
   Live template preview
========================================================= */

export default function TemplatePreview({
  name,
  description,
  type,
  color,
  icon,
  activityCount = 0,
  requiredActivityCount = 0,
  optionalActivityCount = 0,
  plannedMinutes = 0,
}: TemplatePreviewProps) {
  const Icon = (
    ACTIVITY_ICONS[icon] ??
    ACTIVITY_ICONS.activity
  ).icon;

  const appearance =
    getActivityColorAppearance(color);

  return (
    <section
      aria-label="Live template preview"
      className="min-w-0 space-y-3"
    >

      {/* Preview label */}

      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
        <Sparkles
          size={15}
          aria-hidden="true"
        />

        Live preview
      </div>

      {/* Preview card */}

      <article className="overflow-hidden rounded-3xl border border-border bg-surface">

        <div
          aria-hidden="true"
          className="h-1.5"
          style={{
            backgroundColor: appearance.hex,
          }}
        />

        <div className="space-y-5 p-5">

          {/* Identity */}

          <div className="flex items-start justify-between gap-3">
            <div
              style={appearance.style}
              className={`flex size-14 shrink-0 items-center justify-center rounded-2xl ${appearance.background} ${appearance.foreground}`}
            >
              <Icon
                size={27}
                aria-hidden="true"
              />
            </div>

            <span className="rounded-full border border-border bg-surface-secondary px-3 py-1.5 text-xs font-medium text-muted">
              {getTemplateTypeLabel(type)}
            </span>
          </div>

          {/* Template details */}

          <div>
            <h3 className="break-words text-xl font-semibold text-foreground">
              {name.trim() || "Your template name"}
            </h3>

            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
              {description.trim() ||
                "Your template description will appear here."}
            </p>
          </div>

          {/* Activity statistics */}

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 rounded-xl bg-surface-secondary p-3">
              <div className="flex items-center gap-1.5 text-xs text-muted">
                <ListChecks
                  size={14}
                  aria-hidden="true"
                />

                Activities
              </div>

              <p className="mt-2 text-2xl font-semibold text-foreground">
                {activityCount}
              </p>
            </div>

            <div className="min-w-0 rounded-xl bg-surface-secondary p-3">
              <div className="flex items-center gap-1.5 text-xs text-muted">
                <Clock
                  size={14}
                  aria-hidden="true"
                />

                Planned time
              </div>

              <p className="mt-2 break-words text-lg font-semibold text-foreground">
                {plannedMinutes > 0
                  ? formatScheduleDuration(plannedMinutes)
                  : "—"}
              </p>
            </div>
          </div>

          {/* Activity breakdown */}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
            <span className="inline-flex items-center gap-2">
              <span className="size-2 rounded-full bg-primary" />

              {requiredActivityCount} required
            </span>

            <span className="inline-flex items-center gap-2">
              <span className="size-2 rounded-full border border-muted" />

              {optionalActivityCount} optional
            </span>
          </div>
        </div>
      </article>

      {/* Supporting information */}

      <div className="rounded-xl border border-border bg-surface p-4">
        <p className="text-xs leading-relaxed text-muted">
          This is how your routine will appear in
          your template library. Customize its
          appearance to make it easy to recognize.
        </p>
      </div>
    </section>
  );
}