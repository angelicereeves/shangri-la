import {
  describe,
  expect,
  it,
} from "vitest";

import {
  EXPORT_STATES,
} from "./persistence.mjs";

import {
  PROTECTION_CODES,
  evaluateExportReplacement,
  assertSafeExportReplacement,
} from "./protection.mjs";

// --------------------------------------------------
// Test fixtures
// --------------------------------------------------

function createInspection(overrides = {}) {
  return {
    directory: "test-export",
    state: EXPORT_STATES.EMPTY,
    exists: true,
    valid: true,
    populated: false,
    authAccountCount: 0,
    firestoreDataFileCount: 0,
    firestoreDataBytes: 0,
    errors: [],
    ...overrides,
  };
}

function createMissingExport() {
  return createInspection({
    state: EXPORT_STATES.MISSING,
    exists: false,
    valid: false,
  });
}

function createInvalidExport() {
  return createInspection({
    state: EXPORT_STATES.INVALID,
    valid: false,
    errors: ["Invalid export."],
  });
}

function createUnreadableExport() {
  return createInspection({
    state: EXPORT_STATES.UNREADABLE,
    valid: false,
    errors: ["Permission denied."],
  });
}

function createEmptyExport() {
  return createInspection();
}

function createPopulatedExport(
  overrides = {},
) {
  return createInspection({
    state: EXPORT_STATES.POPULATED,
    populated: true,
    authAccountCount: 2,
    firestoreDataFileCount: 3,
    firestoreDataBytes: 4096,
    ...overrides,
  });
}

// --------------------------------------------------
// Permitted replacements
// --------------------------------------------------

describe("permitted emulator export replacements", () => {
  it("allows a populated first export", () => {
    const decision =
      evaluateExportReplacement(
        createMissingExport(),
        createPopulatedExport(),
      );

    expect(decision.allowed).toBe(true);
    expect(decision.requiresBackup).toBe(false);
  });

  it("allows an empty first export", () => {
    const decision =
      evaluateExportReplacement(
        createMissingExport(),
        createEmptyExport(),
      );

    expect(decision.allowed).toBe(true);
    expect(decision.requiresBackup).toBe(false);
  });

  it("allows populated data to replace an empty export", () => {
    const decision =
      evaluateExportReplacement(
        createEmptyExport(),
        createPopulatedExport(),
      );

    expect(decision.allowed).toBe(true);
    expect(decision.requiresBackup).toBe(true);
  });

  it("allows an empty export to replace an empty export", () => {
    const decision =
      evaluateExportReplacement(
        createEmptyExport(),
        createEmptyExport(),
      );

    expect(decision.allowed).toBe(true);
    expect(decision.requiresBackup).toBe(true);
  });

  it("allows a populated export to replace another populated export", () => {
    const decision =
      evaluateExportReplacement(
        createPopulatedExport(),
        createPopulatedExport(),
      );

    expect(decision.allowed).toBe(true);
    expect(decision.requiresBackup).toBe(true);
  });

  it("allows legitimate reductions in account and data-file counts", () => {
    const decision =
      evaluateExportReplacement(
        createPopulatedExport(),
        createPopulatedExport({
          authAccountCount: 1,
          firestoreDataFileCount: 1,
          firestoreDataBytes: 512,
        }),
      );

    expect(decision.allowed).toBe(true);
    expect(decision.requiresBackup).toBe(true);
  });

  it("allows an authentication-only environment to remain authentication-only", () => {
    const authOnly = createPopulatedExport({
      firestoreDataFileCount: 0,
      firestoreDataBytes: 0,
    });

    const decision =
      evaluateExportReplacement(
        authOnly,
        authOnly,
      );

    expect(decision.allowed).toBe(true);
  });

  it("allows a Firestore-only environment to remain Firestore-only", () => {
    const firestoreOnly =
      createPopulatedExport({
        authAccountCount: 0,
      });

    const decision =
      evaluateExportReplacement(
        firestoreOnly,
        firestoreOnly,
      );

    expect(decision.allowed).toBe(true);
  });
});

// --------------------------------------------------
// Data-loss protection
// --------------------------------------------------

describe("emulator data-loss protection", () => {
  it("blocks an empty replacement of populated data", () => {
    const decision =
      evaluateExportReplacement(
        createPopulatedExport(),
        createEmptyExport(),
      );

    expect(decision.allowed).toBe(false);

    expect(decision.code).toBe(
      PROTECTION_CODES.EMPTY_REPLACEMENT,
    );
  });

  it("blocks complete authentication data loss", () => {
    const decision =
      evaluateExportReplacement(
        createPopulatedExport(),
        createPopulatedExport({
          authAccountCount: 0,
        }),
      );

    expect(decision.allowed).toBe(false);

    expect(decision.code).toBe(
      PROTECTION_CODES.AUTH_DATA_LOSS,
    );
  });

  it("blocks complete Firestore data loss", () => {
    const decision =
      evaluateExportReplacement(
        createPopulatedExport(),
        createPopulatedExport({
          firestoreDataFileCount: 0,
          firestoreDataBytes: 0,
        }),
      );

    expect(decision.allowed).toBe(false);

    expect(decision.code).toBe(
      PROTECTION_CODES.FIRESTORE_DATA_LOSS,
    );
  });

  it("blocks loss of an authentication-only environment", () => {
    const decision =
      evaluateExportReplacement(
        createPopulatedExport({
          firestoreDataFileCount: 0,
          firestoreDataBytes: 0,
        }),
        createEmptyExport(),
      );

    expect(decision.allowed).toBe(false);

    expect(decision.code).toBe(
      PROTECTION_CODES.EMPTY_REPLACEMENT,
    );
  });

  it("blocks loss of a Firestore-only environment", () => {
    const decision =
      evaluateExportReplacement(
        createPopulatedExport({
          authAccountCount: 0,
        }),
        createEmptyExport(),
      );

    expect(decision.allowed).toBe(false);

    expect(decision.code).toBe(
      PROTECTION_CODES.EMPTY_REPLACEMENT,
    );
  });
});

// --------------------------------------------------
// Invalid export protection
// --------------------------------------------------

describe("invalid emulator export protection", () => {
  it.each([
    createMissingExport,
    createInvalidExport,
    createUnreadableExport,
  ])(
    "rejects an unusable incoming export",
    (createIncoming) => {
      const decision =
        evaluateExportReplacement(
          createPopulatedExport(),
          createIncoming(),
        );

      expect(decision.allowed).toBe(false);

      expect(decision.code).toBe(
        PROTECTION_CODES.INVALID_INCOMING,
      );
    },
  );

  it.each([
    createInvalidExport,
    createUnreadableExport,
  ])(
    "preserves an unusable existing export",
    (createExisting) => {
      const decision =
        evaluateExportReplacement(
          createExisting(),
          createPopulatedExport(),
        );

      expect(decision.allowed).toBe(false);

      expect(decision.code).toBe(
        PROTECTION_CODES.INVALID_EXISTING,
      );
    },
  );

  it("rejects missing incoming inspection results", () => {
    const decision =
      evaluateExportReplacement(
        createPopulatedExport(),
        undefined,
      );

    expect(decision.allowed).toBe(false);
  });

  it("rejects missing existing inspection results", () => {
    const decision =
      evaluateExportReplacement(
        undefined,
        createPopulatedExport(),
      );

    expect(decision.allowed).toBe(false);
  });
});

// --------------------------------------------------
// Enforcement
// --------------------------------------------------

describe("assertSafeExportReplacement", () => {
  it("returns an allowed replacement decision", () => {
    const decision =
      assertSafeExportReplacement(
        createEmptyExport(),
        createPopulatedExport(),
      );

    expect(decision.allowed).toBe(true);
    expect(decision.requiresBackup).toBe(true);
  });

  it("throws when replacement would cause data loss", () => {
    expect(() =>
      assertSafeExportReplacement(
        createPopulatedExport(),
        createEmptyExport(),
      ),
    ).toThrow(
      "Emulator export replacement blocked",
    );
  });

  it("provides a machine-readable protection code", () => {
    let caughtError;

    try {
      assertSafeExportReplacement(
        createPopulatedExport(),
        createEmptyExport(),
      );
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(Error);

    expect(caughtError.code).toBe(
      PROTECTION_CODES.EMPTY_REPLACEMENT,
    );
  });

  it("does not mutate either inspection result", () => {
    const existing = Object.freeze(
      createPopulatedExport(),
    );

    const incoming = Object.freeze(
      createEmptyExport(),
    );

    expect(() =>
      evaluateExportReplacement(
        existing,
        incoming,
      ),
    ).not.toThrow();

    expect(existing.populated).toBe(true);
    expect(incoming.populated).toBe(false);
  });
});