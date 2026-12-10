import fs from "node:fs/promises";
import path from "node:path";

import {
  DATA_DIRECTORY,
  PROJECT_ID,
  EXPORT_FILES,
} from "./config.mjs";

import {
  resolveSafeDirectory,
} from "./paths.mjs";

// --------------------------------------------------
// Export states
// --------------------------------------------------

export const EXPORT_STATES = Object.freeze({
  MISSING: "missing",
  INVALID: "invalid",
  EMPTY: "empty",
  POPULATED: "populated",
  UNREADABLE: "unreadable",
});

// --------------------------------------------------
// Internal helpers
// --------------------------------------------------

function createInspectionResult(
  directory,
  overrides = {},
) {
  return {
    directory,
    state: EXPORT_STATES.MISSING,
    exists: false,
    valid: false,
    populated: false,
    authAccountCount: 0,
    firestoreDataFileCount: 0,
    firestoreDataBytes: 0,
    errors: [],
    projectId: null,
    ...overrides,
  };
}

function isPlainObject(value) {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function getErrorMessage(error) {
  return error instanceof Error
    ? error.message
    : String(error);
}

async function readJsonFile(filePath) {
  const contents = await fs.readFile(
    filePath,
    "utf8",
  );

  return JSON.parse(contents);
}

async function assertRegularFile(filePath) {
  const stats = await fs.lstat(filePath);

  if (!stats.isFile()) {
    throw new Error(
      `Expected a regular file: ${filePath}`,
    );
  }

  return stats;
}

async function assertDirectory(directory) {
  await resolveSafeDirectory(directory);
}

// --------------------------------------------------
// Firestore export inspection
// --------------------------------------------------

async function inspectFirestoreFiles(directory) {
  await assertDirectory(directory);

  let dataFileCount = 0;
  let dataBytes = 0;

  const entries = await fs.readdir(directory, {
    withFileTypes: true,
  });

  for (const entry of entries) {
    const entryPath = path.join(
      directory,
      entry.name,
    );

    if (entry.isSymbolicLink()) {
      throw new Error(
        `Unexpected symbolic link: ${entryPath}`,
      );
    }

    if (entry.isDirectory()) {
      const nested =
        await inspectFirestoreFiles(entryPath);

      dataFileCount += nested.dataFileCount;
      dataBytes += nested.dataBytes;

      continue;
    }

    if (!entry.isFile()) {
      throw new Error(
        `Unexpected export entry: ${entryPath}`,
      );
    }

    if (/^output-\d+$/.test(entry.name)) {
      const stats = await assertRegularFile(entryPath);

      if (stats.size > 0) {
        dataFileCount += 1;
        dataBytes += stats.size;
      }
    }
  }

  return {
    dataFileCount,
    dataBytes,
  };
}

// --------------------------------------------------
// Export metadata validation
// --------------------------------------------------

function validateExportMetadata(metadata) {
  if (!isPlainObject(metadata)) {
    throw new Error(
      "Export metadata must be an object.",
    );
  }

  if (!isPlainObject(metadata.auth)) {
    throw new Error(
      "Authentication export metadata is missing.",
    );
  }

  if (!isPlainObject(metadata.firestore)) {
    throw new Error(
      "Firestore export metadata is missing.",
    );
  }

  if (metadata.auth.path !== "auth_export") {
    throw new Error(
      "Unexpected authentication export path.",
    );
  }

  if (
    metadata.firestore.path !==
    "firestore_export"
  ) {
    throw new Error(
      "Unexpected Firestore export path.",
    );
  }
}

// --------------------------------------------------
// Authentication export validation
// --------------------------------------------------

function validateAuthAccounts(accounts) {
  if (!isPlainObject(accounts)) {
    throw new Error(
      "Authentication export must be an object.",
    );
  }

  if (!Array.isArray(accounts.users)) {
    throw new Error(
      "Authentication export must contain a users array.",
    );
  }

  const userIds = new Set();

  for (const user of accounts.users) {
    if (!isPlainObject(user)) {
      throw new Error(
        "Authentication export contains an invalid user.",
      );
    }

    if (
      typeof user.localId !== "string" ||
      user.localId.trim().length === 0
    ) {
      throw new Error(
        "Authentication export contains a user without a valid ID.",
      );
    }

    if (userIds.has(user.localId)) {
      throw new Error(
        "Authentication export contains duplicate user IDs.",
      );
    }

    userIds.add(user.localId);
  }

  return accounts.users.length;
}

// --------------------------------------------------
// Export inspection
// --------------------------------------------------

const provenanceFilename = "shangri-la-export-provenance.json";

async function readExportProject(directory) {
  const manifest = path.join(directory, provenanceFilename);
  const stats = await fs.lstat(manifest).catch((error) => {
    if (error?.code === "ENOENT") return null;
    throw error;
  });
  if (!stats) return null;
  if (!stats.isFile()) throw new Error("Export provenance must be a regular file.");

  const data = await readJsonFile(manifest);
  if (!isPlainObject(data) || data.version !== 1 ||
      typeof data.projectId !== "string" ||
      !/^demo-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.projectId)) {
    throw new Error("Invalid emulator export provenance.");
  }
  return data.projectId;
}

// Call only after a new CLI export succeeds, before copying or promoting it.
export async function recordFreshExportProject(directory) {
  const { directory: safeDirectory } = assertValidEmulatorExport(
    await inspectEmulatorExport(directory),
  );
  await fs.writeFile(
    path.join(safeDirectory, provenanceFilename),
    JSON.stringify({ version: 1, projectId: PROJECT_ID }) + "\n",
    { flag: "wx" },
  );
}

export function assertImportableEmulatorExport(inspection, { allowUnlabeled = false } = {}) {
  const result = assertValidEmulatorExport(inspection);
  if (result.projectId !== null && result.projectId !== PROJECT_ID) {
    throw new Error(`The saved export belongs to ${result.projectId}, but this workspace uses ${PROJECT_ID}.`);
  }
  if (result.projectId === null && !allowUnlabeled) {
    throw new Error("This legacy emulator export has no project label. Verify its origin, then run npm run emulators:restore -- --allow-unlabeled.");
  }
  return result;
}

export async function inspectEmulatorExport(
  directory = DATA_DIRECTORY,
) {
  const resolvedDirectory = path.resolve(directory);

  const result = createInspectionResult(
    resolvedDirectory,
  );

  try {
    const directoryInspection =
      await resolveSafeDirectory(
        resolvedDirectory,
        { allowMissing: true },
      );

    if (!directoryInspection.exists) {
      return result;
    }

    result.exists = true;
  } catch (error) {
    const unreadable = [
      "EACCES",
      "EPERM",
      "EBUSY",
      "EIO",
    ].includes(error?.code);

    return {
      ...result,
      state: unreadable
        ? EXPORT_STATES.UNREADABLE
        : EXPORT_STATES.INVALID,
      errors: [getErrorMessage(error)],
    };
  }

  try {
    const metadataPath = path.join(
      resolvedDirectory,
      EXPORT_FILES.metadata,
    );

    const authAccountsPath = path.join(
      resolvedDirectory,
      EXPORT_FILES.authAccounts,
    );

    const authConfigPath = path.join(
      resolvedDirectory,
      EXPORT_FILES.authConfig,
    );

    const firestoreMetadataPath = path.join(
      resolvedDirectory,
      EXPORT_FILES.firestoreMetadata,
    );

    const firestoreDirectory = path.join(
      resolvedDirectory,
      "firestore_export",
    );

    await assertDirectory(
      path.join(
        resolvedDirectory,
        "auth_export",
      ),
    );

    await assertDirectory(firestoreDirectory);

    await assertRegularFile(metadataPath);
    await assertRegularFile(authAccountsPath);
    await assertRegularFile(authConfigPath);

    const firestoreMetadataStats =
      await assertRegularFile(
        firestoreMetadataPath,
      );

    if (firestoreMetadataStats.size === 0) {
      throw new Error(
        "Firestore export metadata is empty.",
      );
    }

    const metadata =
      await readJsonFile(metadataPath);

    validateExportMetadata(metadata);
    const projectId = await readExportProject(resolvedDirectory);

    const accounts =
      await readJsonFile(authAccountsPath);

    const authAccountCount =
      validateAuthAccounts(accounts);

    const authConfig =
      await readJsonFile(authConfigPath);

    if (!isPlainObject(authConfig)) {
      throw new Error(
        "Authentication configuration must be an object.",
      );
    }

    const firestore =
      await inspectFirestoreFiles(
        firestoreDirectory,
      );

    const populated =
      authAccountCount > 0 ||
      firestore.dataFileCount > 0;

    return {
      ...result,
      state: populated
        ? EXPORT_STATES.POPULATED
        : EXPORT_STATES.EMPTY,
      valid: true,
      projectId,
      populated,
      authAccountCount,
      firestoreDataFileCount:
        firestore.dataFileCount,
      firestoreDataBytes:
        firestore.dataBytes,
    };
  } catch (error) {
    const unreadable = [
      "EACCES",
      "EPERM",
      "EBUSY",
      "EIO",
    ].includes(error?.code);

    return {
      ...result,
      state: unreadable
        ? EXPORT_STATES.UNREADABLE
        : EXPORT_STATES.INVALID,
      errors: [getErrorMessage(error)],
    };
  }
}

// --------------------------------------------------
// Public inspection helpers
// --------------------------------------------------

export function isValidEmulatorExport(
  inspection,
) {
  return (
    inspection?.valid === true &&
    (
      inspection.state === EXPORT_STATES.EMPTY ||
      inspection.state === EXPORT_STATES.POPULATED
    )
  );
}

export function isPopulatedEmulatorExport(
  inspection,
) {
  return (
    isValidEmulatorExport(inspection) &&
    inspection.populated === true &&
    inspection.state === EXPORT_STATES.POPULATED
  );
}

export function assertValidEmulatorExport(
  inspection,
) {
  if (!isValidEmulatorExport(inspection)) {
    const details =
      inspection?.errors?.join("; ") ||
      "No additional details available.";

    throw new Error(
      `Invalid emulator export: ${
        inspection?.state ?? "unknown"
      }. ${details}`,
    );
  }

  return inspection;
}