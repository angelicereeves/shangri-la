import {
  getDocFromServer,
  getDocsFromServer,
  query,
  orderBy,
  limit,
  startAfter,
  runTransaction,
  serverTimestamp,
  type DocumentData,
  type DocumentSnapshot,
  type QueryDocumentSnapshot,
  type QueryConstraint,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  journalEntriesCollection,
  journalEntryDocument,
  newJournalEntryDocument,
} from "@/lib/firebase/journalReferences";

import {
  prepareFirestoreData,
  assertDocumentSize,
} from "@/lib/firebase/serialization";

import {
  toISOString,
} from "@/lib/firebase/timestamps";

import {
  createJournalEntrySchema,
  updateJournalEntrySchema,
  journalEntrySchema,
  journalPageSizeSchema,
  journalExpectedVersionSchema,
} from "@/lib/validation/journal";

import {
  JOURNAL_LIMITS,
} from "@/config/journal";

import type {
  EntityId,
  UserId,
} from "@/types/common";

import type {
  JournalEntry,
  CreateJournalEntryInput,
  UpdateJournalEntryInput,
} from "@/types/journal";

/* =========================================================
   Journal pagination
========================================================= */

export type JournalPageCursor =
  QueryDocumentSnapshot<DocumentData>;

export interface JournalEntriesPage {
  entries: JournalEntry[];

  cursor: JournalPageCursor | null;

  hasMore: boolean;
}

/* =========================================================
   Journal conflict error
========================================================= */

export class JournalConflictError extends Error {
  constructor() {
    super(
      "This journal entry has changed since you opened it. " +
        "Your current writing has not been overwritten."
    );

    this.name = "JournalConflictError";
  }
}

/* =========================================================
   Deserialize journal entry
========================================================= */

function deserializeJournalEntry(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId
): JournalEntry {
  if (!snapshot.exists()) {
    throw new Error(
      "The requested journal entry does not exist."
    );
  }

  const data = snapshot.data();

  const entry = journalEntrySchema.parse({
    ...data,

    createdAt: toISOString(data.createdAt),

    updatedAt: toISOString(data.updatedAt),
  });

  if (
    entry.userId !== uid ||
    entry.id !== snapshot.id
  ) {
    throw new Error(
      "The journal entry ownership or identity is invalid."
    );
  }

  return entry;
}

/* =========================================================
   Retrieve individual journal entry
========================================================= */

export async function getJournalEntry(
  uid: UserId,
  entryId: EntityId
): Promise<JournalEntry | null> {
  const snapshot = await getDocFromServer(
    journalEntryDocument(uid, entryId)
  );

  if (!snapshot.exists()) {
    return null;
  }

  return deserializeJournalEntry(
    snapshot,
    uid
  );
}

/* =========================================================
   Retrieve paginated journal entries
========================================================= */

export async function getJournalEntries(
  uid: UserId,

  pageSize: number = JOURNAL_LIMITS.PAGE_SIZE,

  cursor: JournalPageCursor | null = null
): Promise<JournalEntriesPage> {
  const validatedPageSize =
    journalPageSizeSchema.parse(pageSize);

  const reference =
    journalEntriesCollection(uid);

  const constraints: QueryConstraint[] = [
    orderBy("dateKey", "desc"),
    orderBy("createdAt", "desc"),
  ];

  if (cursor) {
    if (
      cursor.ref.parent.path !== reference.path
    ) {
      throw new Error(
        "The journal pagination cursor is invalid."
      );
    }

    constraints.push(
      startAfter(cursor)
    );
  }

  constraints.push(
    limit(validatedPageSize + 1)
  );

  const entriesQuery = query(
    reference,
    ...constraints
  );

  const snapshot =
    await getDocsFromServer(entriesQuery);

  const hasMore =
    snapshot.docs.length > validatedPageSize;

  const documents = snapshot.docs.slice(
    0,
    validatedPageSize
  );

  return {
    entries: documents.map(
      (document) =>
        deserializeJournalEntry(
          document,
          uid
        )
    ),

    cursor:
      documents.length > 0
        ? documents[documents.length - 1]
        : null,

    hasMore,
  };
}

/* =========================================================
   Create journal entry
========================================================= */

export async function createJournalEntry(
  uid: UserId,
  input: CreateJournalEntryInput,
  entryId?: EntityId
): Promise<JournalEntry> {
  const validatedInput =
    createJournalEntrySchema.parse(input);

  const reference = entryId
    ? journalEntryDocument(uid, entryId)
    : newJournalEntryDocument(uid);

  const now = new Date().toISOString();

  const entry = journalEntrySchema.parse({
    ...validatedInput,

    id: reference.id,

    userId: uid,

    version: 1,

    createdAt: now,

    updatedAt: now,
  });

  assertDocumentSize(entry);

  await runTransaction(
    db,

    async (transaction) => {
      const existing =
        await transaction.get(reference);

      if (existing.exists()) {
        throw new JournalConflictError();
      }

      transaction.set(
        reference,

        prepareFirestoreData({
          ...entry,

          createdAt: serverTimestamp(),

          updatedAt: serverTimestamp(),
        })
      );
    }
  );

  const savedEntry =
    await getJournalEntry(
      uid,
      reference.id
    );

  if (!savedEntry || savedEntry.version !== 1) {
    throw new JournalConflictError();
  }

  return savedEntry;
}

/* =========================================================
   Internal transactional journal mutation
========================================================= */

async function mutateJournalEntry(
  uid: UserId,

  entryId: EntityId,

  expectedVersion: number,

  mutate: (
    entry: JournalEntry
  ) => UpdateJournalEntryInput
): Promise<JournalEntry> {
  const validatedVersion =
    journalExpectedVersionSchema.parse(
      expectedVersion
    );

  const reference =
    journalEntryDocument(
      uid,
      entryId
    );

  await runTransaction(
    db,

    async (transaction) => {
      const snapshot =
        await transaction.get(reference);

      const existing =
        deserializeJournalEntry(
          snapshot,
          uid
        );

      if (
        existing.version !== validatedVersion
      ) {
        throw new JournalConflictError();
      }

      const changes =
        updateJournalEntrySchema.parse(
          mutate(existing)
        );

      const updatedEntry =
        journalEntrySchema.parse({
          ...existing,

          ...changes,

          id: existing.id,

          userId: existing.userId,

          createdAt: existing.createdAt,

          updatedAt:
            new Date().toISOString(),

          version: existing.version + 1,
        });

      assertDocumentSize(
        updatedEntry
      );

      transaction.set(
        reference,

        prepareFirestoreData({
          ...updatedEntry,

          createdAt:
            snapshot.data()!.createdAt,

          updatedAt:
            serverTimestamp(),
        })
      );
    }
  );

  const savedEntry =
    await getJournalEntry(
      uid,
      entryId
    );

  if (
    !savedEntry ||
    savedEntry.version !== validatedVersion + 1
  ) {
    throw new JournalConflictError();
  }

  return savedEntry;
}

/* =========================================================
   Update journal entry
========================================================= */

export async function updateJournalEntry(
  uid: UserId,

  entryId: EntityId,

  changes: UpdateJournalEntryInput,

  expectedVersion: number
): Promise<JournalEntry> {
  const validatedChanges =
    updateJournalEntrySchema.parse(changes);

  return mutateJournalEntry(
    uid,

    entryId,

    expectedVersion,

    () => validatedChanges
  );
}

/* =========================================================
   Save complete editor draft
========================================================= */

export async function saveJournalEntryDraft(
  uid: UserId,

  entryId: EntityId,

  input: CreateJournalEntryInput,

  expectedVersion: number
): Promise<JournalEntry> {
  const draft =
    createJournalEntrySchema.parse(
      structuredClone(input)
    );

  return mutateJournalEntry(
    uid,

    entryId,

    expectedVersion,

    () => draft
  );
}

/* =========================================================
   Complete journal entry
========================================================= */

export async function publishJournalEntry(
  uid: UserId,

  entryId: EntityId,

  expectedVersion: number
): Promise<JournalEntry> {
  return mutateJournalEntry(
    uid,

    entryId,

    expectedVersion,

    () => ({
      status: "published",
    })
  );
}

/* =========================================================
   Return entry to draft
========================================================= */

export async function unpublishJournalEntry(
  uid: UserId,

  entryId: EntityId,

  expectedVersion: number
): Promise<JournalEntry> {
  return mutateJournalEntry(
    uid,

    entryId,

    expectedVersion,

    () => ({
      status: "draft",
    })
  );
}

/* =========================================================
   Toggle favorite
========================================================= */

export async function toggleJournalFavorite(
  uid: UserId,

  entryId: EntityId,

  expectedVersion: number
): Promise<JournalEntry> {
  return mutateJournalEntry(
    uid,

    entryId,

    expectedVersion,

    (entry) => ({
      favorite: !entry.favorite,
    })
  );
}

/* =========================================================
   Permanently delete journal entry
========================================================= */

export async function deleteJournalEntry(
  uid: UserId,

  entryId: EntityId,

  expectedVersion: number
): Promise<void> {
  const validatedVersion =
    journalExpectedVersionSchema.parse(
      expectedVersion
    );

  const reference =
    journalEntryDocument(
      uid,
      entryId
    );

  await runTransaction(
    db,

    async (transaction) => {
      const snapshot =
        await transaction.get(reference);

      if (!snapshot.exists()) {
        return;
      }

      const existing =
        deserializeJournalEntry(
          snapshot,
          uid
        );

      if (
        existing.version !== validatedVersion
      ) {
        throw new JournalConflictError();
      }

      transaction.delete(reference);
    }
  );
}