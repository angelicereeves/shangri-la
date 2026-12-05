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

// --------------------------------------------------
// Required export file definitions
// --------------------------------------------------

const REQUIRED_FILES = [
  {
    name: "export metadata",
    relativePath: "firebase-export-metadata.json",
  },
  {
    name: "authentication accounts",
    relativePath: path.join(
      "auth_export",
      "accounts.json",
    ),
  },
  {
    name: "authentication configuration",
    relativePath: path.join(
      "auth_export",
      "config.json",
    ),
  },
  {
    name: "Firestore metadata",
    relativePath: path.join(
      "firestore_export",
      "firestore_export.overall_export_metadata",
    ),
  },
];

const FIRESTORE_SHARD = {
  name: "Firestore data shard",
  relativePath: path.join(
    "firestore_export",
    "all_namespaces",
    "all_kinds",
    "output-0",
  ),
};

const ALL_EXPORT_FILES = [
  ...REQUIRED_FILES,
  FIRESTORE_SHARD,
];

let environment;
let originalExport;
let originalExternal;

// --------------------------------------------------
// Test lifecycle
// --------------------------------------------------

beforeEach(async () => {
  environment =
    await createPathTestEnvironment();

  await createExportFixture(
    environment.sourceDirectory,
    {
      userId: "protected-user",
    },
  );

  await createProtectedDirectory(
    environment.externalDirectory,
  );

  originalExport =
    await captureFilesystemSnapshot(
      environment.sourceDirectory,
    );

  originalExternal =
    await captureFilesystemSnapshot(
      environment.externalDirectory,
    );
});

afterEach(async () => {
  try {
    await cleanupPathTestEnvironment(
      environment,
    );
  } finally {
    environment = undefined;
    originalExport = undefined;
    originalExternal = undefined;
  }
});

// --------------------------------------------------
// Test helpers
// --------------------------------------------------

function exportFile(relativePath) {
  return path.join(
    environment.sourceDirectory,
    relativePath,
  );
}

async function expectExternalPreserved() {
  expect(
    await captureFilesystemSnapshot(
      environment.externalDirectory,
    ),
  ).toEqual(originalExternal);
}

async function expectOriginalExportPreserved() {
  expect(
    await captureFilesystemSnapshot(
      environment.sourceDirectory,
    ),
  ).toEqual(originalExport);
}

async function expectInvalidExport() {
  const before =
    await captureFilesystemSnapshot(
      environment.root,
    );

  const inspection =
    await inspectEmulatorExport(
      environment.sourceDirectory,
    );

  expect(inspection).toMatchObject({
    state: EXPORT_STATES.INVALID,
    valid: false,
    populated: false,
  });

  expect(
    inspection.errors.length,
  ).toBeGreaterThan(0);

  expect(() =>
    assertValidEmulatorExport(
      inspection,
    ),
  ).toThrow(/Invalid emulator export/i);

  expect(
    await captureFilesystemSnapshot(
      environment.root,
    ),
  ).toEqual(before);

  await expectExternalPreserved();

  return inspection;
}

async function expectValidPopulatedExport() {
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

  expect(
    inspection.firestoreDataBytes,
  ).toBeGreaterThan(0);

  expect(() =>
    assertValidEmulatorExport(
      inspection,
    ),
  ).not.toThrow();

  return inspection;
}

// --------------------------------------------------
// Required files replaced by directory junctions
// --------------------------------------------------

describe("export file junction protection", () => {
  it.each(ALL_EXPORT_FILES)(
    "rejects a directory junction replacing $name",
    async ({ relativePath }) => {
      const target =
        exportFile(relativePath);

      const originalContents =
        await fs.readFile(target);

      const preservedFile = path.join(
        environment.root,
        "preserved-export-file",
      );

      // Preserve the original file before
      // introducing the unsafe replacement.

      await fs.rename(
        target,
        preservedFile,
      );

      await createDirectoryRedirect(
        environment.externalDirectory,
        target,
      );

      const stats =
        await fs.lstat(target);

      expect(
        stats.isSymbolicLink(),
      ).toBe(true);

      const inspection =
        await expectInvalidExport();

      expect(
        inspection.errors.join("\n"),
      ).toMatch(
        /symbolic link|junction|regular file/i,
      );

      expect(
        await fs.readFile(
          preservedFile,
        ),
      ).toEqual(originalContents);

      expect(
        (
          await fs.lstat(target)
        ).isSymbolicLink(),
      ).toBe(true);
    },
  );
});

// --------------------------------------------------
// Required files replaced by regular directories
// --------------------------------------------------

describe("required export file type enforcement", () => {
  it.each(REQUIRED_FILES)(
    "rejects a regular directory replacing $name",
    async ({ relativePath }) => {
      const target =
        exportFile(relativePath);

      const originalContents =
        await fs.readFile(target);

      const preservedFile = path.join(
        environment.root,
        "preserved-export-file",
      );

      await fs.rename(
        target,
        preservedFile,
      );

      await createProtectedDirectory(
        target,
      );

      const stats =
        await fs.lstat(target);

      expect(
        stats.isDirectory(),
      ).toBe(true);

      expect(
        stats.isSymbolicLink(),
      ).toBe(false);

      const replacementBefore =
        await captureFilesystemSnapshot(
          target,
        );

      await expectInvalidExport();

      expect(
        await captureFilesystemSnapshot(
          target,
        ),
      ).toEqual(replacementBefore);

      expect(
        await fs.readFile(
          preservedFile,
        ),
      ).toEqual(originalContents);
    },
  );
});

// --------------------------------------------------
// Missing required files
// --------------------------------------------------

describe("missing required export files", () => {
  it.each(REQUIRED_FILES)(
    "rejects an export missing $name",
    async ({ relativePath }) => {
      const target =
        exportFile(relativePath);

      const originalContents =
        await fs.readFile(target);

      const preservedFile = path.join(
        environment.root,
        "preserved-export-file",
      );

      await fs.rename(
        target,
        preservedFile,
      );

      await expect(
        fs.lstat(target),
      ).rejects.toMatchObject({
        code: "ENOENT",
      });

      await expectInvalidExport();

      expect(
        await fs.readFile(
          preservedFile,
        ),
      ).toEqual(originalContents);

      await expect(
        fs.lstat(target),
      ).rejects.toMatchObject({
        code: "ENOENT",
      });
    },
  );
});

// --------------------------------------------------
// Firestore shard classification
// --------------------------------------------------

describe("Firestore shard file classification", () => {
  it("does not count a regular directory named output-0 as a data file", async () => {
    const target =
      exportFile(
        FIRESTORE_SHARD.relativePath,
      );

    const preservedFile = path.join(
      environment.root,
      "preserved-shard",
    );

    await fs.rename(
      target,
      preservedFile,
    );

    await fs.mkdir(target);

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expect(
      inspection.firestoreDataFileCount,
    ).toBe(0);

    expect(
      inspection.firestoreDataBytes,
    ).toBe(0);

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);

    await expectExternalPreserved();
  });

  it("does not count a missing Firestore shard as persisted data", async () => {
    const target =
      exportFile(
        FIRESTORE_SHARD.relativePath,
      );

    const preservedFile = path.join(
      environment.root,
      "preserved-shard",
    );

    await fs.rename(
      target,
      preservedFile,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expect(inspection).toMatchObject({
      firestoreDataFileCount: 0,
      firestoreDataBytes: 0,
    });

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);

    await expectExternalPreserved();
  });

  it("does not count an empty Firestore shard as persisted data", async () => {
    const target =
      exportFile(
        FIRESTORE_SHARD.relativePath,
      );

    const preservedFile = path.join(
      environment.root,
      "preserved-shard",
    );

    await fs.rename(
      target,
      preservedFile,
    );

    await fs.writeFile(target, "");

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expect(inspection).toMatchObject({
      firestoreDataFileCount: 0,
      firestoreDataBytes: 0,
    });

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);

    await expectExternalPreserved();
  });
});

// --------------------------------------------------
// Restoring legitimate files
// --------------------------------------------------

describe("export file restoration compatibility", () => {
  it.each(ALL_EXPORT_FILES)(
    "accepts the export after restoring $name",
    async ({ relativePath }) => {
      const target =
        exportFile(relativePath);

      const preservedFile = path.join(
        environment.root,
        "preserved-export-file",
      );

      await fs.rename(
        target,
        preservedFile,
      );

      await createDirectoryRedirect(
        environment.externalDirectory,
        target,
      );

      await expectInvalidExport();

      // Remove only the junction itself.
      // Never recursively delete its target.

      await fs.unlink(target);

      await fs.rename(
        preservedFile,
        target,
      );

      await expectValidPopulatedExport();

      await expectOriginalExportPreserved();
      await expectExternalPreserved();
    },
  );
});

// --------------------------------------------------
// Normal export compatibility
// --------------------------------------------------

describe("legitimate export file compatibility", () => {
  it("accepts an unchanged populated export", async () => {
    await expectValidPopulatedExport();

    await expectOriginalExportPreserved();
    await expectExternalPreserved();
  });

  it("accepts a legitimate empty export without Firestore shards", async () => {
    const emptyDirectory = path.join(
      environment.root,
      "empty-export",
    );

    await createExportFixture(
      emptyDirectory,
      {
        auth: false,
        firestore: false,
      },
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const inspection =
      await inspectEmulatorExport(
        emptyDirectory,
      );

    expect(inspection).toMatchObject({
      state: EXPORT_STATES.EMPTY,
      valid: true,
      populated: false,
      authAccountCount: 0,
      firestoreDataFileCount: 0,
      firestoreDataBytes: 0,
      errors: [],
    });

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);

    await expectOriginalExportPreserved();
    await expectExternalPreserved();
  });

  it("produces consistent results across repeated read-only inspections", async () => {
    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const first =
      await expectValidPopulatedExport();

    const second =
      await expectValidPopulatedExport();

    const third =
      await expectValidPopulatedExport();

    expect(second).toEqual(first);
    expect(third).toEqual(first);

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);
  });
});