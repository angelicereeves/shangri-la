import { scheduleRecordWithoutApproval } from "@/lib/validation/scheduleLibraryWrites";

import { approveScheduleLibraryWrite } from "@/services/scheduleLibraryApproval";

import {
  doc,
  getDocFromServer,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  runTransaction,
  serverTimestamp,
  type DocumentData,
  type DocumentSnapshot,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  scheduleTemplatesCollection,
  scheduleTemplateDocument,
} from "@/lib/firebase/scheduleReferences";

import {
  prepareFirestoreData,
  assertDocumentSize,
} from "@/lib/firebase/serialization";

import {
  toISOString,
} from "@/lib/firebase/timestamps";

import {
  createScheduleTemplateSchema,
  updateScheduleTemplateSchema,
  scheduleTemplateSchema,
} from "@/lib/validation/schedule";

import {
  createScheduleActivity,
  updateScheduleActivity,
  duplicateScheduleActivity,
  normalizeActivityOrder,
} from "@/features/schedule/utils/activities";

import {
  readScheduleRevisionInTransaction,
  incrementScheduleRevisionInTransaction,
} from "@/services/scheduleRevisionService";

import {
  getScheduleTemplateDependencies,
  assertTemplateCanBeArchived,
  assertScheduleSafeguardRevision,
} from "@/services/scheduleSafeguardService";

import type {
  ScheduleTemplateDependencies,
} from "@/services/scheduleSafeguardService";

import type {
  UserId,
  EntityId,
} from "@/types/common";

import type {
  ScheduleTemplate,
  ScheduleActivity,
  CreateScheduleTemplateInput,
  UpdateScheduleTemplateInput,
  CreateScheduleActivityInput,
  UpdateScheduleActivityInput,
} from "@/types/schedule";

import {
  areScheduleEditValuesEqual,
} from "@/features/schedule/utils/scheduleEditFingerprint";

const MAX_TEMPLATE_RESULTS = 100;

/* =========================================================
   Deserialize a template
========================================================= */

function deserializeTemplate(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId
): ScheduleTemplate {
  if (!snapshot.exists()) {
    throw new Error(
      "The requested schedule template does not exist."
    );
  }

  const data = snapshot.data();

  const template =
    scheduleTemplateSchema.parse({
      ...scheduleRecordWithoutApproval(data),

      id: snapshot.id,

      createdAt:
        toISOString(data.createdAt),

      updatedAt:
        toISOString(data.updatedAt),
    });

  if (template.userId !== uid) {
    throw new Error(
      "The schedule template ownership is invalid."
    );
  }

  return template;
}

/* =========================================================
   Retrieve an individual template
========================================================= */

export async function getScheduleTemplate(
  uid: UserId,
  templateId: EntityId
): Promise<ScheduleTemplate | null> {
  const snapshot =
    await getDocFromServer(
      scheduleTemplateDocument(
        uid,
        templateId
      )
    );

  if (!snapshot.exists()) {
    return null;
  }

  return deserializeTemplate(
    snapshot,
    uid
  );
}

/* =========================================================
   Retrieve templates
========================================================= */

export async function getScheduleTemplates(
  uid: UserId,
  includeArchived = false
): Promise<ScheduleTemplate[]> {
  const reference =
    scheduleTemplatesCollection(uid);

  const templatesQuery =
    includeArchived
      ? query(
          reference,

          orderBy("updatedAt", "desc"),

          limit(MAX_TEMPLATE_RESULTS + 1)
        )
      : query(
          reference,

          where("archived", "==", false),

          limit(MAX_TEMPLATE_RESULTS + 1)
        );

  const snapshot =
    await getDocs(templatesQuery);

  if (
    snapshot.size > MAX_TEMPLATE_RESULTS
  ) {
    throw new Error(
      "There are too many schedule templates to load in a single request."
    );
  }

  return snapshot.docs
    .map(
      (document) =>
        deserializeTemplate(
          document,
          uid
        )
    )
    .sort(
      (first, second) =>
        second.updatedAt.localeCompare(
          first.updatedAt
        )
    );
}

/* =========================================================
   Create a template
========================================================= */

export async function createScheduleTemplate(
  uid: UserId,
  input: CreateScheduleTemplateInput
): Promise<ScheduleTemplate> {
  const validatedInput =
    createScheduleTemplateSchema.parse(
      input
    );

  const reference = doc(
    scheduleTemplatesCollection(uid)
  );

  const now =
    new Date().toISOString();

  const template =
    scheduleTemplateSchema.parse({
      ...validatedInput,

      id: reference.id,

      userId: uid,

      version: 1,

      createdAt: now,

      updatedAt: now,
    });

  assertDocumentSize(template);

  await runTransaction(
    db,

    async (transaction) => {
      const revisionState =
        await readScheduleRevisionInTransaction(
          transaction,
          uid
        );

      const existing =
        await transaction.get(reference);

      if (existing.exists()) {
        throw new Error(
          "The generated template identifier is already in use."
        );
      }

      const approval = await approveScheduleLibraryWrite(uid, "scheduleTemplates", reference.id, template);

      transaction.set(
        reference,

        prepareFirestoreData({
          ...template,
          ...approval,

          createdAt: serverTimestamp(),

          updatedAt: serverTimestamp(),
        })
      );

      incrementScheduleRevisionInTransaction(
        transaction,

        revisionState
      );
    }
  );

  const savedTemplate =
    await getScheduleTemplate(
      uid,
      reference.id
    );

  if (!savedTemplate) {
    throw new Error(
      "The template was saved but could not be retrieved."
    );
  }

  return savedTemplate;
}

/* =========================================================
   Internal transactional template mutation
========================================================= */

async function mutateScheduleTemplate(
  uid: UserId,
  templateId: EntityId,
  mutate: (
    template: ScheduleTemplate
  ) => UpdateScheduleTemplateInput,
  archiveDependencies?: ScheduleTemplateDependencies,
  editDependencies?: ScheduleTemplateDependencies
): Promise<ScheduleTemplate> {
  const reference =
    scheduleTemplateDocument(
      uid,
      templateId
    );

  await runTransaction(
    db,

    async (transaction) => {
      const revisionState =
        await readScheduleRevisionInTransaction(
          transaction,

          uid
        );

      const snapshot =
        await transaction.get(reference);

      const existingTemplate =
        deserializeTemplate(
          snapshot,
          uid
        );

      if (editDependencies) {
        assertScheduleSafeguardRevision(
          editDependencies.revision,
          revisionState.current
        );
      }

      const changes =
        updateScheduleTemplateSchema.parse(
          mutate(existingTemplate)
        );

      /* ---------------------------------------------------
         Protect every template archiving path
      --------------------------------------------------- */

      if (
        !existingTemplate.archived &&
        changes.archived === true
      ) {
        if (
          !archiveDependencies ||
          archiveDependencies.templateId !==
            templateId
        ) {
          throw new Error(
            "Template dependencies must be verified before archiving."
          );
        }

        assertScheduleSafeguardRevision(
          archiveDependencies.revision,

          revisionState.current
        );

        assertTemplateCanBeArchived(
          archiveDependencies
        );
      }

      const updatedTemplate =
        scheduleTemplateSchema.parse({
          ...existingTemplate,

          ...changes,

          id: existingTemplate.id,

          userId:
            existingTemplate.userId,

          createdAt:
            existingTemplate.createdAt,

          updatedAt:
            new Date().toISOString(),

          version:
            existingTemplate.version + 1,
        });

      assertDocumentSize(
        updatedTemplate
      );

      const approval = await approveScheduleLibraryWrite(uid, "scheduleTemplates", reference.id, updatedTemplate, snapshot.data());

      transaction.set(
        reference,

        prepareFirestoreData({
          ...updatedTemplate,
          ...approval,

          createdAt:
            snapshot.data()!.createdAt,

          updatedAt:
            serverTimestamp(),
        })
      );

      incrementScheduleRevisionInTransaction(
        transaction,

        revisionState
      );
    }
  );

  const updatedTemplate =
    await getScheduleTemplate(
      uid,
      templateId
    );

  if (!updatedTemplate) {
    throw new Error(
      "The updated template could not be retrieved."
    );
  }

  return updatedTemplate;
}

/* =========================================================
   Update a template
========================================================= */

export async function updateScheduleTemplate(
  uid: UserId,
  templateId: EntityId,
  changes: UpdateScheduleTemplateInput
): Promise<ScheduleTemplate> {
  const validatedChanges =
    updateScheduleTemplateSchema.parse(
      changes
    );

  const dependencies =
    validatedChanges.archived === true
      ? await getScheduleTemplateDependencies(
          uid,

          templateId
        )
      : undefined;

  return mutateScheduleTemplate(
    uid,

    templateId,

    () => validatedChanges,

    dependencies
  );
}

/* =========================================================
   Save a complete template draft with version protection
========================================================= */

export async function saveScheduleTemplateDraft(
  uid: UserId,
  templateId: EntityId,
  input: CreateScheduleTemplateInput,
  expectedVersion: number
): Promise<ScheduleTemplate> {
  const draft = createScheduleTemplateSchema.parse(
    structuredClone(input)
  );

  const dependencies = await getScheduleTemplateDependencies(
    uid,
    templateId
  );

  return mutateScheduleTemplate(uid, templateId, (existing) => {
    if (existing.version !== expectedVersion) {
      throw new Error(
        "This template has changed since you opened it. Your draft is still available. Cancel and reopen the template before trying again."
      );
    }

    if (existing.archived) {
      throw new Error("Restore this template before editing it.");
    }

    const activities = normalizeActivityOrder(draft.activities);
    const structuralChange =
      existing.type !== draft.type ||
      !areScheduleEditValuesEqual(existing.activities, activities);

    if (structuralChange && dependencies.hasDependencies) {
      throw new Error(
        "This template is used by an enabled assignment or date-specific override. Duplicate it to change its activities or type, or use the recurring schedule editing workflow."
      );
    }

    return {
      name: draft.name,
      description: draft.description ?? "",
      type: draft.type,
      color: draft.color,
      icon: draft.icon,
      activities,
    };
  }, undefined, dependencies);
}

/* =========================================================
   Duplicate a template
========================================================= */

export async function duplicateScheduleTemplate(
  uid: UserId,
  templateId: EntityId,
  name?: string
): Promise<ScheduleTemplate> {
  const original =
    await getScheduleTemplate(
      uid,
      templateId
    );

  if (!original) {
    throw new Error(
      "The template could not be found."
    );
  }

  const activities =
    original.activities.map(
      (activity, index) =>
        duplicateScheduleActivity(
          activity,

          index
        )
    );

  return createScheduleTemplate(
    uid,

    {
      name:
        name ??
        `${original.name.slice(0, 93)} (Copy)`,

      description:
        original.description,

      type: original.type,

      color: original.color,

      icon: original.icon,

      activities,

      archived: false,

      sourceTemplateId: original.id,
    }
  );
}

/* =========================================================
   Archive a template
========================================================= */

export async function archiveScheduleTemplate(
  uid: UserId,
  templateId: EntityId
): Promise<ScheduleTemplate> {
  return updateScheduleTemplate(
    uid,

    templateId,

    { archived: true }
  );
}

/* =========================================================
   Restore a template
========================================================= */

export async function restoreScheduleTemplate(
  uid: UserId,
  templateId: EntityId
): Promise<ScheduleTemplate> {
  return updateScheduleTemplate(
    uid,

    templateId,

    { archived: false }
  );
}

/* =========================================================
   Replace template activities
========================================================= */

export async function replaceTemplateActivities(
  uid: UserId,
  templateId: EntityId,
  activities: ScheduleActivity[],
  expectedVersion: number
): Promise<ScheduleTemplate> {
  return mutateScheduleTemplate(
    uid,

    templateId,

    (template) => {
      if (
        template.version !== expectedVersion
      ) {
        throw new Error(
          "This template has changed since you opened it. Please refresh before saving."
        );
      }

      return {
        activities:
          normalizeActivityOrder(
            activities
          ),
      };
    }
  );
}

/* =========================================================
   Add an activity
========================================================= */

export async function addTemplateActivity(
  uid: UserId,
  templateId: EntityId,
  input: CreateScheduleActivityInput
): Promise<ScheduleTemplate> {
  const newActivity =
    createScheduleActivity(input);

  return mutateScheduleTemplate(
    uid,

    templateId,

    (template) => ({
      activities:
        normalizeActivityOrder([
          ...template.activities,

          newActivity,
        ]),
    })
  );
}

/* =========================================================
   Update an activity
========================================================= */

export async function updateTemplateActivity(
  uid: UserId,
  templateId: EntityId,
  activityId: EntityId,
  changes: UpdateScheduleActivityInput
): Promise<ScheduleTemplate> {
  return mutateScheduleTemplate(
    uid,

    templateId,

    (template) => {
      if (
        !template.activities.some(
          (activity) =>
            activity.id === activityId
        )
      ) {
        throw new Error(
          "The requested activity could not be found."
        );
      }

      return {
        activities:
          template.activities.map(
            (activity) =>
              activity.id === activityId
                ? updateScheduleActivity(
                    activity,

                    changes
                  )
                : activity
          ),
      };
    }
  );
}

/* =========================================================
   Remove an activity
========================================================= */

export async function removeTemplateActivity(
  uid: UserId,
  templateId: EntityId,
  activityId: EntityId
): Promise<ScheduleTemplate> {
  return mutateScheduleTemplate(
    uid,

    templateId,

    (template) => {
      if (
        !template.activities.some(
          (activity) =>
            activity.id === activityId
        )
      ) {
        throw new Error(
          "The requested activity could not be found."
        );
      }

      return {
        activities:
          normalizeActivityOrder(
            template.activities.filter(
              (activity) =>
                activity.id !== activityId
            )
          ),
      };
    }
  );
}

/* =========================================================
   Duplicate an activity
========================================================= */

export async function duplicateTemplateActivity(
  uid: UserId,
  templateId: EntityId,
  activityId: EntityId
): Promise<ScheduleTemplate> {
  return mutateScheduleTemplate(
    uid,

    templateId,

    (template) => {
      const index =
        template.activities.findIndex(
          (activity) =>
            activity.id === activityId
        );

      if (index === -1) {
        throw new Error(
          "The requested activity could not be found."
        );
      }

      const activities = [
        ...template.activities,
      ];

      const duplicate =
        duplicateScheduleActivity(
          activities[index],

          index + 1
        );

      activities.splice(
        index + 1,

        0,

        duplicate
      );

      return {
        activities:
          normalizeActivityOrder(
            activities
          ),
      };
    }
  );
}

/* =========================================================
   Reorder activities
========================================================= */

export async function reorderTemplateActivities(
  uid: UserId,
  templateId: EntityId,
  activityIds: EntityId[]
): Promise<ScheduleTemplate> {
  return mutateScheduleTemplate(
    uid,

    templateId,

    (template) => {
      if (
        activityIds.length !==
        template.activities.length
      ) {
        throw new Error(
          "The activity order is incomplete."
        );
      }

      if (
        new Set(activityIds).size !==
        activityIds.length
      ) {
        throw new Error(
          "The activity order contains duplicates."
        );
      }

      const activityMap = new Map(
        template.activities.map(
          (activity) => [
            activity.id,

            activity,
          ]
        )
      );

      const reordered =
        activityIds.map(
          (activityId) => {
            const activity =
              activityMap.get(activityId);

            if (!activity) {
              throw new Error(
                "The activity order contains an invalid identifier."
              );
            }

            return activity;
          }
        );

      return {
        activities:
          normalizeActivityOrder(
            reordered
          ),
      };
    }
  );
}