import fs from "node:fs/promises";
import path from "node:path";

import {
  PROJECT_ID,
  STAGING_DIRECTORY,
} from "./config.mjs";

import {
  inspectEmulatorRuntime,
  reportOperationalError,
} from "./runtime.mjs";

import {
  inspectEmulatorRecovery,
} from "./recovery.mjs";

import {
  inspectOperationLock,
} from "./operationLock.mjs";

import {
  resolveSafeDirectory,
} from "./paths.mjs";

async function listLiveExportWorkspaces() {
  const inspection =
    await resolveSafeDirectory(
      STAGING_DIRECTORY,
      { allowMissing: true },
    );

  if (!inspection.exists) {
    return [];
  }

  const entries = await fs.readdir(
    STAGING_DIRECTORY,
  );

  return entries
    .filter((name) =>
      name.startsWith("live-export-"),
    )
    .map((name) =>
      path.join(STAGING_DIRECTORY, name),
    )
    .sort();
}

function printLock(label, lock) {
  if (!lock.locked) {
    console.log(`${label}: clear`);
    return;
  }

  if (!lock.valid) {
    console.log(`${label}: invalid`);
    console.log("Location:", lock.directory);

    for (const error of lock.errors) {
      console.log(" -", error);
    }

    return;
  }

  console.log(
    `${label}: ${lock.owner.operation}`,
  );

  console.log("PID:", lock.owner.pid);

  console.log(
    "Acquired:",
    lock.owner.acquiredAt,
  );

  console.log(
    "Location:",
    lock.directory,
  );
}

async function showStatus() {
  const [
    runtime,
    recovery,
    runtimeLock,
    exportLock,
    liveExportWorkspaces,
  ] = await Promise.all([
    inspectEmulatorRuntime(),

    inspectEmulatorRecovery(),

    inspectOperationLock(
      path.join(STAGING_DIRECTORY, "runtime"),
    ),

    inspectOperationLock(
      path.join(STAGING_DIRECTORY, "live-export"),
    ),

    listLiveExportWorkspaces(),
  ]);

  console.log("\nSHANGRI-LA EMULATOR STATUS");
  console.log("=".repeat(50));

  console.log("Project:", PROJECT_ID);

  console.log("\nRUNNING SERVICES");

  for (const [name, service] of Object.entries(
    runtime.services,
  )) {
    console.log(
      `${name.padEnd(12)} ${service.state.padEnd(12)} ${service.host}:${service.port}`,
    );
  }

  console.log("\nSAVED SNAPSHOT");

  if (recovery.primary) {
    console.log(
      "State:",
      recovery.primary.state,
    );

    console.log(
      "Location:",
      recovery.primary.directory,
    );

    console.log(
      "Authentication accounts:",
      recovery.primary.authAccountCount,
    );

    console.log(
      "Firestore data files:",
      recovery.primary.firestoreDataFileCount,
    );

    console.log(
      "Firestore data bytes:",
      recovery.primary.firestoreDataBytes,
    );
  } else {
    console.log(
      "The primary snapshot could not be inspected.",
    );
  }

  console.log("\nBACKUPS");

  console.log(
    "Discovered:",
    recovery.backups.length,
  );

  console.log(
    "Structurally valid:",
    recovery.backups.filter(
      (backup) => backup.valid,
    ).length,
  );

  for (const backup of recovery.backups.slice(
    0,
    5,
  )) {
    console.log(
      ` - ${backup.name} (${backup.state})`,
    );
  }

  console.log("\nOPERATION LOCKS");

  if (recovery.lock) {
    printLock("Persistence", recovery.lock);
  }

  printLock("Runtime", runtimeLock);
  printLock("Live export", exportLock);

  console.log("\nRECOVERY");

  console.log("State:", recovery.state);

  console.log(
    "Promotion workspaces:",
    recovery.workspaces.length,
  );

  console.log(
    "Incomplete backups:",
    recovery.incompleteBackups.length,
  );

  console.log(
    "Retained live exports:",
    liveExportWorkspaces.length,
  );

  for (const workspace of liveExportWorkspaces) {
    console.log(" -", workspace);
  }

  for (const finding of recovery.findings) {
    console.log(
      ` - [${finding.code}] ${finding.message}`,
    );

    if (finding.directory) {
      console.log("   ", finding.directory);
    }
  }

  if (
    recovery.requiresReview ||
    liveExportWorkspaces.length > 0 ||
    (runtimeLock.locked && !runtimeLock.valid) ||
    (exportLock.locked && !exportLock.valid)
  ) {
    console.log(
      "\nPersistence evidence requires review.",
    );

    process.exitCode = 1;
  } else {
    console.log(
      "\nNo structural recovery issues detected.",
    );
  }

  console.log(
    "\nPort reachability does not independently establish Firebase service identity.",
  );

  console.log(
    "Firestore data file counts are not document counts.",
  );

  console.log(
    "This inspection did not modify saved data.",
  );
}

showStatus().catch(reportOperationalError);