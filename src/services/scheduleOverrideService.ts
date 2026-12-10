import { scheduleRecordWithoutApproval } from "@/lib/validation/scheduleLibraryWrites";

import { approveScheduleLibraryWrite } from "@/services/scheduleLibraryApproval";

import {
  getDoc,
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
  scheduleOverridesCollection,
  scheduleOverrideDocument,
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
  createScheduleOverrideSchema,
  updateScheduleOverrideSchema,
  scheduleOverrideSchema,
  scheduleDateKeySchema,
  scheduleEntityIdSchema,
  scheduleActivityOverrideSchema,
} from "@/lib/validation/schedule";

import {
  createScheduleActivity,
  updateScheduleActivity,
  normalizeActivityOrder,
} from "@/features/schedule/utils/activities";

import {
  readScheduleRevisionInTransaction,
  incrementScheduleRevisionInTransaction,
} from "@/services/scheduleRevisionService";

import type {
  UserId,
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  ScheduleOverride,
  ScheduleActivity,
  ScheduleActivityOverride,
  CreateScheduleOverrideInput,
  UpdateScheduleOverrideInput,
  CreateScheduleActivityInput,
  UpdateScheduleActivityInput,
} from "@/types/schedule";

/* =========================================================
   Service configuration
========================================================= */

const MAX_OVERRIDE_RESULTS = 100;

/* =========================================================
   Deserialize an override
========================================================= */

function deserializeOverride(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId
): ScheduleOverride {
  if (!snapshot.exists()) {
    throw new Error(
      "The requested schedule override does not exist."
    );
  }

  const data = snapshot.data();

  const override =
    scheduleOverrideSchema.parse({
      ...scheduleRecordWithoutApproval(data),

      id: snapshot.id,

      createdAt: toISOString(
        data.createdAt
      ),

      updatedAt: toISOString(
        data.updatedAt
      ),
    });

  if (override.userId !== uid) {
    throw new Error(
      "The schedule override ownership is invalid."
    );
  }

  return override;
}

/* =========================================================
   Retrieve a date override
========================================================= */

export async function getScheduleOverride(
  uid: UserId,
  dateKey: DateKey
): Promise<ScheduleOverride | null> {
  const reference =
    scheduleOverrideDocument(
      uid,
      dateKey
    );

  const snapshot = await getDoc(reference);

  if (!snapshot.exists()) {
    return null;
  }

  return deserializeOverride(
    snapshot,
    uid
  );
}

/* =========================================================
   Retrieve overrides within a date range
========================================================= */

export async function getScheduleOverrides(
  uid: UserId,
  startDate: DateKey,
  endDate: DateKey
): Promise<ScheduleOverride[]> {
  const validatedStart =
    scheduleDateKeySchema.parse(startDate);

  const validatedEnd =
    scheduleDateKeySchema.parse(endDate);

  if (validatedEnd < validatedStart) {
    throw new Error(
      "The end date cannot be before the start date."
    );
  }

  const overridesQuery = query(
    scheduleOverridesCollection(uid),

    where(
      "dateKey",
      ">=",
      validatedStart
    ),

    where(
      "dateKey",
      "<=",
      validatedEnd
    ),

    orderBy("dateKey", "asc"),

    limit(MAX_OVERRIDE_RESULTS + 1)
  );

  const snapshot = await getDocs(
    overridesQuery
  );

  if (
    snapshot.size > MAX_OVERRIDE_RESULTS
  ) {
    throw new Error(
      "The selected date range contains too many overrides. " +
        "Please select a smaller date range."
    );
  }

  return snapshot.docs.map((document) =>
    deserializeOverride(
      document,
      uid
    )
  );
}

/* =========================================================
   Internal transactional override mutation
========================================================= */

async function mutateScheduleOverride(
  uid: UserId,
  dateKey: DateKey,
  mutate: (
    existing: ScheduleOverride | null
  ) => CreateScheduleOverrideInput
): Promise<ScheduleOverride> {
  const validatedDate =
    scheduleDateKeySchema.parse(dateKey);

  const reference =
    scheduleOverrideDocument(
      uid,
      validatedDate
    );

  await runTransaction(
    db,
    async (transaction) => {
      /* ---------------------------------------------------
         Read the schedule revision and existing override
      --------------------------------------------------- */

      const revisionState =
        await readScheduleRevisionInTransaction(
          transaction,
          uid
        );

      const snapshot =
        await transaction.get(reference);

      const existing = snapshot.exists()
        ? deserializeOverride(
            snapshot,
            uid
          )
        : null;

      /* ---------------------------------------------------
         Calculate and validate the proposed override
      --------------------------------------------------- */

      const input =
        createScheduleOverrideSchema.parse(
          mutate(existing)
        );

      if (
        input.dateKey !== validatedDate
      ) {
        throw new Error(
          "The override date cannot be changed."
        );
      }

      /* ---------------------------------------------------
         Validate the replacement template when required

         All transaction reads must occur before writes.
      --------------------------------------------------- */

      if (
        input.mode === "replace-template" &&
        input.replacementTemplateId
      ) {
        const templateReference =
          scheduleTemplateDocument(
            uid,
            input.replacementTemplateId
          );

        const templateSnapshot =
          await transaction.get(
            templateReference
          );

        if (!templateSnapshot.exists()) {
          throw new Error(
            "The replacement template does not exist."
          );
        }

        const templateData =
          templateSnapshot.data();

        if (
          templateData.userId !== uid ||
          templateData.archived === true
        ) {
          throw new Error(
            "The replacement template is unavailable."
          );
        }
      }

      /* ---------------------------------------------------
         Construct the override
      --------------------------------------------------- */

      const now = new Date().toISOString();

      const override =
        scheduleOverrideSchema.parse({
          ...input,

          id: validatedDate,

          userId: uid,

          createdAt:
            existing?.createdAt ?? now,

          updatedAt: now,
        });

      assertDocumentSize(override);

      /* ---------------------------------------------------
         Save the override
      --------------------------------------------------- */

      const approval = await approveScheduleLibraryWrite(uid, "scheduleOverrides", reference.id, override, snapshot.data());

      transaction.set(
        reference,
        prepareFirestoreData({
          ...override,
          ...approval,

          createdAt: snapshot.exists()
            ? snapshot.data()!.createdAt
            : serverTimestamp(),

          updatedAt: serverTimestamp(),
        })
      );

      /* ---------------------------------------------------
         Increment the structural schedule revision
      --------------------------------------------------- */

      incrementScheduleRevisionInTransaction(
        transaction,
        revisionState
      );
    }
  );

  const savedOverride =
    await getScheduleOverride(
      uid,
      validatedDate
    );

  if (!savedOverride) {
    throw new Error(
      "The schedule override could not be retrieved."
    );
  }

  return savedOverride;
}

/* =========================================================
   Create or replace an override
========================================================= */

export async function saveScheduleOverride(
  uid: UserId,
  input: CreateScheduleOverrideInput
): Promise<ScheduleOverride> {
  const validatedInput =
    createScheduleOverrideSchema.parse(
      input
    );

  return mutateScheduleOverride(
    uid,
    validatedInput.dateKey,
    () => validatedInput
  );
}

/* =========================================================
   Convert stored override to input
========================================================= */

function getOverrideInput(
  override: ScheduleOverride
): CreateScheduleOverrideInput {
  return {
    dateKey: override.dateKey,

    mode: override.mode,

    replacementTemplateId:
      override.replacementTemplateId,

    activityOverrides:
      override.activityOverrides,

    addedActivities:
      override.addedActivities,

    customActivities:
      override.customActivities,

    reason: override.reason,
  };
}

/* =========================================================
   Update an existing override
========================================================= */

export async function updateScheduleOverride(
  uid: UserId,
  dateKey: DateKey,
  changes: UpdateScheduleOverrideInput
): Promise<ScheduleOverride> {
  const validatedChanges =
    updateScheduleOverrideSchema.parse(
      changes
    );

  return mutateScheduleOverride(
    uid,
    dateKey,
    (existing) => {
      if (!existing) {
        throw new Error(
          "The schedule override does not exist."
        );
      }

      return {
        ...getOverrideInput(existing),

        ...validatedChanges,

        dateKey: existing.dateKey,
      };
    }
  );
}

/* =========================================================
   Delete an override
========================================================= */

export async function deleteScheduleOverride(
  uid: UserId,
  dateKey: DateKey
): Promise<void> {
  const reference =
    scheduleOverrideDocument(
      uid,
      dateKey
    );

  await runTransaction(
    db,
    async (transaction) => {
      /* ---------------------------------------------------
         Determine whether a structural change is needed
      --------------------------------------------------- */

      const snapshot =
        await transaction.get(reference);

      if (!snapshot.exists()) {
        // Deleting a nonexistent override is a no-op.
        // Do not increment the schedule revision.

        return;
      }

      deserializeOverride(
        snapshot,
        uid
      );

      /* ---------------------------------------------------
         Read the schedule revision before writing
      --------------------------------------------------- */

      const revisionState =
        await readScheduleRevisionInTransaction(
          transaction,
          uid
        );

      /* ---------------------------------------------------
         Delete the override
      --------------------------------------------------- */

      transaction.delete(reference);

      /* ---------------------------------------------------
         Increment the schedule revision
      --------------------------------------------------- */

      incrementScheduleRevisionInTransaction(
        transaction,
        revisionState
      );
    }
  );
}

/* =========================================================
   Replace a day's template
========================================================= */

export async function replaceDayTemplate(
  uid: UserId,
  dateKey: DateKey,
  templateId: EntityId,
  reason?: string
): Promise<ScheduleOverride> {
  return saveScheduleOverride(uid, {
    dateKey,

    mode: "replace-template",

    replacementTemplateId: templateId,

    activityOverrides: [],

    addedActivities: [],

    reason,
  });
}

/* =========================================================
   Create a custom day
========================================================= */

export async function createCustomDay(
  uid: UserId,
  dateKey: DateKey,
  activities: ScheduleActivity[],
  reason?: string
): Promise<ScheduleOverride> {
  return saveScheduleOverride(uid, {
    dateKey,

    mode: "custom",

    activityOverrides: [],

    addedActivities: [],

    customActivities:
      normalizeActivityOrder(
        activities
      ),

    reason,
  });
}

/* =========================================================
   Clear a day's schedule
========================================================= */

export async function clearDaySchedule(
  uid: UserId,
  dateKey: DateKey,
  reason?: string
): Promise<ScheduleOverride> {
  return saveScheduleOverride(uid, {
    dateKey,

    mode: "clear",

    activityOverrides: [],

    addedActivities: [],

    reason,
  });
}

/* =========================================================
   Restore the recurring schedule
========================================================= */

export async function restoreDaySchedule(
  uid: UserId,
  dateKey: DateKey
): Promise<void> {
  return deleteScheduleOverride(
    uid,
    dateKey
  );
}

/* =========================================================
   Obtain a modifiable override
========================================================= */

function getModifyOverride(
  existing: ScheduleOverride | null,
  dateKey: DateKey
): CreateScheduleOverrideInput {
  if (!existing) {
    return {
      dateKey,

      mode: "modify",

      activityOverrides: [],

      addedActivities: [],
    };
  }

  if (existing.mode !== "modify") {
    throw new Error(
      "This date uses a different override mode. " +
        "Edit its custom schedule or restore " +
        "the recurring routine first."
    );
  }

  return getOverrideInput(existing);
}

/* =========================================================
   Add an activity to one day
========================================================= */

export async function addDayActivity(
  uid: UserId,
  dateKey: DateKey,
  input: CreateScheduleActivityInput
): Promise<ScheduleOverride> {
  const activity =
    createScheduleActivity(input);

  return mutateScheduleOverride(
    uid,
    dateKey,
    (existing) => {
      // A custom day already contains
      // its own independent activities.

      if (existing?.mode === "custom") {
        return {
          ...getOverrideInput(existing),

          customActivities:
            normalizeActivityOrder([
              ...(existing.customActivities ?? []),

              activity,
            ]),
        };
      }

      // Adding to a cleared day creates
      // an independent custom schedule.

      if (existing?.mode === "clear") {
        return {
          dateKey,

          mode: "custom",

          activityOverrides: [],

          addedActivities: [],

          customActivities: [activity],

          reason: existing.reason,
        };
      }

      const override =
        getModifyOverride(
          existing,
          dateKey
        );

      return {
        ...override,

        addedActivities: [
          ...override.addedActivities,

          activity,
        ],
      };
    }
  );
}

/* =========================================================
   Update an activity for one date
========================================================= */

export async function updateDayActivity(
  uid: UserId,
  dateKey: DateKey,
  activityId: EntityId,
  changes: UpdateScheduleActivityInput
): Promise<ScheduleOverride> {
  const validatedId =
    scheduleEntityIdSchema.parse(
      activityId
    );

  return mutateScheduleOverride(
    uid,
    dateKey,
    (existing) => {
      if (existing?.mode === "custom") {
        const activities =
          existing.customActivities ?? [];

        const activityExists =
          activities.some(
            (activity) =>
              activity.id === validatedId
          );

        if (!activityExists) {
          throw new Error(
            "The requested activity could not be found."
          );
        }

        return {
          ...getOverrideInput(existing),

          customActivities:
            activities.map((activity) =>
              activity.id === validatedId
                ? updateScheduleActivity(
                    activity,
                    changes
                  )
                : activity
            ),
        };
      }

      const override =
        getModifyOverride(
          existing,
          dateKey
        );

      const addedActivityExists =
        override.addedActivities.some(
          (activity) =>
            activity.id === validatedId
        );

      if (addedActivityExists) {
        return {
          ...override,

          addedActivities:
            override.addedActivities.map(
              (activity) =>
                activity.id === validatedId
                  ? updateScheduleActivity(
                      activity,
                      changes
                    )
                  : activity
            ),
        };
      }

      const existingActivityOverride =
        override.activityOverrides.find(
          (item) =>
            item.activityId === validatedId
        );

      if (
        existingActivityOverride?.action ===
        "remove"
      ) {
        throw new Error(
          "Restore this activity before editing it."
        );
      }

      const activityOverride =
        scheduleActivityOverrideSchema.parse({
          activityId: validatedId,

          action: "update",

          changes: {
            ...existingActivityOverride?.changes,

            ...changes,
          },
        });

      return {
        ...override,

        activityOverrides: [
          ...override.activityOverrides.filter(
            (item) =>
              item.activityId !== validatedId
          ),

          activityOverride,
        ],
      };
    }
  );
}

/* =========================================================
   Remove an activity from one date
========================================================= */

export async function removeDayActivity(
  uid: UserId,
  dateKey: DateKey,
  activityId: EntityId
): Promise<ScheduleOverride> {
  const validatedId =
    scheduleEntityIdSchema.parse(
      activityId
    );

  return mutateScheduleOverride(
    uid,
    dateKey,
    (existing) => {
      if (existing?.mode === "custom") {
        const activities =
          existing.customActivities ?? [];

        if (
          !activities.some(
            (activity) =>
              activity.id === validatedId
          )
        ) {
          throw new Error(
            "The requested activity could not be found."
          );
        }

        return {
          ...getOverrideInput(existing),

          customActivities:
            normalizeActivityOrder(
              activities.filter(
                (activity) =>
                  activity.id !== validatedId
              )
            ),
        };
      }

      const override =
        getModifyOverride(
          existing,
          dateKey
        );

      const addedActivityExists =
        override.addedActivities.some(
          (activity) =>
            activity.id === validatedId
        );

      if (addedActivityExists) {
        return {
          ...override,

          addedActivities:
            override.addedActivities.filter(
              (activity) =>
                activity.id !== validatedId
            ),
        };
      }

      const removal:
        ScheduleActivityOverride = {
          activityId: validatedId,

          action: "remove",
        };

      return {
        ...override,

        activityOverrides: [
          ...override.activityOverrides.filter(
            (item) =>
              item.activityId !== validatedId
          ),

          removal,
        ],
      };
    }
  );
}

/* =========================================================
   Restore an overridden template activity
========================================================= */

export async function restoreDayActivity(
  uid: UserId,
  dateKey: DateKey,
  activityId: EntityId
): Promise<ScheduleOverride> {
  const validatedId =
    scheduleEntityIdSchema.parse(
      activityId
    );

  return mutateScheduleOverride(
    uid,
    dateKey,
    (existing) => {
      if (
        !existing ||
        existing.mode !== "modify"
      ) {
        throw new Error(
          "There is no activity override to restore."
        );
      }

      return {
        ...getOverrideInput(existing),

        activityOverrides:
          existing.activityOverrides.filter(
            (item) =>
              item.activityId !== validatedId
          ),
      };
    }
  );
}