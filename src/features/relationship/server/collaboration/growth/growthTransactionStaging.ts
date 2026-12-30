import "server-only";

import {
  DocumentReference,
  Query,
  type DocumentData,
  type DocumentSnapshot,
  type QuerySnapshot,
  type AggregateQuery,
  type AggregateQuerySnapshot,
  type AggregateSpec,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";

import type {
  GrowthPersistenceTransaction,
} from "@/features/growth/server/entityPersistence";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthReadAuthorization,
  type GrowthReadScope,
} from "./growthReadScope";

import {
  createGrowthWriteBuffer,
  type GrowthWriteAuthorization,
  type PreparedGrowthWrites,
} from "./growthWriteBuffer";

export interface GrowthTransactionStagingOptions {
  readonly database: Firestore;
  readonly transaction: Transaction;
  readonly readScope: GrowthReadScope;
  readonly authorizeWrite: GrowthWriteAuthorization;
}

function integrityFailure(message: string): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

export function createGrowthTransactionStaging(
  options: GrowthTransactionStagingOptions,
) {
  const {
    database,
    transaction,
    readScope,
    authorizeWrite,
  } = options;

  const readAuthorization =
    createGrowthReadAuthorization(
      database,
      readScope,
    );

  const buffer = createGrowthWriteBuffer(
    transaction,
    (write) => {
      if (
        !(write.reference instanceof DocumentReference) ||
        write.reference.firestore !== database
      ) {
        integrityFailure(
          "Invalid staged Growth document reference.",
        );
      }

      authorizeWrite(write);
    },
  );

  let pendingReads = 0;

  function get<
    AppModelType,
    DbModelType extends DocumentData,
  >(
    reference: DocumentReference<AppModelType, DbModelType>,
  ): Promise<DocumentSnapshot<AppModelType, DbModelType>>;

  function get<
    AppModelType,
    DbModelType extends DocumentData,
  >(
    query: Query<AppModelType, DbModelType>,
  ): Promise<QuerySnapshot<AppModelType, DbModelType>>;

  function get<
    AppModelType,
    DbModelType extends DocumentData,
    Spec extends AggregateSpec,
  >(
    query: AggregateQuery<Spec, AppModelType, DbModelType>,
  ): Promise<AggregateQuerySnapshot<Spec, AppModelType, DbModelType>>;

  async function get(
    target: DocumentReference | Query | AggregateQuery<AggregateSpec>,
  ): Promise<
    DocumentSnapshot |
    QuerySnapshot |
    AggregateQuerySnapshot<AggregateSpec>
  > {
    buffer.assertOpen();

    pendingReads += 1;

    try {
      if (target instanceof DocumentReference) {
        readAuthorization.assertDocumentRead(target);

        const snapshot = await transaction.get(target);

        buffer.assertOpen();

        return snapshot;
      }

      if (target instanceof Query) {
        readAuthorization.assertQueryRead(target);

        const snapshot = await transaction.get(target);

        buffer.assertOpen();

        return snapshot;
      }

      return integrityFailure(
        "Unsupported collaborative Growth read operation.",
      );
    } catch (error) {
      buffer.discard();
      throw error;
    } finally {
      pendingReads -= 1;
    }
  }

  function assertWriteArgumentCount(
    operation: "create" | "set" | "delete",
    actual: number,
    expected: number,
  ): void {
    buffer.assertOpen();

    if (actual !== expected) {
      buffer.discard();

      integrityFailure(
        `Unsupported collaborative Growth ${operation} arguments.`,
      );
    }
  }

  const restrictedTransaction: GrowthPersistenceTransaction =
    Object.freeze({
      get,

      create(
        reference: DocumentReference,
        data: DocumentData,
        ...additionalArguments: unknown[]
      ) {
        assertWriteArgumentCount(
          "create",
          arguments.length,
          2,
        );

        void additionalArguments;

        buffer.create(reference, data);
      },

      set(
        reference: DocumentReference,
        data: DocumentData,
        ...additionalArguments: unknown[]
      ) {
        assertWriteArgumentCount(
          "set",
          arguments.length,
          2,
        );

        void additionalArguments;

        buffer.set(reference, data);
      },

      delete(
        reference: DocumentReference,
        ...additionalArguments: unknown[]
      ) {
        assertWriteArgumentCount(
          "delete",
          arguments.length,
          1,
        );

        void additionalArguments;
        void reference;

        buffer.delete();
      },
    });

  function prepare(): PreparedGrowthWrites {
    buffer.assertOpen();

    if (pendingReads !== 0) {
      buffer.discard();

      return integrityFailure(
        "Growth preparation cannot finish with pending reads.",
      );
    }

    return buffer.prepare();
  }

  return Object.freeze({
    transaction: restrictedTransaction,
    prepare,
    discard: buffer.discard,
  });
}
