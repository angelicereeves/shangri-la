import fs from "node:fs/promises";
import path from "node:path";

import {
  DATA_DIRECTORY,
  BACKUP_DIRECTORY,
  STAGING_DIRECTORY,
  EMULATOR_SERVICES,
} from "./config.mjs";

import {
  assertDistinctDirectories,
  resolveSafeDirectory,
} from "./paths.mjs";

import {
  inspectEmulatorExport,
  recordFreshExportProject,
  assertValidEmulatorExport,
  assertImportableEmulatorExport,
} from "./persistence.mjs";

import {
  createEmulatorBackup,
} from "./backups.mjs";

import {
  inspectOperationLock,
  withOperationLock,
} from "./operationLock.mjs";

import {
  promoteEmulatorSnapshot,
} from "./promoteSnapshot.mjs";

import {
  inspectEmulatorRecovery,
} from "./recovery.mjs";

import {
  assertEmulatorsReachable,
  runFirebaseCommand,
  reportOperationalError,
} from "./runtime.mjs";

async function assertSaveAllowed() {
  const runtimeLock =
    await inspectOperationLock(
      path.join(STAGING_DIRECTORY, "runtime"),
    );

  if (runtimeLock.locked) {
    if (!runtimeLock.valid) {
      throw new Error(
        "The emulator runtime lock is invalid. Saving was refused.",
      );
    }

    if (
      runtimeLock.owner.operation !==
      "emulator-session"
    ) {
      throw new Error(
        "Saving from a fresh or unrecognized emulator session is not permitted.",
      );
    }
  }

  const recovery =
    await inspectEmulatorRecovery();

  if (recovery.requiresReview) {
    throw new Error(
      [
        "Saving was refused because persistence requires investigation.",
        ...recovery.findings.map(
          (finding) => finding.message,
        ),
      ].join("\n"),
    );
  }

  if (recovery.primary.valid) {
    assertImportableEmulatorExport(recovery.primary, { allowUnlabeled: true });
  }

  await assertEmulatorsReachable();
}

async function saveEmulators() {
  await assertDistinctDirectories([
    {
      name: "primary",
      directory: DATA_DIRECTORY,
      allowMissing: true,
    },
    {
      name: "backups",
      directory: BACKUP_DIRECTORY,
      allowMissing: true,
    },
    {
      name: "staging",
      directory: STAGING_DIRECTORY,
      allowMissing: true,
    },
  ]);

  await withOperationLock(
    {
      stagingDirectory: path.join(
        STAGING_DIRECTORY,
        "live-export",
      ),

      operation: "live-emulator-export",
    },
    async () => {
      await assertSaveAllowed();

      await resolveSafeDirectory(
        STAGING_DIRECTORY,
      );

      const workspace = await fs.mkdtemp(
        path.join(
          STAGING_DIRECTORY,
          "live-export-",
        ),
      );

      const exportDirectory = path.join(
        workspace,
        "snapshot",
      );

      console.log(
        "\nExporting running emulator data...",
      );

      console.log(
        "Temporary export:",
        exportDirectory,
      );

      try {
        await runFirebaseCommand([
          "emulators:export",
          exportDirectory,
          "--only",
          EMULATOR_SERVICES.join(","),
        ]);

        await recordFreshExportProject(exportDirectory);

        const inspection =
          assertValidEmulatorExport(
            await inspectEmulatorExport(
              exportDirectory,
            ),
          );

        console.log(
          "\nExport passed structural validation.",
        );

        console.log(
          "Authentication accounts:",
          inspection.authAccountCount,
        );

        console.log(
          "Firestore data files:",
          inspection.firestoreDataFileCount,
        );

        // Recheck session and persistence conditions
        // before publishing any saved data.

        await assertSaveAllowed();

        // Preserve the new export independently.
        // Promotion will also protect the previous
        // primary snapshot when one exists.

        const backup =
          await createEmulatorBackup({
            sourceDirectory: exportDirectory,
            backupDirectory: BACKUP_DIRECTORY,
          });

        console.log(
          "\nVerified live backup:",
          backup.directory,
        );

        const promotion =
          await promoteEmulatorSnapshot({
            sourceDirectory: exportDirectory,
          });

        console.log(
          "\nEmulator data saved successfully.",
        );

        console.log(
          "Primary snapshot:",
          promotion.directory,
        );

        if (promotion.backup) {
          console.log(
            "Previous snapshot preserved:",
            promotion.backup.directory,
          );
        }

        for (const warning of promotion.warnings) {
          console.warn(warning);
        }

        if (!promotion.cleanupCompleted) {
          console.warn(
            "The live export workspace has been preserved for investigation:",
            workspace,
          );

          return {
            saved: true,
            backup,
            promotion,
            workspace,
          };
        }

        try {
          await resolveSafeDirectory(workspace);

          await fs.rm(workspace, {
            recursive: true,
            force: true,
          });
        } catch (error) {
          console.warn(
            "The data was saved, but temporary export cleanup failed:",
            error.message,
          );

          console.warn(
            "Preserved workspace:",
            workspace,
          );
        }

        return {
          saved: true,
          backup,
          promotion,
        };
      } catch (error) {
        console.error(
          "\nThe temporary export has been preserved:",
          workspace,
        );

        throw error;
      }
    },
  );
}

saveEmulators().catch(reportOperationalError);