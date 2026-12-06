import fs from "node:fs/promises";
import path from "node:path";

import {
  DATA_DIRECTORY,
  BACKUP_DIRECTORY,
  STAGING_DIRECTORY,
} from "./config.mjs";

import {
  inspectEmulatorExport,
  assertValidEmulatorExport,
} from "./persistence.mjs";

import {
  assertSafeExportReplacement,
  PROTECTION_CODES,
} from "./protection.mjs";

import {
  createEmulatorBackup,
  createDirectoryManifest,
  areManifestsEqual,
} from "./backups.mjs";

import {
  prepareEmulatorSnapshot,
  verifyPreparedSnapshot,
} from "./prepareSnapshot.mjs";

import {
  withOperationLock,
} from "./operationLock.mjs";

import {
  isSameOrNestedPath,
  resolveSafeDirectory,
  assertSeparateDirectories as assertSafeSeparateDirectories,
} from "./paths.mjs";

// --------------------------------------------------
// Path protection
// --------------------------------------------------

async function assertSeparateDirectories(first, second) {
  if (
    isSameOrNestedPath(first, second) ||
    isSameOrNestedPath(second, first)
  ) {
    throw new Error(
      `Persistence directories must not overlap: ${first} and ${second}`,
    );
  }

  await assertSafeSeparateDirectories(
    first,
    second,
    {
      allowMissingFirst: true,
      allowMissingSecond: true,
    },
  );
}

async function validatePromotionPaths({
  source,
  primary,
  backups,
  staging,
}) {
  const pairs = [
    [primary, backups],
    [primary, staging],
    [backups, staging],
    [source, primary],
    [source, backups],
  ];

  for (const [first, second] of pairs) {
    if (
      isSameOrNestedPath(first, second) ||
      isSameOrNestedPath(second, first)
    ) {
      throw new Error(
        `Persistence directories must not overlap: ${first} and ${second}`,
      );
    }
  }

  if (isSameOrNestedPath(source, staging)) {
    throw new Error(
      "The staging directory cannot be inside the incoming snapshot.",
    );
  }

  try {
    await resolveSafeDirectory(primary, {
      allowMissing: true,
    });
  } catch (cause) {
    const error = new Error(
      "The existing emulator export path is unsafe or unreadable.",
      { cause },
    );

    error.code = PROTECTION_CODES.INVALID_EXISTING;

    throw error;
  }

  for (const [first, second] of pairs) {
    await assertSeparateDirectories(first, second);
  }

  const sourceInspection =
    await resolveSafeDirectory(source, {
      allowMissing: true,
    });

  const stagingInspection =
    await resolveSafeDirectory(staging, {
      allowMissing: true,
    });

  if (
    isSameOrNestedPath(
      sourceInspection.canonicalPath,
      stagingInspection.canonicalPath,
    )
  ) {
    throw new Error(
      "The staging directory cannot be inside the incoming snapshot.",
    );
  }
}

async function pathExists(target) {
  await resolveSafeDirectory(
    path.dirname(target),
    { allowMissing: true },
  );

  try {
    await fs.lstat(target);

    return true;
  } catch (error) {
    if (error?.code === "ENOENT") {
      return false;
    }

    throw error;
  }
}

async function renameSafeDirectory(
  source,
  destination,
) {
  await assertSafeSeparateDirectories(
    source,
    destination,
    { allowMissingSecond: true },
  );

  if (await pathExists(destination)) {
    throw new Error(
      `The destination is already occupied: ${destination}`,
    );
  }

  await fs.rename(source, destination);
}

async function removeSafeWorkspace({
  workspace,
  staging,
  source,
  primary,
  backups,
}) {
  const stagingInspection =
    await resolveSafeDirectory(staging);

  const workspaceInspection =
    await resolveSafeDirectory(workspace, {
      allowMissing: true,
    });

  if (!workspaceInspection.exists) {
    return;
  }

  const relativeWorkspace = path.relative(
    stagingInspection.canonicalPath,
    workspaceInspection.canonicalPath,
  );

  if (
    !relativeWorkspace.startsWith("promotion-") ||
    relativeWorkspace.includes(path.sep) ||
    path.isAbsolute(relativeWorkspace)
  ) {
    throw new Error(
      "Unsafe promotion workspace. Cleanup was refused.",
    );
  }

  for (const protectedDirectory of [
    source,
    primary,
    backups,
  ]) {
    await assertSafeSeparateDirectories(
      workspace,
      protectedDirectory,
      { allowMissingSecond: true },
    );
  }

  await fs.rm(workspace, {
    recursive: true,
    force: true,
  });
}

// --------------------------------------------------
// Integrity verification
// --------------------------------------------------

async function verifySnapshotManifest(
  directory,
  expectedManifest,
) {
  const inspection =
    assertValidEmulatorExport(
      await inspectEmulatorExport(directory),
    );

  const actualManifest =
    await createDirectoryManifest(directory);

  if (
    !areManifestsEqual(
      expectedManifest,
      actualManifest,
    )
  ) {
    throw new Error(
      `Snapshot integrity verification failed: ${directory}`,
    );
  }

  return inspection;
}

// --------------------------------------------------
// Recovery workspace inspection
// --------------------------------------------------

export async function listPromotionWorkspaces(
  stagingDirectory = STAGING_DIRECTORY,
) {
  const staging = path.resolve(
    stagingDirectory,
  );

  let entries;

  try {
    const inspection =
      await resolveSafeDirectory(staging, {
        allowMissing: true,
      });

    if (!inspection.exists) {
      return [];
    }

    entries = await fs.readdir(staging, {
      withFileTypes: true,
    });
  } catch (error) {
    if (error?.code === "ENOENT") {
      return [];
    }

    throw error;
  }

  return entries
    .filter((entry) =>
      entry.name.startsWith("promotion-"),
    )
    .map((entry) =>
      path.join(staging, entry.name),
    )
    .sort();
}

export async function assertNoPendingPromotion(
  stagingDirectory = STAGING_DIRECTORY,
) {
  const workspaces =
    await listPromotionWorkspaces(
      stagingDirectory,
    );

  if (workspaces.length > 0) {
    const error = new Error(
      [
        "An unresolved promotion workspace exists.",
        "Automatic promotion has been refused.",
        ...workspaces,
      ].join("\n"),
    );

    error.code = "pending-promotion";
    error.workspaces = workspaces;

    throw error;
  }
}

// --------------------------------------------------
// Rollback
// --------------------------------------------------

async function rollbackPromotion({
  primary,
  workspace,
  rollbackDirectory,
  originalManifest,
  originalMoved,
  replacementMoved,
}) {
  const failedReplacementDirectory = path.join(
    workspace,
    "failed-replacement",
  );

  // Preserve the failed replacement rather
  // than deleting potentially recoverable data.

  if (replacementMoved) {
    if (
      await pathExists(
        failedReplacementDirectory,
      )
    ) {
      throw new Error(
        "The failed replacement location already exists.",
      );
    }

    await renameSafeDirectory(
      primary,
      failedReplacementDirectory,
    );
  }

  // Restore the original primary snapshot.

  if (originalMoved) {
    if (await pathExists(primary)) {
      throw new Error(
        "The primary snapshot location is occupied. Rollback was refused.",
      );
    }

    await renameSafeDirectory(
      rollbackDirectory,
      primary,
    );

    await verifySnapshotManifest(
      primary,
      originalManifest,
    );
  }
}

// --------------------------------------------------
// Promotion lifecycle
// --------------------------------------------------

export async function promoteEmulatorSnapshot({
  sourceDirectory,
  dataDirectory = DATA_DIRECTORY,
  backupDirectory = BACKUP_DIRECTORY,
  stagingDirectory = STAGING_DIRECTORY,
} = {}) {
  if (
    typeof sourceDirectory !== "string" ||
    sourceDirectory.trim().length === 0
  ) {
    throw new Error(
      "An incoming snapshot directory is required.",
    );
  }

  const source = path.resolve(
    sourceDirectory,
  );

  const primary = path.resolve(
    dataDirectory,
  );

  const backups = path.resolve(
    backupDirectory,
  );

  const staging = path.resolve(
    stagingDirectory,
  );

  // Validate directory relationships before
  // acquiring a lock or creating files.

  await validatePromotionPaths({
    source,
    primary,
    backups,
    staging,
  });

  return withOperationLock(
    {
      stagingDirectory: staging,
      operation: "snapshot-promotion",
    },
    async () => {
      // Refuse to proceed if a previous
      // promotion requires investigation.

      await assertNoPendingPromotion(staging);

      await validatePromotionPaths({
        source,
        primary,
        backups,
        staging,
      });

      let prepared = null;
      let backup = null;
      let originalManifest = null;

      let originalMoved = false;
      let replacementMoved = false;

      let rollbackDirectory = null;

      try {
        // ------------------------------------------
        // 1. Prepare incoming snapshot
        // ------------------------------------------

        prepared =
          await prepareEmulatorSnapshot({
            sourceDirectory: source,
            dataDirectory: primary,
            stagingDirectory: staging,
          });

        const workspace =
          prepared.workspaceDirectory;

        rollbackDirectory = path.join(
          workspace,
          "rollback",
        );

        // ------------------------------------------
        // 2. Evaluate replacement safety
        // ------------------------------------------

        const existing =
          await inspectEmulatorExport(primary);

        const incoming =
          await verifyPreparedSnapshot(prepared);

        const decision =
          assertSafeExportReplacement(
            existing,
            incoming,
          );

        // ------------------------------------------
        // 3. Preserve existing snapshot
        // ------------------------------------------

        if (decision.requiresBackup) {
          originalManifest =
            await createDirectoryManifest(
              primary,
            );

          backup =
            await createEmulatorBackup({
              sourceDirectory: primary,
              backupDirectory: backups,
            });

          await verifySnapshotManifest(
            backup.directory,
            originalManifest,
          );
        }

        // ------------------------------------------
        // 4. Final pre-promotion verification
        // ------------------------------------------

        const finalIncoming =
          await verifyPreparedSnapshot(
            prepared,
          );

        const finalExisting =
          await inspectEmulatorExport(
            primary,
          );

        const finalDecision =
          assertSafeExportReplacement(
            finalExisting,
            finalIncoming,
          );

        if (
          finalDecision.requiresBackup !==
          decision.requiresBackup
        ) {
          throw new Error(
            "The primary snapshot changed during promotion preparation.",
          );
        }

        if (decision.requiresBackup) {
          await verifySnapshotManifest(
            primary,
            originalManifest,
          );
        }

        // ------------------------------------------
        // 5. Move original to rollback location
        // ------------------------------------------

        if (decision.requiresBackup) {
          if (
            await pathExists(
              rollbackDirectory,
            )
          ) {
            throw new Error(
              "The rollback location is already occupied.",
            );
          }

          await renameSafeDirectory(
            primary,
            rollbackDirectory,
          );

          originalMoved = true;

          await verifySnapshotManifest(
            rollbackDirectory,
            originalManifest,
          );
        }

        // ------------------------------------------
        // 6. Promote prepared replacement
        // ------------------------------------------

        if (await pathExists(primary)) {
          throw new Error(
            "The primary snapshot location is unexpectedly occupied.",
          );
        }

        await renameSafeDirectory(
          prepared.preparedDirectory,
          primary,
        );

        replacementMoved = true;

        // ------------------------------------------
        // 7. Verify promoted snapshot
        // ------------------------------------------

        const inspection =
          await verifySnapshotManifest(
            primary,
            prepared.manifest,
          );

        // The replacement is now committed.
        // Cleanup failures must not trigger rollback
        // of a successfully verified snapshot.

        const warnings = [];
        let cleanupCompleted = false;

        try {
          await removeSafeWorkspace({
            workspace,
            staging,
            source,
            primary,
            backups,
          });

          cleanupCompleted = true;
        } catch (cleanupError) {
          warnings.push(
            `Promotion succeeded, but its workspace could not be removed: ${workspace}. ${cleanupError.message}`,
          );
        }

        return {
          promoted: true,
          verified: true,

          directory: primary,

          inspection,

          backup,

          replacedExisting:
            decision.requiresBackup,

          warnings,

          cleanupCompleted,

          recoveryWorkspaceDirectory:
            cleanupCompleted ? null : workspace,
        };
      } catch (error) {
        // ------------------------------------------
        // 8. Recover from failed promotion
        // ------------------------------------------

        if (!prepared) {
          throw error;
        }

        const workspace =
          prepared.workspaceDirectory;

        if (
          originalMoved ||
          replacementMoved
        ) {
          try {
            await rollbackPromotion({
              primary,
              workspace,
              rollbackDirectory,
              originalManifest,
              originalMoved,
              replacementMoved,
            });
          } catch (rollbackError) {
            const recoveryError =
              new AggregateError(
                [
                  error,
                  rollbackError,
                ],
                [
                  "Snapshot promotion failed and rollback could not be completed.",
                  `Recovery workspace: ${workspace}`,
                  `Permanent backup: ${backup?.directory ?? "None"}`,
                ].join("\n"),
              );

            recoveryError.code =
              "rollback-failed";

            recoveryError.workspaceDirectory =
              workspace;

            recoveryError.backupDirectory =
              backup?.directory ?? null;

            throw recoveryError;
          }

          // Preserve the workspace after rollback
          // so the failed replacement can be inspected.

          const recoveredError = new Error(
            [
              "Snapshot promotion failed.",
              "Rollback completed successfully.",
              `Recovery workspace preserved: ${workspace}`,
            ].join("\n"),
            { cause: error },
          );

          recoveredError.code =
            "promotion-rolled-back";

          recoveredError.workspaceDirectory =
            workspace;

          throw recoveredError;
        }

        // No primary snapshot was moved.
        // Only remove our preparation workspace.

        try {
          await removeSafeWorkspace({
            workspace,
            staging,
            source,
            primary,
            backups,
          });
        } catch (cleanupError) {
          throw new AggregateError(
            [
              error,
              cleanupError,
            ],
            `Promotion failed and its workspace could not be removed: ${workspace}`,
          );
        }

        throw error;
      }
    },
  );
}