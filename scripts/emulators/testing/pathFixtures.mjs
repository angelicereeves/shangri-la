import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";

// --------------------------------------------------
// Temporary test environments
// --------------------------------------------------

export async function createPathTestEnvironment() {
  const temporaryRoot = await fs.realpath(
    os.tmpdir(),
  );

  const root = await fs.mkdtemp(
    path.join(
      temporaryRoot,
      "shangri-la-path-integration-",
    ),
  );

  const environment = {
    root,

    sourceDirectory: path.join(
      root,
      "incoming",
    ),

    dataDirectory: path.join(
      root,
      "primary",
    ),

    backupDirectory: path.join(
      root,
      "backups",
    ),

    stagingDirectory: path.join(
      root,
      "staging",
    ),

    externalDirectory: path.join(
      root,
      "external",
    ),
  };

  try {
    await fs.mkdir(
      environment.externalDirectory,
    );

    return Object.freeze(environment);
  } catch (error) {
    await removeTreeWithoutFollowingLinks(root);

    throw error;
  }
}

// --------------------------------------------------
// Firebase export fixtures
// --------------------------------------------------

export async function createExportFixture(
  directory,
  {
    auth = true,
    firestore = true,
    userId = "test-user-001",
  } = {},
) {
  const authDirectory = path.join(
    directory,
    "auth_export",
  );

  const firestoreDirectory = path.join(
    directory,
    "firestore_export",
  );

  await fs.mkdir(authDirectory, {
    recursive: true,
  });

  await fs.mkdir(firestoreDirectory, {
    recursive: true,
  });

  await fs.writeFile(
    path.join(
      directory,
      "firebase-export-metadata.json",
    ),
    JSON.stringify({
      auth: {
        path: "auth_export",
      },

      firestore: {
        path: "firestore_export",
      },
    }),
  );

  await fs.writeFile(
    path.join(
      authDirectory,
      "accounts.json",
    ),
    JSON.stringify({
      users: auth
        ? [{ localId: userId }]
        : [],
    }),
  );

  await fs.writeFile(
    path.join(
      authDirectory,
      "config.json",
    ),
    JSON.stringify({}),
  );

  await fs.writeFile(
    path.join(
      firestoreDirectory,
      "firestore_export.overall_export_metadata",
    ),
    "test-metadata",
  );

  if (firestore) {
    const nestedDirectory = path.join(
      firestoreDirectory,
      "all_namespaces",
      "all_kinds",
    );

    await fs.mkdir(nestedDirectory, {
      recursive: true,
    });

    await fs.writeFile(
      path.join(
        nestedDirectory,
        "output-0",
      ),
      `firestore-data-${userId}`,
    );
  }

  return directory;
}

// --------------------------------------------------
// Directory redirection fixtures
// --------------------------------------------------

export async function createDirectoryRedirect(
  target,
  link,
) {
  const absoluteTarget = path.resolve(target);
  const absoluteLink = path.resolve(link);

  const stats = await fs.lstat(
    absoluteTarget,
  );

  if (
    !stats.isDirectory() ||
    stats.isSymbolicLink()
  ) {
    throw new Error(
      "The redirect target must be a regular directory.",
    );
  }

  await fs.symlink(
    absoluteTarget,
    absoluteLink,
    process.platform === "win32"
      ? "junction"
      : "dir",
  );

  const linkStats = await fs.lstat(
    absoluteLink,
  );

  if (!linkStats.isSymbolicLink()) {
    throw new Error(
      "The directory redirect was not created correctly.",
    );
  }

  return absoluteLink;
}

// --------------------------------------------------
// Protected directory fixtures
// --------------------------------------------------

export async function createProtectedDirectory(
  directory,
) {
  const nestedDirectory = path.join(
    directory,
    "nested",
  );

  const emptyDirectory = path.join(
    directory,
    "empty",
  );

  await fs.mkdir(nestedDirectory, {
    recursive: true,
  });

  await fs.mkdir(emptyDirectory, {
    recursive: true,
  });

  await fs.writeFile(
    path.join(directory, "sentinel.txt"),
    "Protected data must remain unchanged.",
  );

  await fs.writeFile(
    path.join(nestedDirectory, "records.json"),
    JSON.stringify({
      protected: true,
      records: [
        { id: 1, value: "original" },
        { id: 2, value: "preserve" },
      ],
    }),
  );

  await fs.writeFile(
    path.join(nestedDirectory, "binary.dat"),
    Buffer.from([
      0,
      1,
      2,
      127,
      128,
      254,
      255,
    ]),
  );

  return directory;
}

// --------------------------------------------------
// Independent filesystem integrity snapshots
// --------------------------------------------------

export async function captureFilesystemSnapshot(
  directory,
) {
  const root = path.resolve(directory);
  const entries = [];

  async function visit(current) {
    const stats = await fs.lstat(current);

    const relativePath =
      path.relative(root, current)
        .split(path.sep)
        .join("/") || ".";

    if (stats.isSymbolicLink()) {
      entries.push({
        path: relativePath,
        type: "symbolic-link",
        target: await fs.readlink(current),
      });

      return;
    }

    if (stats.isDirectory()) {
      entries.push({
        path: relativePath,
        type: "directory",
      });

      const children = (
        await fs.readdir(current)
      ).sort();

      for (const child of children) {
        await visit(
          path.join(current, child),
        );
      }

      return;
    }

    if (stats.isFile()) {
      const contents = await fs.readFile(
        current,
      );

      entries.push({
        path: relativePath,
        type: "file",
        size: contents.length,

        sha256: createHash("sha256")
          .update(contents)
          .digest("hex"),
      });

      return;
    }

    throw new Error(
      `Unsupported filesystem entry: ${current}`,
    );
  }

  await visit(root);

  return entries;
}

// --------------------------------------------------
// Safe fixture cleanup
// --------------------------------------------------

async function removeTreeWithoutFollowingLinks(
  target,
) {
  let stats;

  try {
    stats = await fs.lstat(target);
  } catch (error) {
    if (error?.code === "ENOENT") {
      return;
    }

    throw error;
  }

  if (
    stats.isSymbolicLink() ||
    !stats.isDirectory()
  ) {
    await fs.unlink(target);

    return;
  }

  const entries = await fs.readdir(target);

  for (const entry of entries) {
    await removeTreeWithoutFollowingLinks(
      path.join(target, entry),
    );
  }

  await fs.rmdir(target);
}

export async function cleanupPathTestEnvironment(
  environment,
) {
  if (!environment) {
    return;
  }

  const root = path.resolve(
    environment.root,
  );

  const temporaryRoot = await fs.realpath(
    os.tmpdir(),
  );

  if (
    path.dirname(root) !== temporaryRoot ||
    !path.basename(root).startsWith(
      "shangri-la-path-integration-",
    )
  ) {
    throw new Error(
      "Refusing to clean up an unrecognized test environment.",
    );
  }

  await removeTreeWithoutFollowingLinks(root);
}