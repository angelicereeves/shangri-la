import {
  getDocFromServer,
} from "firebase/firestore";

import {
  habitConsistencyDocument,
} from "@/lib/firebase/habitConsistencyReferences";

import {
  habitEntityIdSchema,
} from "@/lib/validation/habits";

import {
  resolveHabitConsistencyMetadata,
} from "@/lib/utils/habitConsistency";

import {
  throwIfRequestCancelled,
  type RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

import type {
  HabitConsistencyMetadata,
} from "@/types/habitConsistency";

import type {
  UserId,
} from "@/types/common";

/* =========================================================
   Retrieve Authoritative Habit Consistency Metadata

   Always retrieves the current persisted document from
   Firestore rather than relying on a cached snapshot.

   A missing document represents a legacy account with
   an initial deletion generation of zero.

   Existing malformed metadata must never be silently
   replaced with initial metadata.

   This service is strictly read-only.
========================================================= */

export async function getHabitConsistencyMetadata(
  uid: UserId,
  options: RequestCancellationOptions = {},
): Promise<HabitConsistencyMetadata> {
  const { signal } = options;

  throwIfRequestCancelled(signal);

  const validatedUid =
    habitEntityIdSchema.parse(uid);

  const reference =
    habitConsistencyDocument(validatedUid);

  throwIfRequestCancelled(signal);

  const snapshot =
    await getDocFromServer(reference);

  throwIfRequestCancelled(signal);

  const metadata =
    resolveHabitConsistencyMetadata(
      snapshot.exists(),
      snapshot.data(),
    );

  throwIfRequestCancelled(signal);

  return metadata;
}

/* =========================================================
   Retrieve Authoritative Habit Deletion Generation

   Provides a narrow interface for consumers that only
   require the persistent deletion generation.
========================================================= */

export async function getHabitDeletionGeneration(
  uid: UserId,
  options: RequestCancellationOptions = {},
): Promise<number> {
  const metadata =
    await getHabitConsistencyMetadata(
      uid,
      options,
    );

  throwIfRequestCancelled(options.signal);

  return metadata.deletionGeneration;
}