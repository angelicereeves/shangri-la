import {
  GROWTH_LEARNING_ITEM_TYPES,
  GROWTH_LEARNING_PROGRESS_MODES,
} from "@/types/growth/learning";

import {
  GROWTH_LEARNING_ITEM_STATUSES,
} from "@/types/growth/lifecycle";

import {
  GROWTH_PROFICIENCY_LEVELS,
} from "@/config/growth";

import {
  growthCareerDirectionStatusSchema,
} from "@/lib/validation/growth/career";

import {
  growthPathStatusSchema,
} from "@/lib/validation/growth/paths";

import {
  createAssignmentStateFingerprint,
} from "@/features/relationship/shared/collaboration/scheduleAssignmentState";

import type {
  SharedProjectionModule,
  SharedProjectionResourceType,
  SharedProjectionContent,
} from "@/lib/validation/relationship/projections/registry";

type ProjectionFixtureRegistry = {
  [Module in SharedProjectionModule]: {
    [ResourceType in SharedProjectionResourceType<Module>]:
      () => SharedProjectionContent<Module, ResourceType>;
  };
};

/* =========================================================
   Schedule fixtures
========================================================= */

function scheduleActivity() {
  return {
    id: "activity-a",
    title: "Morning walk",
    description: null,
    category: "routine",
    color: "emerald",
    icon: "calendar",
    priority: "medium",
    optional: false,
    sortOrder: 0,
    timing: {
      mode: "fixed",
      startTime: "08:00",
      endTime: "08:30",
      durationMinutes: 30,
      endsNextDay: false,
    },
  } as const;
}

export function createScheduleTemplateFixture():
  SharedProjectionContent<"schedule", "template"> {
  return {
    name: "Morning routine",
    description: null,
    type: "custom",
    color: "emerald",
    icon: "calendar",
    version: 1,
    archived: false,
    collaboration: {
      structuralEditable: true,
    },
    activities: [
      {
        ...scheduleActivity(),
        collaboration: {
          editable: true,
          removable: true,
        },
      },
    ],
  };
}

export function createScheduleAssignmentFixture():
  SharedProjectionContent<"schedule", "assignment"> {
  const state = {
    label: "Morning routine",
    enabled: true,
    priority: 1,
    recurrence: {
      type: "daily" as const,
      startDate: "2026-12-29",
      endDate: null,
      daysOfWeek: [],
    },
  };

  return {
    ...state,
    stateFingerprint:
      createAssignmentStateFingerprint(state),
  };
}

export function createDailyScheduleRecordFixture():
  SharedProjectionContent<"schedule", "daily-record"> {
  return {
    dateKey: "2026-12-29",
    dayOfWeek: "tuesday",
    timezone: "Europe/Tirane",
    source: "template",
    templateName: "Morning routine",
    finalizedAt: null,
    activities: [
      {
        activity: scheduleActivity(),
        occurrenceId: "occurrence-a",
        collaboration: {
          progressEditable: true,
          timingEditable: true,
        },
        progress: {
          status: "pending",
          startedAt: null,
          completedAt: null,
          actualDurationMinutes: null,
          completionPercentage: null,
        },
      },
    ],
  };
}

/* =========================================================
   Habit fixtures
========================================================= */

export function createHabitFixture():
  SharedProjectionContent<"habits", "habit"> {
  return {
    habit: {
      name: "Drink water",
      description: "Stay hydrated.",
      category: "custom",
      customCategory: "Hydration",
      color: "emerald",
      icon: "calendar",
      tracking: {
        type: "quantity",
        target: 8,
        unit: "glasses",
      },
      recurrence: {
        type: "daily",
      },
      status: "active",
      startDate: "2026-11-01",
      endDate: null,
      timezone: "Europe/Tirane",
    },

    concurrency: {
      version: 3,
    },

    currentDay: {
      dateKey: "2026-12-29",
      eligible: true,
      status: "in-progress",
      value: 4,
      target: 8,
      progressPercentage: 50,
      expectedRecord: {
        version: 2,
        createdAt: "2026-12-29T08:00:00.000Z",
      },
      recordEditable: true,
    },

    currentWeek: null,

    statistics: {
      eligiblePeriods: 1,
      completedPeriods: 1,
      missedPeriods: 0,
      completionRate: 100,
      totalRecords: 2,
      totalValue: 12,
      averageValue: 6,
      personalBest: 8,
      streaks: {
        unit: "days",
        current: 1,
        longest: 1,
        lastCompletedDate: "2026-12-28",
      },
      historyStart: "2026-11-30",
      historyEnd: "2026-12-29",
      complete: false,
    },

    recentHistory: [
      {
        dateKey: "2026-12-28",
        value: 8,
        expectedRecord: {
          version: 1,
          createdAt: "2026-12-28T08:00:00.000Z",
        },
        recordEditable: true,
      },
      {
        dateKey: "2026-12-29",
        value: 4,
        expectedRecord: {
          version: 2,
          createdAt: "2026-12-29T08:00:00.000Z",
        },
        recordEditable: true,
      },
    ],
  };
}

/* =========================================================
   Goal fixtures
========================================================= */

export function createGoalFixture():
  SharedProjectionContent<"goals", "goal"> {
  return {
    goal: {
      title: "Learn a new skill",
      description: null,
      status: "active",
      priority: null,
      measurementType: "completion",
      planningType: "open_ended",
    },

    measurement: {
      type: "completion",
    },

    progress: {
      status: "pending",
      available: false,
      state: null,
      calculatedAt: null,
    },

    calculatedProgress: {
      status: "unavailable",
      reason: "projection_unavailable",
      rawPercentage: null,
      displayPercentage: null,
      targetReached: null,
      targetExceeded: null,
    },

    planning: {
      type: "open_ended",
      plannedStartDate: null,
      targetDate: null,
      linearPacingEnabled: false,
    },

    concurrency: {
      version: 1,
      configurationRevision: 1,
      measurementRevision: 1,
      planningRevision: 1,
      structuralVersion: 1,
      historyVersion: 0,
    },

    milestones: {
      items: [],
      hasMore: false,
    },

    actions: {
      items: [],
      hasMore: false,
    },

    progressHistory: {
      items: [],
      hasMore: false,
      limit: 50,
    },
  };
}

/* =========================================================
   Growth fixtures
========================================================= */

function growthPresentation(title: string) {
  return {
    title,
    description: null,
    version: 1,
  };
}

export function createGrowthSkillFixture():
  SharedProjectionContent<"growth", "skill"> {
  return {
    ...growthPresentation("Programming"),
    currentProficiency: GROWTH_PROFICIENCY_LEVELS[0],
    targetProficiency: null,
  };
}

export function createGrowthInterestFixture():
  SharedProjectionContent<"growth", "interest"> {
  return growthPresentation("Philosophy");
}

export function createGrowthDevelopmentAreaFixture():
  SharedProjectionContent<"growth", "development-area"> {
  return growthPresentation("Communication");
}

export function createGrowthCareerDirectionFixture():
  SharedProjectionContent<"growth", "career-direction"> {
  return {
    ...growthPresentation("Software development"),
    status: growthCareerDirectionStatusSchema.options[0],
    targetDate: null,
  };
}

export function createGrowthCareerRoleFixture():
  SharedProjectionContent<"growth", "career-role"> {
  return growthPresentation("Software engineer");
}

export function createGrowthLearningFixture():
  SharedProjectionContent<"growth", "learning-item"> {
  return {
    ...growthPresentation("Learn TypeScript"),
    type: GROWTH_LEARNING_ITEM_TYPES[0],
    status: GROWTH_LEARNING_ITEM_STATUSES[0],
    targetCompletionDate: null,
    startedAt: null,
    completedAt: null,
    progress: {
      progressMode: GROWTH_LEARNING_PROGRESS_MODES[0],
      progressBasisPoints: 0,
      totalUnits: 0,
      completedUnits: 0,
    },
    units: {
      items: [],
      hasMore: false,
      limit: 100,
    },
  };
}

export function createGrowthPathFixture():
  SharedProjectionContent<"growth", "path"> {
  return {
    ...growthPresentation("Full-stack development"),
    status: growthPathStatusSchema.options[0],
    targetCompletionDate: null,
    startedAt: null,
    completedAt: null,
    progress: {
      totalSteps: 0,
      completedSteps: 0,
      progressBasisPoints: 0,
    },
    steps: {
      items: [],
      hasMore: false,
      limit: 100,
    },
  };
}

/* =========================================================
   Complete fixture registry
========================================================= */

export const sharedProjectionFixtures = {
  schedule: {
    template: createScheduleTemplateFixture,
    assignment: createScheduleAssignmentFixture,
    "daily-record": createDailyScheduleRecordFixture,
  },

  habits: {
    habit: createHabitFixture,
  },

  goals: {
    goal: createGoalFixture,
  },

  growth: {
    skill: createGrowthSkillFixture,
    interest: createGrowthInterestFixture,
    "development-area": createGrowthDevelopmentAreaFixture,
    "career-direction": createGrowthCareerDirectionFixture,
    "career-role": createGrowthCareerRoleFixture,
    "learning-item": createGrowthLearningFixture,
    path: createGrowthPathFixture,
  },
} satisfies ProjectionFixtureRegistry;
