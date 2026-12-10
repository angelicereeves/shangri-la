import { scheduleRecordWithoutApproval } from "@/lib/validation/scheduleLibraryWrites";

import {
  doc,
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
  scheduleAssignmentsCollection,
  scheduleAssignmentDocument,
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
  scheduleAssignmentSchema,
  createScheduleAssignmentSchema,
  updateScheduleAssignmentSchema,
  scheduleTemplateSchema,
  scheduleDateKeySchema,
} from "@/lib/validation/schedule";

import {
  doesAssignmentApply,
  sortScheduleAssignments,
  addCalendarDays,
} from "@/features/schedule/utils/recurrence";

import {
  readScheduleRevisionInTransaction,
  incrementScheduleRevisionInTransaction,
} from "@/services/scheduleRevisionService";

import type {
  UserId,
  EntityId,
  DateKey,
} from "@/types/common";

import type {
  ScheduleAssignment,
  CreateScheduleAssignmentInput,
  UpdateScheduleAssignmentInput,
} from "@/types/schedule";

/* =========================================================
   Service configuration
========================================================= */

const MAX_ASSIGNMENT_RESULTS = 200;

/* =========================================================
   Deserialize an assignment
========================================================= */

function deserializeAssignment(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId
): ScheduleAssignment {
  if (!snapshot.exists()) {
    throw new Error(
      "The requested schedule assignment does not exist."
    );
  }

  const data = snapshot.data();

  const assignment =
    scheduleAssignmentSchema.parse({
      ...data,

      id: snapshot.id,

      createdAt: toISOString(
        data.createdAt
      ),

      updatedAt: toISOString(
        data.updatedAt
      ),
    });

  if (assignment.userId !== uid) {
    throw new Error(
      "The schedule assignment ownership is invalid."
    );
  }

  return assignment;
}

/* =========================================================
   Validate an assignable template
========================================================= */

function assertAssignableTemplate(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId
): void {
  if (!snapshot.exists()) {
    throw new Error(
      "The selected schedule template does not exist."
    );
  }

  const data = snapshot.data();

  const template =
    scheduleTemplateSchema.parse({
      ...scheduleRecordWithoutApproval(data),

      id: snapshot.id,

      createdAt: toISOString(
        data.createdAt
      ),

      updatedAt: toISOString(
        data.updatedAt
      ),
    });

  if (template.userId !== uid) {
    throw new Error(
      "The schedule template ownership is invalid."
    );
  }

  if (template.archived) {
    throw new Error(
      "An archived schedule template cannot be assigned."
    );
  }
}

/* =========================================================
   Retrieve an individual assignment
========================================================= */

export async function getScheduleAssignment(
  uid: UserId,
  assignmentId: EntityId
): Promise<ScheduleAssignment | null> {
  const reference =
    scheduleAssignmentDocument(
      uid,
      assignmentId
    );

  const snapshot =
    await getDoc(reference);

  if (!snapshot.exists()) {
    return null;
  }

  return deserializeAssignment(
    snapshot,
    uid
  );
}

/* =========================================================
   Retrieve schedule assignments
========================================================= */

export async function getScheduleAssignments(
  uid: UserId,
  includeDisabled = false
): Promise<ScheduleAssignment[]> {
  const reference =
    scheduleAssignmentsCollection(uid);

  const assignmentsQuery = includeDisabled
    ? query(
        reference,
        orderBy("updatedAt", "desc"),
        limit(MAX_ASSIGNMENT_RESULTS + 1)
      )
    : query(
        reference,
        where("enabled", "==", true),
        limit(MAX_ASSIGNMENT_RESULTS + 1)
      );

  const snapshot = await getDocs(
    assignmentsQuery
  );

  if (
    snapshot.size > MAX_ASSIGNMENT_RESULTS
  ) {
    throw new Error(
      "There are too many schedule assignments " +
        "to load in a single request."
    );
  }

  return sortScheduleAssignments(
    snapshot.docs.map((document) =>
      deserializeAssignment(
        document,
        uid
      )
    )
  );
}

/* =========================================================
   Retrieve assignments for a template
========================================================= */

export async function getTemplateAssignments(
  uid: UserId,
  templateId: EntityId
): Promise<ScheduleAssignment[]> {
  const assignmentsQuery = query(
    scheduleAssignmentsCollection(uid),

    where(
      "templateId",
      "==",
      templateId
    ),

    limit(MAX_ASSIGNMENT_RESULTS + 1)
  );

  const snapshot = await getDocs(
    assignmentsQuery
  );

  if (
    snapshot.size > MAX_ASSIGNMENT_RESULTS
  ) {
    throw new Error(
      "There are too many assignments for this template."
    );
  }

  return sortScheduleAssignments(
    snapshot.docs.map((document) =>
      deserializeAssignment(
        document,
        uid
      )
    )
  );
}

/* =========================================================
   Retrieve assignments for a date
========================================================= */

export async function getAssignmentsForDate(
  uid: UserId,
  dateKey: DateKey
): Promise<ScheduleAssignment[]> {
  const validatedDate =
    scheduleDateKeySchema.parse(dateKey);

  const assignments =
    await getScheduleAssignments(uid);

  return assignments.filter(
    (assignment) =>
      doesAssignmentApply(
        assignment,
        validatedDate
      )
  );
}

/* =========================================================
   Create an assignment
========================================================= */

export async function createScheduleAssignment(
  uid: UserId,
  input: CreateScheduleAssignmentInput
): Promise<ScheduleAssignment> {
  const validatedInput =
    createScheduleAssignmentSchema.parse(
      input
    );

  const reference = doc(
    scheduleAssignmentsCollection(uid)
  );

  const templateReference =
    scheduleTemplateDocument(
      uid,
      validatedInput.templateId
    );

  const now = new Date().toISOString();

  const assignment =
    scheduleAssignmentSchema.parse({
      ...validatedInput,

      id: reference.id,

      userId: uid,

      createdAt: now,

      updatedAt: now,
    });

  assertDocumentSize(assignment);

  await runTransaction(
    db,
    async (transaction) => {
      /* ---------------------------------------------------
         Read all required documents
      --------------------------------------------------- */

      const revisionState =
        await readScheduleRevisionInTransaction(
          transaction,
          uid
        );

      const templateSnapshot =
        await transaction.get(
          templateReference
        );

      /* ---------------------------------------------------
         Validate the selected template
      --------------------------------------------------- */

      assertAssignableTemplate(
        templateSnapshot,
        uid
      );

      /* ---------------------------------------------------
         Create the assignment
      --------------------------------------------------- */

      transaction.set(
        reference,
        prepareFirestoreData({
          ...assignment,

          createdAt: serverTimestamp(),

          updatedAt: serverTimestamp(),
        })
      );

      /* ---------------------------------------------------
         Increment the schedule revision
      --------------------------------------------------- */

      incrementScheduleRevisionInTransaction(
        transaction,
        revisionState
      );
    }
  );

  const savedAssignment =
    await getScheduleAssignment(
      uid,
      reference.id
    );

  if (!savedAssignment) {
    throw new Error(
      "The assignment was saved but could not be retrieved."
    );
  }

  return savedAssignment;
}

/* =========================================================
   Internal transactional mutation
========================================================= */

async function mutateScheduleAssignment(
  uid: UserId,
  assignmentId: EntityId,
  mutate: (
    assignment: ScheduleAssignment
  ) => UpdateScheduleAssignmentInput
): Promise<ScheduleAssignment> {
  const reference =
    scheduleAssignmentDocument(
      uid,
      assignmentId
    );

  await runTransaction(
    db,
    async (transaction) => {
      /* ---------------------------------------------------
         Read the revision and existing assignment
      --------------------------------------------------- */

      const revisionState =
        await readScheduleRevisionInTransaction(
          transaction,
          uid
        );

      const snapshot =
        await transaction.get(reference);

      const existingAssignment =
        deserializeAssignment(
          snapshot,
          uid
        );

      /* ---------------------------------------------------
         Calculate and validate changes
      --------------------------------------------------- */

      const changes =
        updateScheduleAssignmentSchema.parse(
          mutate(existingAssignment)
        );

      const updatedAssignment =
        scheduleAssignmentSchema.parse({
          ...existingAssignment,

          ...changes,

          id: existingAssignment.id,

          userId: existingAssignment.userId,

          createdAt:
            existingAssignment.createdAt,

          updatedAt:
            new Date().toISOString(),
        });

      const templateChanged =
        updatedAssignment.templateId !==
        existingAssignment.templateId;

      /* ---------------------------------------------------
         Validate the template when necessary
      --------------------------------------------------- */

      if (
        updatedAssignment.enabled ||
        templateChanged
      ) {
        const templateReference =
          scheduleTemplateDocument(
            uid,
            updatedAssignment.templateId
          );

        const templateSnapshot =
          await transaction.get(
            templateReference
          );

        assertAssignableTemplate(
          templateSnapshot,
          uid
        );
      }

      assertDocumentSize(
        updatedAssignment
      );

      /* ---------------------------------------------------
         Save the assignment
      --------------------------------------------------- */

      transaction.set(
        reference,
        prepareFirestoreData({
          ...updatedAssignment,

          createdAt:
            snapshot.data()!.createdAt,

          updatedAt: serverTimestamp(),
        })
      );

      /* ---------------------------------------------------
         Increment the schedule revision
      --------------------------------------------------- */

      incrementScheduleRevisionInTransaction(
        transaction,
        revisionState
      );
    }
  );

  const updatedAssignment =
    await getScheduleAssignment(
      uid,
      assignmentId
    );

  if (!updatedAssignment) {
    throw new Error(
      "The updated assignment could not be retrieved."
    );
  }

  return updatedAssignment;
}

/* =========================================================
   Update an assignment
========================================================= */

export async function updateScheduleAssignment(
  uid: UserId,
  assignmentId: EntityId,
  changes: UpdateScheduleAssignmentInput
): Promise<ScheduleAssignment> {
  return mutateScheduleAssignment(
    uid,
    assignmentId,
    () => changes
  );
}

/* =========================================================
   Disable an assignment
========================================================= */

export async function disableScheduleAssignment(
  uid: UserId,
  assignmentId: EntityId
): Promise<ScheduleAssignment> {
  return updateScheduleAssignment(
    uid,
    assignmentId,
    {
      enabled: false,
    }
  );
}

/* =========================================================
   Enable an assignment
========================================================= */

export async function enableScheduleAssignment(
  uid: UserId,
  assignmentId: EntityId
): Promise<ScheduleAssignment> {
  return updateScheduleAssignment(
    uid,
    assignmentId,
    {
      enabled: true,
    }
  );
}

/* =========================================================
   End an assignment
========================================================= */

export async function endScheduleAssignment(
  uid: UserId,
  assignmentId: EntityId,
  endDate: DateKey
): Promise<ScheduleAssignment> {
  const validatedDate =
    scheduleDateKeySchema.parse(endDate);

  return mutateScheduleAssignment(
    uid,
    assignmentId,
    (assignment) => {
      if (
        validatedDate <
        assignment.recurrence.startDate
      ) {
        throw new Error(
          "The assignment cannot end before it begins."
        );
      }

      return {
        recurrence: {
          ...assignment.recurrence,

          endDate: validatedDate,
        },
      };
    }
  );
}

/* =========================================================
   Split an assignment at an effective date
========================================================= */

export async function splitScheduleAssignment(
  uid: UserId,
  assignmentId: EntityId,
  effectiveDate: DateKey,
  replacementTemplateId: EntityId
): Promise<{
  previousAssignment: ScheduleAssignment;
  futureAssignment: ScheduleAssignment;
}> {
  const validatedDate =
    scheduleDateKeySchema.parse(
      effectiveDate
    );

  const existingReference =
    scheduleAssignmentDocument(
      uid,
      assignmentId
    );

  const futureReference = doc(
    scheduleAssignmentsCollection(uid)
  );

  const replacementReference =
    scheduleTemplateDocument(
      uid,
      replacementTemplateId
    );

  await runTransaction(
    db,
    async (transaction) => {
      /* ---------------------------------------------------
         Read all required documents
      --------------------------------------------------- */

      const revisionState =
        await readScheduleRevisionInTransaction(
          transaction,
          uid
        );

      const existingSnapshot =
        await transaction.get(
          existingReference
        );

      const replacementSnapshot =
        await transaction.get(
          replacementReference
        );

      const existingAssignment =
        deserializeAssignment(
          existingSnapshot,
          uid
        );

      /* ---------------------------------------------------
         Validate the replacement template
      --------------------------------------------------- */

      assertAssignableTemplate(
        replacementSnapshot,
        uid
      );

      /* ---------------------------------------------------
         Validate the assignment split
      --------------------------------------------------- */

      if (!existingAssignment.enabled) {
        throw new Error(
          "A disabled assignment cannot be split."
        );
      }

      if (
        validatedDate <=
        existingAssignment.recurrence.startDate
      ) {
        throw new Error(
          "The effective date must be after " +
            "the original assignment begins."
        );
      }

      if (
        existingAssignment.recurrence.endDate &&
        validatedDate >
          existingAssignment.recurrence.endDate
      ) {
        throw new Error(
          "The effective date is outside " +
            "the original assignment range."
        );
      }

      const now = new Date().toISOString();

      /* ---------------------------------------------------
         Construct the previous assignment
      --------------------------------------------------- */

      const previousAssignment =
        scheduleAssignmentSchema.parse({
          ...existingAssignment,

          recurrence: {
            ...existingAssignment.recurrence,

            endDate: addCalendarDays(
              validatedDate,
              -1
            ),
          },

          updatedAt: now,
        });

      /* ---------------------------------------------------
         Construct the future assignment
      --------------------------------------------------- */

      const futureAssignment =
        scheduleAssignmentSchema.parse({
          ...existingAssignment,

          id: futureReference.id,

          templateId: replacementTemplateId,

          recurrence: {
            ...existingAssignment.recurrence,

            startDate: validatedDate,
          },

          createdAt: now,

          updatedAt: now,
        });

      assertDocumentSize(
        previousAssignment
      );

      assertDocumentSize(
        futureAssignment
      );

      /* ---------------------------------------------------
         Save the previous assignment
      --------------------------------------------------- */

      transaction.set(
        existingReference,
        prepareFirestoreData({
          ...previousAssignment,

          createdAt:
            existingSnapshot.data()!.createdAt,

          updatedAt: serverTimestamp(),
        })
      );

      /* ---------------------------------------------------
         Create the future assignment
      --------------------------------------------------- */

      transaction.set(
        futureReference,
        prepareFirestoreData({
          ...futureAssignment,

          createdAt: serverTimestamp(),

          updatedAt: serverTimestamp(),
        })
      );

      /* ---------------------------------------------------
         Increment the schedule revision exactly once

         Both assignment changes belong to one
         structural transaction.
      --------------------------------------------------- */

      incrementScheduleRevisionInTransaction(
        transaction,
        revisionState
      );
    }
  );

  const [
    previousAssignment,
    futureAssignment,
  ] = await Promise.all([
    getScheduleAssignment(
      uid,
      assignmentId
    ),

    getScheduleAssignment(
      uid,
      futureReference.id
    ),
  ]);

  if (
    !previousAssignment ||
    !futureAssignment
  ) {
    throw new Error(
      "The assignment changes could not be retrieved."
    );
  }

  return {
    previousAssignment,

    futureAssignment,
  };
}