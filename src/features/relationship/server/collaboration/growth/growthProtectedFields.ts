import "server-only";

import { isDeepStrictEqual } from "node:util";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

export interface GrowthProtectedFieldPolicy {
  readonly editableFields: readonly string[];
  readonly derivedFields: readonly string[];
  readonly metadataFields: readonly string[];
}

export interface GrowthProtectedFieldResult {
  readonly changedFields: readonly string[];
  readonly editableChanges: readonly string[];
  readonly derivedChanges: readonly string[];
  readonly metadataChanges: readonly string[];
}

const CONTROLLED_METADATA_FIELDS = new Set([
  "version",
  "updatedAt",
]);

const ALWAYS_PROTECTED_FIELDS = new Set([
  "id",
  "userId",
  "schemaVersion",
  "createdAt",
  "archivedAt",
]);

const UNSAFE_FIELD_NAMES = new Set([
  "__proto__",
  "prototype",
  "constructor",
]);

function integrityFailure(message: string): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

function assertFieldName(field: string): void {
  if (
    typeof field !== "string" ||
    field.length === 0 ||
    field.trim() !== field ||
    field.includes(".") ||
    UNSAFE_FIELD_NAMES.has(field)
  ) {
    integrityFailure(
      "Invalid collaborative Growth field policy.",
    );
  }
}

function assertDocument(
  document: Readonly<Record<string, unknown>>,
): void {
  if (
    typeof document !== "object" ||
    document === null ||
    Array.isArray(document)
  ) {
    integrityFailure(
      "Invalid Growth document for protected-field comparison.",
    );
  }

  const prototype = Object.getPrototypeOf(document);

  if (
    prototype !== Object.prototype &&
    prototype !== null
  ) {
    integrityFailure(
      "Invalid Growth document for protected-field comparison.",
    );
  }

  for (const key of Reflect.ownKeys(document)) {
    if (typeof key !== "string") {
      integrityFailure(
        "Invalid Growth document field.",
      );
    }

    assertFieldName(key);

    const descriptor =
      Object.getOwnPropertyDescriptor(
        document,
        key,
      );

    if (
      !descriptor ||
      !descriptor.enumerable ||
      !Object.hasOwn(descriptor, "value")
    ) {
      integrityFailure(
        "Invalid Growth document field descriptor.",
      );
    }
  }
}

export function createGrowthProtectedFieldValidator(
  policy: GrowthProtectedFieldPolicy,
) {
  const editable = new Set(
    policy.editableFields,
  );

  const derived = new Set(
    policy.derivedFields,
  );

  const metadata = new Set(
    policy.metadataFields,
  );

  const allFields = [
    ...policy.editableFields,
    ...policy.derivedFields,
    ...policy.metadataFields,
  ];

  if (
    new Set(allFields).size !== allFields.length
  ) {
    integrityFailure(
      "Duplicate collaborative Growth field permission.",
    );
  }

  for (const field of allFields) {
    assertFieldName(field);

    if (ALWAYS_PROTECTED_FIELDS.has(field)) {
      integrityFailure(
        "Protected Growth identity or lifecycle field cannot be authorized.",
      );
    }
  }

  for (const field of metadata) {
    if (!CONTROLLED_METADATA_FIELDS.has(field)) {
      integrityFailure(
        "Invalid collaborative Growth metadata permission.",
      );
    }
  }

  for (const field of [...editable, ...derived]) {
    if (CONTROLLED_METADATA_FIELDS.has(field)) {
      integrityFailure(
        "Controlled Growth metadata requires a metadata permission.",
      );
    }
  }

  return function validateProtectedFields(
    stored: Readonly<Record<string, unknown>>,
    proposed: Readonly<Record<string, unknown>>,
  ): GrowthProtectedFieldResult {
    assertDocument(stored);
    assertDocument(proposed);

    const fields = new Set([
      ...Object.keys(stored),
      ...Object.keys(proposed),
    ]);

    const changedFields: string[] = [];
    const editableChanges: string[] = [];
    const derivedChanges: string[] = [];
    const metadataChanges: string[] = [];

    for (const field of [...fields].sort()) {
      const storedHasField =
        Object.hasOwn(stored, field);

      const proposedHasField =
        Object.hasOwn(proposed, field);

      const changed =
        storedHasField !== proposedHasField ||
        !isDeepStrictEqual(
          stored[field],
          proposed[field],
        );

      if (!changed) {
        continue;
      }

      changedFields.push(field);

      if (editable.has(field)) {
        editableChanges.push(field);
        continue;
      }

      if (derived.has(field)) {
        derivedChanges.push(field);
        continue;
      }

      if (metadata.has(field)) {
        metadataChanges.push(field);
        continue;
      }

      integrityFailure(
        "Collaborative Growth mutation modified a protected field.",
      );
    }

    return Object.freeze({
      changedFields: Object.freeze(changedFields),
      editableChanges: Object.freeze(editableChanges),
      derivedChanges: Object.freeze(derivedChanges),
      metadataChanges: Object.freeze(metadataChanges),
    });
  };
}
