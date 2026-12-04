import { z } from "zod";

import {
  habitRecordSchema,
  habitExpectedVersionSchema,
} from "@/lib/validation/habits";

import {
  HabitRecordConflictError,
} from "./records";

import type {
  HabitRecord,
} from "@/types/habits";

/* =========================================================
   Validation
========================================================= */

export const habitRecordIdentitySchema = z
  .object({
    version: habitExpectedVersionSchema,
    createdAt: z.iso.datetime(),
  })
  .strict();

export const habitRecordExpectationSchema =
  habitRecordIdentitySchema.nullable();

/* =========================================================
   Types
========================================================= */

export type HabitRecordIdentity = z.infer<
  typeof habitRecordIdentitySchema
>;

export type HabitRecordExpectation = z.infer<
  typeof habitRecordExpectationSchema
>;

/* =========================================================
   Identity Extraction
========================================================= */

/**
 * Extracts the concurrency identity of a saved habit record.
 *
 * The identity must be retained by the caller when opening
 * an existing record for editing or deletion.
 */
export function getHabitRecordIdentity(
  record: HabitRecord
): HabitRecordIdentity {
  const validatedRecord = habitRecordSchema.parse(record);

  return habitRecordIdentitySchema.parse({
    version: validatedRecord.version,
    createdAt: validatedRecord.createdAt,
  });
}

/* =========================================================
   Identity Comparison
========================================================= */

/**
 * Determines whether two identities refer to the same
 * creation of a record at the same version.
 */
export function areHabitRecordIdentitiesEqual(
  first: HabitRecordIdentity,
  second: HabitRecordIdentity
): boolean {
  const validatedFirst =
    habitRecordIdentitySchema.parse(first);

  const validatedSecond =
    habitRecordIdentitySchema.parse(second);

  return (
    validatedFirst.version === validatedSecond.version &&
    validatedFirst.createdAt === validatedSecond.createdAt
  );
}

/* =========================================================
   Concurrency Protection
========================================================= */

/**
 * Validates the caller's expectation against the record
 * currently stored in Firestore.
 *
 * A null expectation means that the caller expects no
 * existing record and intends to create one.
 *
 * An existing record requires both a matching version
 * and a matching creation timestamp.
 */
export function assertHabitRecordExpectation(
  existingRecord: HabitRecord | null,
  expectation: HabitRecordExpectation
): void {
  const validatedExpectation =
    habitRecordExpectationSchema.parse(expectation);

  if (existingRecord === null) {
    if (validatedExpectation !== null) {
      throw new HabitRecordConflictError(
        "This habit record no longer exists. Refresh before trying again."
      );
    }

    return;
  }

  const actualIdentity =
    getHabitRecordIdentity(existingRecord);

  if (validatedExpectation === null) {
    throw new HabitRecordConflictError(
      "A habit record already exists for this date. Refresh before trying again."
    );
  }

  if (
    actualIdentity.createdAt !==
    validatedExpectation.createdAt
  ) {
    throw new HabitRecordConflictError(
      "This habit record has been replaced since it was loaded. Refresh before trying again."
    );
  }

  if (
    actualIdentity.version !==
    validatedExpectation.version
  ) {
    throw new HabitRecordConflictError(
      "This habit record has changed. Refresh before trying again."
    );
  }
}

/* =========================================================
   Deletion Protection
========================================================= */

/**
 * Requires an existing record with a matching concurrency
 * identity before permitting deletion.
 */
export function assertHabitRecordDeletionExpectation(
  existingRecord: HabitRecord | null,
  expectation: HabitRecordIdentity
): HabitRecord {
  const validatedExpectation =
    habitRecordIdentitySchema.parse(expectation);

  assertHabitRecordExpectation(
    existingRecord,
    validatedExpectation
  );

  if (existingRecord === null) {
    throw new HabitRecordConflictError(
      "This habit record no longer exists."
    );
  }

  return habitRecordSchema.parse(existingRecord);
}