import type {
  ActivityStatus,
  DayOfWeek,
  Priority,
} from "@/types/common";

import type {
  ScheduleTimingMode,
  ScheduleTemplateType,
  ScheduleViewId,
  CreateScheduleActivityInput,
  CreateScheduleTemplateInput,
} from "@/types/schedule";

/* =========================================================
   Schedule limits
========================================================= */

export const SCHEDULE_LIMITS = {
  activityTitle: 120,
  activityDescription: 1000,
  activityNotes: 1000,

  templateName: 100,
  templateDescription: 1000,

  activitiesPerTemplate: 50,
  activitiesPerDay: 50,

  assignmentLabel: 100,
  overrideReason: 500,

  dailyNotes: 3000,
  progressNotes: 1000,

  minimumDurationMinutes: 1,
  maximumDurationMinutes: 1440,

  maximumReminderMinutes: 1440,

  maximumAssignmentPriority: 100,
  maximumSortOrder: 10000,
} as const;

/* =========================================================
   Days of the week
========================================================= */

export const SCHEDULE_DAYS: {
  id: DayOfWeek;
  label: string;
  shortLabel: string;
}[] = [
  {
    id: "monday",
    label: "Monday",
    shortLabel: "Mon",
  },
  {
    id: "tuesday",
    label: "Tuesday",
    shortLabel: "Tue",
  },
  {
    id: "wednesday",
    label: "Wednesday",
    shortLabel: "Wed",
  },
  {
    id: "thursday",
    label: "Thursday",
    shortLabel: "Thu",
  },
  {
    id: "friday",
    label: "Friday",
    shortLabel: "Fri",
  },
  {
    id: "saturday",
    label: "Saturday",
    shortLabel: "Sat",
  },
  {
    id: "sunday",
    label: "Sunday",
    shortLabel: "Sun",
  },
];

/* =========================================================
   Schedule views
========================================================= */

export const SCHEDULE_VIEWS: {
  id: ScheduleViewId;
  label: string;
  description: string;
}[] = [
  {
    id: "today",
    label: "Today",
    description: "Focus on the day in front of you.",
  },
  {
    id: "weekly",
    label: "Weekly",
    description: "Organize and prepare for your week.",
  },
  {
    id: "templates",
    label: "Templates",
    description: "Create routines that work for you.",
  },
  {
    id: "history",
    label: "History",
    description: "Reflect on your previous days.",
  },
];

/* =========================================================
   Timing modes
========================================================= */

export const SCHEDULE_TIMING_MODES: {
  id: ScheduleTimingMode;
  label: string;
  description: string;
}[] = [
  {
    id: "fixed",
    label: "Fixed time",
    description: "Schedule a specific start and end time.",
  },
  {
    id: "flexible",
    label: "Flexible",
    description: "Complete the activity whenever it suits you.",
  },
  {
    id: "all-day",
    label: "All day",
    description: "An activity without a specific time or duration.",
  },
];

/* =========================================================
   Activity priorities
========================================================= */

export const SCHEDULE_PRIORITIES: {
  id: Priority;
  label: string;
  description: string;
}[] = [
  {
    id: "low",
    label: "Low",
    description: "Complete when time and energy allow.",
  },
  {
    id: "medium",
    label: "Medium",
    description: "A meaningful part of your routine.",
  },
  {
    id: "high",
    label: "High",
    description: "An activity that deserves particular attention.",
  },
];

/* =========================================================
   Activity statuses
========================================================= */

export const SCHEDULE_STATUSES: {
  id: ActivityStatus;
  label: string;
  description: string;
  className: string;
}[] = [
  {
    id: "pending",
    label: "Pending",
    description: "Not started yet.",
    className: "bg-slate-100 text-slate-600",
  },
  {
    id: "in-progress",
    label: "In progress",
    description: "Currently working on this activity.",
    className: "bg-blue-100 text-blue-700",
  },
  {
    id: "completed",
    label: "Completed",
    description: "Activity completed.",
    className: "bg-emerald-100 text-emerald-700",
  },
  {
    id: "partially-completed",
    label: "Partially completed",
    description: "Some meaningful progress was made.",
    className: "bg-violet-100 text-violet-700",
  },
  {
    id: "skipped",
    label: "Skipped",
    description: "Intentionally left out today.",
    className: "bg-slate-100 text-slate-500",
  },
  {
    id: "cancelled",
    label: "Cancelled",
    description: "No longer planned for this day.",
    className: "bg-slate-100 text-slate-500",
  },
];

/* =========================================================
   Template types
========================================================= */

export const SCHEDULE_TEMPLATE_OPTIONS: {
  id: ScheduleTemplateType;
  label: string;
  description: string;
}[] = [
  {
    id: "standard",
    label: "Standard routine",
    description: "Your regular daily routine.",
  },
  {
    id: "weekday",
    label: "Weekday",
    description: "Structure for your regular weekdays.",
  },
  {
    id: "weekend",
    label: "Weekend",
    description: "A routine for your weekends.",
  },
  {
    id: "minimum-day",
    label: "Minimum day",
    description: "Focus on essentials when energy is limited.",
  },
  {
    id: "recovery",
    label: "Recovery day",
    description: "Make room for recovery and personal care.",
  },
  {
    id: "workday",
    label: "Workday",
    description: "Organize work and personal responsibilities.",
  },
  {
    id: "rest-day",
    label: "Rest day",
    description: "A slower day with fewer commitments.",
  },
  {
    id: "vacation",
    label: "Vacation",
    description: "A flexible routine away from everyday life.",
  },
  {
    id: "custom",
    label: "Custom",
    description: "Create a routine for your individual needs.",
  },
];

/* =========================================================
   Duration presets
========================================================= */

export const SCHEDULE_DURATION_PRESETS = [
  5,
  10,
  15,
  20,
  30,
  45,
  60,
  90,
  120,
  180,
] as const;

/* =========================================================
   Reminder presets
========================================================= */

export const SCHEDULE_REMINDER_PRESETS = [
  { value: 0, label: "At start time" },
  { value: 5, label: "5 minutes before" },
  { value: 10, label: "10 minutes before" },
  { value: 15, label: "15 minutes before" },
  { value: 30, label: "30 minutes before" },
  { value: 60, label: "1 hour before" },
  { value: 120, label: "2 hours before" },
  { value: 1440, label: "1 day before" },
] as const;

/* =========================================================
   Default activity
========================================================= */

export function createDefaultScheduleActivity():
  CreateScheduleActivityInput {
  return {
    title: "",
    description: "",

    category: "routine",
    color: "emerald",
    icon: "calendar",

    timing: {
      mode: "fixed",
      startTime: "09:00",
      endTime: "09:30",
      durationMinutes: 30,
      endsNextDay: false,
    },

    priority: "medium",
    optional: false,

    notes: "",
    sortOrder: 0,

    reminder: {
      enabled: false,
      minutesBefore: 10,
    },
  };
}

/* =========================================================
   Default template
========================================================= */

export function createDefaultScheduleTemplate():
  CreateScheduleTemplateInput {
  return {
    name: "",
    description: "",

    type: "custom",
    color: "emerald",
    icon: "calendar",

    activities: [],
    archived: false,
  };
}

/* =========================================================
   Configuration helpers
========================================================= */

export function getScheduleStatus(status: ActivityStatus) {
  return (
    SCHEDULE_STATUSES.find(
      (item) => item.id === status
    ) ?? SCHEDULE_STATUSES[0]
  );
}

export function getSchedulePriority(priority: Priority) {
  return (
    SCHEDULE_PRIORITIES.find(
      (item) => item.id === priority
    ) ?? SCHEDULE_PRIORITIES[1]
  );
}

export function getScheduleTemplateType(
  type: ScheduleTemplateType
) {
  return (
    SCHEDULE_TEMPLATE_OPTIONS.find(
      (item) => item.id === type
    ) ?? SCHEDULE_TEMPLATE_OPTIONS[8]
  );
}