import fs from "node:fs/promises";
import path from "node:path";

import {
  describe,
  expect,
  it,
  beforeEach,
  afterEach,
} from "vitest";

import {
  inspectEmulatorExport,
  assertValidEmulatorExport,
  EXPORT_STATES,
} from "./persistence.mjs";

import {
  createPathTestEnvironment,
  createExportFixture,
  createDirectoryRedirect,
  createProtectedDirectory,
  captureFilesystemSnapshot,
  cleanupPathTestEnvironment,
} from "./testing/pathFixtures.mjs";

let environment;

// --------------------------------------------------
// Test lifecycle
// --------------------------------------------------

beforeEach(async () => {
  environment =
    await createPathTestEnvironment();
});

afterEach(async () => {
  await cleanupPathTestEnvironment(
    environment,
  );

  environment = undefined;
});

// --------------------------------------------------
// Assertion helpers
// --------------------------------------------------

function expectUnsafeExport(inspection) {
  expect(inspection).toMatchObject({
    state: EXPORT_STATES.INVALID,
    valid: false,
    populated: false,
    authAccountCount: 0,
    firestoreDataFileCount: 0,
    firestoreDataBytes: 0,
  });

  expect(
    inspection.errors.length,
  ).toBeGreaterThan(0);

  expect(
    inspection.errors.join(" "),
  ).toMatch(
    /symbolic link|junction/i,
  );

  expect(() =>
    assertValidEmulatorExport(inspection),
  ).toThrow(
    "Invalid emulator export",
  );
}

async function expectDirectoryUnchanged(
  directory,
  before,
) {
  const after =
    await captureFilesystemSnapshot(
      directory,
    );

  expect(after).toEqual(before);
}

// --------------------------------------------------
// Export root protection
// --------------------------------------------------

describe("export root path protection", () => {
  it("rejects a redirected export root containing a valid populated export", async () => {
    await createExportFixture(
      environment.externalDirectory,
    );

    const targetInspection =
      await inspectEmulatorExport(
        environment.externalDirectory,
      );

    expect(targetInspection.valid).toBe(true);

    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expectUnsafeExport(inspection);

    await expectDirectoryUnchanged(
      environment.externalDirectory,
      before,
    );
  });

  it("rejects a redirected export root containing a valid empty export", async () => {
    await createExportFixture(
      environment.externalDirectory,
      {
        auth: false,
        firestore: false,
      },
    );

    const targetInspection =
      await inspectEmulatorExport(
        environment.externalDirectory,
      );

    expect(targetInspection.state).toBe(
      EXPORT_STATES.EMPTY,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expectUnsafeExport(inspection);

    await expectDirectoryUnchanged(
      environment.externalDirectory,
      before,
    );
  });

  it("rejects an export beneath a redirected ancestor", async () => {
    const actualExport = path.join(
      environment.externalDirectory,
      "saved-export",
    );

    await createExportFixture(
      actualExport,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    const redirectedExport = path.join(
      environment.sourceDirectory,
      "saved-export",
    );

    const inspection =
      await inspectEmulatorExport(
        redirectedExport,
      );

    expectUnsafeExport(inspection);

    await expectDirectoryUnchanged(
      environment.externalDirectory,
      before,
    );
  });

  it("rejects a missing export beneath a redirected ancestor", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    const inspection =
      await inspectEmulatorExport(
        path.join(
          environment.sourceDirectory,
          "missing-export",
        ),
      );

    expectUnsafeExport(inspection);

    await expectDirectoryUnchanged(
      environment.externalDirectory,
      before,
    );
  });
});

// --------------------------------------------------
// Authentication directory protection
// --------------------------------------------------

describe("authentication export path protection", () => {
  it("rejects a redirected authentication export directory", async () => {
    await createExportFixture(
      environment.sourceDirectory,
      {
        userId: "original-user",
      },
    );

    await createExportFixture(
      environment.externalDirectory,
      {
        userId: "external-user",
      },
    );

    const authDirectory = path.join(
      environment.sourceDirectory,
      "auth_export",
    );

    const externalAuthDirectory = path.join(
      environment.externalDirectory,
      "auth_export",
    );

    await fs.rm(authDirectory, {
      recursive: true,
      force: true,
    });

    await createDirectoryRedirect(
      externalAuthDirectory,
      authDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expectUnsafeExport(inspection);

    await expectDirectoryUnchanged(
      environment.externalDirectory,
      before,
    );
  });

  it("rejects redirected authentication even when Firestore is empty", async () => {
    await createExportFixture(
      environment.sourceDirectory,
      {
        auth: false,
        firestore: false,
      },
    );

    await createExportFixture(
      environment.externalDirectory,
      {
        firestore: false,
      },
    );

    const authDirectory = path.join(
      environment.sourceDirectory,
      "auth_export",
    );

    await fs.rm(authDirectory, {
      recursive: true,
      force: true,
    });

    await createDirectoryRedirect(
      path.join(
        environment.externalDirectory,
        "auth_export",
      ),
      authDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expectUnsafeExport(inspection);

    await expectDirectoryUnchanged(
      environment.externalDirectory,
      before,
    );
  });
});

// --------------------------------------------------
// Firestore directory protection
// --------------------------------------------------

describe("Firestore export path protection", () => {
  it("rejects a redirected Firestore export root", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createExportFixture(
      environment.externalDirectory,
      {
        userId: "external-user",
      },
    );

    const firestoreDirectory = path.join(
      environment.sourceDirectory,
      "firestore_export",
    );

    await fs.rm(firestoreDirectory, {
      recursive: true,
      force: true,
    });

    await createDirectoryRedirect(
      path.join(
        environment.externalDirectory,
        "firestore_export",
      ),
      firestoreDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expectUnsafeExport(inspection);

    await expectDirectoryUnchanged(
      environment.externalDirectory,
      before,
    );
  });

  it("rejects a redirected Firestore namespace directory", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createExportFixture(
      environment.externalDirectory,
    );

    const namespaceDirectory = path.join(
      environment.sourceDirectory,
      "firestore_export",
      "all_namespaces",
    );

    await fs.rm(namespaceDirectory, {
      recursive: true,
      force: true,
    });

    await createDirectoryRedirect(
      path.join(
        environment.externalDirectory,
        "firestore_export",
        "all_namespaces",
      ),
      namespaceDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expectUnsafeExport(inspection);

    await expectDirectoryUnchanged(
      environment.externalDirectory,
      before,
    );
  });

  it("rejects a deeply nested redirected Firestore directory", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createExportFixture(
      environment.externalDirectory,
    );

    const kindsDirectory = path.join(
      environment.sourceDirectory,
      "firestore_export",
      "all_namespaces",
      "all_kinds",
    );

    await fs.rm(kindsDirectory, {
      recursive: true,
      force: true,
    });

    await createDirectoryRedirect(
      path.join(
        environment.externalDirectory,
        "firestore_export",
        "all_namespaces",
        "all_kinds",
      ),
      kindsDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expectUnsafeExport(inspection);

    await expectDirectoryUnchanged(
      environment.externalDirectory,
      before,
    );
  });

  it("rejects a redirected directory unrelated to Firestore data shards", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      path.join(
        environment.sourceDirectory,
        "firestore_export",
        "unexpected-directory",
      ),
    );

    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expectUnsafeExport(inspection);

    await expectDirectoryUnchanged(
      environment.externalDirectory,
      before,
    );
  });
});

// --------------------------------------------------
// Legitimate filesystem paths
// --------------------------------------------------

describe("legitimate export path compatibility", () => {
  it("continues accepting regular populated exports", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expect(inspection).toMatchObject({
      state: EXPORT_STATES.POPULATED,
      valid: true,
      populated: true,
      authAccountCount: 1,
      firestoreDataFileCount: 1,
      errors: [],
    });

    await expectDirectoryUnchanged(
      environment.sourceDirectory,
      before,
    );
  });

  it("continues accepting regular empty exports", async () => {
    await createExportFixture(
      environment.sourceDirectory,
      {
        auth: false,
        firestore: false,
      },
    );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expect(inspection).toMatchObject({
      state: EXPORT_STATES.EMPTY,
      valid: true,
      populated: false,
      authAccountCount: 0,
      firestoreDataFileCount: 0,
      errors: [],
    });
  });

  it("distinguishes a legitimate missing export from an unsafe path", async () => {
    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expect(inspection).toMatchObject({
      state: EXPORT_STATES.MISSING,
      exists: false,
      valid: false,
      populated: false,
      errors: [],
    });
  });

  it("continues accepting deeply nested regular export directories", async () => {
    const nestedExport = path.join(
      environment.sourceDirectory,
      "nested",
      "saved-export",
    );

    await createExportFixture(
      nestedExport,
    );

    const inspection =
      await inspectEmulatorExport(
        nestedExport,
      );

    expect(inspection).toMatchObject({
      state: EXPORT_STATES.POPULATED,
      valid: true,
      authAccountCount: 1,
      firestoreDataFileCount: 1,
    });
  });

  it("continues accepting valid exports inside staging", async () => {
    const stagedExport = path.join(
      environment.stagingDirectory,
      "incoming-export",
    );

    await createExportFixture(
      stagedExport,
    );

    const inspection =
      await inspectEmulatorExport(
        stagedExport,
      );

    expect(inspection).toMatchObject({
      state: EXPORT_STATES.POPULATED,
      valid: true,
      populated: true,
    });
  });
});