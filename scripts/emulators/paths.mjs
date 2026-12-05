import fs from "node:fs/promises";
import path from "node:path";

/**
 * Determines whether a candidate path is identical to,
 * or located inside, a parent path.
 */
export function isSameOrNestedPath(parent, candidate) {
  const relative = path.relative(
    path.resolve(parent),
    path.resolve(candidate),
  );

  return (
    relative === "" ||
    (
      relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative)
    )
  );
}

/**
 * Resolves an existing directory or a future directory
 * through its nearest existing ancestor.
 *
 * Symbolic links and directory junctions are rejected
 * anywhere along the directory path.
 */
export async function resolveSafeDirectory(
  directory,
  { allowMissing = false } = {},
) {
  if (
    typeof directory !== "string" ||
    directory.trim().length === 0
  ) {
    throw new Error("A non-empty directory path is required.");
  }

  const resolved = path.resolve(directory);
  const { root } = path.parse(resolved);

  const segments = resolved
    .slice(root.length)
    .split(path.sep)
    .filter(Boolean);

  let current = root;
  let canonical = await fs.realpath(root);
  let missingAncestor = false;

  for (const segment of segments) {
    current = path.join(current, segment);

    if (missingAncestor) {
      canonical = path.join(canonical, segment);
      continue;
    }

    let stats;

    try {
      stats = await fs.lstat(current);
    } catch (error) {
      if (error?.code !== "ENOENT") {
        throw error;
      }

      if (!allowMissing) {
        throw new Error(
          `Required directory does not exist: ${current}`,
          { cause: error },
        );
      }

      missingAncestor = true;
      canonical = path.join(canonical, segment);
      continue;
    }

    if (stats.isSymbolicLink()) {
      throw new Error(
        `Symbolic links and directory junctions are not permitted: ${current}`,
      );
    }

    if (!stats.isDirectory()) {
      throw new Error(
        `Expected a regular directory: ${current}`,
      );
    }

    canonical = await fs.realpath(current);
  }

  return {
    requestedPath: directory,
    resolvedPath: resolved,
    canonicalPath: path.normalize(canonical),
    exists: !missingAncestor,
  };
}

/**
 * Ensures that two directories do not overlap,
 * including after canonical path resolution.
 */
export async function assertSeparateDirectories(
  firstDirectory,
  secondDirectory,
  {
    allowMissingFirst = false,
    allowMissingSecond = false,
  } = {},
) {
  const first = await resolveSafeDirectory(
    firstDirectory,
    { allowMissing: allowMissingFirst },
  );

  const second = await resolveSafeDirectory(
    secondDirectory,
    { allowMissing: allowMissingSecond },
  );

  const lexicalOverlap =
    isSameOrNestedPath(
      first.resolvedPath,
      second.resolvedPath,
    ) ||
    isSameOrNestedPath(
      second.resolvedPath,
      first.resolvedPath,
    );

  const canonicalOverlap =
    isSameOrNestedPath(
      first.canonicalPath,
      second.canonicalPath,
    ) ||
    isSameOrNestedPath(
      second.canonicalPath,
      first.canonicalPath,
    );

  if (lexicalOverlap || canonicalOverlap) {
    throw new Error(
      "Filesystem directories must be separate and must not overlap.",
    );
  }

  return { first, second };
}

/**
 * Validates every directory in a collection and ensures
 * that no pair of directories overlaps.
 */
export async function assertDistinctDirectories(
  directories,
) {
  if (!Array.isArray(directories)) {
    throw new Error(
      "Directory definitions must be an array.",
    );
  }

  const validated = [];

  for (const definition of directories) {
    if (
      !definition ||
      typeof definition.name !== "string" ||
      definition.name.trim().length === 0
    ) {
      throw new Error(
        "Every directory definition must have a name.",
      );
    }

    if (
      validated.some(
        (entry) => entry.name === definition.name,
      )
    ) {
      throw new Error(
        `Duplicate directory name: ${definition.name}`,
      );
    }

    const inspection = await resolveSafeDirectory(
      definition.directory,
      {
        allowMissing: definition.allowMissing ?? false,
      },
    );

    for (const previous of validated) {
      const lexicalOverlap =
        isSameOrNestedPath(
          previous.resolvedPath,
          inspection.resolvedPath,
        ) ||
        isSameOrNestedPath(
          inspection.resolvedPath,
          previous.resolvedPath,
        );

      const canonicalOverlap =
        isSameOrNestedPath(
          previous.canonicalPath,
          inspection.canonicalPath,
        ) ||
        isSameOrNestedPath(
          inspection.canonicalPath,
          previous.canonicalPath,
        );

      if (lexicalOverlap || canonicalOverlap) {
        throw new Error(
          `Filesystem directories overlap: ${previous.name} and ${definition.name}.`,
        );
      }
    }

    validated.push({
      name: definition.name,
      ...inspection,
    });
  }

  return validated;
}