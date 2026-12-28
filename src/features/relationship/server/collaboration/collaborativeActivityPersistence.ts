import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  CollaborativeActivityRecord,
} from "@/types/relationship/collaborativeActivity";

import {
  collaborativeActivityAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  parseStoredCollaborativeActivity,
} from "./collaborativeActivityPolicy";

export function persistCollaborativeActivity(
  transaction: Transaction,
  input: CollaborativeActivityRecord,
): void {
  const activity =
    parseStoredCollaborativeActivity(
      input,
      input.ownerUserId,
      input.id,
    );

  transaction.create(
    collaborativeActivityAdminRef(
      activity.ownerUserId,
      activity.id,
    ),
    activity,
  );
}
