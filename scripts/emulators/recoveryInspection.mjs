import fs from "node:fs/promises";
import path from "node:path";

import {
  STAGING_DIRECTORY,
} from "./config.mjs";

import {
  resolveSafeDirectory,
} from "./paths.mjs";

import {
  inspectEmulatorExport,
  EXPORT_STATES,
} from "./persistence.mjs";

// --------------------------------------------------
// Recovery inspection constants
// --------------------------------------------------

export const RECOVERY_WORKSPACE_STATES =
  Object.freeze({
    MISSING: "missing",
    INSPECTED: "inspected",
    INVALID: "invalid",
    UNREADABLE: "unreadable",
  });

export const RECOVERY_SNAPSHOT_ROLES =
  Object.freeze({
    PREPARED: "prepared",
    ROLLBACK: "rollback",
    FAILED_REPLACEMENT: "failed-replacement",
  });

const SNAPSHOT_ROLES = Object.freeze(
  Object.values(RECOVERY_SNAPSHOT_ROLES),
);

const UNREADABLE_ERROR_CODES = new Set([
  "EACCES",
  "EPERM",
  "EBUSY",
  "EIO",
]);

// --------------------------------------------------
// Result construction
// --------------------------------------------------

function createWorkspaceResult(directory) {
  return {
    directory,
    name: path.basename(directory),

    state:
      RECOVERY_WORKSPACE_STATES.MISSING,

    exists: false,

    snapshots: {
      prepared: null,
      rollback: null,
      "failed-replacement": null,
    },

    candidates: [],
    unexpectedEntries: [],
    errors: [],

    requiresReview: false,
  };
}

function getErrorMessage(error) {
  return error instanceof Error
    ? error.message
    : String(error);
}

function recordWorkspaceError(
  result,
  error,
) {
  result.state =
    UNREADABLE_ERROR_CODES.has(error?.code)
      ? RECOVERY_WORKSPACE_STATES.UNREADABLE
      : RECOVERY_WORKSPACE_STATES.INVALID;

  result.requiresReview = true;

  result.errors.push(
    getErrorMessage(error),
  );

  return result;
}

// --------------------------------------------------
// Workspace path validation
// --------------------------------------------------

function resolveWorkspaceLocation(
  workspaceDirectory,
  stagingDirectory,
) {
  if (
    typeof workspaceDirectory !== "string" ||
    workspaceDirectory.trim().length === 0
  ) {
    throw new Error(
      "A recovery workspace directory is required.",
    );
  }

  if (
    typeof stagingDirectory !== "string" ||
    stagingDirectory.trim().length === 0
  ) {
    throw new Error(
      "A staging directory is required.",
    );
  }

  const workspace = path.resolve(
    workspaceDirectory,
  );

  const staging = path.resolve(
    stagingDirectory,
  );

  const relative = path.relative(
    staging,
    workspace,
  );

  if (
    !relative.startsWith("promotion-") ||
    relative.includes(path.sep) ||
    path.isAbsolute(relative)
  ) {
    throw new Error(
      "A recovery workspace must be a direct promotion directory inside staging.",
    );
  }

  return {
    workspace,
    staging,
  };
}

async function validateWorkspaceLocation(
  workspace,
  staging,
) {
  const stagingInspection =
    await resolveSafeDirectory(
      staging,
      {
        allowMissing: true,
      },
    );

  const workspaceInspection =
    await resolveSafeDirectory(
      workspace,
      {
        allowMissing: true,
      },
    );

  const relative = path.relative(
    stagingInspection.canonicalPath,
    workspaceInspection.canonicalPath,
  );

  if (
    !relative.startsWith("promotion-") ||
    relative.includes(path.sep) ||
    path.isAbsolute(relative)
  ) {
    throw new Error(
      "The recovery workspace location is unsafe.",
    );
  }

  return workspaceInspection;
}

// --------------------------------------------------
// Workspace entry classification
// --------------------------------------------------

function classifyEntry(entry) {
  if (entry.isSymbolicLink()) {
    return "symbolic-link";
  }

  if (entry.isDirectory()) {
    return "directory";
  }

  if (entry.isFile()) {
    return "file";
  }

  return "other";
}

function getUnexpectedEntries(entries) {
  return entries
    .filter(
      (entry) =>
        !SNAPSHOT_ROLES.includes(
          entry.name,
        ),
    )
    .map((entry) => ({
      name: entry.name,
      type: classifyEntry(entry),
    }))
    .sort((first, second) => {
      if (first.name < second.name) {
        return -1;
      }

      if (first.name > second.name) {
        return 1;
      }

      return 0;
    });
}

// --------------------------------------------------
// Recovery snapshot inspection
// --------------------------------------------------

async function inspectRecoverySnapshot(
  workspace,
  role,
) {
  const directory = path.join(
    workspace,
    role,
  );

  const inspection =
    await inspectEmulatorExport(
      directory,
    );

  return {
    role,
    directory,
    inspection,

    // Structural validation cannot establish
    // that a previous promotion was completed
    // or that its original manifest matched.

    verified: false,

    structurallyValid:
      inspection.valid === true &&
      (
        inspection.state ===
          EXPORT_STATES.EMPTY ||
        inspection.state ===
          EXPORT_STATES.POPULATED
      ),
  };
}

function collectSnapshotErrors(
  result,
  snapshot,
) {
  if (
    snapshot.inspection.state ===
    EXPORT_STATES.MISSING
  ) {
    return;
  }

  if (snapshot.structurallyValid) {
    return;
  }

  const errors =
    snapshot.inspection.errors;

  if (errors.length === 0) {
    result.errors.push(
      `${snapshot.role}: Snapshot inspection failed.`,
    );

    return;
  }

  for (const error of errors) {
    result.errors.push(
      `${snapshot.role}: ${error}`,
    );
  }
}

// --------------------------------------------------
// Individual recovery workspace inspection
// --------------------------------------------------

export async function inspectRecoveryWorkspace(
  workspaceDirectory,
  {
    stagingDirectory = STAGING_DIRECTORY,
  } = {},
) {
  const {
    workspace,
    staging,
  } = resolveWorkspaceLocation(
    workspaceDirectory,
    stagingDirectory,
  );

  const result =
    createWorkspaceResult(workspace);

  try {
    // Inspect the entry without following
    // symbolic links or directory junctions.

    const stagingInspection =
      await resolveSafeDirectory(
        staging,
        {
          allowMissing: true,
        },
      );

    if (!stagingInspection.exists) {
      return result;
    }

    let stats;

    try {
      stats = await fs.lstat(workspace);
    } catch (error) {
      if (error?.code === "ENOENT") {
        return result;
      }

      throw error;
    }

    result.exists = true;
    result.requiresReview = true;

    if (stats.isSymbolicLink()) {
      throw new Error(
        `Symbolic links and directory junctions are not permitted: ${workspace}`,
      );
    }

    if (!stats.isDirectory()) {
      throw new Error(
        `Expected a regular recovery workspace directory: ${workspace}`,
      );
    }

    const workspaceInspection =
      await validateWorkspaceLocation(
        workspace,
        staging,
      );

    if (!workspaceInspection.exists) {
      throw new Error(
        "The recovery workspace disappeared during inspection.",
      );
    }

    const entries = await fs.readdir(
      workspace,
      {
        withFileTypes: true,
      },
    );

    result.unexpectedEntries =
      getUnexpectedEntries(entries);

    for (const role of SNAPSHOT_ROLES) {
      // Revalidate the workspace before
      // inspecting each snapshot location.

      const currentWorkspace =
        await validateWorkspaceLocation(
          workspace,
          staging,
        );

      if (!currentWorkspace.exists) {
        throw new Error(
          "The recovery workspace disappeared during inspection.",
        );
      }

      const snapshot =
        await inspectRecoverySnapshot(
          workspace,
          role,
        );

      result.snapshots[role] =
        snapshot;

      collectSnapshotErrors(
        result,
        snapshot,
      );
    }

    // Check the workspace again before
    // publishing the inspection results.

    const finalWorkspace =
      await validateWorkspaceLocation(
        workspace,
        staging,
      );

    if (!finalWorkspace.exists) {
      throw new Error(
        "The recovery workspace disappeared during inspection.",
      );
    }

    result.candidates =
      SNAPSHOT_ROLES
        .map(
          (role) =>
            result.snapshots[role],
        )
        .filter(
          (snapshot) =>
            snapshot.structurallyValid,
        )
        .map((snapshot) => ({
          role: snapshot.role,
          directory: snapshot.directory,

          state:
            snapshot.inspection.state,

          populated:
            snapshot.inspection.populated,

          structurallyValid: true,
          verified: false,
        }));

    result.state =
      RECOVERY_WORKSPACE_STATES.INSPECTED;

    return result;
  } catch (error) {
    // Never publish recovery candidates
    // from an incomplete workspace inspection.

    result.candidates = [];

    return recordWorkspaceError(
      result,
      error,
    );
  }
}