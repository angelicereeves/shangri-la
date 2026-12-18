"use client";

import {
  useId,
  useMemo,
  useState,
} from "react";

import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  LayoutTemplate,
  ListChecks,
  LoaderCircle,
  Search,
  X,
} from "lucide-react";

import type {
  EntityId,
} from "@/types/common";

import type {
  ScheduleActivity,
  ScheduleTemplate,
} from "@/types/schedule";

import {
  ACTIVITY_ICONS,
  getActivityColorAppearance,
  getActivityCategoryLabel,
} from "@/features/schedule/utils/activityAppearance";

import {
  formatScheduleDuration,
} from "@/features/schedule/utils/statistics";

/* =========================================================
   Component types
========================================================= */

interface ScheduleTemplatePickerProps {
  context?: "daily" | "assignment";
  templates: readonly ScheduleTemplate[];

  currentTemplateId?: EntityId | null;

  initialSelectedTemplateId?: EntityId | null;

  loading?: boolean;

  submitting?: boolean;

  onSelect: (
    templateId: EntityId
  ) => void | Promise<void>;

  onCancel: () => void;
}

interface TemplateSummary {
  totalActivities: number;

  requiredActivities: number;

  optionalActivities: number;

  plannedMinutes: number;
}

type TemplateSortMode =
  | "name"
  | "activity-count"
  | "duration";

/* =========================================================
   Template labels
========================================================= */

const TEMPLATE_TYPE_LABELS: Record<
  ScheduleTemplate["type"],
  string
> = {
  standard: "Standard routine",

  weekday: "Weekday",

  weekend: "Weekend",

  "minimum-day": "Minimum day",

  recovery: "Recovery",

  workday: "Workday",

  "rest-day": "Rest day",

  vacation: "Vacation",

  custom: "Custom routine",
};

/* =========================================================
   Activity duration
========================================================= */

function getPlannedMinutes(
  activity: ScheduleActivity
): number {
  const { timing } = activity;

  if (
    typeof timing.durationMinutes === "number" &&
    Number.isFinite(timing.durationMinutes)
  ) {
    return Math.max(
      0,
      timing.durationMinutes
    );
  }

  if (
    timing.mode !== "fixed" ||
    !timing.startTime ||
    !timing.endTime
  ) {
    return 0;
  }

  const [startHours, startMinutes] =
    timing.startTime.split(":").map(Number);

  const [endHours, endMinutes] =
    timing.endTime.split(":").map(Number);

  const start =
    startHours * 60 + startMinutes;

  const end =
    endHours * 60 +
    endMinutes +
    (timing.endsNextDay ? 1440 : 0);

  const duration = end - start;

  return Number.isFinite(duration)
    ? Math.max(0, duration)
    : 0;
}

/* =========================================================
   Template statistics
========================================================= */

function getTemplateSummary(
  template: ScheduleTemplate
): TemplateSummary {
  return template.activities.reduce<
    TemplateSummary
  >(
    (summary, activity) => {
      summary.totalActivities += 1;

      if (activity.optional) {
        summary.optionalActivities += 1;
      } else {
        summary.requiredActivities += 1;
      }

      summary.plannedMinutes +=
        getPlannedMinutes(activity);

      return summary;
    },
    {
      totalActivities: 0,

      requiredActivities: 0,

      optionalActivities: 0,

      plannedMinutes: 0,
    }
  );
}

/* =========================================================
   Activity timing label
========================================================= */

function getTimingLabel(
  activity: ScheduleActivity
): string {
  const { timing } = activity;

  switch (timing.mode) {
    case "all-day":
      return "All day";

    case "flexible":
      return timing.durationMinutes
        ? formatScheduleDuration(
            timing.durationMinutes
          )
        : "Flexible";

    case "fixed":
      if (
        !timing.startTime ||
        !timing.endTime
      ) {
        return "Scheduled";
      }

      return `${timing.startTime} – ${
        timing.endTime
      }${
        timing.endsNextDay
          ? " (+1 day)"
          : ""
      }`;
  }
}

/* =========================================================
   Template activity preview
========================================================= */

function TemplateActivityPreview({
  activity,
}: {
  activity: ScheduleActivity;
}) {
  const Icon = (ACTIVITY_ICONS[activity.icon] ?? ACTIVITY_ICONS.activity).icon;

  const appearance =
    getActivityColorAppearance(
      activity.color
    );

  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-background p-3">
      <div
        style={appearance.style}
        className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${appearance.background} ${appearance.foreground}`}
      >
        <Icon
          size={18}
          aria-hidden="true"
        />
      </div>

      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-medium text-foreground">
          {activity.title}
        </p>

        <p className="mt-1 text-xs text-muted">
          {getActivityCategoryLabel(
            activity.category
          )}
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="inline-flex items-center gap-1">
            <Clock
              size={12}
              aria-hidden="true"
            />

            {getTimingLabel(activity)}
          </span>

          {activity.optional && (
            <span className="rounded-full bg-surface-secondary px-2 py-0.5">
              Optional
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   Template card
========================================================= */

interface TemplateCardProps {
  template: ScheduleTemplate;

  summary: TemplateSummary;

  selected: boolean;

  current: boolean;

  disabled: boolean;

  radioName: string;

  onSelect: () => void;
}

function TemplateCard({
  template,
  summary,
  selected,
  current,
  disabled,
  radioName,
  onSelect,
}: TemplateCardProps) {
  const Icon = (ACTIVITY_ICONS[template.icon] ?? ACTIVITY_ICONS.activity).icon;

  const appearance =
    getActivityColorAppearance(
      template.color
    );

  return (
    <label
      className={`relative block rounded-2xl border p-4 transition-colors sm:p-5 ${
        selected
          ? "border-primary bg-primary/5 ring-1 ring-primary/20"
          : "border-border bg-surface hover:border-primary/40"
      } ${
        disabled
          ? "cursor-not-allowed opacity-60"
          : "cursor-pointer"
      } focus-within:ring-2 focus-within:ring-primary/50`}
    >
      <input
        type="radio"
        name={radioName}
        value={template.id}
        checked={selected}
        onChange={onSelect}
        disabled={disabled}
        className="sr-only"
      />

      <div className="flex items-start gap-3">
        <div
          style={appearance.style}
          className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${appearance.background} ${appearance.foreground}`}
        >
          <Icon
            size={23}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 flex-1 pr-7">
          <p className="text-xs font-medium text-muted">
            {
              TEMPLATE_TYPE_LABELS[
                template.type
              ]
            }
          </p>

          <h3 className="mt-1 break-words font-semibold text-foreground">
            {template.name}
          </h3>

          {current && (
            <span className="mt-2 inline-flex rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
              Current template
            </span>
          )}
        </div>

        <div
          className={`absolute right-4 top-4 flex size-5 items-center justify-center rounded-full border ${
            selected
              ? "border-primary bg-primary text-on-primary"
              : "border-border bg-background"
          }`}
          aria-hidden="true"
        >
          {selected && (
            <Check size={13} />
          )}
        </div>
      </div>

      {template.description && (
        <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-muted">
          {template.description}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-border pt-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <ListChecks
            size={15}
            aria-hidden="true"
          />

          {summary.totalActivities}{" "}
          {summary.totalActivities === 1
            ? "activity"
            : "activities"}
        </span>

        <span className="inline-flex items-center gap-1.5">
          <Clock
            size={15}
            aria-hidden="true"
          />

          {formatScheduleDuration(
            summary.plannedMinutes
          )}
        </span>
      </div>
    </label>
  );
}

/* =========================================================
   Selected template details
========================================================= */

function SelectedTemplateDetails({
  template,
  summary,
  current,
  context = "daily",
}: {
  template: ScheduleTemplate;

  summary: TemplateSummary;

  current: boolean;
  context?: "daily" | "assignment";
}) {
  const [expanded, setExpanded] =
    useState(false);

  const activityListId = useId();

  const Icon = (ACTIVITY_ICONS[template.icon] ?? ACTIVITY_ICONS.activity).icon;

  const appearance =
    getActivityColorAppearance(
      template.color
    );

  const visibleActivities = expanded
    ? template.activities
    : template.activities.slice(0, 5);

  return (
    <section className="min-w-0 space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
        <LayoutTemplate
          size={15}
          aria-hidden="true"
        />

        Selected template
      </div>

      <div className="flex items-start gap-3">
        <div
          style={appearance.style}
          className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${appearance.background} ${appearance.foreground}`}
        >
          <Icon
            size={23}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0">
          <h3 className="break-words text-lg font-semibold text-foreground">
            {template.name}
          </h3>

          <p className="mt-1 text-xs text-muted">
            {
              TEMPLATE_TYPE_LABELS[
                template.type
              ]
            }
          </p>
        </div>
      </div>

      {template.description && (
        <p className="break-words text-sm leading-relaxed text-muted">
          {template.description}
        </p>
      )}

      {/* Template statistics */}

      <div className="grid grid-cols-2 gap-3">
        {[
          {
            label: "Activities",
            value: summary.totalActivities,
          },
          {
            label: "Planned time",
            value: formatScheduleDuration(
              summary.plannedMinutes
            ),
          },
          {
            label: "Required",
            value: summary.requiredActivities,
          },
          {
            label: "Optional",
            value: summary.optionalActivities,
          },
        ].map((statistic) => (
          <div
            key={statistic.label}
            className="rounded-xl border border-border bg-background p-3"
          >
            <p className="text-xs text-muted">
              {statistic.label}
            </p>

            <p className="mt-1 text-lg font-semibold text-foreground">
              {statistic.value}
            </p>
          </div>
        ))}
      </div>

      {/* Template activities */}

      <div className="space-y-3">
        <h4 className="text-sm font-semibold text-foreground">
          Activities in this routine
        </h4>

        {template.activities.length === 0 ? (
          <p className="rounded-xl bg-surface-secondary p-4 text-sm leading-relaxed text-muted">
            This template does not contain any
            activities yet.
          </p>
        ) : (
          <div
            id={activityListId}
            className="space-y-2"
          >
            {visibleActivities.map(
              (activity) => (
                <TemplateActivityPreview
                  key={activity.id}
                  activity={activity}
                />
              )
            )}
          </div>
        )}

        {template.activities.length > 5 && (
          <button
            type="button"
            onClick={() =>
              setExpanded(
                (previous) => !previous
              )
            }
            aria-expanded={expanded}
            aria-controls={activityListId}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border px-3 py-2.5 text-xs font-medium text-muted transition-colors hover:bg-surface-secondary hover:text-foreground"
          >
            {expanded ? (
              <>
                Show fewer activities

                <ChevronUp
                  size={15}
                  aria-hidden="true"
                />
              </>
            ) : (
              <>
                Show all{" "}
                {template.activities.length}{" "}
                activities

                <ChevronDown
                  size={15}
                  aria-hidden="true"
                />
              </>
            )}
          </button>
        )}
      </div>

      {/* Replacement explanation */}

      <div className="flex items-start gap-3 rounded-xl bg-primary/5 p-4">
        <CalendarDays
          size={18}
          className="mt-0.5 shrink-0 text-primary"
          aria-hidden="true"
        />

        <div>
          <p className="text-sm font-medium text-foreground">
            {context === "assignment" ? "Routine for your recurring assignment" : current
              ? "Using your current template"
              : "A different routine for your day"}
          </p>

          <p className="mt-1 text-xs leading-relaxed text-muted">
            {context === "assignment" ? "Choose when this routine repeats in the assignment editor." : current
              ? "Selecting this template again may affect existing customizations. Review the proposed changes before continuing."
              : "You will review how this template affects your selected day and any existing activity progress before applying changes."}
          </p>
        </div>
      </div>
    </section>
  );
}

/* =========================================================
   Public template picker
========================================================= */

export default function ScheduleTemplatePicker({
  context = "daily",
  templates,

  currentTemplateId = null,

  initialSelectedTemplateId = null,

  loading = false,

  submitting = false,

  onSelect,

  onCancel,
}: ScheduleTemplatePickerProps) {
  const id = useId();

  const [search, setSearch] =
    useState("");

  const [sortMode, setSortMode] =
    useState<TemplateSortMode>("name");

  const [
    selectedTemplateId,
    setSelectedTemplateId,
  ] = useState<EntityId | null>(
    initialSelectedTemplateId
  );

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const busy =
    submitting || saving;

  /* -------------------------------------------------------
     Available templates

     Archived templates cannot be selected.
  ------------------------------------------------------- */

  const availableTemplates = useMemo(
    () =>
      templates
        .filter(
          (template) => !template.archived
        )
        .map((template) => ({
          template,

          summary:
            getTemplateSummary(template),
        })),
    [templates]
  );

  /* -------------------------------------------------------
     Search and sorting
  ------------------------------------------------------- */

  const filteredTemplates = useMemo(() => {
    const query =
      search.trim().toLocaleLowerCase();

    const filtered =
      availableTemplates.filter(
        ({ template }) => {
          if (!query) {
            return true;
          }

          const searchableText = [
            template.name,

            template.description ?? "",

            TEMPLATE_TYPE_LABELS[
              template.type
            ],

            ...template.activities.map(
              (activity) => activity.title
            ),
          ]
            .join(" ")
            .toLocaleLowerCase();

          return searchableText.includes(
            query
          );
        }
      );

    return filtered.sort((a, b) => {
      switch (sortMode) {
        case "activity-count":
          return (
            b.summary.totalActivities -
              a.summary.totalActivities ||
            a.template.name.localeCompare(
              b.template.name
            )
          );

        case "duration":
          return (
            b.summary.plannedMinutes -
              a.summary.plannedMinutes ||
            a.template.name.localeCompare(
              b.template.name
            )
          );

        case "name":
          return a.template.name.localeCompare(
            b.template.name
          );
      }
    });
  }, [
    availableTemplates,
    search,
    sortMode,
  ]);

  /* -------------------------------------------------------
     Selected template
  ------------------------------------------------------- */

  const selectedTemplate =
    availableTemplates.find(
      ({ template }) =>
        template.id === selectedTemplateId
    ) ?? null;

  const canSubmit =
    Boolean(selectedTemplate) &&
    !busy &&
    !loading;

  /* -------------------------------------------------------
     Submit selected template

     The parent generates the structural preview.
  ------------------------------------------------------- */

  async function handleSubmit():
    Promise<void> {
    if (
      !canSubmit ||
      !selectedTemplate
    ) {
      return;
    }

    setSaving(true);

    setError(null);

    try {
      await onSelect(
        selectedTemplate.template.id
      );
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to prepare the template preview."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      {/* Header */}

      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            Schedule templates
          </p>

          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            Choose your routine
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-muted">
            {context === "assignment" ? "Choose a routine to repeat on your selected dates." : "Select a template that fits the kind of day you want to have."}
          </p>
        </div>

        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          aria-label="Close template picker"
          className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border text-muted transition-colors hover:bg-surface-secondary hover:text-foreground disabled:opacity-50"
        >
          <X
            size={19}
            aria-hidden="true"
          />
        </button>
      </div>

      {/* Loading state */}

      {loading ? (
        <div
          role="status"
          className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-surface"
        >
          <LoaderCircle
            size={26}
            className="text-primary motion-safe:animate-spin"
            aria-hidden="true"
          />

          <p className="text-sm text-muted">
            Loading your templates...
          </p>
        </div>
      ) : availableTemplates.length === 0 ? (
        /* Empty state */

        <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-surface px-6 py-12 text-center">
          <div className="flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <LayoutTemplate
              size={29}
              aria-hidden="true"
            />
          </div>

          <h3 className="mt-5 text-lg font-semibold text-foreground">
            No available templates
          </h3>

          <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
            Create a schedule template in your
            Templates workspace before using it
            to organize your day.
          </p>
        </div>
      ) : (
        /* Main picker layout */

        <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-5">
          <div className="min-w-0 space-y-4 lg:col-span-3">
            {/* Search and sorting */}

            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search
                  size={17}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />

                <input
                  type="search"
                  value={search}
                  onChange={(event) =>
                    setSearch(
                      event.target.value
                    )
                  }
                  disabled={busy}
                  aria-label="Search schedule templates"
                  placeholder="Search templates..."
                  className="w-full rounded-xl border border-border bg-background py-3 pl-10 pr-3 text-sm text-foreground outline-none placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15"
                />
              </div>

              <select
                value={sortMode}
                onChange={(event) =>
                  setSortMode(
                    event.target.value as TemplateSortMode
                  )
                }
                disabled={busy}
                aria-label="Sort templates"
                className="rounded-xl border border-border bg-background px-3 py-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
              >
                <option value="name">
                  Name
                </option>

                <option value="activity-count">
                  Most activities
                </option>

                <option value="duration">
                  Longest duration
                </option>
              </select>
            </div>

            <p
              aria-live="polite"
              className="text-xs text-muted"
            >
              Showing{" "}
              {filteredTemplates.length} of{" "}
              {availableTemplates.length}{" "}
              available templates
            </p>

            {/* Search empty state */}

            {filteredTemplates.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-surface px-5 py-10 text-center">
                <Search
                  size={26}
                  className="mx-auto text-muted"
                  aria-hidden="true"
                />

                <h3 className="mt-3 font-semibold text-foreground">
                  No matching templates
                </h3>

                <p className="mt-2 text-sm text-muted">
                  Try a different template name,
                  routine type, or activity.
                </p>

                <button
                  type="button"
                  onClick={() => setSearch("")}
                  disabled={busy}
                  className="mt-4 text-sm font-medium text-primary hover:underline"
                >
                  Clear search
                </button>
              </div>
            ) : (
              <fieldset className="min-w-0 space-y-3">
                <legend className="sr-only">
                  Available schedule templates
                </legend>

                {filteredTemplates.map(
                  ({ template, summary }) => (
                    <TemplateCard
                      key={template.id}
                      template={template}
                      summary={summary}
                      selected={
                        selectedTemplateId ===
                        template.id
                      }
                      current={
                        currentTemplateId ===
                        template.id
                      }
                      disabled={busy}
                      radioName={`${id}-template`}
                      onSelect={() => {
                        setSelectedTemplateId(
                          template.id
                        );

                        setError(null);
                      }}
                    />
                  )
                )}
              </fieldset>
            )}
          </div>

          {/* Selected template sidebar */}

          <aside className="min-w-0 lg:sticky lg:top-6 lg:col-span-2">
            {selectedTemplate ? (
              <SelectedTemplateDetails
                context={context}
                key={
                  selectedTemplate.template.id
                }
                template={
                  selectedTemplate.template
                }
                summary={
                  selectedTemplate.summary
                }
                current={
                  selectedTemplate.template.id ===
                  currentTemplateId
                }
              />
            ) : (
              <div className="rounded-2xl border border-dashed border-border bg-surface p-6 text-center">
                <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <LayoutTemplate
                    size={23}
                    aria-hidden="true"
                  />
                </div>

                <h3 className="mt-4 font-semibold text-foreground">
                  Preview a routine
                </h3>

                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Select a template to see its
                  activities, planned duration,
                  and routine details.
                </p>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Submission error */}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-danger/20 bg-danger/5 p-4 text-sm text-danger"
        >
          {error}
        </div>
      )}

      {/* Footer */}

      <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
        <div
          aria-live="polite"
          className="min-w-0 text-xs text-muted"
        >
          {selectedTemplate ? (
            <>
              Selected:{" "}

              <span className="font-medium text-foreground">
                {
                  selectedTemplate.template.name
                }
              </span>
            </>
          ) : (
            "Select a template to continue."
          )}
        </div>

        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-xl border border-border px-5 py-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? (
              <>
                <LoaderCircle
                  size={17}
                  className="motion-safe:animate-spin"
                  aria-hidden="true"
                />

                Preparing preview
              </>
            ) : (
              <>
                {context === "assignment" ? "Use routine" : "Review changes"}

                <ArrowRight
                  size={17}
                  aria-hidden="true"
                />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}