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
  createBackupName,
  createDirectoryManifest,
  areManifestsEqual,
  createEmulatorBackup,
  listEmulatorBackups,
} from "./backups.mjs";

import {
  inspectEmulatorExport,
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
// Test helpers
// --------------------------------------------------

function backup(overrides = {}) {
  return createEmulatorBackup({
    sourceDirectory:
      environment.sourceDirectory,

    backupDirectory:
      environment.backupDirectory,

    ...overrides,
  });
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

async function expectMissing(target) {
  await expect(
    fs.lstat(target),
  ).rejects.toMatchObject({
    code: "ENOENT",
  });
}

const UNSAFE_PATH_ERROR =
  /symbolic link|junction/i;

// --------------------------------------------------
// Backup source protection
// --------------------------------------------------

describe("backup source path protection", () => {
  it("rejects a redirected backup source containing a valid export", async () => {
    await createExportFixture(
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

    await expect(
      backup(),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectMissing(
      environment.backupDirectory,
    );

    await expectDirectoryUnchanged(
      environment.externalDirectory,
      before,
    );
  });

  it("rejects a backup source beneath a redirected ancestor", async () => {
    const actualSource = path.join(
      environment.externalDirectory,
      "saved-export",
    );

    await createExportFixture(
      actualSource,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    await expect(
      backup({
        sourceDirectory: path.join(
          environment.sourceDirectory,
          "saved-export",
        ),
      }),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectMissing(
      environment.backupDirectory,
    );

    await expectDirectoryUnchanged(
      environment.externalDirectory,
      before,
    );
  });

  it("rejects redirected authentication contents", async () => {
    await createExportFixture(
      environment.sourceDirectory,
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
        environment.root,
      );

    await expect(
      backup(),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("rejects redirected nested Firestore contents", async () => {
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
        environment.root,
      );

    await expect(
      backup(),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("rejects redirected source directories outside the required export structure", async () => {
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
        "unexpected-directory",
      ),
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      backup(),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });
});

// --------------------------------------------------
// Backup destination protection
// --------------------------------------------------

describe("backup destination path protection", () => {
  it("rejects a redirected backup destination", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.backupDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      backup(),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("rejects an existing destination beneath a redirected ancestor", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await fs.mkdir(
      path.join(
        environment.externalDirectory,
        "existing-backups",
      ),
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.backupDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      backup({
        backupDirectory: path.join(
          environment.backupDirectory,
          "existing-backups",
        ),
      }),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("rejects a missing destination beneath a redirected ancestor", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.backupDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      backup({
        backupDirectory: path.join(
          environment.backupDirectory,
          "missing-backups",
          "nested",
        ),
      }),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("preserves existing backup contents when a redirected source is rejected", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const existingBackup =
      await backup();

    await createExportFixture(
      environment.externalDirectory,
      {
        userId: "external-user",
      },
    );

    await fs.rm(
      environment.sourceDirectory,
      {
        recursive: true,
        force: true,
      },
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      backup(),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );

    const inspection =
      await inspectEmulatorExport(
        existingBackup.directory,
      );

    expect(inspection.valid).toBe(true);
  });
});

// --------------------------------------------------
// Directory overlap protection
// --------------------------------------------------

describe("backup directory overlap protection", () => {
  it("rejects identical source and destination directories", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      backup({
        backupDirectory:
          environment.sourceDirectory,
      }),
    ).rejects.toThrow(
      /separate|overlap/i,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("rejects a backup destination inside the source", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      backup({
        backupDirectory: path.join(
          environment.sourceDirectory,
          "nested-backups",
        ),
      }),
    ).rejects.toThrow(
      /separate|overlap/i,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("rejects a source inside the backup destination", async () => {
    const nestedSource = path.join(
      environment.backupDirectory,
      "incoming",
    );

    await createExportFixture(
      nestedSource,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      backup({
        sourceDirectory: nestedSource,
      }),
    ).rejects.toThrow(
      /separate|overlap/i,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("rejects a redirected destination pointing to the source", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createDirectoryRedirect(
      environment.sourceDirectory,
      environment.backupDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      backup(),
    ).rejects.toThrow(
      /symbolic link|junction|overlap/i,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });
});

// --------------------------------------------------
// Manifest path protection
// --------------------------------------------------

describe("directory manifest path protection", () => {
  it("rejects a redirected manifest root", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      createDirectoryManifest(
        environment.sourceDirectory,
      ),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("rejects a manifest root beneath a redirected ancestor", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      createDirectoryManifest(
        path.join(
          environment.sourceDirectory,
          "nested",
        ),
      ),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("rejects redirected directories inside a regular manifest root", async () => {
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
        "redirected-directory",
      ),
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      createDirectoryManifest(
        environment.sourceDirectory,
      ),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("rejects deeply nested redirected manifest directories", async () => {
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
        "all_namespaces",
        "all_kinds",
        "redirected-directory",
      ),
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      createDirectoryManifest(
        environment.sourceDirectory,
      ),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("continues generating deterministic manifests for regular directories", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      );

    const first =
      await createDirectoryManifest(
        environment.sourceDirectory,
      );

    const second =
      await createDirectoryManifest(
        environment.sourceDirectory,
      );

    expect(first.length).toBeGreaterThan(0);

    expect(
      areManifestsEqual(first, second),
    ).toBe(true);

    await expectDirectoryUnchanged(
      environment.sourceDirectory,
      before,
    );
  });
});

// --------------------------------------------------
// Backup discovery protection
// --------------------------------------------------

describe("backup discovery path protection", () => {
  it("rejects a redirected backup listing root", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.backupDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      listEmulatorBackups(
        environment.backupDirectory,
      ),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("rejects a listing root beneath a redirected ancestor", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.backupDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      listEmulatorBackups(
        path.join(
          environment.backupDirectory,
          "nested",
        ),
      ),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("does not list redirected entries as legitimate backups", async () => {
    await createExportFixture(
      environment.externalDirectory,
    );

    await fs.mkdir(
      environment.backupDirectory,
    );

    const redirectedBackupName =
      createBackupName();

    await createDirectoryRedirect(
      environment.externalDirectory,
      path.join(
        environment.backupDirectory,
        redirectedBackupName,
      ),
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const backups =
      await listEmulatorBackups(
        environment.backupDirectory,
      );

    expect(backups).toEqual([]);

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("lists legitimate backups while excluding redirected entries", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const legitimateBackup =
      await backup();

    await createExportFixture(
      environment.externalDirectory,
      {
        userId: "external-user",
      },
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      path.join(
        environment.backupDirectory,
        createBackupName(),
      ),
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const backups =
      await listEmulatorBackups(
        environment.backupDirectory,
      );

    expect(backups).toHaveLength(1);

    expect(backups[0]).toMatchObject({
      name: legitimateBackup.name,
      directory: legitimateBackup.directory,
      valid: true,
      populated: true,
    });

    await expectDirectoryUnchanged(
      environment.root,
      before,
    );
  });

  it("continues returning an empty list for a legitimate missing root", async () => {
    const backups =
      await listEmulatorBackups(
        environment.backupDirectory,
      );

    expect(backups).toEqual([]);

    await expectMissing(
      environment.backupDirectory,
    );
  });
});

// --------------------------------------------------
// Legitimate backup compatibility
// --------------------------------------------------

describe("legitimate backup path compatibility", () => {
  it("creates a verified backup in a missing regular destination", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    const sourceBefore =
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      );

    const externalBefore =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    const result = await backup();

    expect(result).toMatchObject({
      verified: true,
      populated: true,
      authAccountCount: 1,
      firestoreDataFileCount: 1,
    });

    const backupSnapshot =
      await captureFilesystemSnapshot(
        result.directory,
      );

    expect(backupSnapshot).toEqual(
      sourceBefore,
    );

    await expectDirectoryUnchanged(
      environment.sourceDirectory,
      sourceBefore,
    );

    await expectDirectoryUnchanged(
      environment.externalDirectory,
      externalBefore,
    );

    const entries = await fs.readdir(
      environment.backupDirectory,
    );

    expect(entries).toEqual([
      result.name,
    ]);
  });

  it("creates backups in deeply nested regular destinations", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const nestedDestination = path.join(
      environment.backupDirectory,
      "nested",
      "saved-backups",
    );

    const sourceBefore =
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      );

    const result = await backup({
      backupDirectory: nestedDestination,
    });

    expect(result.verified).toBe(true);

    expect(
      path.dirname(result.directory),
    ).toBe(nestedDestination);

    const backupSnapshot =
      await captureFilesystemSnapshot(
        result.directory,
      );

    expect(backupSnapshot).toEqual(
      sourceBefore,
    );

    await expectDirectoryUnchanged(
      environment.sourceDirectory,
      sourceBefore,
    );
  });

  it("preserves existing backups when creating additional backups", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const first = await backup();

    const firstBefore =
      await captureFilesystemSnapshot(
        first.directory,
      );

    const second = await backup();

    expect(second.verified).toBe(true);

    expect(second.directory).not.toBe(
      first.directory,
    );

    await expectDirectoryUnchanged(
      first.directory,
      firstBefore,
    );

    const backups =
      await listEmulatorBackups(
        environment.backupDirectory,
      );

    expect(backups).toHaveLength(2);

    expect(
      backups.every(item => item.valid),
    ).toBe(true);
  });

  it("continues supporting verified empty export backups", async () => {
    await createExportFixture(
      environment.sourceDirectory,
      {
        auth: false,
        firestore: false,
      },
    );

    const sourceBefore =
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      );

    const result = await backup();

    expect(result).toMatchObject({
      verified: true,
      populated: false,
      authAccountCount: 0,
      firestoreDataFileCount: 0,
    });

    const inspection =
      await inspectEmulatorExport(
        result.directory,
      );

    expect(inspection).toMatchObject({
      state: EXPORT_STATES.EMPTY,
      valid: true,
      populated: false,
    });

    const backupSnapshot =
      await captureFilesystemSnapshot(
        result.directory,
      );

    expect(backupSnapshot).toEqual(
      sourceBefore,
    );
  });
});