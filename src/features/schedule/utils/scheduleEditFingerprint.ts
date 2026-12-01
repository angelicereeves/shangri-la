import type {
  ProposedScheduleEdit,
} from "@/types/scheduleEditing";

import type {
  RecurringScheduleEditProposal,
} from "@/types/recurringScheduleEditing";

/* =========================================================
   Supported schedule editing proposals

   Both date-specific and recurring proposals use the
   same deterministic serialization and fingerprint system.
========================================================= */

export type ScheduleEditProposal =
  | ProposedScheduleEdit
  | RecurringScheduleEditProposal;

/* =========================================================
   Normalize values for deterministic serialization
========================================================= */

function normalizeFingerprintValue(
  value: unknown
): unknown {
  if (Array.isArray(value)) {
    return value.map(
      normalizeFingerprintValue
    );
  }

  if (
    value !== null &&
    typeof value === "object"
  ) {
    const entries = Object.entries(value)
      .filter(
        ([, item]) => item !== undefined
      )
      .sort(([first], [second]) =>
        first < second
          ? -1
          : first > second
            ? 1
            : 0
      )
      .map(([key, item]) => [
        key,
        normalizeFingerprintValue(item),
      ]);

    return Object.fromEntries(entries);
  }

  return value;
}

/* =========================================================
   Deterministic serialization
========================================================= */

export function serializeScheduleEditValue(
  value: unknown
): string {
  const serialized = JSON.stringify(
    normalizeFingerprintValue(value)
  );

  if (serialized === undefined) {
    throw new Error(
      "The schedule editing value cannot be serialized."
    );
  }

  return serialized;
}

/* =========================================================
   Deterministic value comparison
========================================================= */

export function areScheduleEditValuesEqual(
  first: unknown,
  second: unknown
): boolean {
  return (
    serializeScheduleEditValue(first) ===
    serializeScheduleEditValue(second)
  );
}

/* =========================================================
   Normalize generated timestamps

   Activity timestamps may be generated again during
   verification. They are not structural activity changes.
========================================================= */

function normalizeProposalTimestamps(
  value: unknown
): unknown {
  if (Array.isArray(value)) {
    return value.map(
      normalizeProposalTimestamps
    );
  }

  if (
    value !== null &&
    typeof value === "object"
  ) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([key, item]) =>
            item !== undefined &&
            key !== "createdAt" &&
            key !== "updatedAt"
        )
        .map(([key, item]) => [
          key,
          normalizeProposalTimestamps(item),
        ])
    );
  }

  return value;
}

/* =========================================================
   Serialize a proposal for structural comparison

   Supports both date-specific and recurring proposals.
========================================================= */

export function serializeScheduleEditProposal(
  proposal: ScheduleEditProposal
): string {
  return serializeScheduleEditValue(
    normalizeProposalTimestamps(
      proposal
    )
  );
}

/* =========================================================
   Compare complete proposal structures

   Fingerprints alone are not sufficient for verification.
========================================================= */

export function areScheduleEditProposalsEqual(
  first: ScheduleEditProposal,
  second: ScheduleEditProposal
): boolean {
  return (
    serializeScheduleEditProposal(first) ===
    serializeScheduleEditProposal(second)
  );
}

/* =========================================================
   Create a deterministic consistency fingerprint

   Supports both date-specific and recurring proposals.

   This is not a cryptographic signature or authorization
   mechanism.
========================================================= */

export function createScheduleEditFingerprint(
  proposal: ScheduleEditProposal
): string {
  const serialized =
    serializeScheduleEditProposal(
      proposal
    );

  let firstHash = 2166136261;

  let secondHash = 2246822507;

  for (
    let index = 0;
    index < serialized.length;
    index += 1
  ) {
    const character =
      serialized.charCodeAt(index);

    firstHash = Math.imul(
      firstHash ^ character,
      16777619
    );

    secondHash = Math.imul(
      secondHash ^ character,
      3266489917
    );
  }

  const first =
    (firstHash >>> 0)
      .toString(16)
      .padStart(8, "0");

  const second =
    (secondHash >>> 0)
      .toString(16)
      .padStart(8, "0");

  return `v1-${first}${second}-${serialized.length}`;
}