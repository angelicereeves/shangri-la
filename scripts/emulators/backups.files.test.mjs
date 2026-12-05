import fs from "node:fs/promises";
import path from "node:path";

import {
  describe,
  expect,
  it,
  beforeEach,
  afterEach,
} from "vitest";

import {
  createDirectoryManifest,
  createEmulatorBackup,
} from "./backups.mjs";

import {
  createPathTestEnvironment,
  createExportFixture,
  createDirectoryRedirect,
  createProtectedDirectory,
  captureFilesystemSnapshot,
  cleanupPathTestEnvironment,
} from "./testing/pathFixtures.mjs";

const EXPORT_FILES = [
  {
    name: "export metadata",
    relativePath: "firebase-export-metadata.json",
  },
  {
    name: "authentication accounts",
    relativePath: path.join(
      "auth_export",
      "accounts.json",
    ),
  },
  {
    name: "authentication configuration",
    relativePath: path.join(
      "auth_export",
      "config.json",
    ),
  },
  {
    name: "Firestore metadata",
    relativePath: path.join(
      "firestore_export",
      "firestore_export.overall_export_metadata",
    ),
  },
  {
    name: "Firestore data shard",
    relativePath: path.join(
      "firestore_export",
      "all_namespaces",
      "all_kinds",
      "output-0",
    ),
  },
];

let environment;
let sourceBefore;
let externalBefore;

// --------------------------------------------------
// Test lifecycle
// --------------------------------------------------

beforeEach(async () => {
  environment =
    await createPathTestEnvironment();

  await createExportFixture(
    environment.sourceDirectory,
    {
      userId: "backup-test-user",
    },
  );

  await createProtectedDirectory(
    environment.externalDirectory,
  );

  sourceBefore =
    await captureFilesystemSnapshot(
      environment.sourceDirectory,
    );

  externalBefore =
    await captureFilesystemSnapshot(
      environment.externalDirectory,
    );
});

afterEach(async () => {
  try {
    await cleanupPathTestEnvironment(
      environment,
    );
  } finally {
    environment = undefined;
    sourceBefore = undefined;
    externalBefore = undefined;
  }
});

// --------------------------------------------------
// Test helpers
// --------------------------------------------------

function sourceFile(relativePath) {
  return path.join(
    environment.sourceDirectory,
    relativePath,
  );
}

function createManifest() {
  return createDirectoryManifest(
    environment.sourceDirectory,
  );
}

function createBackup() {
  return createEmulatorBackup({
    sourceDirectory:
      environment.sourceDirectory,

    backupDirectory:
      environment.backupDirectory,
  });
}

async function expectExternalPreserved() {
  expect(
    await captureFilesystemSnapshot(
      environment.externalDirectory,
    ),
  ).toEqual(externalBefore);
}

async function expectSourcePreserved() {
  expect(
    await captureFilesystemSnapshot(
      environment.sourceDirectory,
    ),
  ).toEqual(sourceBefore);
}

async function expectReadOnlyRejection(
  operation,
  expectedError,
) {
  const before =
    await captureFilesystemSnapshot(
      environment.root,
    );

  await expect(
    operation(),
  ).rejects.toThrow(expectedError);

  expect(
    await captureFilesystemSnapshot(
      environment.root,
    ),
  ).toEqual(before);

  await expectExternalPreserved();
}

async function replaceFileWithRedirect(
  relativePath,
) {
  const target =
    sourceFile(relativePath);

  const preservedFile = path.join(
    environment.root,
    "preserved-file",
  );

  const originalContents =
    await fs.readFile(target);

  await fs.rename(
    target,
    preservedFile,
  );

  await createDirectoryRedirect(
    environment.externalDirectory,
    target,
  );

  expect(
    (
      await fs.lstat(target)
    ).isSymbolicLink(),
  ).toBe(true);

  return {
    target,
    preservedFile,
    originalContents,
  };
}

async function expectPreservedFile(
  substitution,
) {
  expect(
    await fs.readFile(
      substitution.preservedFile,
    ),
  ).toEqual(
    substitution.originalContents,
  );

  expect(
    (
      await fs.lstat(
        substitution.target,
      )
    ).isSymbolicLink(),
  ).toBe(true);
}

// --------------------------------------------------
// Manifest file redirection protection
// --------------------------------------------------

describe("backup manifest file redirection protection", () => {
  it.each(EXPORT_FILES)(
    "rejects a junction replacing $name",
    async ({ relativePath }) => {
      const substitution =
        await replaceFileWithRedirect(
          relativePath,
        );

      await expectReadOnlyRejection(
        createManifest,
        /symbolic link|junction|regular file/i,
      );

      await expectPreservedFile(
        substitution,
      );
    },
  );

  it("rejects an unexpected redirected file entry", async () => {
    const target = sourceFile(
      "unexpected-file.json",
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      target,
    );

    await expectReadOnlyRejection(
      createManifest,
      /symbolic link|junction|regular file/i,
    );
  });

  it("rejects a redirected entry inside a deeply nested directory", async () => {
    const directory = sourceFile(
      path.join(
        "additional",
        "nested",
        "records",
      ),
    );

    await fs.mkdir(directory, {
      recursive: true,
    });

    await createDirectoryRedirect(
      environment.externalDirectory,
      path.join(
        directory,
        "records.json",
      ),
    );

    await expectReadOnlyRejection(
      createManifest,
      /symbolic link|junction|regular file/i,
    );
  });
});

// --------------------------------------------------
// Backup creation file protection
// --------------------------------------------------

describe("backup creation file protection", () => {
  it.each(EXPORT_FILES)(
    "refuses to back up an export with redirected $name",
    async ({ relativePath }) => {
      const substitution =
        await replaceFileWithRedirect(
          relativePath,
        );

      await expectReadOnlyRejection(
        createBackup,
        /Invalid emulator export/i,
      );

      await expectPreservedFile(
        substitution,
      );

      await expect(
        fs.lstat(
          environment.backupDirectory,
        ),
      ).rejects.toMatchObject({
        code: "ENOENT",
      });
    },
  );
});

// --------------------------------------------------
// Manifest restoration compatibility
// --------------------------------------------------

describe("manifest restoration compatibility", () => {
  it.each(EXPORT_FILES)(
    "reproduces the original manifest after restoring $name",
    async ({ relativePath }) => {
      const originalManifest =
        await createManifest();

      const substitution =
        await replaceFileWithRedirect(
          relativePath,
        );

      await expectReadOnlyRejection(
        createManifest,
        /symbolic link|junction|regular file/i,
      );

      await fs.unlink(
        substitution.target,
      );

      await fs.rename(
        substitution.preservedFile,
        substitution.target,
      );

      const restoredManifest =
        await createManifest();

      expect(
        restoredManifest,
      ).toEqual(originalManifest);

      await expectSourcePreserved();
      await expectExternalPreserved();
    },
  );
});

// --------------------------------------------------
// Manifest content sensitivity
// --------------------------------------------------

describe("backup manifest content sensitivity", () => {
  it("detects a file content change without a file size change", async () => {
    const target = sourceFile(
      path.join(
        "firestore_export",
        "all_namespaces",
        "all_kinds",
        "output-0",
      ),
    );

    const originalContents =
      await fs.readFile(target);

    const originalManifest =
      await createManifest();

    const modifiedContents =
      Buffer.from(originalContents);

    modifiedContents[0] ^= 0xff;

    expect(
      modifiedContents.length,
    ).toBe(
      originalContents.length,
    );

    await fs.writeFile(
      target,
      modifiedContents,
    );

    const modifiedManifest =
      await createManifest();

    expect(
      modifiedManifest,
    ).not.toEqual(originalManifest);

    await fs.writeFile(
      target,
      originalContents,
    );

    expect(
      await createManifest(),
    ).toEqual(originalManifest);

    await expectSourcePreserved();
    await expectExternalPreserved();
  });

  it("detects a newly added regular file", async () => {
    const originalManifest =
      await createManifest();

    const target = sourceFile(
      "additional-record.json",
    );

    await fs.writeFile(
      target,
      JSON.stringify({
        preserved: true,
      }),
    );

    expect(
      await createManifest(),
    ).not.toEqual(originalManifest);

    await fs.unlink(target);

    expect(
      await createManifest(),
    ).toEqual(originalManifest);

    await expectSourcePreserved();
    await expectExternalPreserved();
  });

  it("detects removal of an existing file", async () => {
    const target = sourceFile(
      path.join(
        "auth_export",
        "accounts.json",
      ),
    );

    const originalContents =
      await fs.readFile(target);

    const originalManifest =
      await createManifest();

    await fs.unlink(target);

    expect(
      await createManifest(),
    ).not.toEqual(originalManifest);

    await fs.writeFile(
      target,
      originalContents,
    );

    expect(
      await createManifest(),
    ).toEqual(originalManifest);

    await expectSourcePreserved();
    await expectExternalPreserved();
  });

  it("detects a file renamed without changing its contents", async () => {
    const target = sourceFile(
      path.join(
        "auth_export",
        "accounts.json",
      ),
    );

    const renamedTarget = sourceFile(
      path.join(
        "auth_export",
        "renamed-accounts.json",
      ),
    );

    const originalManifest =
      await createManifest();

    await fs.rename(
      target,
      renamedTarget,
    );

    expect(
      await createManifest(),
    ).not.toEqual(originalManifest);

    await fs.rename(
      renamedTarget,
      target,
    );

    expect(
      await createManifest(),
    ).toEqual(originalManifest);

    await expectSourcePreserved();
    await expectExternalPreserved();
  });
});

// --------------------------------------------------
// Legitimate backup compatibility
// --------------------------------------------------

describe("legitimate backup file compatibility", () => {
  it("generates a deterministic manifest without modifying files", async () => {
    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const first =
      await createManifest();

    const second =
      await createManifest();

    const third =
      await createManifest();

    expect(second).toEqual(first);
    expect(third).toEqual(first);

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);
  });

  it("creates a backup with an identical independent filesystem snapshot", async () => {
    const result =
      await createBackup();

    expect(
      await captureFilesystemSnapshot(
        result.directory,
      ),
    ).toEqual(sourceBefore);

    expect(
      await createDirectoryManifest(
        result.directory,
      ),
    ).toEqual(
      await createManifest(),
    );

    await expectSourcePreserved();
    await expectExternalPreserved();
  });

  it("preserves binary files during backup creation", async () => {
    const target = sourceFile(
      "additional-binary.dat",
    );

    const contents = Buffer.from([
      0,
      1,
      2,
      127,
      128,
      254,
      255,
    ]);

    await fs.writeFile(
      target,
      contents,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      );

    const result =
      await createBackup();

    expect(
      await fs.readFile(
        path.join(
          result.directory,
          "additional-binary.dat",
        ),
      ),
    ).toEqual(contents);

    expect(
      await captureFilesystemSnapshot(
        result.directory,
      ),
    ).toEqual(before);

    expect(
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      ),
    ).toEqual(before);

    await expectExternalPreserved();
  });
});