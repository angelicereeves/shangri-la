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
  assertNoPendingPromotion,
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

function promote() {
  return promoteEmulatorSnapshot({
    sourceDirectory:
      environment.sourceDirectory,

    dataDirectory:
      environment.dataDirectory,

    backupDirectory:
      environment.backupDirectory,

    stagingDirectory:
      environment.stagingDirectory,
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

function isReplacementMove(
  source,
  destination,
) {
  return (
    path.basename(source) ===
      "prepared" &&
    path.resolve(destination) ===
      environment.dataDirectory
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
    "Expected promotion to fail.",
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
      ...collectErrorMessages(
        error.cause,
      ),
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

  return backups[0].directory;
}

async function getSingleWorkspace() {
  const workspaces =
    await listPromotionWorkspaces(
      environment.stagingDirectory,
    );

  expect(workspaces).toHaveLength(1);

  return workspaces[0];
}

async function expectRedirect(directory) {
  const stats = await fs.lstat(
    directory,
  );

  expect(
    stats.isSymbolicLink(),
  ).toBe(true);
}

async function expectMissing(directory) {
  await expect(
    fs.lstat(directory),
  ).rejects.toMatchObject({
    code: "ENOENT",
  });
}

async function expectPendingWorkspace(
  workspace,
) {
  expect(
    await listPromotionWorkspaces(
      environment.stagingDirectory,
    ),
  ).toContain(workspace);

  await expect(
    assertNoPendingPromotion(
      environment.stagingDirectory,
    ),
  ).rejects.toMatchObject({
    code: "pending-promotion",
  });
}

async function expectRecoveryPreserved(
  workspace,
) {
  await expectIncomingPreserved();
  await expectExternalPreserved();
  await expectVerifiedBackup();
  await expectUnlocked();

  await expectPendingWorkspace(
    workspace,
  );
}

function simulatedFailure(message) {
  return Object.assign(
    new Error(message),
    {
      code: "EIO",
    },
  );
}

// --------------------------------------------------
// Unsafe rollback source
// --------------------------------------------------

describe("rollback source path protection", () => {
  it.each([
    "preserved-original",
    "external-data",
  ])(
    "refuses rollback through a redirected original snapshot: %s",
    async (targetType) => {
      const preservedOriginal = path.join(
        environment.root,
        "preserved-original",
      );

      let workspace;
      let injected = false;

      vi.spyOn(fs, "rename")
        .mockImplementation(
          async (source, destination) => {
            if (
              isReplacementMove(
                source,
                destination,
              )
            ) {
              injected = true;

              workspace =
                path.dirname(source);

              const rollbackDirectory =
                path.join(
                  workspace,
                  "rollback",
                );

              await originalRename(
                rollbackDirectory,
                preservedOriginal,
              );

              const target =
                targetType ===
                "preserved-original"
                  ? preservedOriginal
                  : environment.externalDirectory;

              await createDirectoryRedirect(
                target,
                rollbackDirectory,
              );

              throw simulatedFailure(
                "Simulated replacement failure.",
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

      expect(injected).toBe(true);

      expect(error).toMatchObject({
        code: "rollback-failed",
        workspaceDirectory: workspace,
      });

      expect(
        collectErrorMessages(error)
          .join("\n"),
      ).toMatch(UNSAFE_PATH_ERROR);

      await expectMissing(
        environment.dataDirectory,
      );

      await expectRedirect(
        path.join(
          workspace,
          "rollback",
        ),
      );

      await expectUnchanged(
        preservedOriginal,
        primaryBefore,
      );

      await expectUnchanged(
        path.join(
          workspace,
          "prepared",
        ),
        incomingBefore,
      );

      await expectRecoveryPreserved(
        workspace,
      );
    },
  );
});

// --------------------------------------------------
// Unsafe failed-replacement destination
// --------------------------------------------------

describe("failed replacement destination protection", () => {
  it.each([
    "redirect",
    "regular-directory",
  ])(
    "refuses to overwrite an occupied failed-replacement destination: %s",
    async (destinationType) => {
      let workspace;
      let failedReplacementDirectory;
      let occupiedBefore;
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
              isReplacementMove(
                source,
                destination,
              )
            ) {
              injected = true;

              workspace =
                path.dirname(source);

              failedReplacementDirectory =
                path.join(
                  workspace,
                  "failed-replacement",
                );

              if (
                destinationType ===
                "redirect"
              ) {
                await createDirectoryRedirect(
                  environment.externalDirectory,
                  failedReplacementDirectory,
                );
              } else {
                await createProtectedDirectory(
                  failedReplacementDirectory,
                );
              }

              occupiedBefore =
                await captureFilesystemSnapshot(
                  failedReplacementDirectory,
                );

              // Force promoted-snapshot verification
              // to fail without changing external data.

              await fs.writeFile(
                path.join(
                  environment.dataDirectory,
                  "auth_export",
                  "accounts.json",
                ),
                "{invalid-json",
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
        workspaceDirectory: workspace,
      });

      expect(
        collectErrorMessages(error)
          .join("\n"),
      ).toMatch(/already exists/i);

      await expectUnchanged(
        failedReplacementDirectory,
        occupiedBefore,
      );

      await expectUnchanged(
        path.join(
          workspace,
          "rollback",
        ),
        primaryBefore,
      );

      expect(
        await fs.readFile(
          path.join(
            environment.dataDirectory,
            "auth_export",
            "accounts.json",
          ),
          "utf8",
        ),
      ).toBe("{invalid-json");

      await expectRecoveryPreserved(
        workspace,
      );
    },
  );
});

// --------------------------------------------------
// Redirected primary during rollback
// --------------------------------------------------

describe("rollback primary path protection", () => {
  it("refuses to move a redirected replacement during rollback", async () => {
    const preservedReplacement =
      path.join(
        environment.root,
        "preserved-replacement",
      );

    let workspace;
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
            isReplacementMove(
              source,
              destination,
            )
          ) {
            injected = true;

            workspace =
              path.dirname(source);

            await originalRename(
              environment.dataDirectory,
              preservedReplacement,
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

    expect(error).toMatchObject({
      code: "rollback-failed",
      workspaceDirectory: workspace,
    });

    expect(
      collectErrorMessages(error)
        .join("\n"),
    ).toMatch(UNSAFE_PATH_ERROR);

    await expectRedirect(
      environment.dataDirectory,
    );

    await expectUnchanged(
      preservedReplacement,
      incomingBefore,
    );

    await expectUnchanged(
      path.join(
        workspace,
        "rollback",
      ),
      primaryBefore,
    );

    await expectMissing(
      path.join(
        workspace,
        "failed-replacement",
      ),
    );

    await expectRecoveryPreserved(
      workspace,
    );
  });
});

// --------------------------------------------------
// Redirected recovery workspace
// --------------------------------------------------

describe("rollback workspace path protection", () => {
  it.each([
    "preserved-workspace",
    "external-data",
  ])(
    "refuses rollback through a redirected workspace: %s",
    async (targetType) => {
      const preservedWorkspace =
        path.join(
          environment.root,
          "preserved-workspace",
        );

      let workspace;
      let injected = false;

      vi.spyOn(fs, "rename")
        .mockImplementation(
          async (source, destination) => {
            if (
              isReplacementMove(
                source,
                destination,
              )
            ) {
              injected = true;

              workspace =
                path.dirname(source);

              await originalRename(
                workspace,
                preservedWorkspace,
              );

              const target =
                targetType ===
                "preserved-workspace"
                  ? preservedWorkspace
                  : environment.externalDirectory;

              await createDirectoryRedirect(
                target,
                workspace,
              );

              throw simulatedFailure(
                "Simulated replacement failure.",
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

      expect(injected).toBe(true);

      expect(error).toMatchObject({
        code: "rollback-failed",
        workspaceDirectory: workspace,
      });

      expect(
        collectErrorMessages(error)
          .join("\n"),
      ).toMatch(UNSAFE_PATH_ERROR);

      await expectMissing(
        environment.dataDirectory,
      );

      await expectRedirect(
        workspace,
      );

      await expectUnchanged(
        path.join(
          preservedWorkspace,
          "rollback",
        ),
        primaryBefore,
      );

      await expectUnchanged(
        path.join(
          preservedWorkspace,
          "prepared",
        ),
        incomingBefore,
      );

      await expectRecoveryPreserved(
        workspace,
      );
    },
  );
});

// --------------------------------------------------
// Unsafe cleanup after failed promotion
// --------------------------------------------------

describe("failed promotion cleanup protection", () => {
  it("preserves a redirected workspace when promotion fails before moving the primary", async () => {
    const preservedWorkspace =
      path.join(
        environment.root,
        "preserved-workspace",
      );

    let workspace;
    let injected = false;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          if (
            isOriginalMove(
              source,
              destination,
            )
          ) {
            injected = true;

            workspace =
              path.dirname(destination);

            await originalRename(
              workspace,
              preservedWorkspace,
            );

            await createDirectoryRedirect(
              environment.externalDirectory,
              workspace,
            );

            throw simulatedFailure(
              "Simulated original move failure.",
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

    expect(injected).toBe(true);

    expect(error).toBeInstanceOf(
      AggregateError,
    );

    expect(
      collectErrorMessages(error)
        .join("\n"),
    ).toMatch(
      /Simulated original move failure/,
    );

    expect(
      collectErrorMessages(error)
        .join("\n"),
    ).toMatch(UNSAFE_PATH_ERROR);

    await expectRedirect(
      workspace,
    );

    await expectUnchanged(
      environment.dataDirectory,
      primaryBefore,
    );

    await expectUnchanged(
      path.join(
        preservedWorkspace,
        "prepared",
      ),
      incomingBefore,
    );

    await expectRecoveryPreserved(
      workspace,
    );
  });
});

// --------------------------------------------------
// Unsafe cleanup after successful promotion
// --------------------------------------------------

describe("successful promotion cleanup protection", () => {
  it("preserves a verified replacement when workspace cleanup becomes unsafe", async () => {
    const preservedWorkspace =
      path.join(
        environment.root,
        "preserved-workspace",
      );

    let workspace;
    let replacementMoved = false;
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
            isReplacementMove(
              source,
              destination,
            )
          ) {
            replacementMoved = true;

            workspace =
              path.dirname(source);
          }

          return result;
        },
      );

    vi.spyOn(fs, "readFile")
      .mockImplementation(
        async (file, ...args) => {
          const result =
            await originalReadFile(
              file,
              ...args,
            );

          if (
            replacementMoved &&
            !injected &&
            typeof file === "string" &&
            path.resolve(file) ===
              path.join(
                environment.dataDirectory,
                "auth_export",
                "accounts.json",
              )
          ) {
            injected = true;

            await originalRename(
              workspace,
              preservedWorkspace,
            );

            await createDirectoryRedirect(
              environment.externalDirectory,
              workspace,
            );
          }

          return result;
        },
      );

    const result = await promote();

    expect(replacementMoved).toBe(true);
    expect(injected).toBe(true);

    expect(result).toMatchObject({
      promoted: true,
      verified: true,
      replacedExisting: true,
    });

    expect(
      result.warnings.length,
    ).toBeGreaterThan(0);

    expect(
      result.warnings.join("\n"),
    ).toMatch(UNSAFE_PATH_ERROR);

    await expectRedirect(
      workspace,
    );

    await expectUnchanged(
      environment.dataDirectory,
      incomingBefore,
    );

    await expectUnchanged(
      path.join(
        preservedWorkspace,
        "rollback",
      ),
      primaryBefore,
    );

    await expectRecoveryPreserved(
      workspace,
    );
  });

  it("preserves a verified replacement when the original incoming path becomes unsafe", async () => {
    const preservedSource = path.join(
      environment.root,
      "preserved-source",
    );

    let replacementMoved = false;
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
            isReplacementMove(
              source,
              destination,
            )
          ) {
            replacementMoved = true;
          }

          return result;
        },
      );

    vi.spyOn(fs, "readFile")
      .mockImplementation(
        async (file, ...args) => {
          const result =
            await originalReadFile(
              file,
              ...args,
            );

          if (
            replacementMoved &&
            !injected &&
            typeof file === "string" &&
            path.resolve(file) ===
              path.join(
                environment.dataDirectory,
                "auth_export",
                "accounts.json",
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

    const result = await promote();

    expect(injected).toBe(true);

    expect(result).toMatchObject({
      promoted: true,
      verified: true,
    });

    expect(
      result.warnings.join("\n"),
    ).toMatch(UNSAFE_PATH_ERROR);

    await expectRedirect(
      environment.sourceDirectory,
    );

    await expectUnchanged(
      preservedSource,
      incomingBefore,
    );

    await expectUnchanged(
      environment.dataDirectory,
      incomingBefore,
    );

    await expectExternalPreserved();
    await expectVerifiedBackup();
    await expectUnlocked();

    const workspace =
      await getSingleWorkspace();

    await expectUnchanged(
      path.join(
        workspace,
        "rollback",
      ),
      primaryBefore,
    );

    await expectPendingWorkspace(
      workspace,
    );
  });
});

// --------------------------------------------------
// Recovery blocking
// --------------------------------------------------

describe("unresolved recovery protection", () => {
  it("blocks subsequent promotion without modifying an unresolved recovery workspace", async () => {
    let workspace;
    let injected = false;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          if (
            isReplacementMove(
              source,
              destination,
            )
          ) {
            injected = true;

            workspace =
              path.dirname(source);

            await createDirectoryRedirect(
              environment.externalDirectory,
              environment.dataDirectory,
            );

            throw simulatedFailure(
              "Simulated replacement failure.",
            );
          }

          return originalRename(
            source,
            destination,
          );
        },
      );

    const firstError =
      await captureFailure(promote);

    expect(injected).toBe(true);

    expect(firstError).toMatchObject({
      code: "rollback-failed",
    });

    vi.restoreAllMocks();

    // Restore the primary location to a safe,
    // missing path. The unresolved workspace
    // must independently block promotion.

    await fs.unlink(
      environment.dataDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      promote(),
    ).rejects.toMatchObject({
      code: "pending-promotion",
      workspaces: [workspace],
    });

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);

    await expectMissing(
      environment.dataDirectory,
    );

    await expectUnchanged(
      path.join(
        workspace,
        "rollback",
      ),
      primaryBefore,
    );

    await expectRecoveryPreserved(
      workspace,
    );
  });
});

// --------------------------------------------------
// Normal recovery control
// --------------------------------------------------

describe("legitimate rollback control", () => {
  it("restores the original snapshot when replacement fails and all recovery paths remain safe", async () => {
    let workspace;
    let injected = false;
    let backupPublished = false;

    vi.spyOn(fs, "rename")
      .mockImplementation(
        async (source, destination) => {
          if (
            isReplacementMove(
              source,
              destination,
            )
          ) {
            injected = true;

            workspace =
              path.dirname(source);

            throw simulatedFailure(
              "Simulated safe replacement failure.",
            );
          }

          const result =
            await originalRename(
              source,
              destination,
            );

          if (
            isBackupPublication(
              source,
              destination,
            )
          ) {
            backupPublished = true;
          }

          return result;
        },
      );

    const error =
      await captureFailure(promote);

    expect(injected).toBe(true);
    expect(backupPublished).toBe(true);

    expect(error).toMatchObject({
      code: "promotion-rolled-back",
      workspaceDirectory: workspace,
    });

    await expectUnchanged(
      environment.dataDirectory,
      primaryBefore,
    );

    await expectUnchanged(
      path.join(
        workspace,
        "prepared",
      ),
      incomingBefore,
    );

    await expectMissing(
      path.join(
        workspace,
        "rollback",
      ),
    );

    await expectRecoveryPreserved(
      workspace,
    );
  });
});