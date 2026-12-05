import fs from "node:fs/promises";
import path from "node:path";

import {
  DATA_DIRECTORY,
  BACKUP_DIRECTORY,
  STAGING_DIRECTORY,
} from "./config.mjs";

import {
  inspectEmulatorExport,
  EXPORT_STATES,
} from "./persistence.mjs";

import {
  inspectOperationLock,
} from "./operationLock.mjs";

import {
  listPromotionWorkspaces,
} from "./promoteSnapshot.mjs";

import {
  listEmulatorBackups,
} from "./backups.mjs";

import {
  inspectRecoveryWorkspace,
  RECOVERY_WORKSPACE_STATES,
} from "./recoveryInspection.mjs";

import {
  resolveSafeDirectory,
} from "./paths.mjs";

export const RECOVERY_STATES = Object.freeze({
  CLEAR: "clear",
  REVIEW_REQUIRED: "review-required",
  INSPECTION_FAILED: "inspection-failed",
});

export const RECOVERY_FINDINGS = Object.freeze({
  LOCK_PRESENT: "lock-present",
  INVALID_LOCK: "invalid-lock",
  INVALID_PRIMARY: "invalid-primary",
  MISSING_PRIMARY: "missing-primary",
  PENDING_WORKSPACE: "pending-workspace",
  MULTIPLE_WORKSPACES: "multiple-workspaces",
  INVALID_WORKSPACE: "invalid-workspace",
  EMPTY_WORKSPACE: "empty-workspace",
  PREPARED_PRESENT: "prepared-present",
  ROLLBACK_PRESENT: "rollback-present",
  FAILED_REPLACEMENT_PRESENT: "failed-replacement-present",
  UNEXPECTED_ENTRIES: "unexpected-entries",
  INVALID_SNAPSHOT: "invalid-snapshot",
  INVALID_BACKUP: "invalid-backup",
  INCOMPLETE_BACKUP: "incomplete-backup",
  INSPECTION_ERROR: "inspection-error",
  OBSERVATIONS_CHANGED: "observations-changed",
});

function errorMessage(error) {
  return error instanceof Error
    ? error.message
    : String(error);
}

function addFinding(result, code, message, directory = null) {
  result.findings.push({
    code,
    message,
    directory,
  });
}

function recordError(result, section, error) {
  const message = errorMessage(error);

  result.errors.push({
    section,
    message,
  });

  addFinding(
    result,
    RECOVERY_FINDINGS.INSPECTION_ERROR,
    `${section}: ${message}`,
  );
}

function inspectWorkspaceFindings(result, workspace) {
  const directory = workspace.directory;

  addFinding(
    result,
    RECOVERY_FINDINGS.PENDING_WORKSPACE,
    "An unresolved promotion workspace was discovered.",
    directory,
  );

  if (
    workspace.state !==
    RECOVERY_WORKSPACE_STATES.INSPECTED
  ) {
    addFinding(
      result,
      RECOVERY_FINDINGS.INVALID_WORKSPACE,
      "The workspace could not be completely inspected.",
      directory,
    );

    return;
  }

  const roles = [
    [
      "prepared",
      RECOVERY_FINDINGS.PREPARED_PRESENT,
      "A prepared replacement remains in the workspace.",
    ],
    [
      "rollback",
      RECOVERY_FINDINGS.ROLLBACK_PRESENT,
      "A preserved original snapshot may be available.",
    ],
    [
      "failed-replacement",
      RECOVERY_FINDINGS.FAILED_REPLACEMENT_PRESENT,
      "Evidence of a failed replacement remains.",
    ],
  ];

  let presentSnapshots = 0;

  for (const [role, code, message] of roles) {
    const snapshot = workspace.snapshots[role];

    if (
      !snapshot ||
      snapshot.inspection.state === EXPORT_STATES.MISSING
    ) {
      continue;
    }

    presentSnapshots += 1;

    addFinding(
      result,
      code,
      message,
      snapshot.directory,
    );

    if (!snapshot.structurallyValid) {
      addFinding(
        result,
        RECOVERY_FINDINGS.INVALID_SNAPSHOT,
        `The ${role} snapshot failed structural validation.`,
        snapshot.directory,
      );
    }
  }

  if (
    presentSnapshots === 0 &&
    workspace.unexpectedEntries.length === 0
  ) {
    addFinding(
      result,
      RECOVERY_FINDINGS.EMPTY_WORKSPACE,
      "An empty unresolved workspace requires investigation.",
      directory,
    );
  }

  if (workspace.unexpectedEntries.length > 0) {
    addFinding(
      result,
      RECOVERY_FINDINGS.UNEXPECTED_ENTRIES,
      "The workspace contains unrecognized entries.",
      directory,
    );
  }
}

async function listIncompleteBackups(backupDirectory) {
  const inspection = await resolveSafeDirectory(
    backupDirectory,
    { allowMissing: true },
  );

  if (!inspection.exists) {
    return [];
  }

  const entries = await fs.readdir(
    backupDirectory,
    { withFileTypes: true },
  );

  return entries
    .filter((entry) =>
      entry.name.startsWith(".incomplete-"),
    )
    .map((entry) => ({
      name: entry.name,
      directory: path.join(
        backupDirectory,
        entry.name,
      ),
      type: entry.isSymbolicLink()
        ? "symbolic-link"
        : entry.isDirectory()
          ? "directory"
          : entry.isFile()
            ? "file"
            : "other",
    }))
    .sort((first, second) =>
      first.name.localeCompare(second.name),
    );
}

export async function inspectEmulatorRecovery({
  dataDirectory = DATA_DIRECTORY,
  backupDirectory = BACKUP_DIRECTORY,
  stagingDirectory = STAGING_DIRECTORY,
} = {}) {
  const directories = {
    primary: path.resolve(dataDirectory),
    backups: path.resolve(backupDirectory),
    staging: path.resolve(stagingDirectory),
  };

  const result = {
    inspectedAt: new Date().toISOString(),

    state: RECOVERY_STATES.CLEAR,

    directories,

    primary: null,
    lock: null,

    workspaces: [],
    backups: [],
    incompleteBackups: [],

    candidates: [],
    findings: [],
    errors: [],

    requiresReview: false,

    // This is an observational report, not an
    // atomic or transactionally verified snapshot.
    atomic: false,
  };

  let initialWorkspacePaths = null;
  let initialLock = null;

  // Inspect the operation lock before other locations.

  try {
    initialLock = await inspectOperationLock(
      directories.staging,
    );

    result.lock = initialLock;

    if (initialLock.locked) {
      addFinding(
        result,
        initialLock.valid
          ? RECOVERY_FINDINGS.LOCK_PRESENT
          : RECOVERY_FINDINGS.INVALID_LOCK,
        initialLock.valid
          ? "A persistence operation lock exists. Its owner may be active or interrupted."
          : "The persistence lock is invalid or unreadable.",
        initialLock.directory,
      );
    }
  } catch (error) {
    recordError(result, "lock", error);
  }

  // Inspect the currently saved primary snapshot.

  try {
    result.primary = await inspectEmulatorExport(
      directories.primary,
    );

    if (
      !result.primary.valid &&
      result.primary.state !== EXPORT_STATES.MISSING
    ) {
      addFinding(
        result,
        RECOVERY_FINDINGS.INVALID_PRIMARY,
        "The primary snapshot failed structural validation.",
        directories.primary,
      );
    }
  } catch (error) {
    recordError(result, "primary", error);
  }

  // Inspect all unresolved promotion workspaces.

  try {
    initialWorkspacePaths =
      await listPromotionWorkspaces(
        directories.staging,
      );

    if (initialWorkspacePaths.length > 1) {
      addFinding(
        result,
        RECOVERY_FINDINGS.MULTIPLE_WORKSPACES,
        "Multiple unresolved promotion workspaces exist.",
        directories.staging,
      );
    }

    for (const directory of initialWorkspacePaths) {
      try {
        const workspace =
          await inspectRecoveryWorkspace(
            directory,
            {
              stagingDirectory:
                directories.staging,
            },
          );

        result.workspaces.push(workspace);

        inspectWorkspaceFindings(
          result,
          workspace,
        );

        for (const candidate of workspace.candidates) {
          result.candidates.push({
            ...candidate,
            workspaceDirectory: directory,
            verified: false,
          });
        }
      } catch (error) {
        recordError(
          result,
          `workspace: ${directory}`,
          error,
        );
      }
    }
  } catch (error) {
    recordError(result, "workspaces", error);
  }

  // Inspect published backups.

  try {
    result.backups = await listEmulatorBackups(
      directories.backups,
    );

    for (const backup of result.backups) {
      if (!backup.valid) {
        addFinding(
          result,
          RECOVERY_FINDINGS.INVALID_BACKUP,
          "A published backup failed structural validation.",
          backup.directory,
        );
      }
    }
  } catch (error) {
    recordError(result, "backups", error);
  }

  // Report incomplete backup evidence separately.

  try {
    result.incompleteBackups =
      await listIncompleteBackups(
        directories.backups,
      );

    for (const backup of result.incompleteBackups) {
      addFinding(
        result,
        RECOVERY_FINDINGS.INCOMPLETE_BACKUP,
        "An incomplete backup remains on disk.",
        backup.directory,
      );
    }
  } catch (error) {
    recordError(
      result,
      "incomplete-backups",
      error,
    );
  }

  // Missing primary is normal on first startup.
  // It requires investigation when recovery evidence exists.

  if (
    result.primary?.state === EXPORT_STATES.MISSING &&
    (
      result.workspaces.length > 0 ||
      result.lock?.locked ||
      result.backups.length > 0 ||
      result.incompleteBackups.length > 0
    )
  ) {
    addFinding(
      result,
      RECOVERY_FINDINGS.MISSING_PRIMARY,
      "The primary snapshot is missing while persistence evidence exists.",
      directories.primary,
    );
  }

  // Detect obvious changes during inspection.

  try {
    const finalLock = await inspectOperationLock(
      directories.staging,
    );

    const finalWorkspacePaths =
      await listPromotionWorkspaces(
        directories.staging,
      );

    if (
      JSON.stringify(initialLock) !==
        JSON.stringify(finalLock) ||
      JSON.stringify(initialWorkspacePaths) !==
        JSON.stringify(finalWorkspacePaths)
    ) {
      addFinding(
        result,
        RECOVERY_FINDINGS.OBSERVATIONS_CHANGED,
        "Persistence observations changed during inspection. Repeat the inspection before taking action.",
        directories.staging,
      );

      result.candidates = [];
    }
  } catch (error) {
    recordError(
      result,
      "final-observation",
      error,
    );

    result.candidates = [];
  }

  result.requiresReview =
    result.findings.length > 0 ||
    result.errors.length > 0;

  if (result.errors.length > 0) {
    result.state =
      RECOVERY_STATES.INSPECTION_FAILED;
  } else if (result.requiresReview) {
    result.state =
      RECOVERY_STATES.REVIEW_REQUIRED;
  }

  return result;
}