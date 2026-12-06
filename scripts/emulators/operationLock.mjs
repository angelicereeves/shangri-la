import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

import {
  STAGING_DIRECTORY,
} from "./config.mjs";

import {
  resolveSafeDirectory,
} from "./paths.mjs";

// --------------------------------------------------
// Lock configuration
// --------------------------------------------------

export const LOCK_DIRECTORY_NAME =
  ".persistence-lock";

export const LOCK_METADATA_NAME =
  "owner.json";

export const LOCK_ERROR_CODES = Object.freeze({
  ALREADY_LOCKED: "already-locked",

  INVALID_OPERATION:
    "invalid-operation",

  INVALID_LOCK:
    "invalid-lock",

  OWNERSHIP_MISMATCH:
    "ownership-mismatch",

  RELEASE_FAILED_AFTER_SUCCESS:
    "release-failed-after-success",
});

// --------------------------------------------------
// Error helpers
// --------------------------------------------------

function createLockError(code, message) {
  const error = new Error(message);

  error.code = code;

  return error;
}

// --------------------------------------------------
// Lock paths
// --------------------------------------------------

export function getOperationLockDirectory(
  stagingDirectory = STAGING_DIRECTORY,
) {
  return path.join(
    path.resolve(stagingDirectory),
    LOCK_DIRECTORY_NAME,
  );
}

function getMetadataPath(lockDirectory) {
  return path.join(
    lockDirectory,
    LOCK_METADATA_NAME,
  );
}

// --------------------------------------------------
// Metadata validation
// --------------------------------------------------

function isValidLockMetadata(metadata) {
  return (
    typeof metadata === "object" &&
    metadata !== null &&
    !Array.isArray(metadata) &&

    typeof metadata.token === "string" &&
    metadata.token.length > 0 &&

    typeof metadata.operation === "string" &&
    metadata.operation.trim().length > 0 &&

    Number.isSafeInteger(metadata.pid) &&
    metadata.pid > 0 &&

    typeof metadata.acquiredAt === "string" &&
    !Number.isNaN(
      Date.parse(metadata.acquiredAt),
    )
  );
}

// --------------------------------------------------
// Lock inspection
// --------------------------------------------------

export async function inspectOperationLock(
  stagingDirectory = STAGING_DIRECTORY,
) {
  const directory =
    getOperationLockDirectory(
      stagingDirectory,
    );

  const result = {
    directory,
    locked: false,
    valid: false,
    owner: null,
    errors: [],
  };

  try {
    const inspection =
      await resolveSafeDirectory(
        directory,
        { allowMissing: true },
      );

    if (!inspection.exists) {
      return result;
    }
  } catch (error) {

    return {
      ...result,
      locked: true,
      errors: [
        error instanceof Error
          ? error.message
          : String(error),
      ],
    };
  }

  try {
    await resolveSafeDirectory(directory);

    const metadataPath =
      getMetadataPath(directory);

    const stats =
      await fs.lstat(metadataPath);

    if (!stats.isFile()) {
      throw new Error(
        "Lock metadata is not a regular file.",
      );
    }

    const contents = await fs.readFile(
      metadataPath,
      "utf8",
    );

    const metadata = JSON.parse(contents);

    if (!isValidLockMetadata(metadata)) {
      throw new Error(
        "Operation lock metadata is invalid.",
      );
    }

    return {
      ...result,
      locked: true,
      valid: true,
      owner: metadata,
    };
  } catch (error) {
    return {
      ...result,
      locked: true,
      errors: [
        error instanceof Error
          ? error.message
          : String(error),
      ],
    };
  }
}

// --------------------------------------------------
// Lock acquisition
// --------------------------------------------------

export async function acquireOperationLock({
  stagingDirectory = STAGING_DIRECTORY,
  operation,
} = {}) {
  if (
    typeof operation !== "string" ||
    operation.trim().length === 0
  ) {
    throw createLockError(
      LOCK_ERROR_CODES.INVALID_OPERATION,
      "A valid persistence operation name is required.",
    );
  }

  const staging = path.resolve(
    stagingDirectory,
  );

  try {
    await resolveSafeDirectory(
      staging,
      { allowMissing: true },
    );
  } catch (error) {
    throw createLockError(
      LOCK_ERROR_CODES.INVALID_LOCK,
      `The staging location is unsafe: ${
        error instanceof Error
          ? error.message
          : String(error)
      }`,
    );
  }

  await fs.mkdir(staging, {
    recursive: true,
  });

  try {
    await resolveSafeDirectory(staging);
  } catch (error) {
    throw createLockError(
      LOCK_ERROR_CODES.INVALID_LOCK,
      `The staging location is unsafe: ${
        error instanceof Error
          ? error.message
          : String(error)
      }`,
    );
  }

  const directory =
    getOperationLockDirectory(staging);

  const metadata = {
    token: randomUUID(),
    operation: operation.trim(),
    pid: process.pid,
    acquiredAt: new Date().toISOString(),
  };

  // Exclusive directory creation acts as the
  // cross-process lock acquisition operation.

  try {
    await resolveSafeDirectory(staging);

    await fs.mkdir(directory, {
      recursive: false,
    });
  } catch (error) {
    if (error?.code === "EEXIST") {
      throw createLockError(
        LOCK_ERROR_CODES.ALREADY_LOCKED,
        `Another persistence operation holds the lock: ${directory}`,
      );
    }

    throw error;
  }

  try {
    await resolveSafeDirectory(directory);

    await fs.writeFile(
      getMetadataPath(directory),
      JSON.stringify(metadata, null, 2),
      {
        encoding: "utf8",
        flag: "wx",
      },
    );
  } catch (error) {
    // Preserve the lock if initialization fails.
    // A subsequent operation must not assume
    // that an incomplete lock is safe to remove.

    throw new Error(
      `Unable to initialize the persistence lock. The lock has been preserved at ${directory}.`,
      { cause: error },
    );
  }

  let released = false;
  let releasePromise = null;

  async function performRelease() {
    const inspection =
      await inspectOperationLock(staging);

    if (
      !inspection.locked ||
      !inspection.valid
    ) {
      throw createLockError(
        LOCK_ERROR_CODES.INVALID_LOCK,
        "The operation lock is missing or invalid. Automatic removal was refused.",
      );
    }

    if (
      inspection.owner.token !==
      metadata.token
    ) {
      throw createLockError(
        LOCK_ERROR_CODES.OWNERSHIP_MISMATCH,
        "The operation lock belongs to another owner. Automatic removal was refused.",
      );
    }

    await resolveSafeDirectory(directory);

    const entries = await fs.readdir(
      directory,
    );

    if (
      entries.length !== 1 ||
      entries[0] !== LOCK_METADATA_NAME
    ) {
      throw createLockError(
        LOCK_ERROR_CODES.INVALID_LOCK,
        "Unexpected files exist inside the operation lock. Automatic removal was refused.",
      );
    }

    // Avoid recursive deletion of the lock.
    // Unexpected contents must be preserved.

    await resolveSafeDirectory(directory);

    await fs.unlink(
      getMetadataPath(directory),
    );

    await resolveSafeDirectory(directory);

    await fs.rmdir(directory);

    released = true;
  }

  async function release() {
    if (released) {
      return;
    }

    if (!releasePromise) {
      releasePromise = performRelease();
    }

    try {
      await releasePromise;
    } finally {
      releasePromise = null;
    }
  }

  return Object.freeze({
    directory,
    operation: metadata.operation,
    acquiredAt: metadata.acquiredAt,
    release,
  });
}

// --------------------------------------------------
// Managed operation lifecycle
// --------------------------------------------------

export async function withOperationLock(
  options,
  callback,
) {
  if (typeof callback !== "function") {
    throw new TypeError(
      "A persistence operation callback is required.",
    );
  }

  const lock =
    await acquireOperationLock(options);

  let result;
  let operationFailed = false;
  let operationError;

  try {
    result = await callback(lock);
  } catch (error) {
    operationFailed = true;
    operationError = error;
  }

  try {
    await lock.release();
  } catch (releaseError) {
    if (operationFailed) {
      throw new AggregateError(
        [
          operationError,
          releaseError,
        ],
        "The persistence operation failed and its lock could not be released.",
      );
    }

    const error = new Error(
      "The persistence operation completed successfully, but its lock could not be released.",
      { cause: releaseError },
    );

    error.code =
      LOCK_ERROR_CODES.RELEASE_FAILED_AFTER_SUCCESS;

    error.operationCompleted = true;
    error.operationResult = result;
    error.lockDirectory = lock.directory;

    throw error;
  }

  if (operationFailed) {
    throw operationError;
  }

  return result;
}