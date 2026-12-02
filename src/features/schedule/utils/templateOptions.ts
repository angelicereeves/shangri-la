import type {
  ScheduleTemplateType,
} from "@/types/schedule";

import type {
  ScheduleTemplateArchiveFilter,
  ScheduleTemplateSort,
} from "@/features/schedule/hooks/useScheduleTemplates";

/* =========================================================
   Template type labels
========================================================= */

export const TEMPLATE_TYPE_LABELS: Record<
  ScheduleTemplateType,
  string
> = {
  standard: "Standard",
  weekday: "Weekday",
  weekend: "Weekend",
  "minimum-day": "Minimum day",
  recovery: "Recovery",
  workday: "Workday",
  "rest-day": "Rest day",
  vacation: "Vacation",
  custom: "Custom",
};

/* =========================================================
   Template type options
========================================================= */

export const TEMPLATE_TYPE_OPTIONS = (
  Object.entries(TEMPLATE_TYPE_LABELS) as [
    ScheduleTemplateType,
    string,
  ][]
).map(([value, label]) => ({
  value,
  label,
}));

/* =========================================================
   Archive filters
========================================================= */

export const TEMPLATE_ARCHIVE_OPTIONS: {
  value: ScheduleTemplateArchiveFilter;
  label: string;
}[] = [
  {
    value: "active",
    label: "Active",
  },
  {
    value: "archived",
    label: "Archived",
  },
  {
    value: "all",
    label: "All templates",
  },
];

/* =========================================================
   Sorting options
========================================================= */

export const TEMPLATE_SORT_OPTIONS: {
  value: ScheduleTemplateSort;
  label: string;
}[] = [
  {
    value: "recent",
    label: "Recently updated",
  },
  {
    value: "oldest",
    label: "Oldest first",
  },
  {
    value: "name-asc",
    label: "Name: A–Z",
  },
  {
    value: "name-desc",
    label: "Name: Z–A",
  },
  {
    value: "activity-count",
    label: "Most activities",
  },
  {
    value: "duration",
    label: "Longest duration",
  },
];

/* =========================================================
   Template label helper
========================================================= */

export function getTemplateTypeLabel(
  type: ScheduleTemplateType
): string {
  return TEMPLATE_TYPE_LABELS[type] ?? "Custom";
}