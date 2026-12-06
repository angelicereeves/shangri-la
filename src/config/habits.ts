/* =========================================================
   Habit categories
========================================================= */

export const HABIT_CATEGORIES = [
  "physical-wellness",
  "mental-wellness",
  "personal-growth",
  "professional-growth",
  "productivity",
  "relationships",
  "nutrition",
  "sleep",
  "household",
  "financial",
  "custom",
] as const;

export const HABIT_CATEGORY_OPTIONS = [
  {
    value: "physical-wellness",
    label: "Physical Wellness",
  },
  {
    value: "mental-wellness",
    label: "Mental Wellness",
  },
  {
    value: "personal-growth",
    label: "Personal Growth",
  },
  {
    value: "professional-growth",
    label: "Professional Growth",
  },
  {
    value: "productivity",
    label: "Productivity",
  },
  {
    value: "relationships",
    label: "Relationships",
  },
  {
    value: "nutrition",
    label: "Nutrition",
  },
  {
    value: "sleep",
    label: "Sleep",
  },
  {
    value: "household",
    label: "Household",
  },
  {
    value: "financial",
    label: "Financial",
  },
  {
    value: "custom",
    label: "Custom",
  },
] as const;

/* =========================================================
   Habit tracking methods
========================================================= */

export const HABIT_TRACKING_TYPES = [
  "boolean",
  "quantity",
  "duration",
  "limit",
] as const;

export const HABIT_TRACKING_OPTIONS = [
  {
    value: "boolean",
    label: "Yes or No",
    description: "Track whether you completed an activity.",
  },
  {
    value: "quantity",
    label: "Quantity",
    description: "Work toward a measurable numerical target.",
  },
  {
    value: "duration",
    label: "Duration",
    description: "Track time spent on an activity.",
  },
  {
    value: "limit",
    label: "Limit",
    description: "Stay below or within a numerical limit.",
  },
] as const;

/* =========================================================
   Habit recurrence
========================================================= */

export const HABIT_RECURRENCE_TYPES = [
  "daily",
  "selected-days",
  "weekly-frequency",
  "weekly-total",
] as const;

export const HABIT_RECURRENCE_OPTIONS = [
  {
    value: "daily",
    label: "Every Day",
    description: "Track this habit every day.",
  },
  {
    value: "selected-days",
    label: "Specific Days",
    description: "Choose particular days of the week.",
  },
  {
    value: "weekly-frequency",
    label: "Times Per Week",
    description: "Complete this habit a set number of days per week.",
  },
  {
    value: "weekly-total",
    label: "Weekly Target",
    description: "Accumulate progress toward a weekly target.",
  },
] as const;

/* =========================================================
   Habit lifecycle
========================================================= */

export const HABIT_STATUSES = [
  "active",
  "paused",
  "archived",
] as const;

/* =========================================================
   Habit record sources
========================================================= */

export const HABIT_RECORD_SOURCES = [
  "manual",
  "schedule",
] as const;

/* =========================================================
   Computed progress statuses
========================================================= */

export const HABIT_PROGRESS_STATUSES = [
  "pending",
  "in-progress",
  "completed",
  "missed",
  "not-scheduled",
  "paused",
  "archived",
] as const;

/* =========================================================
   Calendar configuration
========================================================= */

export const HABIT_WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

/* =========================================================
   Validation limits
========================================================= */

const HABIT_USER_ID_LENGTH = 128;
const HABIT_ENTITY_ID_LENGTH = 150;
const HABIT_DATE_KEY_LENGTH = 10;
const HABIT_RECORD_ID_SEPARATOR_LENGTH = 1;

export const HABIT_LIMITS = {
  NAME_LENGTH: 100,
  DESCRIPTION_LENGTH: 1000,
  CUSTOM_CATEGORY_LENGTH: 50,
  UNIT_LENGTH: 30,
  NOTES_LENGTH: 2000,

  USER_ID_LENGTH: HABIT_USER_ID_LENGTH,
  ENTITY_ID_LENGTH: HABIT_ENTITY_ID_LENGTH,
  DATE_KEY_LENGTH: HABIT_DATE_KEY_LENGTH,
  RECORD_ID_SEPARATOR_LENGTH: HABIT_RECORD_ID_SEPARATOR_LENGTH,

  // A record ID consists of the habit ID, an underscore,
  // and a YYYY-MM-DD calendar date.
  RECORD_ID_LENGTH:
    HABIT_ENTITY_ID_LENGTH +
    HABIT_RECORD_ID_SEPARATOR_LENGTH +
    HABIT_DATE_KEY_LENGTH,
  TIMEZONE_LENGTH: 100,

  MAX_TARGET: 1000000,
  MAX_RECORD_VALUE: 1000000,

  MIN_WEEKLY_FREQUENCY: 1,
  MAX_WEEKLY_FREQUENCY: 7,

  PAGE_SIZE: 30,
  MAX_PAGE_SIZE: 100,
} as const;

/* =========================================================
   Default presentation
========================================================= */

export const HABIT_DEFAULTS = {
  CATEGORY: "personal-growth",
  COLOR: "emerald",
  ICON: "target",
  STATUS: "active",
  TRACKING_TYPE: "boolean",
  RECURRENCE_TYPE: "daily",
} as const;