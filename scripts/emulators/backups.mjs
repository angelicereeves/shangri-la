import fs from "node:fs/promises";
import path from "node:path";
import { createReadStream } from "node:fs";
import {
  createHash,
  randomUUID,
} from "node:crypto";

import {
  BACKUP_DIRECTORY,
  DATA_DIRECTORY,
} from "./config.mjs";

import {
  inspectEmulatorExport,
  assertValidEmulatorExport,
} from "./persistence.mjs";

import {
  isSameOrNestedPath,
  assertSeparateDirectories as assertSafeSeparateDirectories,
  resolveSafeDirectory,
} from "./paths.mjs";

// --------------------------------------------------
// Backup naming
// --------------------------------------------------

export function createBackupName(
  date = new Date(),
) {
  if (
    !(date instanceof Date) ||
    Number.isNaN(date.getTime())
  ) {
    throw new Error("Invalid backup date.");
  }

  const timestamp = date
    .toISOString()
    .replace(/[:.]/g, "-");

  return `${timestamp}-${randomUUID()}`;
}

// --------------------------------------------------
// Path protection
// --------------------------------------------------

async function assertSeparateDirectories(
  source,
  destination,
) {
  if (
    isSameOrNestedPath(source, destination) ||
    isSameOrNestedPath(destination, source)
  ) {
    throw new Error(
      "Backup source and destination must be separate directories.",
    );
  }

  await assertSafeSeparateDirectories(
    source,
    destination,
    {
      allowMissingFirst: true,
      allowMissingSecond: true,
    },
  );
}

async function ensureRegularDirectory(directory) {
  await resolveSafeDirectory(
    directory,
    { allowMissing: true },
  );

  await fs.mkdir(directory, {
    recursive: true,
  });

  await resolveSafeDirectory(directory);
}

// --------------------------------------------------
// File integrity
// --------------------------------------------------

async function hashFile(filePath) {
  const hash = createHash("sha256");

  const stream = createReadStream(filePath);

  for await (const chunk of stream) {
    hash.update(chunk);
  }

  return hash.digest("hex");
}

async function collectManifestEntries(
  root,
  directory,
  entries,
) {
  await resolveSafeDirectory(directory);

  const children = await fs.readdir(directory, {
    withFileTypes: true,
  });

  for (const child of children) {
    const childPath = path.join(
      directory,
      child.name,
    );

    const relativePath = path
      .relative(root, childPath)
      .split(path.sep)
      .join("/");

    if (child.isSymbolicLink()) {
      throw new Error(
        `Symbolic links are not permitted in backups: ${relativePath}`,
      );
    }

    if (child.isDirectory()) {
      entries.push({
        path: relativePath,
        type: "directory",
      });

      await collectManifestEntries(
        root,
        childPath,
        entries,
      );

      continue;
    }

    if (!child.isFile()) {
      throw new Error(
        `Unsupported backup entry: ${relativePath}`,
      );
    }

    const stats = await fs.lstat(childPath);

    if (!stats.isFile()) {
      throw new Error(
        `Expected a regular file: ${relativePath}`,
      );
    }

    entries.push({
      path: relativePath,
      type: "file",
      size: stats.size,
      hash: await hashFile(childPath),
    });
  }
}

export async function createDirectoryManifest(
  directory,
) {
  const root = path.resolve(directory);

  await resolveSafeDirectory(root);

  const entries = [];

  await collectManifestEntries(
    root,
    root,
    entries,
  );

  return entries.sort((left, right) => {
    if (left.path < right.path) {
      return -1;
    }

    if (left.path > right.path) {
      return 1;
    }

    return 0;
  });
}

export function areManifestsEqual(
  left,
  right,
) {
  return (
    JSON.stringify(left) ===
    JSON.stringify(right)
  );
}

// --------------------------------------------------
// Backup creation
// --------------------------------------------------

export async function createEmulatorBackup({
  sourceDirectory = DATA_DIRECTORY,
  backupDirectory = BACKUP_DIRECTORY,
  date = new Date(),
} = {}) {
  const source = path.resolve(
    sourceDirectory,
  );

  const backupRoot = path.resolve(
    backupDirectory,
  );

  await assertSeparateDirectories(
    source,
    backupRoot,
  );

  const sourceInspection =
    assertValidEmulatorExport(
      await inspectEmulatorExport(source),
    );

  const sourceManifest =
    await createDirectoryManifest(source);

  await ensureRegularDirectory(backupRoot);

  await assertSeparateDirectories(
    source,
    backupRoot,
  );

  const backupName = createBackupName(date);

  const destination = path.join(
    backupRoot,
    backupName,
  );

  const staging = path.join(
    backupRoot,
    `.incomplete-${backupName}`,
  );

  let stagingCreated = false;

  try {
    // Reserve a unique staging directory.

    await resolveSafeDirectory(
      staging,
      { allowMissing: true },
    );

    await fs.mkdir(staging, {
      recursive: false,
    });

    stagingCreated = true;

    await resolveSafeDirectory(staging);

    // Copy source contents into the reserved staging directory.

    await assertSeparateDirectories(
      source,
      staging,
    );

    const sourceEntries = await fs.readdir(source, {
      withFileTypes: true,
    });

    for (const entry of sourceEntries) {
      if (entry.isSymbolicLink()) {
        throw new Error(
          `Symbolic links are not permitted in backups: ${entry.name}`,
        );
      }

      if (!entry.isFile() && !entry.isDirectory()) {
        throw new Error(
          `Unsupported backup entry: ${entry.name}`,
        );
      }

      await fs.cp(
        path.join(source, entry.name),
        path.join(staging, entry.name),
        {
          recursive: true,
          force: false,
          errorOnExist: true,
          dereference: false,
        },
      );
    }

    // Validate the copied export.

    const backupInspection =
      assertValidEmulatorExport(
        await inspectEmulatorExport(staging),
      );

    const backupManifest =
      await createDirectoryManifest(staging);

    if (
      !areManifestsEqual(
        sourceManifest,
        backupManifest,
      )
    ) {
      throw new Error(
        "Backup integrity verification failed.",
      );
    }

    // Detect changes to the source during copying.

    const finalSourceManifest =
      await createDirectoryManifest(source);

    if (
      !areManifestsEqual(
        sourceManifest,
        finalSourceManifest,
      )
    ) {
      throw new Error(
        "The source export changed during backup creation.",
      );
    }

    // Publish the verified backup.

    await assertSeparateDirectories(
      source,
      backupRoot,
    );

    await resolveSafeDirectory(staging);

    const destinationInspection =
      await resolveSafeDirectory(
        destination,
        { allowMissing: true },
      );

    if (destinationInspection.exists) {
      throw new Error(
        "The backup destination already exists.",
      );
    }

    await fs.rename(staging, destination);

    stagingCreated = false;

    return {
      name: backupName,
      directory: destination,
      createdAt: date.toISOString(),

      authAccountCount:
        sourceInspection.authAccountCount,

      firestoreDataFileCount:
        sourceInspection.firestoreDataFileCount,

      firestoreDataBytes:
        sourceInspection.firestoreDataBytes,

      populated: backupInspection.populated,

      verified: true,
    };
  } catch (error) {
    if (stagingCreated) {
      try {
        await resolveSafeDirectory(backupRoot);

        const stagingInspection =
          await resolveSafeDirectory(
            staging,
            { allowMissing: true },
          );

        if (stagingInspection.exists) {
          await fs.rm(staging, {
            recursive: true,
            force: true,
          });
        }
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          "Backup creation failed and its incomplete copy could not be removed.",
        );
      }
    }

    throw error;
  }
}

// --------------------------------------------------
// Backup discovery
// --------------------------------------------------

const BACKUP_NAME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-[a-f0-9-]{36}$/i;

export async function listEmulatorBackups(
  backupDirectory = BACKUP_DIRECTORY,
) {
  const root = path.resolve(
    backupDirectory,
  );

  let entries;

  try {
    const inspection =
      await resolveSafeDirectory(
        root,
        { allowMissing: true },
      );

    if (!inspection.exists) {
      return [];
    }

    entries = await fs.readdir(root, {
      withFileTypes: true,
    });
  } catch (error) {
    if (error?.code === "ENOENT") {
      return [];
    }

    throw error;
  }

  const backups = [];

  for (const entry of entries) {
    if (
      !entry.isDirectory() ||
      !BACKUP_NAME_PATTERN.test(entry.name)
    ) {
      continue;
    }

    const directory = path.join(
      root,
      entry.name,
    );

    const inspection =
      await inspectEmulatorExport(directory);

    backups.push({
      name: entry.name,
      directory,
      state: inspection.state,
      valid: inspection.valid,
      populated: inspection.populated,

      authAccountCount:
        inspection.authAccountCount,

      firestoreDataFileCount:
        inspection.firestoreDataFileCount,

      firestoreDataBytes:
        inspection.firestoreDataBytes,

      errors: inspection.errors,
    });
  }

  return backups.sort((left, right) => {
    if (left.name > right.name) {
      return -1;
    }

    if (left.name < right.name) {
      return 1;
    }

    return 0;
  });
}