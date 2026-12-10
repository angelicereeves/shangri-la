import fs from "node:fs/promises";
import path from "node:path";

import {
  DATA_DIRECTORY,
  STAGING_DIRECTORY,
} from "./config.mjs";

import {
  inspectEmulatorExport,
  assertImportableEmulatorExport,
} from "./persistence.mjs";

import {
  createDirectoryManifest,
  areManifestsEqual,
} from "./backups.mjs";

import {
  isSameOrNestedPath,
  assertSeparateDirectories as assertSafeSeparateDirectories,
  resolveSafeDirectory,
} from "./paths.mjs";

// --------------------------------------------------
// Path protection
// --------------------------------------------------

async function assertSeparateDirectories(
  first,
  second,
) {
  if (
    isSameOrNestedPath(first, second) ||
    isSameOrNestedPath(second, first)
  ) {
    throw new Error(
      "Snapshot preparation directories must not overlap.",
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

async function assertStagingOutsideSource(
  source,
  staging,
) {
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
      sourceInspection.resolvedPath,
      stagingInspection.resolvedPath,
    ) ||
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

async function ensureRegularDirectory(directory) {
  await resolveSafeDirectory(directory, {
    allowMissing: true,
  });

  await fs.mkdir(directory, {
    recursive: true,
  });

  await resolveSafeDirectory(directory);
}

// --------------------------------------------------
// Verified copying
// --------------------------------------------------

async function copyDirectoryContents(
  source,
  destination,
) {
  await assertSafeSeparateDirectories(
    source,
    destination,
  );

  const entries = await fs.readdir(source, {
    withFileTypes: true,
  });

  for (const entry of entries) {
    if (entry.isSymbolicLink()) {
      throw new Error(
        `Symbolic links are not permitted in snapshots: ${entry.name}`,
      );
    }

    if (!entry.isFile() && !entry.isDirectory()) {
      throw new Error(
        `Unsupported snapshot entry: ${entry.name}`,
      );
    }

    await fs.cp(
      path.join(source, entry.name),
      path.join(destination, entry.name),
      {
        recursive: true,
        force: false,
        errorOnExist: true,
        dereference: false,
      },
    );
  }
}

// --------------------------------------------------
// Snapshot preparation
// --------------------------------------------------

export async function prepareEmulatorSnapshot({
  sourceDirectory,
  dataDirectory = DATA_DIRECTORY,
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

  const staging = path.resolve(
    stagingDirectory,
  );

  // Never prepare a replacement from the
  // primary snapshot itself.

  await assertSeparateDirectories(
    source,
    primary,
  );

  // Staging must never overlap the primary
  // saved snapshot.

  await assertSeparateDirectories(
    staging,
    primary,
  );

  // Incoming exports may live inside staging,
  // but staging cannot live inside the source.

  await assertStagingOutsideSource(
    source,
    staging,
  );

  // Validate the incoming export before
  // creating any preparation directories.

  assertImportableEmulatorExport(
    await inspectEmulatorExport(source),
    { allowUnlabeled: true },
  );

  const sourceManifest =
    await createDirectoryManifest(source);

  await ensureRegularDirectory(staging);

  await assertSeparateDirectories(
    source,
    primary,
  );

  await assertSeparateDirectories(
    staging,
    primary,
  );

  await assertStagingOutsideSource(
    source,
    staging,
  );

  // mkdtemp reserves a unique workspace.

  const workspace = await fs.mkdtemp(
    path.join(staging, "promotion-"),
  );

  const preparedDirectory = path.join(
    workspace,
    "prepared",
  );

  try {
    await resolveSafeDirectory(workspace);

    await resolveSafeDirectory(
      preparedDirectory,
      { allowMissing: true },
    );

    await fs.mkdir(preparedDirectory, {
      recursive: false,
    });

    await resolveSafeDirectory(
      preparedDirectory,
    );

    await copyDirectoryContents(
      source,
      preparedDirectory,
    );

    // Validate the independent copy.

    const inspection =
      assertImportableEmulatorExport(
        await inspectEmulatorExport(
          preparedDirectory,
        ),
        { allowUnlabeled: true },
      );

    const preparedManifest =
      await createDirectoryManifest(
        preparedDirectory,
      );

    if (
      !areManifestsEqual(
        sourceManifest,
        preparedManifest,
      )
    ) {
      throw new Error(
        "Prepared snapshot integrity verification failed.",
      );
    }

    // Detect source changes during preparation.

    const finalSourceManifest =
      await createDirectoryManifest(source);

    if (
      !areManifestsEqual(
        sourceManifest,
        finalSourceManifest,
      )
    ) {
      throw new Error(
        "The incoming snapshot changed during preparation.",
      );
    }

    return {
      sourceDirectory: source,
      workspaceDirectory: workspace,
      preparedDirectory,
      inspection,
      manifest: preparedManifest,
      verified: true,
    };
  } catch (error) {
    try {
      await resolveSafeDirectory(staging);

      const workspaceInspection =
        await resolveSafeDirectory(
          workspace,
          { allowMissing: true },
        );

      if (workspaceInspection.exists) {
        await assertSafeSeparateDirectories(
          workspace,
          source,
          { allowMissingSecond: true },
        );

        await assertSafeSeparateDirectories(
          workspace,
          primary,
          { allowMissingSecond: true },
        );

        await fs.rm(workspace, {
          recursive: true,
          force: true,
        });
      }
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        `Snapshot preparation failed and its workspace could not be removed: ${workspace}`,
      );
    }

    throw error;
  }
}

// --------------------------------------------------
// Prepared snapshot revalidation
// --------------------------------------------------

export async function verifyPreparedSnapshot(
  prepared,
) {
  if (
    prepared?.verified !== true ||
    typeof prepared.preparedDirectory !== "string" ||
    !Array.isArray(prepared.manifest)
  ) {
    throw new Error(
      "A verified prepared snapshot is required.",
    );
  }

  const inspection =
    assertImportableEmulatorExport(
      await inspectEmulatorExport(
        prepared.preparedDirectory,
      ),
      { allowUnlabeled: true },
    );

  const currentManifest =
    await createDirectoryManifest(
      prepared.preparedDirectory,
    );

  if (
    !areManifestsEqual(
      prepared.manifest,
      currentManifest,
    )
  ) {
    throw new Error(
      "The prepared snapshot has changed since verification.",
    );
  }

  return inspection;
}