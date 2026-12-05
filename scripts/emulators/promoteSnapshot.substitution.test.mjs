import fs from "node:fs/promises";
import path from "node:path";

import {
  describe,
  expect,
  it,
  beforeEach,
  afterEach,
  vi,
} from "vitest";

import {
  promoteEmulatorSnapshot,
  listPromotionWorkspaces,
} from "./promoteSnapshot.mjs";

import {
  listEmulatorBackups,
} from "./backups.mjs";

import {
  inspectOperationLock,
} from "./operationLock.mjs";

import {
  createPathTestEnvironment,
  createExportFixture,
  createDirectoryRedirect,
  createProtectedDirectory,
  captureFilesystemSnapshot,
  cleanupPathTestEnvironment,
} from "./testing/pathFixtures.mjs";

let environment;
let incomingBefore;
let primaryBefore;
let externalBefore;

const originalRename = fs.rename;
const originalReadFile = fs.readFile;
const originalMkdtemp = fs.mkdtemp;

const UNSAFE_PATH_ERROR =
  /symbolic link|junction/i;

// --------------------------------------------------
// Test lifecycle
// --------------------------------------------------

beforeEach(async () => {
  environment =
    await createPathTestEnvironment();

  await createExportFixture(
    environment.sourceDirectory,
    {
      userId: "incoming-user",
    },
  );

  await createExportFixture(
    environment.dataDirectory,
    {
      userId: "original-user",
    },
  );

  await createProtectedDirectory(
    environment.externalDirectory,
  );

  incomingBefore =
    await captureFilesystemSnapshot(
      environment.sourceDirectory,
    );

  primaryBefore =
    await captureFilesystemSnapshot(
      environment.dataDirectory,
    );

  externalBefore =
    await captureFilesystemSnapshot(
      environment.externalDirectory,
    );
});

afterEach(async () => {
  vi.restoreAllMocks();

  try {
    await cleanupPathTestEnvironment(
      environment,
    );
  } finally {
    environment = undefined;
    incomingBefore = undefined;
    primaryBefore = undefined;
    externalBefore = undefined;
  }
});

// --------------------------------------------------
// Test helpers
// --------------------------------------------------

function promote(overrides = {}) {
  return promoteEmulatorSnapshot({
    sourceDirectory:
      environment.sourceDirectory,

    dataDirectory:
      environment.dataDirectory,

    backupDirectory:
      environment.backupDirectory,

    stagingDirectory:
      environment.stagingDirectory,

    ...overrides,
  });
}

function isOriginalMove(
  source,
  destination,
) {
  return (
    path.resolve(source) ===
      environment.dataDirectory &&
    path.basename(destination) ===
      "rollback"
  );
}

function isBackupPublication(
  source,
  destination,
) {
  return (
    path.dirname(path.resolve(source)) ===
      environment.backupDirectory &&
    path.dirname(path.resolve(destination)) ===
      environment.backupDirectory
  );
}

async function captureFailure(operation) {
  try {
    await operation();
  } catch (error) {
    return error;
  }

  throw new Error(
    "Expected the promotion operation to fail.",
  );
}

function collectErrorMessages(error) {
  if (!error) {
    return [];
  }

  const messages = [
    error instanceof Error
      ? error.message
      : String(error),
  ];

  if (error.cause) {
    messages.push(
      ...collectErrorMessages(error.cause),
    );
  }

  if (error instanceof AggregateError) {
    for (const nested of error.errors) {
      messages.push(
        ...collectErrorMessages(nested),
      );
    }
  }

  return messages;
}

function expectUnsafePathFailure(error) {
  expect(
    collectErrorMessages(error).join("\n"),
  ).toMatch(UNSAFE_PATH_ERROR);
}

async function expectUnchanged(
  directory,
  before,
) {
  expect(
    await captureFilesystemSnapshot(
      directory,
    ),
  ).toEqual(before);
}

async function expectIncomingPreserved() {
  await expectUnchanged(
    environment.sourceDirectory,
    incomingBefore,
  );
}

async function expectPrimaryPreserved() {
  await expectUnchanged(
    environment.dataDirectory,
    primaryBefore,
  );
}

async function expectExternalPreserved() {
  await expectUnchanged(
    environment.externalDirectory,
    externalBefore,
  );
}

async function expectUnlocked() {
  const inspection =
    await inspectOperationLock(
      environment.stagingDirectory,
    );

  expect(inspection.locked).toBe(false);
}

async function expectVerifiedBackup() {
  const backups =
    await listEmulatorBackups(
      environment.backupDirectory,
    );

  expect(backups).toHaveLength(1);

  expect(backups[0]).toMatchObject({
    valid: true,
    populated: true,
  });

  await expectUnchanged(
    backups[0].directory,
    primaryBefore,
  );

  return backups[0];
}

async function getSingleWorkspace() {
  const workspaces =
    await listPromotionWorkspaces(
      environment.stagingDirectory,
    );

  expect(workspaces).toHaveLength(1);

  return workspaces[0];
}

async function expectRedirect(target) {
  const stats = await fs.lstat(target);

  expect(
    stats.isSymbolicLink(),
  ).toBe(true);
}

// --------------------------------------------------
// Prepared snapshot substitution
// --------------------------------------------------

describe("prepared snapshot substitution", () => {
  it("rejects a prepared snapshot redirected after backup publication", async () => {
    const preservedPrepared = path.join(
      environment.root,
      "preserved-prepared",
    );

    let injected = false;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          const result =
            await originalRename(
              source,
              destination,
            );

          if (
            !injected &&
            isBackupPublication(
              source,
              destination,
            )
          ) {
            injected = true;

            const workspace =
              await getSingleWorkspace();

            const preparedDirectory =
              path.join(
                workspace,
                "prepared",
              );

            await originalRename(
              preparedDirectory,
              preservedPrepared,
            );

            await createDirectoryRedirect(
              preservedPrepared,
              preparedDirectory,
            );
          }

          return result;
        },
      );

    const error =
      await captureFailure(promote);

    expect(injected).toBe(true);

    expectUnsafePathFailure(error);

    await expectPrimaryPreserved();
    await expectIncomingPreserved();
    await expectExternalPreserved();
    await expectVerifiedBackup();

    await expectUnchanged(
      preservedPrepared,
      incomingBefore,
    );

    await expectUnlocked();
  });

  it("rejects a prepared snapshot redirected toward unrelated external data", async () => {
    const preservedPrepared = path.join(
      environment.root,
      "preserved-prepared",
    );

    let injected = false;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          const result =
            await originalRename(
              source,
              destination,
            );

          if (
            !injected &&
            isBackupPublication(
              source,
              destination,
            )
          ) {
            injected = true;

            const workspace =
              await getSingleWorkspace();

            const preparedDirectory =
              path.join(
                workspace,
                "prepared",
              );

            await originalRename(
              preparedDirectory,
              preservedPrepared,
            );

            await createDirectoryRedirect(
              environment.externalDirectory,
              preparedDirectory,
            );
          }

          return result;
        },
      );

    const error =
      await captureFailure(promote);

    expect(injected).toBe(true);

    expectUnsafePathFailure(error);

    await expectPrimaryPreserved();
    await expectIncomingPreserved();
    await expectExternalPreserved();
    await expectVerifiedBackup();

    await expectUnchanged(
      preservedPrepared,
      incomingBefore,
    );

    await expectUnlocked();
  });
});

// --------------------------------------------------
// Primary snapshot substitution
// --------------------------------------------------

describe("primary snapshot substitution", () => {
  it("rejects a primary directory redirected after backup publication", async () => {
    const preservedPrimary = path.join(
      environment.root,
      "preserved-primary",
    );

    let injected = false;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          const result =
            await originalRename(
              source,
              destination,
            );

          if (
            !injected &&
            isBackupPublication(
              source,
              destination,
            )
          ) {
            injected = true;

            await originalRename(
              environment.dataDirectory,
              preservedPrimary,
            );

            await createDirectoryRedirect(
              preservedPrimary,
              environment.dataDirectory,
            );
          }

          return result;
        },
      );

    const error =
      await captureFailure(promote);

    expect(injected).toBe(true);

    expectUnsafePathFailure(error);

    await expectRedirect(
      environment.dataDirectory,
    );

    await expectUnchanged(
      preservedPrimary,
      primaryBefore,
    );

    await expectIncomingPreserved();
    await expectExternalPreserved();
    await expectVerifiedBackup();
    await expectUnlocked();
  });

  it("rejects a primary directory redirected toward unrelated external data", async () => {
    const preservedPrimary = path.join(
      environment.root,
      "preserved-primary",
    );

    let injected = false;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          const result =
            await originalRename(
              source,
              destination,
            );

          if (
            !injected &&
            isBackupPublication(
              source,
              destination,
            )
          ) {
            injected = true;

            await originalRename(
              environment.dataDirectory,
              preservedPrimary,
            );

            await createDirectoryRedirect(
              environment.externalDirectory,
              environment.dataDirectory,
            );
          }

          return result;
        },
      );

    const error =
      await captureFailure(promote);

    expect(injected).toBe(true);

    expectUnsafePathFailure(error);

    await expectRedirect(
      environment.dataDirectory,
    );

    await expectUnchanged(
      preservedPrimary,
      primaryBefore,
    );

    await expectIncomingPreserved();
    await expectExternalPreserved();
    await expectVerifiedBackup();
    await expectUnlocked();
  });
});

// --------------------------------------------------
// Backup destination substitution
// --------------------------------------------------

describe("backup destination substitution", () => {
  it("rejects a backup destination redirected after preparation begins", async () => {
    let injected = false;

    vi.spyOn(fs, "mkdtemp")
      .mockImplementation(
        async (...args) => {
          const result =
            await originalMkdtemp(
              ...args,
            );

          if (
            !injected &&
            path.dirname(result) ===
              environment.stagingDirectory &&
            path.basename(result)
              .startsWith("promotion-")
          ) {
            injected = true;

            await createDirectoryRedirect(
              environment.externalDirectory,
              environment.backupDirectory,
            );
          }

          return result;
        },
      );

    const error =
      await captureFailure(promote);

    expect(injected).toBe(true);

    expectUnsafePathFailure(error);

    await expectRedirect(
      environment.backupDirectory,
    );

    await expectPrimaryPreserved();
    await expectIncomingPreserved();
    await expectExternalPreserved();
    await expectUnlocked();
  });
});

// --------------------------------------------------
// Workspace substitution
// --------------------------------------------------

describe("promotion workspace substitution", () => {
  it("rejects a workspace redirected after backup publication", async () => {
    const preservedWorkspace = path.join(
      environment.root,
      "preserved-workspace",
    );

    let injected = false;
    let redirectedWorkspace;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          const result =
            await originalRename(
              source,
              destination,
            );

          if (
            !injected &&
            isBackupPublication(
              source,
              destination,
            )
          ) {
            injected = true;

            redirectedWorkspace =
              await getSingleWorkspace();

            await originalRename(
              redirectedWorkspace,
              preservedWorkspace,
            );

            await createDirectoryRedirect(
              preservedWorkspace,
              redirectedWorkspace,
            );
          }

          return result;
        },
      );

    const error =
      await captureFailure(promote);

    expect(injected).toBe(true);

    expectUnsafePathFailure(error);

    await expectRedirect(
      redirectedWorkspace,
    );

    await expectUnchanged(
      path.join(
        preservedWorkspace,
        "prepared",
      ),
      incomingBefore,
    );

    await expectPrimaryPreserved();
    await expectIncomingPreserved();
    await expectExternalPreserved();
    await expectVerifiedBackup();
    await expectUnlocked();

    expect(
      await listPromotionWorkspaces(
        environment.stagingDirectory,
      ),
    ).toContain(
      redirectedWorkspace,
    );
  });

  it("preserves unrelated data when the workspace is redirected toward it", async () => {
    const preservedWorkspace = path.join(
      environment.root,
      "preserved-workspace",
    );

    let injected = false;
    let redirectedWorkspace;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          const result =
            await originalRename(
              source,
              destination,
            );

          if (
            !injected &&
            isBackupPublication(
              source,
              destination,
            )
          ) {
            injected = true;

            redirectedWorkspace =
              await getSingleWorkspace();

            await originalRename(
              redirectedWorkspace,
              preservedWorkspace,
            );

            await createDirectoryRedirect(
              environment.externalDirectory,
              redirectedWorkspace,
            );
          }

          return result;
        },
      );

    const error =
      await captureFailure(promote);

    expect(injected).toBe(true);

    expectUnsafePathFailure(error);

    await expectRedirect(
      redirectedWorkspace,
    );

    await expectUnchanged(
      path.join(
        preservedWorkspace,
        "prepared",
      ),
      incomingBefore,
    );

    await expectPrimaryPreserved();
    await expectIncomingPreserved();
    await expectExternalPreserved();
    await expectVerifiedBackup();
    await expectUnlocked();
  });
});

// --------------------------------------------------
// Incoming source substitution
// --------------------------------------------------

describe("incoming source substitution", () => {
  it("never removes external data when the incoming source is redirected after backup publication", async () => {
    const preservedSource = path.join(
      environment.root,
      "preserved-source",
    );

    let injected = false;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          const result =
            await originalRename(
              source,
              destination,
            );

          if (
            !injected &&
            isBackupPublication(
              source,
              destination,
            )
          ) {
            injected = true;

            await originalRename(
              environment.sourceDirectory,
              preservedSource,
            );

            await createDirectoryRedirect(
              environment.externalDirectory,
              environment.sourceDirectory,
            );
          }

          return result;
        },
      );

    let result;
    let failure;

    try {
      result = await promote();
    } catch (error) {
      failure = error;
    }

    expect(injected).toBe(true);

    await expectRedirect(
      environment.sourceDirectory,
    );

    await expectUnchanged(
      preservedSource,
      incomingBefore,
    );

    await expectExternalPreserved();
    await expectVerifiedBackup();
    await expectUnlocked();

    if (failure) {
      expectUnsafePathFailure(failure);

      await expectPrimaryPreserved();
    } else {
      expect(result).toMatchObject({
        promoted: true,
        verified: true,
      });

      expect(
        result.warnings.length,
      ).toBeGreaterThan(0);

      expect(
        result.warnings.join("\n"),
      ).toMatch(UNSAFE_PATH_ERROR);

      await expectUnchanged(
        environment.dataDirectory,
        incomingBefore,
      );
    }
  });
});

// --------------------------------------------------
// Primary destination occupation
// --------------------------------------------------

describe("primary destination occupation", () => {
  it("refuses to overwrite a redirected primary destination created after the original is moved", async () => {
    let injected = false;
    let recoveryWorkspace;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          const result =
            await originalRename(
              source,
              destination,
            );

          if (
            !injected &&
            isOriginalMove(
              source,
              destination,
            )
          ) {
            injected = true;

            recoveryWorkspace =
              path.dirname(destination);

            await createDirectoryRedirect(
              environment.externalDirectory,
              environment.dataDirectory,
            );
          }

          return result;
        },
      );

    const error =
      await captureFailure(promote);

    expect(injected).toBe(true);

    expect(error).toMatchObject({
      code: "rollback-failed",
      workspaceDirectory:
        recoveryWorkspace,
    });

    expect(
      collectErrorMessages(error)
        .join("\n"),
    ).toMatch(/occupied/i);

    await expectRedirect(
      environment.dataDirectory,
    );

    await expectUnchanged(
      path.join(
        recoveryWorkspace,
        "rollback",
      ),
      primaryBefore,
    );

    await expectUnchanged(
      path.join(
        recoveryWorkspace,
        "prepared",
      ),
      incomingBefore,
    );

    await expectIncomingPreserved();
    await expectExternalPreserved();
    await expectVerifiedBackup();
    await expectUnlocked();
  });

  it("refuses to overwrite a regular directory created after the original is moved", async () => {
    let injected = false;
    let recoveryWorkspace;
    let occupiedBefore;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          const result =
            await originalRename(
              source,
              destination,
            );

          if (
            !injected &&
            isOriginalMove(
              source,
              destination,
            )
          ) {
            injected = true;

            recoveryWorkspace =
              path.dirname(destination);

            await createProtectedDirectory(
              environment.dataDirectory,
            );

            occupiedBefore =
              await captureFilesystemSnapshot(
                environment.dataDirectory,
              );
          }

          return result;
        },
      );

    const error =
      await captureFailure(promote);

    expect(injected).toBe(true);

    expect(error).toMatchObject({
      code: "rollback-failed",
      workspaceDirectory:
        recoveryWorkspace,
    });

    expect(
      collectErrorMessages(error)
        .join("\n"),
    ).toMatch(/occupied/i);

    await expectUnchanged(
      environment.dataDirectory,
      occupiedBefore,
    );

    await expectUnchanged(
      path.join(
        recoveryWorkspace,
        "rollback",
      ),
      primaryBefore,
    );

    await expectUnchanged(
      path.join(
        recoveryWorkspace,
        "prepared",
      ),
      incomingBefore,
    );

    await expectIncomingPreserved();
    await expectExternalPreserved();
    await expectVerifiedBackup();
    await expectUnlocked();
  });
});

// --------------------------------------------------
// Staging substitution
// --------------------------------------------------

describe("staging directory substitution", () => {
  it("refuses unsafe operations when staging is redirected after backup publication", async () => {
    const preservedStaging = path.join(
      environment.root,
      "preserved-staging",
    );

    let injected = false;
    let workspaceName;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          const result =
            await originalRename(
              source,
              destination,
            );

          if (
            !injected &&
            isBackupPublication(
              source,
              destination,
            )
          ) {
            injected = true;

            const workspace =
              await getSingleWorkspace();

            workspaceName =
              path.basename(workspace);

            await originalRename(
              environment.stagingDirectory,
              preservedStaging,
            );

            await createDirectoryRedirect(
              preservedStaging,
              environment.stagingDirectory,
            );
          }

          return result;
        },
      );

    const error =
      await captureFailure(promote);

    expect(injected).toBe(true);

    expectUnsafePathFailure(error);

    await expectRedirect(
      environment.stagingDirectory,
    );

    await expectUnchanged(
      path.join(
        preservedStaging,
        workspaceName,
        "prepared",
      ),
      incomingBefore,
    );

    await expectPrimaryPreserved();
    await expectIncomingPreserved();
    await expectExternalPreserved();
    await expectVerifiedBackup();

    const redirectedLock =
      await inspectOperationLock(
        environment.stagingDirectory,
      );

    expect(redirectedLock).toMatchObject({
      locked: true,
      valid: false,
      owner: null,
    });

    const preservedLock =
      await inspectOperationLock(
        preservedStaging,
      );

    expect(preservedLock).toMatchObject({
      locked: true,
      valid: true,
    });
  });
});

// --------------------------------------------------
// Late prepared snapshot substitution
// --------------------------------------------------

describe("late prepared snapshot substitution", () => {
  it("refuses to promote a prepared directory redirected after the original snapshot is moved", async () => {
    const preservedPrepared = path.join(
      environment.root,
      "preserved-prepared",
    );

    let injected = false;
    let recoveryWorkspace;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          const result =
            await originalRename(
              source,
              destination,
            );

          if (
            !injected &&
            isOriginalMove(
              source,
              destination,
            )
          ) {
            injected = true;

            recoveryWorkspace =
              path.dirname(destination);

            const preparedDirectory =
              path.join(
                recoveryWorkspace,
                "prepared",
              );

            await originalRename(
              preparedDirectory,
              preservedPrepared,
            );

            await createDirectoryRedirect(
              environment.externalDirectory,
              preparedDirectory,
            );
          }

          return result;
        },
      );

    const error =
      await captureFailure(promote);

    expect(injected).toBe(true);

    expect(error).toMatchObject({
      code: "promotion-rolled-back",
      workspaceDirectory:
        recoveryWorkspace,
    });

    expectUnsafePathFailure(error);

    await expectPrimaryPreserved();
    await expectIncomingPreserved();
    await expectExternalPreserved();
    await expectVerifiedBackup();
    await expectUnlocked();

    await expectUnchanged(
      preservedPrepared,
      incomingBefore,
    );

    await expectRedirect(
      path.join(
        recoveryWorkspace,
        "prepared",
      ),
    );
  });
});

// --------------------------------------------------
// Normal operation control
// --------------------------------------------------

describe("promotion substitution test controls", () => {
  it("continues promoting normally when filesystem observation does not modify directories", async () => {
    let backupPublications = 0;
    let originalMoves = 0;
    let observedReads = 0;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          if (
            isBackupPublication(
              source,
              destination,
            )
          ) {
            backupPublications += 1;
          }

          if (
            isOriginalMove(
              source,
              destination,
            )
          ) {
            originalMoves += 1;
          }

          return originalRename(
            source,
            destination,
          );
        },
      );

    vi.spyOn(fs, "readFile")
      .mockImplementation(
        async (...args) => {
          observedReads += 1;

          return originalReadFile(
            ...args,
          );
        },
      );

    const result = await promote();

    expect(result).toMatchObject({
      promoted: true,
      verified: true,
      replacedExisting: true,
      warnings: [],
    });

    expect(backupPublications).toBe(1);
    expect(originalMoves).toBe(1);
    expect(observedReads).toBeGreaterThan(0);

    await expectUnchanged(
      environment.dataDirectory,
      incomingBefore,
    );

    await expectIncomingPreserved();
    await expectExternalPreserved();
    await expectVerifiedBackup();
    await expectUnlocked();

    expect(
      await listPromotionWorkspaces(
        environment.stagingDirectory,
      ),
    ).toEqual([]);
  });
});