import "server-only";

import {
  FieldPath,
} from "firebase-admin/firestore";

import type {
  DocumentReference,
  QueryDocumentSnapshot,
} from "firebase-admin/firestore";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  DATA_EXPORT_CATEGORIES,
  DATA_EXPORT_LIMITS,
  DATA_EXPORT_SCHEMA_VERSION,
} from "@/config/dataExport";

import {
  dataExportRequestSchema,
} from "@/lib/validation/dataExport";

import {
  resolveExportCategories,
} from "@/features/dataManagement/utils/resolveExportCategories";

import {
  DataExportError,
} from "@/features/dataManagement/utils/dataExportError";

import {
  serializeExportDocument,
} from "./dataExportSerialization";

import type {
  ExportedDocument,
  ExportedCollection,
  ExportedCategory,
  UserDataExport,
} from "@/types/dataExport";

/* =========================================================
   Export Budget
========================================================= */

interface ExportBudget {
  documentCount: number;
  documentBytes: number;
}

function registerDocument(
  budget: ExportBudget,
  document: ExportedDocument
): void {
  const bytes = Buffer.byteLength(
    JSON.stringify(document),
    "utf8"
  );

  if (
    budget.documentCount + 1 >
      DATA_EXPORT_LIMITS.MAX_DOCUMENTS ||
    budget.documentBytes + bytes >
      DATA_EXPORT_LIMITS.MAX_BYTES
  ) {
    throw new DataExportError(
      "EXPORT_LIMIT_EXCEEDED",
      "This export is too large. Select fewer categories."
    );
  }

  budget.documentCount += 1;
  budget.documentBytes += bytes;
}

/* =========================================================
   Collection Export
========================================================= */

async function exportCollection(
  userReference: DocumentReference,
  collectionName: string,
  budget: ExportBudget,
  signal?: AbortSignal
): Promise<ExportedCollection> {
  const collection =
    userReference.collection(collectionName);

  const documents: ExportedDocument[] = [];

  let cursor:
    | QueryDocumentSnapshot
    | undefined;

  while (true) {
    signal?.throwIfAborted();
    let query = collection
      .orderBy(FieldPath.documentId())
      .limit(DATA_EXPORT_LIMITS.PAGE_SIZE);

    if (cursor) {
      query = query.startAfter(cursor);
    }

    const snapshot = await query.get();
    signal?.throwIfAborted();

    if (snapshot.empty) {
      break;
    }

    for (const record of snapshot.docs) {
      if (
        record.ref.parent.path !== collection.path
      ) {
        throw new DataExportError(
          "UNSUPPORTED_DATA",
          "A document has an invalid collection identity."
        );
      }

      const document =
        serializeExportDocument(record);

      registerDocument(budget, document);

      documents.push(document);
    }

    if (
      snapshot.size < DATA_EXPORT_LIMITS.PAGE_SIZE
    ) {
      break;
    }

    cursor =
      snapshot.docs[snapshot.docs.length - 1];
  }

  return {
    name: collectionName,
    documentCount: documents.length,
    documents,
  };
}

/* =========================================================
   Personal Data Export

   The UID must originate from verified authentication.
========================================================= */

export async function exportUserData(
  uid: string,
  input: unknown,
  signal?: AbortSignal
): Promise<UserDataExport> {
  if (
    typeof uid !== "string" ||
    uid.length === 0 ||
    uid.length > 128 ||
    uid.includes("/") ||
    uid === "." ||
    uid === ".."
  ) {
    throw new DataExportError(
      "UNAUTHENTICATED",
      "A valid account identity is required."
    );
  }

  const validation =
    dataExportRequestSchema.safeParse(input);

  if (!validation.success) {
    throw new DataExportError(
      "INVALID_REQUEST",
      "The export request is invalid."
    );
  }

  const request = validation.data;

  const categories =
    resolveExportCategories(request);

  const db = getFirebaseAdminFirestore();

  const userReference = db
    .collection(COLLECTIONS.USERS)
    .doc(uid);

  signal?.throwIfAborted();
  const profileSnapshot =
    await userReference.get();
  signal?.throwIfAborted();

  if (
    !profileSnapshot.exists ||
    profileSnapshot.data()?.uid !== uid
  ) {
    throw new DataExportError(
      "PROFILE_NOT_FOUND",
      "The account profile is unavailable."
    );
  }

  const budget: ExportBudget = {
    documentCount: 0,
    documentBytes: 0,
  };

  const data: ExportedCategory[] = [];

  for (const categoryId of categories) {
    const definition =
      DATA_EXPORT_CATEGORIES[categoryId];

    const startingCount =
      budget.documentCount;

    let profile: ExportedDocument | null = null;

    if (definition.includeProfile) {
      profile =
        serializeExportDocument(profileSnapshot);

      registerDocument(budget, profile);
    }

    const collections: ExportedCollection[] = [];

    for (const collectionName of definition.collections) {
      const collection = await exportCollection(
        userReference,
        collectionName,
        budget,
        signal
      );

      collections.push(collection);
    }

    data.push({
      id: categoryId,

      documentCount:
        budget.documentCount - startingCount,

      profile,
      collections,
    });
  }

  const result: UserDataExport = {
    manifest: {
      schemaVersion: DATA_EXPORT_SCHEMA_VERSION,
      application: "Shangri-La",
      exportedAt: new Date().toISOString(),
      userId: uid,
      scope: request.scope,
      consistency: "best-effort",
      categories,
      documentCount: budget.documentCount,
    },

    data,
  };

  const totalBytes = Buffer.byteLength(
    JSON.stringify(result),
    "utf8"
  );

  if (totalBytes > DATA_EXPORT_LIMITS.MAX_BYTES) {
    throw new DataExportError(
      "EXPORT_LIMIT_EXCEEDED",
      "This export is too large. Select fewer categories."
    );
  }

  return result;
}
