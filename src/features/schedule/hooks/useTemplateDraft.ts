"use client";

import {
  useCallback,
  useMemo,
  useState,
} from "react";

import {
  createDefaultScheduleTemplate,
  SCHEDULE_LIMITS,
} from "@/config/schedule";

import {
  createScheduleTemplateSchema,
  scheduleActivitySchema,
} from "@/lib/validation/schedule";

import {
  createScheduleActivity,
  duplicateScheduleActivity,
  normalizeActivityOrder,
  getTotalPlannedMinutes,
} from "@/features/schedule/utils/activities";

import type {
  EntityId,
} from "@/types/common";

import type {
  ScheduleActivity,
  ScheduleTemplate,
  ScheduleTemplateType,
  ScheduleColorId,
  ScheduleIconId,
  CreateScheduleActivityInput,
  CreateScheduleTemplateInput,
} from "@/types/schedule";

/* =========================================================
   Draft types
========================================================= */

export interface TemplateDraft {
  name: string;

  description: string;

  type: ScheduleTemplateType;

  color: ScheduleColorId;

  icon: ScheduleIconId;

  activities: ScheduleActivity[];
}

export interface TemplateDraftErrors {
  name?: string;

  description?: string;

  type?: string;

  color?: string;

  icon?: string;

  activities?: string;

  general?: string;
}

export type TemplateDraftValidation =
  | {
      valid: true;
      input: CreateScheduleTemplateInput;
    }
  | {
      valid: false;
      errors: TemplateDraftErrors;
    };

/* =========================================================
   Initialize a draft
========================================================= */

function createInitialDraft(
  template?: ScheduleTemplate
): TemplateDraft {
  const source =
    template ??
    createDefaultScheduleTemplate();

  return {
    name: source.name,

    description: source.description ?? "",

    type: source.type,

    color: source.color,

    icon: source.icon,

    activities: normalizeActivityOrder(
      structuredClone(source.activities)
    ),
  };
}

/* =========================================================
   Draft fingerprint

   Used for unsaved-change detection.
========================================================= */

function getDraftFingerprint(
  draft: TemplateDraft
): string {
  return JSON.stringify(draft);
}

/* =========================================================
   Draft hook
========================================================= */

export function useTemplateDraft(
  template?: ScheduleTemplate
) {
  const [initialDraft] = useState(() =>
    createInitialDraft(template)
  );

  const [draft, setDraft] =
    useState<TemplateDraft>(() =>
      structuredClone(initialDraft)
    );

  const [errors, setErrors] =
    useState<TemplateDraftErrors>({});

  /* -------------------------------------------------------
     Unsaved changes
  ------------------------------------------------------- */

  const isDirty = useMemo(
    () =>
      getDraftFingerprint(draft) !==
      getDraftFingerprint(initialDraft),

    [draft, initialDraft]
  );

  /* -------------------------------------------------------
     Activity statistics
  ------------------------------------------------------- */

  const statistics = useMemo(() => {
    const activityCount =
      draft.activities.length;

    const requiredActivityCount =
      draft.activities.filter(
        (activity) => !activity.optional
      ).length;

    const optionalActivityCount =
      activityCount - requiredActivityCount;

    const plannedMinutes =
      getTotalPlannedMinutes(draft.activities);

    return {
      activityCount,

      requiredActivityCount,

      optionalActivityCount,

      plannedMinutes,
    };
  }, [draft.activities]);

  const canAddActivity =
    draft.activities.length <
    SCHEDULE_LIMITS.activitiesPerTemplate;

  /* -------------------------------------------------------
     Clear a field error
  ------------------------------------------------------- */

  const clearError = useCallback(
    (field: keyof TemplateDraftErrors) => {
      setErrors((current) => {
        if (!current[field]) {
          return current;
        }

        const next = { ...current };

        delete next[field];

        return next;
      });
    },

    []
  );

  /* -------------------------------------------------------
     Template details
  ------------------------------------------------------- */

  const setName = useCallback(
    (name: string) => {
      setDraft((current) => ({
        ...current,
        name,
      }));

      clearError("name");
    },

    [clearError]
  );

  const setDescription = useCallback(
    (description: string) => {
      setDraft((current) => ({
        ...current,
        description,
      }));

      clearError("description");
    },

    [clearError]
  );

  const setType = useCallback(
    (type: ScheduleTemplateType) => {
      setDraft((current) => ({
        ...current,
        type,
      }));

      clearError("type");
    },

    [clearError]
  );

  const setColor = useCallback(
    (color: ScheduleColorId) => {
      setDraft((current) => ({
        ...current,
        color,
      }));

      clearError("color");
    },

    [clearError]
  );

  const setIcon = useCallback(
    (icon: ScheduleIconId) => {
      setDraft((current) => ({
        ...current,
        icon,
      }));

      clearError("icon");
    },

    [clearError]
  );

  /* -------------------------------------------------------
     Add an activity
  ------------------------------------------------------- */

  const addActivity = useCallback(
    (input: CreateScheduleActivityInput) => {
      if (
        draft.activities.length >=
        SCHEDULE_LIMITS.activitiesPerTemplate
      ) {
        throw new Error(
          `A template can contain up to ${SCHEDULE_LIMITS.activitiesPerTemplate} activities.`
        );
      }

      const activity =
        createScheduleActivity({
          ...input,

          sortOrder: draft.activities.length,
        });

      setDraft((current) => ({
        ...current,

        activities: normalizeActivityOrder([
          ...current.activities,
          activity,
        ]),
      }));

      clearError("activities");

      return activity;
    },

    [draft.activities.length, clearError]
  );

  /* -------------------------------------------------------
     Update an activity

     Preserve identity and creation timestamp.
     Replace editable fields rather than merging them.
  ------------------------------------------------------- */

  const updateActivity = useCallback(
    (
      activityId: EntityId,

      input: CreateScheduleActivityInput
    ) => {
      const existing =
        draft.activities.find(
          (activity) =>
            activity.id === activityId
        );

      if (!existing) {
        throw new Error(
          "The requested activity could not be found."
        );
      }

      const updated =
        scheduleActivitySchema.parse({
          ...input,

          id: existing.id,

          createdAt: existing.createdAt,

          updatedAt:
            new Date().toISOString(),

          sortOrder: existing.sortOrder,
        });

      setDraft((current) => ({
        ...current,

        activities: current.activities.map(
          (activity) =>
            activity.id === activityId
              ? updated
              : activity
        ),
      }));

      clearError("activities");

      return updated;
    },

    [draft.activities, clearError]
  );

  /* -------------------------------------------------------
     Remove an activity
  ------------------------------------------------------- */

  const removeActivity = useCallback(
    (activityId: EntityId) => {
      setDraft((current) => ({
        ...current,

        activities: normalizeActivityOrder(
          current.activities.filter(
            (activity) =>
              activity.id !== activityId
          )
        ),
      }));

      clearError("activities");
    },

    [clearError]
  );

  /* -------------------------------------------------------
     Duplicate an activity
  ------------------------------------------------------- */

  const duplicateActivity = useCallback(
    (activityId: EntityId) => {
      if (
        draft.activities.length >=
        SCHEDULE_LIMITS.activitiesPerTemplate
      ) {
        throw new Error(
          `A template can contain up to ${SCHEDULE_LIMITS.activitiesPerTemplate} activities.`
        );
      }

      const index =
        draft.activities.findIndex(
          (activity) =>
            activity.id === activityId
        );

      if (index === -1) {
        throw new Error(
          "The requested activity could not be found."
        );
      }

      const duplicate =
        duplicateScheduleActivity(
          draft.activities[index],

          index + 1
        );

      setDraft((current) => {
        const activities = [
          ...current.activities,
        ];

        const currentIndex =
          activities.findIndex(
            (activity) =>
              activity.id === activityId
          );

        if (currentIndex === -1) {
          return current;
        }

        activities.splice(
          currentIndex + 1,
          0,
          duplicate
        );

        return {
          ...current,

          activities:
            normalizeActivityOrder(
              activities
            ),
        };
      });

      clearError("activities");

      return duplicate;
    },

    [draft.activities, clearError]
  );

  /* -------------------------------------------------------
     Move an activity
  ------------------------------------------------------- */

  const moveActivity = useCallback(
    (
      activityId: EntityId,

      direction: "up" | "down"
    ) => {
      setDraft((current) => {
        const activities = [
          ...current.activities,
        ];

        const index =
          activities.findIndex(
            (activity) =>
              activity.id === activityId
          );

        if (index === -1) {
          return current;
        }

        const targetIndex =
          direction === "up"
            ? index - 1
            : index + 1;

        if (
          targetIndex < 0 ||
          targetIndex >= activities.length
        ) {
          return current;
        }

        [
          activities[index],
          activities[targetIndex],
        ] = [
          activities[targetIndex],
          activities[index],
        ];

        return {
          ...current,

          activities:
            normalizeActivityOrder(
              activities
            ),
        };
      });
    },

    []
  );

  /* -------------------------------------------------------
     Reset draft
  ------------------------------------------------------- */

  const reset = useCallback(() => {
    setDraft(
      structuredClone(initialDraft)
    );

    setErrors({});
  }, [initialDraft]);

  /* -------------------------------------------------------
     Validate complete draft
  ------------------------------------------------------- */

  const validate =
    useCallback((): TemplateDraftValidation => {
      const input: CreateScheduleTemplateInput = {
        name: draft.name.trim(),

        description:
          draft.description.trim(),

        type: draft.type,

        color: draft.color,

        icon: draft.icon,

        activities:
          normalizeActivityOrder(
            draft.activities
          ),

        archived: template?.archived ?? false,

        ...(template?.sourceTemplateId
          ? {
              sourceTemplateId:
                template.sourceTemplateId,
            }
          : {}),
      };

      const result =
        createScheduleTemplateSchema.safeParse(
          input
        );

      if (result.success) {
        setErrors({});

        return {
          valid: true,

          input: result.data,
        };
      }

      const validationErrors:
        TemplateDraftErrors = {};

      for (const issue of result.error.issues) {
        const field = issue.path[0];

        switch (field) {
          case "name":
          case "description":
          case "type":
          case "color":
          case "icon":
          case "activities":
            validationErrors[field] ??=
              issue.message;

            break;

          default:
            validationErrors.general ??=
              issue.message;
        }
      }

      setErrors(validationErrors);

      return {
        valid: false,

        errors: validationErrors,
      };
    }, [draft, template]);

  /* -------------------------------------------------------
     Public interface
  ------------------------------------------------------- */

  return {
    draft,

    errors,

    isDirty,

    statistics,

    canAddActivity,

    maximumActivities:
      SCHEDULE_LIMITS.activitiesPerTemplate,

    setName,

    setDescription,

    setType,

    setColor,

    setIcon,

    addActivity,

    updateActivity,

    removeActivity,

    duplicateActivity,

    moveActivity,

    clearError,

    validate,

    reset,
  };
}

export type UseTemplateDraftResult =
  ReturnType<typeof useTemplateDraft>;