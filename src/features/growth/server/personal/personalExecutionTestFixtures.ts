import { vi } from "vitest";

import type {
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

import type {
  GrowthCollectionName,
} from "@/config/growthPersistence";

import {
  growthDocumentPathString,
} from "@/lib/firebase/growthPaths";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

/* =========================================================
   Authoritative test context
========================================================= */

export const PERSONAL_TEST_USER_ID = "personal-test-user";

export const PERSONAL_TEST_TIMESTAMP =
  "2026-12-17T12:00:00.000Z";

export const PERSONAL_TEST_ENTITY_ID =
  "personal-entity-1";

/* =========================================================
   Firestore boundary contracts
========================================================= */

interface TestDocumentReference {
  readonly id: string;
  readonly path: string;
}

interface TestWrite {
  readonly method: "create" | "set";
  readonly path: string;
  readonly document: unknown;
}

/* =========================================================
   Isolated transaction harness
========================================================= */

export function createPersonalExecutionHarness(
  options: {
    userId?: string;
    timestamp?: string;
  } = {},
) {
  const userId =
    options.userId ?? PERSONAL_TEST_USER_ID;

  const timestamp =
    options.timestamp ?? PERSONAL_TEST_TIMESTAMP;

  const documents = new Map<string, unknown>();

  const reads: string[] = [];

  const writes: TestWrite[] = [];

  const events: string[] = [];

  const doc = vi.fn(
    (path: string): TestDocumentReference => ({
      id: path.split("/").at(-1)!,
      path,
    }),
  );

  const get = vi.fn(
    async (reference: TestDocumentReference) => {
      if (writes.length > 0) {
        throw new Error(
          "Transaction read attempted after a write.",
        );
      }

      reads.push(reference.path);

      events.push(`read:${reference.path}`);

      const exists = documents.has(reference.path);

      const stored = structuredClone(
        documents.get(reference.path),
      );

      return {
        id: reference.id,
        ref: reference,
        exists,
        data: () => structuredClone(stored),
      };
    },
  );

  function recordWrite(
    method: TestWrite["method"],
    reference: TestDocumentReference,
    document: unknown,
  ): void {
    writes.push({
      method,
      path: reference.path,
      document: structuredClone(document),
    });

    events.push(`${method}:${reference.path}`);
  }

  const create = vi.fn(
    (
      reference: TestDocumentReference,
      document: unknown,
    ) => {
      recordWrite("create", reference, document);
    },
  );

  const set = vi.fn(
    (
      reference: TestDocumentReference,
      document: unknown,
    ) => {
      recordWrite("set", reference, document);
    },
  );

  const database = {
    doc,
  } as unknown as Firestore;

  const transaction = {
    get,
    create,
    set,
  } as unknown as Transaction;

  const context: GrowthPersistenceContext = {
    userId,
    timestamp,
    database,
    transaction,
  };

  function path(
    collection: GrowthCollectionName,
    entityId: string,
    owner = userId,
  ): string {
    return growthDocumentPathString(
      owner,
      collection,
      entityId,
    );
  }

  function seed(
    collection: GrowthCollectionName,
    entityId: string,
    document: unknown,
    owner = userId,
  ): void {
    documents.set(
      path(collection, entityId, owner),
      structuredClone(document),
    );
  }

  function remove(
    collection: GrowthCollectionName,
    entityId: string,
    owner = userId,
  ): void {
    documents.delete(
      path(collection, entityId, owner),
    );
  }

  function stored(
    collection: GrowthCollectionName,
    entityId: string,
    owner = userId,
  ): unknown {
    return structuredClone(
      documents.get(
        path(collection, entityId, owner),
      ),
    );
  }

  return {
    context,
    documents,
    reads,
    writes,
    events,
    doc,
    get,
    create,
    set,
    path,
    seed,
    remove,
    stored,
  };
}

export type PersonalExecutionHarness =
  ReturnType<typeof createPersonalExecutionHarness>;
