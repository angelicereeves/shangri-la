import {
  DATA_DIRECTORY,
  BACKUP_DIRECTORY,
  STAGING_DIRECTORY,
  EMULATOR_SERVICES,
} from "./config.mjs";

import {
  EXPORT_STATES,
  assertImportableEmulatorExport,
} from "./persistence.mjs";

import {
  assertDistinctDirectories,
} from "./paths.mjs";

import {
  inspectEmulatorRecovery,
} from "./recovery.mjs";

import {
  withOperationLock,
} from "./operationLock.mjs";

import {
  assertEmulatorPortsAvailable,
  runFirebaseCommand,
  reportOperationalError,
} from "./runtime.mjs";

async function startEmulators() {
  const fresh = process.argv.includes("--fresh");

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

  await assertEmulatorPortsAvailable();

  // Use a separate startup lock so the running
  // emulators can still be saved through the
  // persistence operation lock.

  const startupLockDirectory =
    `${STAGING_DIRECTORY}/runtime`;

  await withOperationLock(
    {
      stagingDirectory: startupLockDirectory,
      operation: fresh
        ? "fresh-emulator-session"
        : "emulator-session",
    },
    async () => {
      await assertEmulatorPortsAvailable();

      const recovery =
        await inspectEmulatorRecovery();

      if (recovery.requiresReview) {
        throw new Error(
          [
            "Emulator startup refused.",
            "Persistence requires investigation.",
            ...recovery.findings.map(
              (finding) => finding.message,
            ),
            "Run npm run emulators:status for details.",
          ].join("\n"),
        );
      }

      const args = [
        "emulators:start",
        "--only",
        EMULATOR_SERVICES.join(","),
      ];

      if (fresh) {
        console.log(
          "\nStarting an empty emulator session.",
        );

        console.log(
          "The saved primary snapshot will not be imported or overwritten.",
        );

        console.log(
          "Do not run save or backup commands during this fresh session.",
        );
      } else if (
        recovery.primary.state ===
        EXPORT_STATES.MISSING
      ) {
        console.log(
          "\nNo saved snapshot exists.",
        );

        console.log(
          "Starting a new emulator environment.",
        );
      } else {
        const inspection =
          assertImportableEmulatorExport(
            recovery.primary,
            { allowUnlabeled: process.argv.includes("--allow-unlabeled") },
          );

        args.push(
          "--import",
          DATA_DIRECTORY,
        );

        console.log(
          "\nRestoring saved emulator data.",
        );

        console.log(
          "Authentication accounts:",
          inspection.authAccountCount,
        );

        console.log(
          "Firestore data files:",
          inspection.firestoreDataFileCount,
        );
      }

      console.log(
        "\nAutomatic export to the primary snapshot is disabled.",
      );

      if (!fresh) {
        console.log(
          "Run npm run emulators:save before stopping Firebase.",
        );
      }

      await runFirebaseCommand(args);

      console.log(
        "\nFirebase emulator session ended.",
      );

      console.log(
        "The saved primary snapshot was not automatically modified.",
      );
    },
  );
}

startEmulators().catch(reportOperationalError);