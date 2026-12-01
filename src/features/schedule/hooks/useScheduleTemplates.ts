"use client";

import {
  useCallback,
  useEffect,
  useMemo,
} from "react";

import { useAuth } from "@/hooks/useAuth";
import { useSchedule } from "@/hooks/useSchedule";

import {
  getTotalPlannedMinutes,
} from "@/features/schedule/utils/activities";

import {
  hasLoadedScheduleResource,
  isScheduleResourceRefreshing,
  isScheduleEntitySaving,
} from "@/features/schedule/utils/scheduleState";

import type {
  EntityId,
} from "@/types/common";

import type {
  ScheduleTemplate,
  ScheduleTemplateType,
  ScheduleAssignment,
} from "@/types/schedule";

import type {
  ScheduleError,
  ScheduleAvailability,
} from "@/types/scheduleState";

/* =========================================================
   Template filters
========================================================= */

export type ScheduleTemplateArchiveFilter =
  | "active"
  | "archived"
  | "all";

export type ScheduleTemplateSort =
  | "recent"
  | "oldest"
  | "name-asc"
  | "name-desc"
  | "activity-count"
  | "duration";

/* =========================================================
   Hook options
========================================================= */

export interface UseScheduleTemplatesOptions {
  enabled?: boolean;

  archiveFilter?: ScheduleTemplateArchiveFilter;

  type?: ScheduleTemplateType | "all";

  search?: string;

  sort?: ScheduleTemplateSort;
}

/* =========================================================
   Template information
========================================================= */

export interface ScheduleTemplateInformation {
  template: ScheduleTemplate;

  activityCount: number;

  requiredActivityCount: number;

  optionalActivityCount: number;

  plannedMinutes: number;

  assignments: ScheduleAssignment[];

  enabledAssignmentCount: number;

  disabledAssignmentCount: number;

  isAssigned: boolean;

  saving: boolean;
}

/* =========================================================
   Template summary
========================================================= */

export interface ScheduleTemplateSummary {
  totalTemplates: number;

  activeTemplates: number;

  archivedTemplates: number;

  assignedTemplates: number;

  unassignedTemplates: number;
}

/* =========================================================
   Hook result
========================================================= */

export interface UseScheduleTemplatesResult {
  enabled: boolean;

  availability: ScheduleAvailability;

  templates: ScheduleTemplate[];

  allTemplates: ScheduleTemplate[];

  activeTemplates: ScheduleTemplate[];

  archivedTemplates: ScheduleTemplate[];

  templateInformation: ScheduleTemplateInformation[];

  selectedTemplate: ScheduleTemplate | null;

  selectedTemplateId: EntityId | null;

  summary: ScheduleTemplateSummary;

  loading: boolean;

  refreshing: boolean;

  ready: boolean;

  usageReady: boolean;

  isEmpty: boolean;

  error: ScheduleError | null;

  getTemplate: (
    templateId: EntityId
  ) => ScheduleTemplate | null;

  getTemplateInformation: (
    templateId: EntityId
  ) => ScheduleTemplateInformation | null;

  selectTemplate: (
    templateId: EntityId | null
  ) => void;

  refresh: () => Promise<void>;
}

/* =========================================================
   Template search
========================================================= */

function matchesTemplateSearch(
  template: ScheduleTemplate,
  search: string
): boolean {
  const query = search.trim().toLowerCase();

  if (!query) {
    return true;
  }

  const searchableText = [
    template.name,
    template.description ?? "",
    template.type,

    ...template.activities.map(
      (activity) => activity.title
    ),
  ]
    .join(" ")
    .toLowerCase();

  return searchableText.includes(query);
}

/* =========================================================
   Template sorting
========================================================= */

function sortTemplates(
  templates: ScheduleTemplate[],
  sort: ScheduleTemplateSort
): ScheduleTemplate[] {
  return [...templates].sort((first, second) => {
    let comparison = 0;

    switch (sort) {
      case "oldest":
        comparison =
          first.createdAt.localeCompare(
            second.createdAt
          );
        break;

      case "name-asc":
        comparison =
          first.name.localeCompare(
            second.name
          );
        break;

      case "name-desc":
        comparison =
          second.name.localeCompare(
            first.name
          );
        break;

      case "activity-count":
        comparison =
          second.activities.length -
          first.activities.length;
        break;

      case "duration":
        comparison =
          getTotalPlannedMinutes(
            second.activities
          ) -
          getTotalPlannedMinutes(
            first.activities
          );
        break;

      case "recent":
      default:
        comparison =
          second.updatedAt.localeCompare(
            first.updatedAt
          );
        break;
    }

    return (
      comparison ||
      first.name.localeCompare(second.name) ||
      first.id.localeCompare(second.id)
    );
  });
}

/* =========================================================
   Schedule templates hook
========================================================= */

export function useScheduleTemplates(
  options: UseScheduleTemplatesOptions = {}
): UseScheduleTemplatesResult {
  const {
    enabled: locallyEnabled = true,
    archiveFilter = "active",
    type = "all",
    search = "",
    sort = "recent",
  } = options;

  const { user } = useAuth();

  const {
    state,
    enabled: featureEnabled,
    availability,
    loadTemplates,
    loadAssignments,
    setSelectedTemplate,
  } = useSchedule();

  const enabled =
    locallyEnabled &&
    featureEnabled &&
    Boolean(user?.uid);

  const templatesResource =
    state.cache.templates;

  const assignmentsResource =
    state.cache.assignments;

  const allTemplates = useMemo(
    () =>
      enabled
        ? templatesResource.data
        : [],
    [
      enabled,
      templatesResource.data,
    ]
  );

  const assignments = useMemo(
    () =>
      enabled
        ? assignmentsResource.data
        : [],
    [
      enabled,
      assignmentsResource.data,
    ]
  );

  const selectedTemplateId =
    enabled
      ? state.selection.selectedTemplateId
      : null;

  /* =======================================================
     Load shared resources
  ======================================================= */

  useEffect(() => {
    if (!enabled || !user?.uid) {
      return;
    }

    void Promise.allSettled([
      loadTemplates(),
      loadAssignments(),
    ]);
  }, [
    enabled,
    user?.uid,
    loadTemplates,
    loadAssignments,
  ]);

  /* =======================================================
     Active and archived templates
  ======================================================= */

  const activeTemplates = useMemo(
    () =>
      allTemplates.filter(
        (template) => !template.archived
      ),
    [allTemplates]
  );

  const archivedTemplates = useMemo(
    () =>
      allTemplates.filter(
        (template) => template.archived
      ),
    [allTemplates]
  );

  /* =======================================================
     Filtered templates
  ======================================================= */

  const templates = useMemo(() => {
    const filtered = allTemplates.filter(
      (template) => {
        if (
          archiveFilter === "active" &&
          template.archived
        ) {
          return false;
        }

        if (
          archiveFilter === "archived" &&
          !template.archived
        ) {
          return false;
        }

        if (
          type !== "all" &&
          template.type !== type
        ) {
          return false;
        }

        return matchesTemplateSearch(
          template,
          search
        );
      }
    );

    return sortTemplates(
      filtered,
      sort
    );
  }, [
    allTemplates,
    archiveFilter,
    type,
    search,
    sort,
  ]);

  /* =======================================================
     Group assignments by template
  ======================================================= */

  const assignmentMap = useMemo(() => {
    const map = new Map<
      EntityId,
      ScheduleAssignment[]
    >();

    for (const assignment of assignments) {
      const existing =
        map.get(assignment.templateId) ?? [];

      existing.push(assignment);

      map.set(
        assignment.templateId,
        existing
      );
    }

    return map;
  }, [assignments]);

  /* =======================================================
     Build template information
  ======================================================= */

  const informationMap = useMemo(() => {
    const map = new Map<
      EntityId,
      ScheduleTemplateInformation
    >();

    for (const template of allTemplates) {
      const templateAssignments =
        assignmentMap.get(template.id) ?? [];

      const enabledAssignmentCount =
        templateAssignments.filter(
          (assignment) => assignment.enabled
        ).length;

      const requiredActivityCount =
        template.activities.filter(
          (activity) => !activity.optional
        ).length;

      map.set(template.id, {
        template,

        activityCount:
          template.activities.length,

        requiredActivityCount,

        optionalActivityCount:
          template.activities.length -
          requiredActivityCount,

        plannedMinutes:
          getTotalPlannedMinutes(
            template.activities
          ),

        assignments:
          templateAssignments,

        enabledAssignmentCount,

        disabledAssignmentCount:
          templateAssignments.length -
          enabledAssignmentCount,

        isAssigned:
          enabledAssignmentCount > 0,

        saving:
          isScheduleEntitySaving(
            state.mutations,
            template.id
          ),
      });
    }

    return map;
  }, [
    allTemplates,
    assignmentMap,
    state.mutations,
  ]);

  const templateInformation = useMemo(
    () =>
      templates.flatMap((template) => {
        const information =
          informationMap.get(template.id);

        return information
          ? [information]
          : [];
      }),
    [
      templates,
      informationMap,
    ]
  );

  /* =======================================================
     Template summary
  ======================================================= */

  const summary = useMemo(() => {
    const assignedTemplates =
      activeTemplates.filter(
        (template) =>
          informationMap.get(template.id)
            ?.isAssigned
      ).length;

    return {
      totalTemplates:
        allTemplates.length,

      activeTemplates:
        activeTemplates.length,

      archivedTemplates:
        archivedTemplates.length,

      assignedTemplates,

      unassignedTemplates:
        activeTemplates.length -
        assignedTemplates,
    };
  }, [
    allTemplates,
    activeTemplates,
    archivedTemplates,
    informationMap,
  ]);

  /* =======================================================
     Template lookup
  ======================================================= */

  const getTemplate = useCallback(
    (
      templateId: EntityId
    ): ScheduleTemplate | null => {
      return (
        allTemplates.find(
          (template) =>
            template.id === templateId
        ) ?? null
      );
    },
    [allTemplates]
  );

  const getTemplateInformation = useCallback(
    (
      templateId: EntityId
    ): ScheduleTemplateInformation | null => {
      return (
        informationMap.get(templateId) ??
        null
      );
    },
    [informationMap]
  );

  const selectedTemplate =
    selectedTemplateId
      ? getTemplate(selectedTemplateId)
      : null;

  /* =======================================================
     Template selection
  ======================================================= */

  const selectTemplate = useCallback(
    (templateId: EntityId | null) => {
      if (!enabled) {
        return;
      }

      if (
        templateId !== null &&
        !getTemplate(templateId)
      ) {
        throw new Error(
          "The selected schedule template could not be found."
        );
      }

      setSelectedTemplate(templateId);
    },
    [
      enabled,
      getTemplate,
      setSelectedTemplate,
    ]
  );

  /* =======================================================
     Loading and error states
  ======================================================= */

  const templatesLoaded =
    hasLoadedScheduleResource(
      templatesResource
    );

  const assignmentsLoaded =
    hasLoadedScheduleResource(
      assignmentsResource
    );

  const error =
    enabled
      ? templatesResource.error ??
        assignmentsResource.error
      : null;

  const loading =
    locallyEnabled &&
    (
      availability === "initializing" ||
      (enabled && !templatesLoaded && !templatesResource.error)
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
     Refresh templates and assignments
  ======================================================= */

  const refresh = useCallback(
    async (): Promise<void> => {
      if (!enabled || !user?.uid) {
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
      user?.uid,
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

    templates,

    allTemplates,

    activeTemplates,

    archivedTemplates,

    templateInformation,

    selectedTemplate,

    selectedTemplateId,

    summary,

    loading,

    refreshing,

    ready:
      enabled &&
      templatesLoaded,

    usageReady:
      enabled &&
      templatesLoaded &&
      assignmentsLoaded,

    isEmpty:
      enabled &&
      templatesLoaded &&
      templates.length === 0,

    error,

    getTemplate,

    getTemplateInformation,

    selectTemplate,

    refresh,
  };
}