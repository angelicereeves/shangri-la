import {
  EXPORT_STATES,
  isValidEmulatorExport,
} from "./persistence.mjs";

// --------------------------------------------------
// Protection decision codes
// --------------------------------------------------

export const PROTECTION_CODES = Object.freeze({
  ALLOWED: "allowed",

  INVALID_INCOMING:
    "invalid-incoming",

  INVALID_EXISTING:
    "invalid-existing",

  EMPTY_REPLACEMENT:
    "empty-replacement",

  AUTH_DATA_LOSS:
    "auth-data-loss",

  FIRESTORE_DATA_LOSS:
    "firestore-data-loss",
});

// --------------------------------------------------
// Decision helpers
// --------------------------------------------------

function allow(
  reason,
  requiresBackup = false,
) {
  return {
    allowed: true,
    code: PROTECTION_CODES.ALLOWED,
    reason,
    requiresBackup,
  };
}

function block(code, reason) {
  return {
    allowed: false,
    code,
    reason,
    requiresBackup: false,
  };
}

function isMissingExport(inspection) {
  return (
    inspection?.state ===
      EXPORT_STATES.MISSING &&
    inspection.exists === false
  );
}

// --------------------------------------------------
// Replacement evaluation
// --------------------------------------------------

export function evaluateExportReplacement(
  existing,
  incoming,
) {
  // Incoming exports must always be valid.

  if (!isValidEmulatorExport(incoming)) {
    return block(
      PROTECTION_CODES.INVALID_INCOMING,
      "The incoming emulator export is invalid or unreadable.",
    );
  }

  // First-time persistence is permitted.

  if (isMissingExport(existing)) {
    return allow(
      "No existing emulator export needs protection.",
    );
  }

  // Preserve unexpected existing data for investigation.

  if (!isValidEmulatorExport(existing)) {
    return block(
      PROTECTION_CODES.INVALID_EXISTING,
      "The existing emulator export is invalid or unreadable. It must be investigated before replacement.",
    );
  }

  // Prevent complete data loss.

  if (
    existing.populated &&
    !incoming.populated
  ) {
    return block(
      PROTECTION_CODES.EMPTY_REPLACEMENT,
      "A populated emulator export cannot be replaced by an empty export.",
    );
  }

  // Protect Authentication independently.

  if (
    existing.authAccountCount > 0 &&
    incoming.authAccountCount === 0
  ) {
    return block(
      PROTECTION_CODES.AUTH_DATA_LOSS,
      "The incoming export contains no authentication accounts, but the existing export contains accounts.",
    );
  }

  // Protect Firestore independently.

  if (
    existing.firestoreDataFileCount > 0 &&
    incoming.firestoreDataFileCount === 0
  ) {
    return block(
      PROTECTION_CODES.FIRESTORE_DATA_LOSS,
      "The incoming export contains no apparent Firestore data, but the existing export contains Firestore data.",
    );
  }

  // Preserve every valid existing snapshot
  // before permitting replacement.

  return allow(
    "The incoming emulator export satisfies the replacement protection policy.",
    true,
  );
}

// --------------------------------------------------
// Enforced replacement protection
// --------------------------------------------------

export function assertSafeExportReplacement(
  existing,
  incoming,
) {
  const decision = evaluateExportReplacement(
    existing,
    incoming,
  );

  if (!decision.allowed) {
    const error = new Error(
      `Emulator export replacement blocked: ${decision.reason}`,
    );

    error.code = decision.code;

    throw error;
  }

  return decision;
}