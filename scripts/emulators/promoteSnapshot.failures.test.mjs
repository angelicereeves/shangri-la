import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import {
  describe,
  expect,
  it,
  vi,
  beforeEach,
  afterEach,
} from "vitest";

import {
  promoteEmulatorSnapshot,
  listPromotionWorkspaces,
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
  inspectOperationLock,
} from "./operationLock.mjs";

// --------------------------------------------------
// Original filesystem operations
// --------------------------------------------------

const originalRename = fs.rename.bind(fs);
const originalRemove = fs.rm.bind(fs);
const originalCopy = fs.cp.bind(fs);

// --------------------------------------------------
// Test environment
// --------------------------------------------------

let temporaryDirectory;
let sourceDirectory;
let dataDirectory;
let backupDirectory;
let stagingDirectory;

let originalManifest;
let incomingManifest;

// --------------------------------------------------
// Export fixtures
// --------------------------------------------------

async function createExport(
  directory,
  userId,
) {
  const authDirectory = path.join(
    directory,
    "auth_export",
  );

  const firestoreDirectory = path.join(
    directory,
    "firestore_export",
  );

  const nestedDirectory = path.join(
    firestoreDirectory,
    "all_namespaces",
    "all_kinds",
  );

  await fs.mkdir(authDirectory, {
    recursive: true,
  });

  await fs.mkdir(nestedDirectory, {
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
      users: [
        { localId: userId },
      ],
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

  await fs.writeFile(
    path.join(
      nestedDirectory,
      "output-0",
    ),
    `firestore-data-${userId}`,
  );
}

// --------------------------------------------------
// Test lifecycle
// --------------------------------------------------

beforeEach(async () => {
  temporaryDirectory = await fs.mkdtemp(
    path.join(
      os.tmpdir(),
      "shangri-la-promotion-failures-",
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

  await createExport(
    dataDirectory,
    "original-user",
  );

  await createExport(
    sourceDirectory,
    "incoming-user",
  );

  originalManifest =
    await createDirectoryManifest(
      dataDirectory,
    );

  incomingManifest =
    await createDirectoryManifest(
      sourceDirectory,
    );
});

afterEach(async () => {
  vi.restoreAllMocks();

  if (temporaryDirectory) {
    await originalRemove(
      temporaryDirectory,
      {
        recursive: true,
        force: true,
      },
    );
  }
});

// --------------------------------------------------
// Test helpers
// --------------------------------------------------

function promote() {
  return promoteEmulatorSnapshot({
    sourceDirectory,
    dataDirectory,
    backupDirectory,
    stagingDirectory,
  });
}

function createFilesystemError(
  message,
  code = "EIO",
) {
  const error = new Error(message);

  error.code = code;

  return error;
}

function isPreparedPromotion(
  source,
  destination,
) {
  return (
    path.basename(source) === "prepared" &&
    destination === dataDirectory
  );
}

function isOriginalMove(
  source,
  destination,
) {
  return (
    source === dataDirectory &&
    path.basename(destination) === "rollback"
  );
}

function isRollbackMove(
  source,
  destination,
) {
  return (
    path.basename(source) === "rollback" &&
    destination === dataDirectory
  );
}

function isWorkspace(target) {
  return (
    path.dirname(target) === stagingDirectory &&
    path.basename(target).startsWith(
      "promotion-",
    )
  );
}

async function expectManifest(
  directory,
  expectedManifest,
) {
  const actualManifest =
    await createDirectoryManifest(
      directory,
    );

  expect(
    areManifestsEqual(
      expectedManifest,
      actualManifest,
    ),
  ).toBe(true);
}

async function expectOriginalPreserved() {
  await expectManifest(
    dataDirectory,
    originalManifest,
  );
}

async function expectIncomingPreserved() {
  await expectManifest(
    sourceDirectory,
    incomingManifest,
  );
}

async function expectBackupPreserved() {
  const backups =
    await listEmulatorBackups(
      backupDirectory,
    );

  expect(backups).toHaveLength(1);
  expect(backups[0].valid).toBe(true);

  await expectManifest(
    backups[0].directory,
    originalManifest,
  );

  return backups[0];
}

async function expectUnlocked() {
  const inspection =
    await inspectOperationLock(
      stagingDirectory,
    );

  expect(inspection.locked).toBe(false);
}

async function expectNoWorkspaces() {
  expect(
    await listPromotionWorkspaces(
      stagingDirectory,
    ),
  ).toEqual([]);
}

async function captureFailure(callback) {
  try {
    await callback();
  } catch (error) {
    return error;
  }

  throw new Error(
    "Expected the operation to fail.",
  );
}

async function corruptPromotedSnapshot() {
  await fs.writeFile(
    path.join(
      dataDirectory,
      "auth_export",
      "accounts.json",
    ),
    JSON.stringify({
      users: [
        { localId: "corrupted-user" },
      ],
    }),
  );
}

// --------------------------------------------------
// Preparation failures
// --------------------------------------------------

describe("snapshot preparation failures", () => {
  it("preserves the primary snapshot when preparation copying fails", async () => {
    vi.spyOn(fs, "cp").mockImplementation(
      async (source, destination, options) => {
        if (
          path.dirname(source) ===
          sourceDirectory
        ) {
          throw createFilesystemError(
            "Simulated preparation copy failure.",
          );
        }

        return originalCopy(
          source,
          destination,
          options,
        );
      },
    );

    await expect(
      promote(),
    ).rejects.toThrow(
      "Simulated preparation copy failure.",
    );

    await expectOriginalPreserved();
    await expectIncomingPreserved();
    await expectNoWorkspaces();
    await expectUnlocked();
  });

  it("preserves the primary snapshot when backup copying fails", async () => {
    vi.spyOn(fs, "cp").mockImplementation(
      async (source, destination, options) => {
        if (
          path.dirname(source) ===
          dataDirectory
        ) {
          throw createFilesystemError(
            "Simulated backup copy failure.",
          );
        }

        return originalCopy(
          source,
          destination,
          options,
        );
      },
    );

    await expect(
      promote(),
    ).rejects.toThrow(
      "Simulated backup copy failure.",
    );

    await expectOriginalPreserved();
    await expectIncomingPreserved();
    await expectNoWorkspaces();
    await expectUnlocked();

    expect(
      await listEmulatorBackups(
        backupDirectory,
      ),
    ).toEqual([]);

    expect(
      await fs.readdir(backupDirectory),
    ).toEqual([]);
  });
});

// --------------------------------------------------
// Original snapshot movement failures
// --------------------------------------------------

describe("original snapshot movement failures", () => {
  it("preserves primary data when moving the original snapshot fails", async () => {
    vi.spyOn(fs, "rename").mockImplementation(
      async (source, destination) => {
        if (
          isOriginalMove(
            source,
            destination,
          )
        ) {
          throw createFilesystemError(
            "Simulated original move failure.",
          );
        }

        return originalRename(
          source,
          destination,
        );
      },
    );

    await expect(
      promote(),
    ).rejects.toThrow(
      "Simulated original move failure.",
    );

    await expectOriginalPreserved();
    await expectIncomingPreserved();
    await expectBackupPreserved();
    await expectNoWorkspaces();
    await expectUnlocked();
  });
});

// --------------------------------------------------
// Replacement movement failures
// --------------------------------------------------

describe("replacement movement failures", () => {
  it("restores the original snapshot when replacement promotion fails", async () => {
    vi.spyOn(fs, "rename").mockImplementation(
      async (source, destination) => {
        if (
          isPreparedPromotion(
            source,
            destination,
          )
        ) {
          throw createFilesystemError(
            "Simulated replacement move failure.",
          );
        }

        return originalRename(
          source,
          destination,
        );
      },
    );

    await expect(
      promote(),
    ).rejects.toMatchObject({
      code: "promotion-rolled-back",
    });

    await expectOriginalPreserved();
    await expectIncomingPreserved();
    await expectBackupPreserved();
    await expectUnlocked();
  });

  it("preserves the prepared replacement after rollback", async () => {
    vi.spyOn(fs, "rename").mockImplementation(
      async (source, destination) => {
        if (
          isPreparedPromotion(
            source,
            destination,
          )
        ) {
          throw createFilesystemError(
            "Simulated replacement move failure.",
          );
        }

        return originalRename(
          source,
          destination,
        );
      },
    );

    const error =
      await captureFailure(promote);

    expect(error.code).toBe(
      "promotion-rolled-back",
    );

    await expectManifest(
      path.join(
        error.workspaceDirectory,
        "prepared",
      ),
      incomingManifest,
    );

    expect(
      await listPromotionWorkspaces(
        stagingDirectory,
      ),
    ).toEqual([
      error.workspaceDirectory,
    ]);
  });

  it("blocks subsequent promotion after a recovered failure", async () => {
    const renameSpy = vi
      .spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          if (
            isPreparedPromotion(
              source,
              destination,
            )
          ) {
            throw createFilesystemError(
              "Simulated replacement move failure.",
            );
          }

          return originalRename(
            source,
            destination,
          );
        },
      );

    await expect(
      promote(),
    ).rejects.toMatchObject({
      code: "promotion-rolled-back",
    });

    renameSpy.mockRestore();

    await expect(
      promote(),
    ).rejects.toMatchObject({
      code: "pending-promotion",
    });

    await expectOriginalPreserved();
    await expectUnlocked();
  });
});

// --------------------------------------------------
// Post-promotion verification failures
// --------------------------------------------------

describe("post-promotion verification failures", () => {
  it("restores original data when promoted contents fail integrity verification", async () => {
    vi.spyOn(fs, "rename").mockImplementation(
      async (source, destination) => {
        await originalRename(
          source,
          destination,
        );

        if (
          isPreparedPromotion(
            source,
            destination,
          )
        ) {
          await corruptPromotedSnapshot();
        }
      },
    );

    await expect(
      promote(),
    ).rejects.toMatchObject({
      code: "promotion-rolled-back",
    });

    await expectOriginalPreserved();
    await expectIncomingPreserved();
    await expectBackupPreserved();
    await expectUnlocked();
  });

  it("preserves the failed replacement for investigation", async () => {
    vi.spyOn(fs, "rename").mockImplementation(
      async (source, destination) => {
        await originalRename(
          source,
          destination,
        );

        if (
          isPreparedPromotion(
            source,
            destination,
          )
        ) {
          await corruptPromotedSnapshot();
        }
      },
    );

    const error =
      await captureFailure(promote);

    expect(error.code).toBe(
      "promotion-rolled-back",
    );

    const failedDirectory = path.join(
      error.workspaceDirectory,
      "failed-replacement",
    );

    const accounts = JSON.parse(
      await fs.readFile(
        path.join(
          failedDirectory,
          "auth_export",
          "accounts.json",
        ),
        "utf8",
      ),
    );

    expect(accounts.users).toEqual([
      { localId: "corrupted-user" },
    ]);

    await expectOriginalPreserved();
  });

  it("restores the missing-primary state after a failed first promotion", async () => {
    await originalRemove(
      dataDirectory,
      {
        recursive: true,
        force: true,
      },
    );

    vi.spyOn(fs, "rename").mockImplementation(
      async (source, destination) => {
        await originalRename(
          source,
          destination,
        );

        if (
          isPreparedPromotion(
            source,
            destination,
          )
        ) {
          await corruptPromotedSnapshot();
        }
      },
    );

    const error =
      await captureFailure(promote);

    expect(error.code).toBe(
      "promotion-rolled-back",
    );

    const inspection =
      await inspectEmulatorExport(
        dataDirectory,
      );

    expect(inspection.exists).toBe(false);

    expect(
      await listEmulatorBackups(
        backupDirectory,
      ),
    ).toEqual([]);

    expect(
      (
        await fs.stat(
          path.join(
            error.workspaceDirectory,
            "failed-replacement",
          ),
        )
      ).isDirectory(),
    ).toBe(true);

    await expectIncomingPreserved();
    await expectUnlocked();
  });
});

// --------------------------------------------------
// Rollback failures
// --------------------------------------------------

describe("rollback failure preservation", () => {
  it("preserves the original rollback copy when restoration fails", async () => {
    vi.spyOn(fs, "rename").mockImplementation(
      async (source, destination) => {
        if (
          isPreparedPromotion(
            source,
            destination,
          )
        ) {
          throw createFilesystemError(
            "Simulated promotion failure.",
          );
        }

        if (
          isRollbackMove(
            source,
            destination,
          )
        ) {
          throw createFilesystemError(
            "Simulated rollback failure.",
          );
        }

        return originalRename(
          source,
          destination,
        );
      },
    );

    const error =
      await captureFailure(promote);

    expect(error).toBeInstanceOf(
      AggregateError,
    );

    expect(error.code).toBe(
      "rollback-failed",
    );

    await expectManifest(
      path.join(
        error.workspaceDirectory,
        "rollback",
      ),
      originalManifest,
    );

    await expectManifest(
      path.join(
        error.workspaceDirectory,
        "prepared",
      ),
      incomingManifest,
    );

    await expectIncomingPreserved();
    await expectBackupPreserved();
    await expectUnlocked();
  });

  it("reports both promotion and rollback errors", async () => {
    vi.spyOn(fs, "rename").mockImplementation(
      async (source, destination) => {
        if (
          isPreparedPromotion(
            source,
            destination,
          )
        ) {
          throw createFilesystemError(
            "Original promotion error.",
          );
        }

        if (
          isRollbackMove(
            source,
            destination,
          )
        ) {
          throw createFilesystemError(
            "Original rollback error.",
          );
        }

        return originalRename(
          source,
          destination,
        );
      },
    );

    const error =
      await captureFailure(promote);

    expect(error.errors).toHaveLength(2);

    expect(
      error.errors[0].message,
    ).toBe(
      "Original promotion error.",
    );

    expect(
      error.errors[1].message,
    ).toBe(
      "Original rollback error.",
    );

    expect(
      error.workspaceDirectory,
    ).toBeTruthy();

    expect(
      error.backupDirectory,
    ).toBeTruthy();

    await expectManifest(
      error.backupDirectory,
      originalManifest,
    );
  });

  it("blocks further promotion when rollback has failed", async () => {
    const renameSpy = vi
      .spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          if (
            isPreparedPromotion(
              source,
              destination,
            ) ||
            isRollbackMove(
              source,
              destination,
            )
          ) {
            throw createFilesystemError(
              "Simulated rename failure.",
            );
          }

          return originalRename(
            source,
            destination,
          );
        },
      );

    await expect(
      promote(),
    ).rejects.toMatchObject({
      code: "rollback-failed",
    });

    renameSpy.mockRestore();

    await expect(
      promote(),
    ).rejects.toMatchObject({
      code: "pending-promotion",
    });

    await expectBackupPreserved();
  });

  it("preserves both snapshots when the failed replacement cannot be moved aside", async () => {
    vi.spyOn(fs, "rename").mockImplementation(
      async (source, destination) => {
        if (
          source === dataDirectory &&
          path.basename(destination) ===
            "failed-replacement"
        ) {
          throw createFilesystemError(
            "Simulated failed-replacement move error.",
          );
        }

        await originalRename(
          source,
          destination,
        );

        if (
          isPreparedPromotion(
            source,
            destination,
          )
        ) {
          await corruptPromotedSnapshot();
        }
      },
    );

    const error =
      await captureFailure(promote);

    expect(error.code).toBe(
      "rollback-failed",
    );

    await expectManifest(
      path.join(
        error.workspaceDirectory,
        "rollback",
      ),
      originalManifest,
    );

    const accounts = JSON.parse(
      await fs.readFile(
        path.join(
          dataDirectory,
          "auth_export",
          "accounts.json",
        ),
        "utf8",
      ),
    );

    expect(accounts.users).toEqual([
      { localId: "corrupted-user" },
    ]);

    await expectBackupPreserved();
    await expectIncomingPreserved();
  });
});

// --------------------------------------------------
// Cleanup failures
// --------------------------------------------------

describe("promotion cleanup failures", () => {
  it("does not roll back a verified promotion when cleanup fails", async () => {
    vi.spyOn(fs, "rm").mockImplementation(
      async (target, options) => {
        if (isWorkspace(target)) {
          throw createFilesystemError(
            "Simulated workspace cleanup failure.",
            "EPERM",
          );
        }

        return originalRemove(
          target,
          options,
        );
      },
    );

    const result = await promote();

    expect(result.promoted).toBe(true);
    expect(result.verified).toBe(true);
    expect(result.warnings).toHaveLength(1);

    expect(result.warnings[0]).toContain(
      "Promotion succeeded",
    );

    await expectManifest(
      dataDirectory,
      incomingManifest,
    );

    await expectBackupPreserved();
    await expectIncomingPreserved();
    await expectUnlocked();
  });

  it("preserves the rollback workspace when successful cleanup fails", async () => {
    vi.spyOn(fs, "rm").mockImplementation(
      async (target, options) => {
        if (isWorkspace(target)) {
          throw createFilesystemError(
            "Simulated workspace cleanup failure.",
          );
        }

        return originalRemove(
          target,
          options,
        );
      },
    );

    await promote();

    const workspaces =
      await listPromotionWorkspaces(
        stagingDirectory,
      );

    expect(workspaces).toHaveLength(1);

    await expectManifest(
      path.join(
        workspaces[0],
        "rollback",
      ),
      originalManifest,
    );

    await expectManifest(
      dataDirectory,
      incomingManifest,
    );
  });

  it("preserves both operation and cleanup errors before promotion", async () => {
    vi.spyOn(fs, "rename").mockImplementation(
      async (source, destination) => {
        if (
          isOriginalMove(
            source,
            destination,
          )
        ) {
          throw createFilesystemError(
            "Simulated original move failure.",
          );
        }

        return originalRename(
          source,
          destination,
        );
      },
    );

    vi.spyOn(fs, "rm").mockImplementation(
      async (target, options) => {
        if (isWorkspace(target)) {
          throw createFilesystemError(
            "Simulated cleanup failure.",
          );
        }

        return originalRemove(
          target,
          options,
        );
      },
    );

    const error =
      await captureFailure(promote);

    expect(error).toBeInstanceOf(
      AggregateError,
    );

    expect(error.errors).toHaveLength(2);

    expect(
      error.errors[0].message,
    ).toBe(
      "Simulated original move failure.",
    );

    expect(
      error.errors[1].message,
    ).toBe(
      "Simulated cleanup failure.",
    );

    await expectOriginalPreserved();
    await expectBackupPreserved();
    await expectIncomingPreserved();
    await expectUnlocked();

    expect(
      await listPromotionWorkspaces(
        stagingDirectory,
      ),
    ).toHaveLength(1);
  });
});