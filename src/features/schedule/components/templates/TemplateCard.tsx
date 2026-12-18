"use client";

import {
  Archive,
  ArchiveRestore,
  CalendarCheck,
  CalendarDays,
  Clock,
  Copy,
  ListChecks,
  LoaderCircle,
  Pencil,
} from "lucide-react";

import type {
  ScheduleTemplateInformation,
} from "@/features/schedule/hooks/useScheduleTemplates";

import type {
  EntityId,
} from "@/types/common";

import {
  ACTIVITY_ICONS,
  getActivityColorAppearance,
} from "@/features/schedule/utils/activityAppearance";

import {
  getTemplateTypeLabel,
} from "@/features/schedule/utils/templateOptions";

/* =========================================================
   Component types
========================================================= */

interface TemplateCardProps {
  information: ScheduleTemplateInformation;

  usageReady: boolean;

  onEdit: (templateId: EntityId) => void;

  onDuplicate: (templateId: EntityId) => void;

  onArchive: (templateId: EntityId) => void;

  onRestore: (templateId: EntityId) => void;
}

/* =========================================================
   Template duration
========================================================= */

function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;

  if (minutes === 0) {
    return "Not specified";
  }

  if (hours === 0) {
    return `${remaining}m`;
  }

  if (remaining === 0) {
    return `${hours}h`;
  }

  return `${hours}h ${remaining}m`;
}

/* =========================================================
   Template card
========================================================= */

export default function TemplateCard({
  information,
  usageReady,
  onEdit,
  onDuplicate,
  onArchive,
  onRestore,
}: TemplateCardProps) {
  const {
    template,
    activityCount,
    requiredActivityCount,
    optionalActivityCount,
    plannedMinutes,
    enabledAssignmentCount,
    isAssigned,
    saving,
  } = information;

  const Icon = (
    ACTIVITY_ICONS[template.icon] ??
    ACTIVITY_ICONS.activity
  ).icon;

  const appearance =
    getActivityColorAppearance(template.color);

  return (
    <article
      aria-busy={saving}
      className={`group flex min-w-0 flex-col overflow-hidden rounded-3xl border border-border bg-surface transition-all duration-200 hover:shadow-md ${
        template.archived
          ? "opacity-80"
          : ""
      }`}
    >
      {/* Color accent */}

      <div
        aria-hidden="true"
        className="h-1.5"
        style={{
          backgroundColor: appearance.hex,
        }}
      />

      <div className="flex flex-1 flex-col p-5 sm:p-6">

        {/* Template identity */}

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

          {saving ? (
            <span
              role="status"
              className="inline-flex items-center gap-2 text-xs text-muted"
            >
              <LoaderCircle
                size={15}
                className="motion-safe:animate-spin"
                aria-hidden="true"
              />

              Saving
            </span>
          ) : (
            <span className="rounded-full border border-border bg-surface-secondary px-3 py-1.5 text-xs font-medium text-muted">
              {template.archived
                ? "Archived"
                : getTemplateTypeLabel(template.type)}
            </span>
          )}
        </div>

        {/* Template information */}

        <div className="mt-5">
          <h3 className="break-words text-xl font-semibold tracking-tight text-foreground">
            {template.name}
          </h3>

          <p className="mt-2 min-h-10 break-words text-sm leading-relaxed text-muted">
            {template.description?.trim() ||
              "No description added yet."}
          </p>
        </div>

        {/* Activity statistics */}

        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="min-w-0 rounded-2xl bg-surface-secondary p-4">
            <div className="flex items-center gap-2 text-xs text-muted">
              <ListChecks
                size={15}
                aria-hidden="true"
              />

              Activities
            </div>

            <p className="mt-2 text-2xl font-semibold text-foreground">
              {activityCount}
            </p>
          </div>

          <div className="min-w-0 rounded-2xl bg-surface-secondary p-4">
            <div className="flex items-center gap-2 text-xs text-muted">
              <Clock
                size={15}
                aria-hidden="true"
              />

              Planned time
            </div>

            <p className="mt-2 break-words text-lg font-semibold text-foreground">
              {formatDuration(plannedMinutes)}
            </p>
          </div>
        </div>

        {/* Activity breakdown */}

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
          <span className="inline-flex items-center gap-2">
            <span className="size-2 rounded-full bg-primary" />

            {requiredActivityCount} required
          </span>

          <span className="inline-flex items-center gap-2">
            <span className="size-2 rounded-full border border-muted" />

            {optionalActivityCount} optional
          </span>
        </div>

        {/* Assignment information */}

        <div className="mt-5 flex-1">
          <div
            className={`flex items-center gap-3 rounded-xl border p-3 ${
              usageReady &&
              isAssigned &&
              !template.archived
                ? "border-success/20 bg-success/5"
                : "border-border bg-background"
            }`}
          >
            {usageReady &&
            isAssigned &&
            !template.archived ? (
              <CalendarCheck
                size={18}
                className="shrink-0 text-success"
                aria-hidden="true"
              />
            ) : (
              <CalendarDays
                size={18}
                className="shrink-0 text-muted"
                aria-hidden="true"
              />
            )}

            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">
                {template.archived
                  ? "Archived template"
                  : !usageReady
                    ? "Loading assignments..."
                    : isAssigned
                      ? "Assigned to your schedule"
                      : "Not assigned"}
              </p>

              <p className="mt-1 text-xs text-muted">
                {template.archived
                  ? "Restore to use this routine again"
                  : !usageReady
                    ? "Checking schedule usage"
                    : isAssigned
                      ? `${enabledAssignmentCount} active ${
                          enabledAssignmentCount === 1
                            ? "assignment"
                            : "assignments"
                        }`
                      : "Available for future scheduling"}
              </p>
            </div>
          </div>
        </div>

        {/* Template actions */}

        <div className="mt-5 flex items-center gap-2 border-t border-border pt-5">
          {template.archived ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => onRestore(template.id)}
              className="button-primary flex-1"
            >
              <ArchiveRestore
                size={17}
                aria-hidden="true"
              />

              Restore
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => onEdit(template.id)}
              className="button-primary flex-1"
            >
              <Pencil
                size={16}
                aria-hidden="true"
              />

              Edit template
            </button>
          )}

          {!template.archived && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => onDuplicate(template.id)}
                aria-label={`Duplicate ${template.name}`}
                title="Duplicate template"
                className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-border text-muted transition-colors hover:bg-surface-secondary hover:text-foreground disabled:opacity-50"
              >
                <Copy
                  size={18}
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => onArchive(template.id)}
                aria-label={`Archive ${template.name}`}
                title="Archive template"
                className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-border text-muted transition-colors hover:border-danger/30 hover:bg-danger/5 hover:text-danger disabled:opacity-50"
              >
                <Archive
                  size={18}
                  aria-hidden="true"
                />
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}