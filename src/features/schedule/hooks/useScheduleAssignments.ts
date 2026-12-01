"use client";

import {
  useCallback,
  useEffect,
  useMemo,
} from "react";

import { useAuth } from "@/hooks/useAuth";
import { useSchedule } from "@/hooks/useSchedule";

import {
  getDateKey,
} from "@/lib/utils/datetime";

import {
  doesAssignmentApply,
  getApplicableAssignments,
  getWinningScheduleAssignment,
  sortScheduleAssignments,
} from "@/features/schedule/utils/recurrence";

import {
  hasLoadedScheduleResource,
  isScheduleResourceRefreshing,
  isScheduleEntitySaving,
} from "@/features/schedule/utils/scheduleState";

import type {
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  ScheduleAssignment,
  ScheduleTemplate,
  ScheduleRecurrenceType,
} from "@/types/schedule";

import type {
  ScheduleError,
  ScheduleAvailability,
} from "@/types/scheduleState";

/* =========================================================
   Assignment filters
========================================================= */

export type ScheduleAssignmentFilter =
  | "all"
  | "enabled"
  | "disabled"
  | "current"
  | "upcoming"
  | "expired";

/* =========================================================
   Assignment lifecycle
========================================================= */

export type ScheduleAssignmentLifecycle =
  | "disabled"
  | "upcoming"
  | "current"
  | "expired";

/* =========================================================
   Hook options
========================================================= */

export interface UseScheduleAssignmentsOptions {
  enabled?: boolean;

  filter?: ScheduleAssignmentFilter;

  templateId?: EntityId;

  recurrenceType?: ScheduleRecurrenceType | "all";

  referenceDate?: DateKey;

  search?: string;
}

/* =========================================================
   Assignment information
========================================================= */

export interface ScheduleAssignmentInformation {
  assignment: ScheduleAssignment;

  template: ScheduleTemplate | null;

  lifecycle: ScheduleAssignmentLifecycle;

  appliesToReferenceDate: boolean;

  isWinningAssignment: boolean;

  hasUnavailableTemplate: boolean;

  saving: boolean;
}

/* =========================================================
   Assignment summary
========================================================= */

export interface ScheduleAssignmentSummary {
  totalAssignments: number;

  enabledAssignments: number;

  disabledAssignments: number;

  currentAssignments: number;

  upcomingAssignments: number;

  expiredAssignments: number;

  unavailableTemplateAssignments: number;
}

/* =========================================================
   Hook result
========================================================= */

export interface UseScheduleAssignmentsResult {
  enabled: boolean;

  availability: ScheduleAvailability;

  assignments: ScheduleAssignment[];

  allAssignments: ScheduleAssignment[];

  assignmentInformation:
    ScheduleAssignmentInformation[];

  applicableAssignments: ScheduleAssignment[];

  winningAssignment: ScheduleAssignment | null;

  winningTemplate: ScheduleTemplate | null;

  hasCompetingAssignments: boolean;

  referenceDate: DateKey;

  summary: ScheduleAssignmentSummary;

  loading: boolean;

  refreshing: boolean;

  ready: boolean;

  isEmpty: boolean;

  error: ScheduleError | null;

  getAssignment: (
    assignmentId: EntityId
  ) => ScheduleAssignment | null;

  getAssignmentInformation: (
    assignmentId: EntityId
  ) => ScheduleAssignmentInformation | null;

  getAssignmentsForTemplate: (
    templateId: EntityId
  ) => ScheduleAssignment[];

  getAssignmentsForDate: (
    dateKey: DateKey
  ) => ScheduleAssignment[];

  getWinningAssignmentForDate: (
    dateKey: DateKey
  ) => ScheduleAssignment | null;

  refresh: () => Promise<void>;
}

/* =========================================================
   Assignment lifecycle
========================================================= */

export function getAssignmentLifecycle(
  assignment: ScheduleAssignment,
  referenceDate: DateKey
): ScheduleAssignmentLifecycle {
  if (!assignment.enabled) {
    return "disabled";
  }

  if (
    assignment.recurrence.startDate >
    referenceDate
  ) {
    return "upcoming";
  }

  if (
    assignment.recurrence.endDate &&
    assignment.recurrence.endDate <
      referenceDate
  ) {
    return "expired";
  }

  return "current";
}

/* =========================================================
   Assignment search
========================================================= */

function matchesAssignmentSearch(
  assignment: ScheduleAssignment,
  template: ScheduleTemplate | null,
  search: string
): boolean {
  const query = search.trim().toLowerCase();

  if (!query) {
    return true;
  }

  const searchableText = [
    assignment.label ?? "",
    template?.name ?? "",
    template?.description ?? "",
    assignment.recurrence.type,
    assignment.recurrence.startDate,
    assignment.recurrence.endDate ?? "",

    ...(assignment.recurrence.daysOfWeek ?? []),
  ]
    .join(" ")
    .toLowerCase();

  return searchableText.includes(query);
}

/* =========================================================
   Schedule assignments hook
========================================================= */

export function useScheduleAssignments(
  options: UseScheduleAssignmentsOptions = {}
): UseScheduleAssignmentsResult {
  const {
    enabled: locallyEnabled = true,
    filter = "all",
    templateId,
    recurrenceType = "all",
    referenceDate: requestedDate,
    search = "",
  } = options;

  const { user, preferences } = useAuth();

  const {
    state,
    enabled: featureEnabled,
    availability,
    loadTemplates,
    loadAssignments,
  } = useSchedule();

  const enabled =
    locallyEnabled &&
    featureEnabled &&
    Boolean(user?.uid);

  const timezone =
    preferences?.regional.timezone ?? "UTC";

  const referenceDate =
    requestedDate ??
    getDateKey(new Date(), timezone);

  const templatesResource =
    state.cache.templates;

  const assignmentsResource =
    state.cache.assignments;

  const templates = useMemo(
    () =>
      enabled
        ? templatesResource.data
        : [],
    [
      enabled,
      templatesResource.data,
    ]
  );

  const allAssignments = useMemo(
    () =>
      enabled
        ? assignmentsResource.data
        : [],
    [
      enabled,
      assignmentsResource.data,
    ]
  );

  /* =======================================================
     Load shared resources
  ======================================================= */

  useEffect(() => {
    if (!enabled) {
      return;
    }

    void Promise.allSettled([
      loadTemplates(),
      loadAssignments(),
    ]);
  }, [
    enabled,
    loadTemplates,
    loadAssignments,
  ]);

  /* =======================================================
     Template lookup map
  ======================================================= */

  const templateMap = useMemo(
    () =>
      new Map(
        templates.map((template) => [
          template.id,
          template,
        ])
      ),
    [templates]
  );

  /* =======================================================
     Available templates
  ======================================================= */

  const availableTemplateIds = useMemo(
    () =>
      new Set(
        templates
          .filter(
            (template) => !template.archived
          )
          .map(
            (template) => template.id
          )
      ),
    [templates]
  );

  /* =======================================================
     Applicable assignments
  ======================================================= */

  const applicableAssignments = useMemo(
    () =>
      getApplicableAssignments(
        allAssignments,
        referenceDate
      ).filter(
        (assignment) =>
          availableTemplateIds.has(
            assignment.templateId
          )
      ),
    [
      allAssignments,
      referenceDate,
      availableTemplateIds,
    ]
  );

  /* =======================================================
     Winning assignment
  ======================================================= */

  const winningAssignment = useMemo(
    () =>
      getWinningScheduleAssignment(
        allAssignments,
        templates,
        referenceDate
      ),
    [
      allAssignments,
      templates,
      referenceDate,
    ]
  );

  const winningTemplate =
    winningAssignment
      ? templateMap.get(
          winningAssignment.templateId
        ) ?? null
      : null;

  /* =======================================================
     Filter assignments
  ======================================================= */

  const assignments = useMemo(() => {
    const filtered = allAssignments.filter(
      (assignment) => {
        const lifecycle =
          getAssignmentLifecycle(
            assignment,
            referenceDate
          );

        if (
          filter === "enabled" &&
          !assignment.enabled
        ) {
          return false;
        }

        if (
          filter !== "all" &&
          filter !== "enabled" &&
          lifecycle !== filter
        ) {
          return false;
        }

        if (
          templateId &&
          assignment.templateId !== templateId
        ) {
          return false;
        }

        if (
          recurrenceType !== "all" &&
          assignment.recurrence.type !==
            recurrenceType
        ) {
          return false;
        }

        const template =
          templateMap.get(
            assignment.templateId
          ) ?? null;

        return matchesAssignmentSearch(
          assignment,
          template,
          search
        );
      }
    );

    return sortScheduleAssignments(filtered);
  }, [
    allAssignments,
    filter,
    templateId,
    recurrenceType,
    referenceDate,
    templateMap,
    search,
  ]);

  /* =======================================================
     Resource availability
  ======================================================= */

  const templatesLoaded =
    hasLoadedScheduleResource(
      templatesResource
    );

  const assignmentsLoaded =
    hasLoadedScheduleResource(
      assignmentsResource
    );

  /* =======================================================
     Assignment information
  ======================================================= */

  const informationMap = useMemo(() => {
    const map = new Map<
      EntityId,
      ScheduleAssignmentInformation
    >();

    for (const assignment of allAssignments) {
      const template =
        templateMap.get(
          assignment.templateId
        ) ?? null;

      map.set(assignment.id, {
        assignment,

        template,

        lifecycle:
          getAssignmentLifecycle(
            assignment,
            referenceDate
          ),

        appliesToReferenceDate:
          doesAssignmentApply(
            assignment,
            referenceDate
          ),

        isWinningAssignment:
          winningAssignment?.id ===
          assignment.id,

        hasUnavailableTemplate:
          templatesLoaded &&
          (
            template === null ||
            template.archived
          ),

        saving:
          isScheduleEntitySaving(
            state.mutations,
            assignment.id
          ),
      });
    }

    return map;
  }, [
    allAssignments,
    templateMap,
    referenceDate,
    winningAssignment,
    templatesLoaded,
    state.mutations,
  ]);

  const assignmentInformation = useMemo(
    () =>
      assignments.flatMap((assignment) => {
        const information =
          informationMap.get(
            assignment.id
          );

        return information
          ? [information]
          : [];
      }),
    [
      assignments,
      informationMap,
    ]
  );

  /* =======================================================
     Assignment summary
  ======================================================= */

  const summary = useMemo(() => {
    const result: ScheduleAssignmentSummary = {
      totalAssignments:
        allAssignments.length,

      enabledAssignments: 0,

      disabledAssignments: 0,

      currentAssignments: 0,

      upcomingAssignments: 0,

      expiredAssignments: 0,

      unavailableTemplateAssignments: 0,
    };

    for (const information of informationMap.values()) {
      if (information.assignment.enabled) {
        result.enabledAssignments += 1;
      } else {
        result.disabledAssignments += 1;
      }

      switch (information.lifecycle) {
        case "current":
          result.currentAssignments += 1;
          break;

        case "upcoming":
          result.upcomingAssignments += 1;
          break;

        case "expired":
          result.expiredAssignments += 1;
          break;
      }

      if (information.hasUnavailableTemplate) {
        result.unavailableTemplateAssignments += 1;
      }
    }

    return result;
  }, [
    allAssignments,
    informationMap,
  ]);

  /* =======================================================
     Assignment lookup
  ======================================================= */

  const getAssignment = useCallback(
    (
      assignmentId: EntityId
    ): ScheduleAssignment | null => {
      return (
        allAssignments.find(
          (assignment) =>
            assignment.id === assignmentId
        ) ?? null
      );
    },
    [allAssignments]
  );

  const getAssignmentInformation = useCallback(
    (
      assignmentId: EntityId
    ): ScheduleAssignmentInformation | null => {
      return (
        informationMap.get(assignmentId) ??
        null
      );
    },
    [informationMap]
  );

  /* =======================================================
     Assignments for a template
  ======================================================= */

  const getAssignmentsForTemplate = useCallback(
    (
      requestedTemplateId: EntityId
    ): ScheduleAssignment[] => {
      return sortScheduleAssignments(
        allAssignments.filter(
          (assignment) =>
            assignment.templateId ===
            requestedTemplateId
        )
      );
    },
    [allAssignments]
  );

  /* =======================================================
     Assignments for a date
  ======================================================= */

  const getAssignmentsForDate = useCallback(
    (
      dateKey: DateKey
    ): ScheduleAssignment[] => {
      return getApplicableAssignments(
        allAssignments,
        dateKey
      ).filter(
        (assignment) =>
          availableTemplateIds.has(
            assignment.templateId
          )
      );
    },
    [
      allAssignments,
      availableTemplateIds,
    ]
  );

  /* =======================================================
     Winning assignment for a date
  ======================================================= */

  const getWinningAssignmentForDate = useCallback(
    (
      dateKey: DateKey
    ): ScheduleAssignment | null => {
      return getWinningScheduleAssignment(
        allAssignments,
        templates,
        dateKey
      );
    },
    [
      allAssignments,
      templates,
    ]
  );

  /* =======================================================
     Loading and error states
  ======================================================= */

  const ready =
    enabled &&
    templatesLoaded &&
    assignmentsLoaded;

  const error =
    enabled
      ? assignmentsResource.error ??
        templatesResource.error
      : null;

  const loading =
    locallyEnabled &&
    (
      availability === "initializing" ||
      (enabled && !ready && !error)
    );

  const refreshing =
    enabled &&
    (
      isScheduleResourceRefreshing(
        templatesResource
      ) ||
      isScheduleResourceRefreshing(
        assignmentsResource
      )
    );

  /* =======================================================
     Refresh assignments
  ======================================================= */

  const refresh = useCallback(
    async (): Promise<void> => {
      if (!enabled) {
        return;
      }

      const results = await Promise.allSettled([
        loadTemplates({
          force: true,
        }),

        loadAssignments({
          force: true,
        }),
      ]);

      const failure = results.find(
        (result) =>
          result.status === "rejected"
      );

      if (failure?.status === "rejected") {
        throw failure.reason;
      }
    },
    [
      enabled,
        loadTemplates,
      loadAssignments,
    ]
  );

  /* =======================================================
     Result
  ======================================================= */

  return {
    enabled,

    availability,

    assignments,

    allAssignments,

    assignmentInformation,

    applicableAssignments,

    winningAssignment,

    winningTemplate,

    hasCompetingAssignments:
      ready &&
      applicableAssignments.length > 1,

    referenceDate,

    summary,

    loading,

    refreshing,

    ready,

    isEmpty:
      ready &&
      assignments.length === 0,

    error,

    getAssignment,

    getAssignmentInformation,

    getAssignmentsForTemplate,

    getAssignmentsForDate,

    getWinningAssignmentForDate,

    refresh,
  };
}