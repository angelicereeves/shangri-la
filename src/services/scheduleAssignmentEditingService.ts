import { scheduleRecordWithoutApproval } from "@/lib/validation/scheduleLibraryWrites";

import {
  doc,
  getDocFromServer,
  runTransaction,
  serverTimestamp,
  type DocumentData,
  type DocumentSnapshot,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  userPreferencesDocument,
} from "@/lib/firebase/references";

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
  getDateKey,
} from "@/lib/utils/datetime";

import {
  scheduleAssignmentSchema,
  scheduleTemplateSchema,
  scheduleEntityIdSchema,
  scheduleDateKeySchema,
  createScheduleAssignmentSchema,
} from "@/lib/validation/schedule";

import {
  regionalPreferencesSchema,
} from "@/lib/validation/preferences";

import {
  readScheduleRevisionInTransaction,
  incrementScheduleRevisionInTransaction,
} from "@/services/scheduleRevisionService";

import {
  assertAssignmentSnapshotMatches,
  buildAssignmentEditProposal,
} from "@/features/schedule/utils/assignmentEditProposal";

import type {
  UserId,
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  ScheduleAssignment,
} from "@/types/schedule";

import type {
  ScheduleAssignmentEditRequest,
  ScheduleAssignmentEditResult,
} from "@/types/scheduleAssignmentEditing";

/* =========================================================
   Internal transaction result

   Identifies the documents committed by the transaction.
========================================================= */

type AssignmentEditTransactionResult =
  | {
      mode: "direct";

      assignmentId: EntityId;
    }
  | {
      mode: "split";

      previousAssignmentId: EntityId;

      futureAssignmentId: EntityId;
    };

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
   Validate the replacement template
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
      "An archived template cannot be assigned."
    );
  }
}

/* =========================================================
   Determine the current regional date

   Use the stored timezone instead of trusting the
   reference date supplied by the editor.

   Invalid or missing preferences prevent the edit
   rather than silently selecting another timezone.
========================================================= */

function getAssignmentEditingReferenceDate(
  snapshot: DocumentSnapshot<DocumentData>
): DateKey {
  if (!snapshot.exists()) {
    throw new Error(
      "Your regional preferences could not be found. " +
        "Complete your account settings before editing " +
        "schedule assignments."
    );
  }

  const regional =
    regionalPreferencesSchema.parse(
      snapshot.data().regional
    );

  /* -------------------------------------------------------
     Explicitly validate the timezone.

     getDateKey normally supports a device timezone
     fallback. Assignment editing must not silently
     fall back to a different regional date.
  ------------------------------------------------------- */

  try {
    new Intl.DateTimeFormat(
      "en-US",
      {
        timeZone: regional.timezone,
      }
    );
  } catch {
    throw new Error(
      "Your configured timezone is invalid. " +
        "Update your regional preferences before continuing."
    );
  }

  return scheduleDateKeySchema.parse(
    getDateKey(
      new Date(),
      regional.timezone
    )
  );
}

/* =========================================================
   Retrieve a committed assignment

   Read directly from Firestore rather than relying
   on the local document cache.
========================================================= */

async function getCommittedAssignment(
  uid: UserId,
  assignmentId: EntityId
): Promise<ScheduleAssignment> {
  const reference =
    scheduleAssignmentDocument(
      uid,
      assignmentId
    );

  const snapshot =
    await getDocFromServer(reference);

  return deserializeAssignment(
    snapshot,
    uid
  );
}

/* =========================================================
   Save an assignment edit

   Upcoming assignments:
     Update the existing assignment directly.

   Current assignments:
     End the original assignment immediately before
     the effective date and create a replacement.

   Existing daily records are never modified.
========================================================= */

export async function saveScheduleAssignmentEdit(
  uid: UserId,
  request: ScheduleAssignmentEditRequest
): Promise<ScheduleAssignmentEditResult> {
  /* -------------------------------------------------------
     Validate the editing request
  ------------------------------------------------------- */

  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  const originalAssignment =
    scheduleAssignmentSchema.parse(
      structuredClone(
        request.originalAssignment
      )
    );

  const input =
    createScheduleAssignmentSchema.parse(
      structuredClone(request.input)
    );

  const effectiveDate =
    scheduleDateKeySchema.parse(
      request.effectiveDate
    );

  const editorReferenceDate =
    scheduleDateKeySchema.parse(
      request.referenceDate
    );

  if (
    originalAssignment.userId !==
    validatedUid
  ) {
    throw new Error(
      "The assignment ownership is invalid."
    );
  }

  /* -------------------------------------------------------
     Prepare document references

     Generate the replacement ID outside the transaction
     so retries use the same document reference.
  ------------------------------------------------------- */

  const existingReference =
    scheduleAssignmentDocument(
      validatedUid,
      originalAssignment.id
    );

  const futureReference = doc(
    scheduleAssignmentsCollection(
      validatedUid
    )
  );

  const templateReference =
    scheduleTemplateDocument(
      validatedUid,
      input.templateId
    );

  const preferencesReference =
    userPreferencesDocument(
      validatedUid
    );

  /* =======================================================
     Execute the editing transaction
  ======================================================= */

  const result =
    await runTransaction<AssignmentEditTransactionResult>(
      db,

      async (transaction) => {
        /* -------------------------------------------------
           Read all required documents
        ------------------------------------------------- */

        const revisionState =
          await readScheduleRevisionInTransaction(
            transaction,
            validatedUid
          );

        const preferencesSnapshot =
          await transaction.get(
            preferencesReference
          );

        const existingSnapshot =
          await transaction.get(
            existingReference
          );

        const templateSnapshot =
          await transaction.get(
            templateReference
          );

        /* -------------------------------------------------
           Verify the replacement document does not
           already exist.
        ------------------------------------------------- */

        const futureSnapshot =
          await transaction.get(
            futureReference
          );

        /* -------------------------------------------------
           Determine the current regional date
        ------------------------------------------------- */

        const referenceDate =
          getAssignmentEditingReferenceDate(
            preferencesSnapshot
          );

        /* -------------------------------------------------
           Reject editors opened on a different regional
           date.

           The editing policy may have changed since
           the user opened the editor.
        ------------------------------------------------- */

        if (
          referenceDate !==
          editorReferenceDate
        ) {
          throw new Error(
            "The current date has changed since this " +
              "assignment editor was opened. " +
              "Reopen the editor to review the updated " +
              "effective-date options."
          );
        }

        /* -------------------------------------------------
           Deserialize the latest assignment
        ------------------------------------------------- */

        const currentAssignment =
          deserializeAssignment(
            existingSnapshot,
            validatedUid
          );

        /* -------------------------------------------------
           Optimistic concurrency protection

           Never overwrite an assignment that has changed
           since the original editor snapshot was captured.
        ------------------------------------------------- */

        assertAssignmentSnapshotMatches(
          originalAssignment,
          currentAssignment
        );

        /* -------------------------------------------------
           Rebuild the proposal using current database
           state and the current regional date.
        ------------------------------------------------- */

        const proposal =
          buildAssignmentEditProposal({
            originalAssignment:
              currentAssignment,

            input,

            referenceDate,

            effectiveDate,
          });

        /* -------------------------------------------------
           Validate the replacement template
        ------------------------------------------------- */

        assertAssignableTemplate(
          templateSnapshot,
          validatedUid
        );

        const now =
          new Date().toISOString();

        /* =================================================
           Direct assignment editing

           Preserve the original assignment ID and
           creation timestamp.
        ================================================= */

        if (proposal.mode === "direct") {
          const updatedAssignment =
            scheduleAssignmentSchema.parse({
              ...currentAssignment,

              ...proposal.replacementInput,

              id: currentAssignment.id,

              userId: validatedUid,

              createdAt:
                currentAssignment.createdAt,

              updatedAt: now,
            });

          assertDocumentSize(
            updatedAssignment
          );

          transaction.set(
            existingReference,

            prepareFirestoreData({
              ...updatedAssignment,

              createdAt:
                existingSnapshot.data()!
                  .createdAt,

              updatedAt:
                serverTimestamp(),
            })
          );

          incrementScheduleRevisionInTransaction(
            transaction,
            revisionState
          );

          return {
            mode: "direct",

            assignmentId:
              currentAssignment.id,
          };
        }

        /* =================================================
           Effective-date assignment splitting
        ================================================= */

        if (futureSnapshot.exists()) {
          throw new Error(
            "The replacement assignment already exists. " +
              "Refresh your assignments before continuing."
          );
        }

        /* -------------------------------------------------
           Preserve the original assignment.

           Only its inclusive end date is changed.
        ------------------------------------------------- */

        const previousAssignment =
          scheduleAssignmentSchema.parse({
            ...currentAssignment,

            recurrence: {
              ...currentAssignment.recurrence,

              endDate:
                proposal.previousEndDate,
            },

            updatedAt: now,
          });

        /* -------------------------------------------------
           Construct the replacement assignment
        ------------------------------------------------- */

        const futureAssignment =
          scheduleAssignmentSchema.parse({
            ...proposal.replacementInput,

            id: futureReference.id,

            userId: validatedUid,

            createdAt: now,

            updatedAt: now,
          });

        /* -------------------------------------------------
           Validate document sizes
        ------------------------------------------------- */

        assertDocumentSize(
          previousAssignment
        );

        assertDocumentSize(
          futureAssignment
        );

        /* -------------------------------------------------
           Save the original assignment
        ------------------------------------------------- */

        transaction.set(
          existingReference,

          prepareFirestoreData({
            ...previousAssignment,

            createdAt:
              existingSnapshot.data()!
                .createdAt,

            updatedAt:
              serverTimestamp(),
          })
        );

        /* -------------------------------------------------
           Create the replacement assignment
        ------------------------------------------------- */

        transaction.set(
          futureReference,

          prepareFirestoreData({
            ...futureAssignment,

            createdAt:
              serverTimestamp(),

            updatedAt:
              serverTimestamp(),
          })
        );

        /* -------------------------------------------------
           Increment the structural revision exactly once.

           Both writes belong to the same transaction.
        ------------------------------------------------- */

        incrementScheduleRevisionInTransaction(
          transaction,
          revisionState
        );

        return {
          mode: "split",

          previousAssignmentId:
            previousAssignment.id,

          futureAssignmentId:
            futureAssignment.id,
        };
      }
    );

  /* =======================================================
     Retrieve committed documents

     Return the authoritative persisted assignments
     for synchronization with the shared schedule cache.
  ======================================================= */

  try {
    if (result.mode === "direct") {
      const assignment =
        await getCommittedAssignment(
          validatedUid,
          result.assignmentId
        );

      return {
        mode: "direct",

        assignment,
      };
    }

    const [
      previousAssignment,
      futureAssignment,
    ] = await Promise.all([
      getCommittedAssignment(
        validatedUid,
        result.previousAssignmentId
      ),

      getCommittedAssignment(
        validatedUid,
        result.futureAssignmentId
      ),
    ]);

    return {
      mode: "split",

      previousAssignment,

      futureAssignment,
    };
  } catch {
    throw new Error(
      "The assignment edit was committed, but the saved " +
        "documents could not be retrieved. Refresh your " +
        "assignments before attempting another edit."
    );
  }
}