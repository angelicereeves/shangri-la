import "server-only";

import {
  copyCollaborativeGrowthDocument,
} from "./growthCanonicalCopy";


import type {
  DocumentData,
  DocumentReference,
  Transaction,
} from "firebase-admin/firestore";

import { GrowthDomainError } from "@/features/growth/shared/mutationError";

export type GrowthStagedWriteKind = "create" | "set";

export interface GrowthStagedWrite {
  readonly kind: GrowthStagedWriteKind;
  readonly reference: DocumentReference;
  readonly data: DocumentData;
}

export type GrowthWriteAuthorization = (
  write: GrowthStagedWrite,
) => void;

export interface PreparedGrowthWrites {
  readonly writeCount: number;
  inspect(): readonly GrowthStagedWrite[];
  apply(transaction: Transaction): void;
}

type BufferState =
  | "open"
  | "prepared"
  | "applied"
  | "discarded";

function integrityFailure(message: string): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

function copyWrite(
  write: GrowthStagedWrite,
): GrowthStagedWrite {
  return {
    kind: write.kind,
    reference: write.reference,
    data: copyCollaborativeGrowthDocument(write.data),
  };
}

export function createGrowthWriteBuffer(
  transaction: Transaction,
  authorizeWrite: GrowthWriteAuthorization,
) {
  let state: BufferState = "open";

  const writes = new Map<string, GrowthStagedWrite>();

  function assertOpen(): void {
    if (state !== "open") {
      integrityFailure(
        "Growth write buffer is no longer open.",
      );
    }
  }

  function stage(write: GrowthStagedWrite): void {
    assertOpen();

    try {
      const candidate = copyWrite(write);

      if (writes.has(candidate.reference.path)) {
        integrityFailure(
          "Duplicate staged Growth document write.",
        );
      }

      authorizeWrite(copyWrite(candidate));

      writes.set(
        candidate.reference.path,
        candidate,
      );
    } catch (error) {
      state = "discarded";
      writes.clear();
      throw error;
    }
  }

  function discard(): void {
    if (state === "applied") {
      integrityFailure(
        "Applied Growth writes cannot be discarded.",
      );
    }

    state = "discarded";
    writes.clear();
  }

  function prepare(): PreparedGrowthWrites {
    assertOpen();

    state = "prepared";

    const prepared = [...writes.values()].map(copyWrite);

    writes.clear();

    return Object.freeze({
      writeCount: prepared.length,

      inspect(): readonly GrowthStagedWrite[] {
        if (state !== "prepared") {
          integrityFailure(
            "Growth writes are no longer available for inspection.",
          );
        }

        return prepared.map(copyWrite);
      },

      apply(targetTransaction: Transaction): void {
        if (state !== "prepared") {
          integrityFailure(
            "Growth writes cannot be applied more than once.",
          );
        }

        if (targetTransaction !== transaction) {
          integrityFailure(
            "Growth writes belong to another transaction.",
          );
        }

        state = "applied";

        for (const write of prepared) {
          switch (write.kind) {
            case "create":
              transaction.create(
                write.reference,
                copyCollaborativeGrowthDocument(write.data),
              );
              break;

            case "set":
              transaction.set(
                write.reference,
                copyCollaborativeGrowthDocument(write.data),
              );
              break;
          }
        }
      },
    });
  }

  return Object.freeze({
    assertOpen,

    create(
      reference: DocumentReference,
      data: DocumentData,
    ): void {
      stage({
        kind: "create",
        reference,
        data,
      });
    },

    set(
      reference: DocumentReference,
      data: DocumentData,
    ): void {
      stage({
        kind: "set",
        reference,
        data,
      });
    },

    delete(): never {
      assertOpen();
      discard();

      return integrityFailure(
        "Collaborative Growth document deletion is prohibited.",
      );
    },

    prepare,
    discard,
  });
}
