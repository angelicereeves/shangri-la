import fs from "node:fs/promises";
import path from "node:path";

import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
} from "vitest";

import {
  withOperationLock,
  inspectOperationLock,
  LOCK_ERROR_CODES,
} from "./operationLock.mjs";

import {
  promoteEmulatorSnapshot,
  listPromotionWorkspaces,
} from "./promoteSnapshot.mjs";

import {
  inspectEmulatorExport,
} from "./persistence.mjs";

import {
  createDirectoryManifest,
} from "./backups.mjs";

import {
  inspectEmulatorRecovery,
} from "./recovery.mjs";

import {
  createPathTestEnvironment,
  createExportFixture,
  captureFilesystemSnapshot,
  cleanupPathTestEnvironment,
} from "./testing/pathFixtures.mjs";

let environment;

beforeEach(async () => {
  environment = await createPathTestEnvironment();
});

afterEach(async () => {
  vi.restoreAllMocks();

  await cleanupPathTestEnvironment(environment);

  environment = undefined;
});

function lockOptions() {
  return {
    stagingDirectory: environment.stagingDirectory,
    operation: "completion-test",
  };
}

function promotionOptions() {
  return {
    sourceDirectory: environment.sourceDirectory,
    dataDirectory: environment.dataDirectory,
    backupDirectory: environment.backupDirectory,
    stagingDirectory: environment.stagingDirectory,
  };
}

async function createPromotionFixtures() {
  await createExportFixture(
    environment.dataDirectory,
    { userId: "original-user" },
  );

  await createExportFixture(
    environment.sourceDirectory,
    { userId: "replacement-user" },
  );
}

describe("managed operation completion", () => {
  it("returns the original result after successful release", async () => {
    const expected = {
      completed: true,
      value: 42,
    };

    const result = await withOperationLock(
      lockOptions(),
      async () => expected,
    );

    expect(result).toBe(expected);

    const inspection = await inspectOperationLock(
      environment.stagingDirectory,
    );

    expect(inspection.locked).toBe(false);
  });

  it("preserves the completed result when release fails", async () => {
    const expected = {
      completed: true,
      value: 42,
    };

    await expect(
      withOperationLock(
        lockOptions(),
        async (lock) => {
          await fs.writeFile(
            path.join(lock.directory, "evidence.txt"),
            "Preserve this file.",
          );

          return expected;
        },
      ),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.RELEASE_FAILED_AFTER_SUCCESS,

      operationCompleted: true,
      operationResult: expected,

      cause: {
        code: LOCK_ERROR_CODES.INVALID_LOCK,
      },
    });

    const inspection = await inspectOperationLock(
      environment.stagingDirectory,
    );

    expect(inspection.locked).toBe(true);

    expect(
      await fs.readFile(
        path.join(
          inspection.directory,
          "evidence.txt",
        ),
        "utf8",
      ),
    ).toBe("Preserve this file.");
  });

  it("preserves a failed operation error when release succeeds", async () => {
    const originalError = new Error(
      "Simulated operation failure.",
    );

    await expect(
      withOperationLock(
        lockOptions(),
        async () => {
          throw originalError;
        },
      ),
    ).rejects.toBe(originalError);

    const inspection = await inspectOperationLock(
      environment.stagingDirectory,
    );

    expect(inspection.locked).toBe(false);
  });

  it("preserves both errors when the operation and release fail", async () => {
    const originalError = new Error(
      "Simulated operation failure.",
    );

    let receivedError;

    try {
      await withOperationLock(
        lockOptions(),
        async (lock) => {
          await fs.writeFile(
            path.join(lock.directory, "evidence.txt"),
            "Preserve this file.",
          );

          throw originalError;
        },
      );
    } catch (error) {
      receivedError = error;
    }

    expect(receivedError).toBeInstanceOf(
      AggregateError,
    );

    expect(receivedError.errors).toHaveLength(2);

    expect(receivedError.errors[0]).toBe(
      originalError,
    );

    expect(receivedError.errors[1]).toMatchObject({
      code: LOCK_ERROR_CODES.INVALID_LOCK,
    });
  });
});

describe("promotion cleanup completion", () => {
  it("reports successful cleanup after verified promotion", async () => {
    await createPromotionFixtures();

    const result = await promoteEmulatorSnapshot(
      promotionOptions(),
    );

    expect(result).toMatchObject({
      promoted: true,
      verified: true,
      cleanupCompleted: true,
      recoveryWorkspaceDirectory: null,
      warnings: [],
    });

    expect(
      await listPromotionWorkspaces(
        environment.stagingDirectory,
      ),
    ).toEqual([]);
  });

  it("preserves a verified promotion when cleanup partially fails", async () => {
    await createPromotionFixtures();

    const originalManifest =
      await createDirectoryManifest(
        environment.dataDirectory,
      );

    const replacementManifest =
      await createDirectoryManifest(
        environment.sourceDirectory,
      );

    const originalRm = fs.rm.bind(fs);

    let interruptedWorkspace = null;

    vi.spyOn(fs, "rm").mockImplementation(
      async (target, options) => {
        const directory = path.resolve(target);

        if (
          path.dirname(directory) ===
            environment.stagingDirectory &&
          path.basename(directory)
            .startsWith("promotion-")
        ) {
          interruptedWorkspace = directory;

          await originalRm(
            path.join(
              directory,
              "rollback",
              "auth_export",
              "accounts.json",
            ),
            { force: true },
          );

          throw new Error(
            "Simulated partial cleanup failure.",
          );
        }

        return originalRm(target, options);
      },
    );

    const result = await promoteEmulatorSnapshot(
      promotionOptions(),
    );

    vi.restoreAllMocks();

    expect(interruptedWorkspace).not.toBeNull();

    expect(result).toMatchObject({
      promoted: true,
      verified: true,
      cleanupCompleted: false,

      recoveryWorkspaceDirectory:
        interruptedWorkspace,
    });

    expect(result.warnings).toHaveLength(1);

    expect(
      await createDirectoryManifest(
        environment.dataDirectory,
      ),
    ).toEqual(replacementManifest);

    expect(
      await createDirectoryManifest(
        result.backup.directory,
      ),
    ).toEqual(originalManifest);

    expect(
      await listPromotionWorkspaces(
        environment.stagingDirectory,
      ),
    ).toContain(interruptedWorkspace);

    const before = await captureFilesystemSnapshot(
      environment.root,
    );

    const recovery = await inspectEmulatorRecovery({
      dataDirectory: environment.dataDirectory,
      backupDirectory: environment.backupDirectory,
      stagingDirectory: environment.stagingDirectory,
    });

    expect(recovery.requiresReview).toBe(true);

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);

    await expect(
      promoteEmulatorSnapshot(promotionOptions()),
    ).rejects.toMatchObject({
      code: "pending-promotion",
    });
  });

  it("preserves successful promotion information when lock release fails", async () => {
    await createPromotionFixtures();

    const replacementManifest =
      await createDirectoryManifest(
        environment.sourceDirectory,
      );

    const originalUnlink = fs.unlink.bind(fs);

    vi.spyOn(fs, "unlink").mockImplementation(
      async (target) => {
        if (
          path.basename(target) === "owner.json" &&
          path.basename(path.dirname(target)) ===
            ".persistence-lock"
        ) {
          throw new Error(
            "Simulated lock release failure.",
          );
        }

        return originalUnlink(target);
      },
    );

    await expect(
      promoteEmulatorSnapshot(promotionOptions()),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.RELEASE_FAILED_AFTER_SUCCESS,

      operationCompleted: true,

      operationResult: {
        promoted: true,
        verified: true,
        cleanupCompleted: true,
        directory: environment.dataDirectory,
      },
    });

    vi.restoreAllMocks();

    expect(
      await createDirectoryManifest(
        environment.dataDirectory,
      ),
    ).toEqual(replacementManifest);

    const inspection = await inspectEmulatorExport(
      environment.dataDirectory,
    );

    expect(inspection.valid).toBe(true);

    const lock = await inspectOperationLock(
      environment.stagingDirectory,
    );

    expect(lock.locked).toBe(true);
  });
});