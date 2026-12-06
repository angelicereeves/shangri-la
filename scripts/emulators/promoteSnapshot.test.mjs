import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import {
  describe,
  expect,
  it,
  beforeEach,
  afterEach,
} from "vitest";

import {
  promoteEmulatorSnapshot,
  listPromotionWorkspaces,
  assertNoPendingPromotion,
} from "./promoteSnapshot.mjs";

import {
  createDirectoryManifest,
  areManifestsEqual,
  listEmulatorBackups,
} from "./backups.mjs";

import {
  inspectEmulatorExport,
} from "./persistence.mjs";

import {
  PROTECTION_CODES,
} from "./protection.mjs";

import {
  acquireOperationLock,
  inspectOperationLock,
  LOCK_ERROR_CODES,
} from "./operationLock.mjs";

let temporaryDirectory;
let sourceDirectory;
let dataDirectory;
let backupDirectory;
let stagingDirectory;

// --------------------------------------------------
// Export fixtures
// --------------------------------------------------

async function createExport(
  directory,
  {
    auth = true,
    firestore = true,
    userId = "test-user-001",
  } = {},
) {
  const authDirectory = path.join(
    directory,
    "auth_export",
  );

  const firestoreDirectory = path.join(
    directory,
    "firestore_export",
  );

  await fs.mkdir(authDirectory, {
    recursive: true,
  });

  await fs.mkdir(firestoreDirectory, {
    recursive: true,
  });

  await fs.writeFile(
    path.join(
      directory,
      "firebase-export-metadata.json",
    ),
    JSON.stringify({
      auth: {
        path: "auth_export",
      },

      firestore: {
        path: "firestore_export",
      },
    }),
  );

  await fs.writeFile(
    path.join(
      authDirectory,
      "accounts.json",
    ),
    JSON.stringify({
      users: auth
        ? [{ localId: userId }]
        : [],
    }),
  );

  await fs.writeFile(
    path.join(
      authDirectory,
      "config.json",
    ),
    JSON.stringify({}),
  );

  await fs.writeFile(
    path.join(
      firestoreDirectory,
      "firestore_export.overall_export_metadata",
    ),
    "test-metadata",
  );

  if (firestore) {
    const nestedDirectory = path.join(
      firestoreDirectory,
      "all_namespaces",
      "all_kinds",
    );

    await fs.mkdir(nestedDirectory, {
      recursive: true,
    });

    await fs.writeFile(
      path.join(
        nestedDirectory,
        "output-0",
      ),
      `firestore-data-${userId}`,
    );
  }
}

// --------------------------------------------------
// Test environment
// --------------------------------------------------

beforeEach(async () => {
  temporaryDirectory = await fs.mkdtemp(
    path.join(
      os.tmpdir(),
      "shangri-la-promote-snapshot-",
    ),
  );

  sourceDirectory = path.join(
    temporaryDirectory,
    "incoming",
  );

  dataDirectory = path.join(
    temporaryDirectory,
    "primary",
  );

  backupDirectory = path.join(
    temporaryDirectory,
    "backups",
  );

  stagingDirectory = path.join(
    temporaryDirectory,
    "staging",
  );
});

afterEach(async () => {
  if (temporaryDirectory) {
    await fs.rm(temporaryDirectory, {
      recursive: true,
      force: true,
    });
  }
});

// --------------------------------------------------
// Test helpers
// --------------------------------------------------

function promote(overrides = {}) {
  return promoteEmulatorSnapshot({
    sourceDirectory,
    dataDirectory,
    backupDirectory,
    stagingDirectory,
    ...overrides,
  });
}

async function expectMatchingDirectories(
  first,
  second,
) {
  const firstManifest =
    await createDirectoryManifest(first);

  const secondManifest =
    await createDirectoryManifest(second);

  expect(
    areManifestsEqual(
      firstManifest,
      secondManifest,
    ),
  ).toBe(true);
}

async function expectPrimaryUnchanged(
  originalManifest,
) {
  const currentManifest =
    await createDirectoryManifest(
      dataDirectory,
    );

  expect(
    areManifestsEqual(
      originalManifest,
      currentManifest,
    ),
  ).toBe(true);
}

async function expectNoPendingWorkspaces() {
  expect(
    await listPromotionWorkspaces(
      stagingDirectory,
    ),
  ).toEqual([]);
}

async function expectUnlocked() {
  const inspection =
    await inspectOperationLock(
      stagingDirectory,
    );

  expect(inspection.locked).toBe(false);
}

// --------------------------------------------------
// First-time persistence
// --------------------------------------------------

describe("first-time snapshot promotion", () => {
  it("promotes a populated first snapshot", async () => {
    await createExport(sourceDirectory);

    const result = await promote();

    expect(result.promoted).toBe(true);
    expect(result.verified).toBe(true);
    expect(result.replacedExisting).toBe(false);
    expect(result.backup).toBeNull();

    expect(
      result.inspection.populated,
    ).toBe(true);

    expect(
      result.inspection.authAccountCount,
    ).toBe(1);

    await expectMatchingDirectories(
      sourceDirectory,
      dataDirectory,
    );
  });

  it("permits a valid empty first snapshot", async () => {
    await createExport(sourceDirectory, {
      auth: false,
      firestore: false,
    });

    const result = await promote();

    expect(result.promoted).toBe(true);
    expect(result.inspection.valid).toBe(true);
    expect(result.inspection.populated).toBe(false);
    expect(result.backup).toBeNull();
  });

  it("does not create unnecessary first-time backups", async () => {
    await createExport(sourceDirectory);

    await promote();

    expect(
      await listEmulatorBackups(
        backupDirectory,
      ),
    ).toEqual([]);
  });

  it("removes its workspace after successful promotion", async () => {
    await createExport(sourceDirectory);

    const result = await promote();

    expect(result.warnings).toEqual([]);

    await expectNoPendingWorkspaces();
    await expectUnlocked();
  });

  it("preserves the incoming export", async () => {
    await createExport(sourceDirectory);

    const before =
      await createDirectoryManifest(
        sourceDirectory,
      );

    await promote();

    const after =
      await createDirectoryManifest(
        sourceDirectory,
      );

    expect(
      areManifestsEqual(before, after),
    ).toBe(true);
  });
});

// --------------------------------------------------
// Existing snapshot replacement
// --------------------------------------------------

describe("existing snapshot replacement", () => {
  it("replaces an existing populated snapshot", async () => {
    await createExport(dataDirectory, {
      userId: "original-user",
    });

    await createExport(sourceDirectory, {
      userId: "replacement-user",
    });

    const result = await promote();

    expect(result.promoted).toBe(true);
    expect(result.verified).toBe(true);
    expect(result.replacedExisting).toBe(true);
    expect(result.backup).not.toBeNull();

    await expectMatchingDirectories(
      sourceDirectory,
      dataDirectory,
    );
  });

  it("preserves the exact original snapshot in a backup", async () => {
    await createExport(dataDirectory, {
      userId: "original-user",
    });

    await createExport(sourceDirectory, {
      userId: "replacement-user",
    });

    const originalManifest =
      await createDirectoryManifest(
        dataDirectory,
      );

    const result = await promote();

    const backupManifest =
      await createDirectoryManifest(
        result.backup.directory,
      );

    expect(
      areManifestsEqual(
        originalManifest,
        backupManifest,
      ),
    ).toBe(true);

    expect(result.backup.verified).toBe(true);
  });

  it("permits populated data to replace an empty snapshot", async () => {
    await createExport(dataDirectory, {
      auth: false,
      firestore: false,
    });

    await createExport(sourceDirectory);

    const result = await promote();

    expect(result.replacedExisting).toBe(true);
    expect(result.inspection.populated).toBe(true);
    expect(result.backup.populated).toBe(false);
  });

  it("permits an empty snapshot to replace an empty snapshot", async () => {
    await createExport(dataDirectory, {
      auth: false,
      firestore: false,
    });

    await createExport(sourceDirectory, {
      auth: false,
      firestore: false,
    });

    const result = await promote();

    expect(result.promoted).toBe(true);
    expect(result.inspection.populated).toBe(false);
    expect(result.backup).not.toBeNull();
  });

  it("retains previous backups across repeated promotions", async () => {
    await createExport(dataDirectory, {
      userId: "original-user",
    });

    await createExport(sourceDirectory, {
      userId: "second-user",
    });

    const first = await promote();

    await createExport(sourceDirectory, {
      userId: "third-user",
    });

    const second = await promote();

    expect(first.backup.directory).not.toBe(
      second.backup.directory,
    );

    const backups =
      await listEmulatorBackups(
        backupDirectory,
      );

    expect(backups).toHaveLength(2);

    expect(
      backups.every(
        (backup) => backup.valid,
      ),
    ).toBe(true);

    await expectMatchingDirectories(
      sourceDirectory,
      dataDirectory,
    );
  });

  it("cleans up successful replacement workspaces", async () => {
    await createExport(dataDirectory);
    await createExport(sourceDirectory);

    const result = await promote();

    expect(result.warnings).toEqual([]);

    await expectNoPendingWorkspaces();
    await expectUnlocked();
  });

  it("supports incoming exports inside staging", async () => {
    const nestedSource = path.join(
      stagingDirectory,
      "incoming-export",
    );

    await createExport(nestedSource);

    const result = await promote({
      sourceDirectory: nestedSource,
    });

    expect(result.promoted).toBe(true);

    await expectMatchingDirectories(
      nestedSource,
      dataDirectory,
    );

    await expectNoPendingWorkspaces();
  });
});

// --------------------------------------------------
// Replacement protection
// --------------------------------------------------

describe("promotion replacement protection", () => {
  it("blocks empty replacement of populated data", async () => {
    await createExport(dataDirectory);

    await createExport(sourceDirectory, {
      auth: false,
      firestore: false,
    });

    const originalManifest =
      await createDirectoryManifest(
        dataDirectory,
      );

    await expect(
      promote(),
    ).rejects.toMatchObject({
      code:
        PROTECTION_CODES.EMPTY_REPLACEMENT,
    });

    await expectPrimaryUnchanged(
      originalManifest,
    );

    await expectNoPendingWorkspaces();
    await expectUnlocked();
  });

  it("blocks complete authentication data loss", async () => {
    await createExport(dataDirectory);

    await createExport(sourceDirectory, {
      auth: false,
      firestore: true,
    });

    const originalManifest =
      await createDirectoryManifest(
        dataDirectory,
      );

    await expect(
      promote(),
    ).rejects.toMatchObject({
      code:
        PROTECTION_CODES.AUTH_DATA_LOSS,
    });

    await expectPrimaryUnchanged(
      originalManifest,
    );
  });

  it("blocks complete Firestore data loss", async () => {
    await createExport(dataDirectory);

    await createExport(sourceDirectory, {
      auth: true,
      firestore: false,
    });

    const originalManifest =
      await createDirectoryManifest(
        dataDirectory,
      );

    await expect(
      promote(),
    ).rejects.toMatchObject({
      code:
        PROTECTION_CODES.FIRESTORE_DATA_LOSS,
    });

    await expectPrimaryUnchanged(
      originalManifest,
    );
  });

  it("preserves an invalid existing snapshot", async () => {
    await createExport(dataDirectory);
    await createExport(sourceDirectory);

    await fs.unlink(
      path.join(
        dataDirectory,
        "auth_export",
        "accounts.json",
      ),
    );

    const originalManifest =
      await createDirectoryManifest(
        dataDirectory,
      );

    await expect(
      promote(),
    ).rejects.toMatchObject({
      code:
        PROTECTION_CODES.INVALID_EXISTING,
    });

    await expectPrimaryUnchanged(
      originalManifest,
    );

    await expectNoPendingWorkspaces();
    await expectUnlocked();
  });

  it("preserves existing data when incoming data is invalid", async () => {
    await createExport(dataDirectory);
    await createExport(sourceDirectory);

    await fs.unlink(
      path.join(
        sourceDirectory,
        "auth_export",
        "accounts.json",
      ),
    );

    const originalManifest =
      await createDirectoryManifest(
        dataDirectory,
      );

    await expect(
      promote(),
    ).rejects.toThrow(
      "Invalid emulator export",
    );

    await expectPrimaryUnchanged(
      originalManifest,
    );

    await expectUnlocked();
  });

  it("does not create backups for rejected replacements", async () => {
    await createExport(dataDirectory);

    await createExport(sourceDirectory, {
      auth: false,
      firestore: false,
    });

    await expect(
      promote(),
    ).rejects.toThrow();

    expect(
      await listEmulatorBackups(
        backupDirectory,
      ),
    ).toEqual([]);
  });

  it("does not create primary data from an invalid first export", async () => {
    await expect(
      promote(),
    ).rejects.toThrow(
      "Invalid emulator export",
    );

    const inspection =
      await inspectEmulatorExport(
        dataDirectory,
      );

    expect(inspection.exists).toBe(false);

    await expectUnlocked();
  });
});

// --------------------------------------------------
// Backup failure protection
// --------------------------------------------------

describe("promotion backup failure protection", () => {
  it("preserves primary data when the backup location is unusable", async () => {
    await createExport(dataDirectory);
    await createExport(sourceDirectory);

    await fs.writeFile(
      backupDirectory,
      "not-a-directory",
    );

    const originalManifest =
      await createDirectoryManifest(
        dataDirectory,
      );

    await expect(
      promote(),
    ).rejects.toThrow();

    await expectPrimaryUnchanged(
      originalManifest,
    );

    expect(
      await fs.readFile(
        backupDirectory,
        "utf8",
      ),
    ).toBe("not-a-directory");

    await expectNoPendingWorkspaces();
    await expectUnlocked();
  });
});

// --------------------------------------------------
// Operation coordination
// --------------------------------------------------

describe("promotion operation coordination", () => {
  it("rejects promotion while another operation holds the lock", async () => {
    await createExport(sourceDirectory);

    const lock =
      await acquireOperationLock({
        stagingDirectory,
        operation: "existing-operation",
      });

    try {
      await expect(
        promote(),
      ).rejects.toMatchObject({
        code:
          LOCK_ERROR_CODES.ALREADY_LOCKED,
      });

      const inspection =
        await inspectOperationLock(
          stagingDirectory,
        );

      expect(
        inspection.owner.operation,
      ).toBe("existing-operation");
    } finally {
      await lock.release();
    }
  });

  it("allows only one simultaneous promotion", async () => {
    await createExport(sourceDirectory);

    const results =
      await Promise.allSettled([
        promote(),
        promote(),
      ]);

    const successful = results.filter(
      (result) =>
        result.status === "fulfilled",
    );

    const rejected = results.filter(
      (result) =>
        result.status === "rejected",
    );

    expect(successful).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    expect(rejected[0].reason.code).toBe(
      LOCK_ERROR_CODES.ALREADY_LOCKED,
    );

    await expectMatchingDirectories(
      sourceDirectory,
      dataDirectory,
    );

    await expectUnlocked();
  });

  it("permits another promotion after a rejected replacement", async () => {
    await createExport(dataDirectory);

    await createExport(sourceDirectory, {
      auth: false,
      firestore: false,
    });

    await expect(
      promote(),
    ).rejects.toThrow();

    await createExport(sourceDirectory);

    const result = await promote();

    expect(result.promoted).toBe(true);

    await expectUnlocked();
  });
});

// --------------------------------------------------
// Interrupted promotion protection
// --------------------------------------------------

describe("pending promotion protection", () => {
  it("reports no pending workspaces when staging is missing", async () => {
    expect(
      await listPromotionWorkspaces(
        stagingDirectory,
      ),
    ).toEqual([]);
  });

  it("ignores unrelated staging directories", async () => {
    await fs.mkdir(
      path.join(
        stagingDirectory,
        "incoming-export",
      ),
      {
        recursive: true,
      },
    );

    expect(
      await listPromotionWorkspaces(
        stagingDirectory,
      ),
    ).toEqual([]);
  });

  it("discovers unresolved promotion workspaces", async () => {
    const workspace = path.join(
      stagingDirectory,
      "promotion-interrupted",
    );

    await fs.mkdir(workspace, {
      recursive: true,
    });

    expect(
      await listPromotionWorkspaces(
        stagingDirectory,
      ),
    ).toEqual([workspace]);
  });

  it("rejects unresolved promotion workspaces", async () => {
    const workspace = path.join(
      stagingDirectory,
      "promotion-interrupted",
    );

    await fs.mkdir(workspace, {
      recursive: true,
    });

    await expect(
      assertNoPendingPromotion(
        stagingDirectory,
      ),
    ).rejects.toMatchObject({
      code: "pending-promotion",
      workspaces: [workspace],
    });
  });

  it("preserves recovery data and blocks new promotion", async () => {
    await createExport(dataDirectory);
    await createExport(sourceDirectory);

    const originalManifest =
      await createDirectoryManifest(
        dataDirectory,
      );

    const workspace = path.join(
      stagingDirectory,
      "promotion-interrupted",
    );

    await fs.mkdir(workspace, {
      recursive: true,
    });

    const recoveryFile = path.join(
      workspace,
      "recovery.txt",
    );

    await fs.writeFile(
      recoveryFile,
      "preserve-recovery-data",
    );

    await expect(
      promote(),
    ).rejects.toMatchObject({
      code: "pending-promotion",
    });

    await expectPrimaryUnchanged(
      originalManifest,
    );

    expect(
      await fs.readFile(
        recoveryFile,
        "utf8",
      ),
    ).toBe("preserve-recovery-data");

    await expectUnlocked();
  });
});

// --------------------------------------------------
// Directory protection
// --------------------------------------------------

describe("promotion directory protection", () => {
  it("rejects a missing source argument", async () => {
    await expect(
      promote({
        sourceDirectory: undefined,
      }),
    ).rejects.toThrow(
      "An incoming snapshot directory is required",
    );
  });

  it("rejects the primary directory as its own source", async () => {
    await expect(
      promote({
        sourceDirectory: dataDirectory,
      }),
    ).rejects.toThrow(
      "must not overlap",
    );
  });

  it("rejects overlapping primary and backup directories", async () => {
    await expect(
      promote({
        backupDirectory: path.join(
          dataDirectory,
          "backups",
        ),
      }),
    ).rejects.toThrow(
      "must not overlap",
    );
  });

  it("rejects overlapping primary and staging directories", async () => {
    await expect(
      promote({
        stagingDirectory: path.join(
          dataDirectory,
          "staging",
        ),
      }),
    ).rejects.toThrow(
      "must not overlap",
    );
  });

  it("rejects overlapping backup and staging directories", async () => {
    await expect(
      promote({
        stagingDirectory: path.join(
          backupDirectory,
          "staging",
        ),
      }),
    ).rejects.toThrow(
      "must not overlap",
    );
  });

  it("rejects incoming sources inside the backup directory", async () => {
    await expect(
      promote({
        sourceDirectory: path.join(
          backupDirectory,
          "incoming",
        ),
      }),
    ).rejects.toThrow(
      "must not overlap",
    );
  });

  it("rejects staging inside the incoming snapshot", async () => {
    await expect(
      promote({
        stagingDirectory: path.join(
          sourceDirectory,
          "staging",
        ),
      }),
    ).rejects.toThrow(
      "cannot be inside",
    );
  });

  it("does not acquire a lock for invalid directory relationships", async () => {
    await expect(
      promote({
        sourceDirectory: dataDirectory,
      }),
    ).rejects.toThrow();

    await expect(
      fs.stat(stagingDirectory),
    ).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});