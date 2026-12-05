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
  inspectEmulatorExport,
  assertValidEmulatorExport,
  EXPORT_STATES,
} from "./persistence.mjs";

import {
  createDirectoryManifest,
  createEmulatorBackup,
} from "./backups.mjs";

import {
  acquireOperationLock,
  inspectOperationLock,
  getOperationLockDirectory,
  LOCK_METADATA_NAME,
} from "./operationLock.mjs";

import {
  createPathTestEnvironment,
  createExportFixture,
  createProtectedDirectory,
  captureFilesystemSnapshot,
  cleanupPathTestEnvironment,
} from "./testing/pathFixtures.mjs";

// --------------------------------------------------
// Platform capability detection
// --------------------------------------------------

async function detectFileSymlinkSupport() {
  const environment =
    await createPathTestEnvironment();

  try {
    const target = path.join(
      environment.root,
      "target.txt",
    );

    const link = path.join(
      environment.root,
      "link.txt",
    );

    await fs.writeFile(
      target,
      "protected-capability-test",
    );

    try {
      await fs.symlink(
        target,
        link,
        "file",
      );
    } catch (error) {
      if (
        [
          "EPERM",
          "EACCES",
          "ENOSYS",
          "ENOTSUP",
          "EOPNOTSUPP",
        ].includes(error?.code)
      ) {
        return {
          supported: false,
          reason: error.code,
        };
      }

      throw error;
    }

    const stats = await fs.lstat(link);

    if (!stats.isSymbolicLink()) {
      throw new Error(
        "File symlink creation did not produce a symbolic link.",
      );
    }

    return {
      supported: true,
      reason: null,
    };
  } finally {
    await cleanupPathTestEnvironment(
      environment,
    );
  }
}

const capability =
  await detectFileSymlinkSupport();

const describeFileSymlinks =
  capability.supported
    ? describe
    : describe.skip;

// --------------------------------------------------
// Export file definitions
// --------------------------------------------------

const EXPORT_FILES = [
  {
    name: "export metadata",
    relativePath:
      "firebase-export-metadata.json",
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

// --------------------------------------------------
// Capability reporting
// --------------------------------------------------

describe("file symlink platform capability", () => {
  it("reports whether direct file symlink tests can execute", () => {
    expect(
      typeof capability.supported,
    ).toBe("boolean");

    if (capability.supported) {
      expect(capability.reason).toBeNull();

      console.info(
        "[File symlinks] Supported. Integration tests enabled.",
      );
    } else {
      expect(
        capability.reason,
      ).toMatch(
        /^(EPERM|EACCES|ENOSYS|ENOTSUP|EOPNOTSUPP)$/,
      );

      console.info(
        `[File symlinks] Unsupported: ${capability.reason}. Direct file symlink integration tests skipped.`,
      );
    }
  });
});

// --------------------------------------------------
// File symlink integration tests
// --------------------------------------------------

describeFileSymlinks(
  "direct file symlink protection",
  () => {
    let environment;

    beforeEach(async () => {
      environment =
        await createPathTestEnvironment();

      await createExportFixture(
        environment.sourceDirectory,
        {
          userId: "symlink-test-user",
        },
      );

      await createProtectedDirectory(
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
      }
    });

    // ----------------------------------------------
    // Helpers
    // ----------------------------------------------

    async function redirectExportFile(
      relativePath,
    ) {
      const target = path.join(
        environment.sourceDirectory,
        relativePath,
      );

      const externalFile = path.join(
        environment.externalDirectory,
        "protected-export-file",
      );

      const originalContents =
        await fs.readFile(target);

      await fs.rename(
        target,
        externalFile,
      );

      await fs.symlink(
        externalFile,
        target,
        "file",
      );

      expect(
        (
          await fs.lstat(target)
        ).isSymbolicLink(),
      ).toBe(true);

      return {
        target,
        externalFile,
        originalContents,
      };
    }

    async function expectReadOnlyFailure(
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
    }

    async function expectExternalFilePreserved(
      substitution,
    ) {
      expect(
        await fs.readFile(
          substitution.externalFile,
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

    function acquireLock() {
      return acquireOperationLock({
        stagingDirectory:
          environment.stagingDirectory,

        operation:
          "file-symlink-protection-test",
      });
    }

    function inspectLock() {
      return inspectOperationLock(
        environment.stagingDirectory,
      );
    }

    async function redirectLockMetadata() {
      const metadataFile = path.join(
        getOperationLockDirectory(
          environment.stagingDirectory,
        ),
        LOCK_METADATA_NAME,
      );

      const externalFile = path.join(
        environment.externalDirectory,
        "protected-owner.json",
      );

      const originalContents =
        await fs.readFile(
          metadataFile,
        );

      await fs.rename(
        metadataFile,
        externalFile,
      );

      await fs.symlink(
        externalFile,
        metadataFile,
        "file",
      );

      expect(
        (
          await fs.lstat(
            metadataFile,
          )
        ).isSymbolicLink(),
      ).toBe(true);

      return {
        target: metadataFile,
        externalFile,
        originalContents,
      };
    }

    // ----------------------------------------------
    // Export inspection
    // ----------------------------------------------

    describe("export inspection", () => {
      it.each(EXPORT_FILES)(
        "rejects a direct file symlink replacing $name",
        async ({ relativePath }) => {
          const substitution =
            await redirectExportFile(
              relativePath,
            );

          const before =
            await captureFilesystemSnapshot(
              environment.root,
            );

          const inspection =
            await inspectEmulatorExport(
              environment.sourceDirectory,
            );

          expect(
            inspection,
          ).toMatchObject({
            state: EXPORT_STATES.INVALID,
            valid: false,
            populated: false,
          });

          expect(
            inspection.errors.join("\n"),
          ).toMatch(
            /symbolic link|regular file/i,
          );

          expect(() =>
            assertValidEmulatorExport(
              inspection,
            ),
          ).toThrow(
            /Invalid emulator export/i,
          );

          expect(
            await captureFilesystemSnapshot(
              environment.root,
            ),
          ).toEqual(before);

          await expectExternalFilePreserved(
            substitution,
          );
        },
      );
    });

    // ----------------------------------------------
    // Manifest generation
    // ----------------------------------------------

    describe("manifest generation", () => {
      it.each(EXPORT_FILES)(
        "refuses to generate a manifest containing redirected $name",
        async ({ relativePath }) => {
          const substitution =
            await redirectExportFile(
              relativePath,
            );

          await expectReadOnlyFailure(
            () =>
              createDirectoryManifest(
                environment.sourceDirectory,
              ),
            /symbolic link|regular file/i,
          );

          await expectExternalFilePreserved(
            substitution,
          );
        },
      );

      it("rejects an unexpected file symlink containing unrelated data", async () => {
        const target = path.join(
          environment.sourceDirectory,
          "unexpected-record.json",
        );

        const externalFile = path.join(
          environment.externalDirectory,
          "nested",
          "records.json",
        );

        await fs.symlink(
          externalFile,
          target,
          "file",
        );

        await expectReadOnlyFailure(
          () =>
            createDirectoryManifest(
              environment.sourceDirectory,
            ),
          /symbolic link|regular file/i,
        );
      });
    });

    // ----------------------------------------------
    // Backup creation
    // ----------------------------------------------

    describe("backup creation", () => {
      it.each(EXPORT_FILES)(
        "refuses to back up an export containing redirected $name",
        async ({ relativePath }) => {
          const substitution =
            await redirectExportFile(
              relativePath,
            );

          await expectReadOnlyFailure(
            () =>
              createEmulatorBackup({
                sourceDirectory:
                  environment.sourceDirectory,

                backupDirectory:
                  environment.backupDirectory,
              }),
            /Invalid emulator export/i,
          );

          await expectExternalFilePreserved(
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

    // ----------------------------------------------
    // Lock metadata protection
    // ----------------------------------------------

    describe("operation lock metadata", () => {
      it("recognizes redirected owner metadata as an invalid active lock", async () => {
        await acquireLock();

        const substitution =
          await redirectLockMetadata();

        const before =
          await captureFilesystemSnapshot(
            environment.root,
          );

        const inspection =
          await inspectLock();

        expect(
          inspection,
        ).toMatchObject({
          locked: true,
          valid: false,
          owner: null,
        });

        expect(
          inspection.errors.length,
        ).toBeGreaterThan(0);

        expect(
          await captureFilesystemSnapshot(
            environment.root,
          ),
        ).toEqual(before);

        await expectExternalFilePreserved(
          substitution,
        );
      });

      it("refuses competing acquisition when owner metadata is a file symlink", async () => {
        await acquireLock();

        const substitution =
          await redirectLockMetadata();

        await expectReadOnlyFailure(
          acquireLock,
          /lock/i,
        );

        await expectExternalFilePreserved(
          substitution,
        );
      });

      it("refuses release without modifying redirected owner metadata", async () => {
        const lock =
          await acquireLock();

        const substitution =
          await redirectLockMetadata();

        await expectReadOnlyFailure(
          () => lock.release(),
          /lock|metadata|ownership/i,
        );

        await expectExternalFilePreserved(
          substitution,
        );
      });

      it("allows release after the original regular metadata file is restored", async () => {
        const lock =
          await acquireLock();

        const substitution =
          await redirectLockMetadata();

        await expect(
          lock.release(),
        ).rejects.toThrow();

        await fs.unlink(
          substitution.target,
        );

        await fs.rename(
          substitution.externalFile,
          substitution.target,
        );

        expect(
          await inspectLock(),
        ).toMatchObject({
          locked: true,
          valid: true,
        });

        await lock.release();

        expect(
          await inspectLock(),
        ).toMatchObject({
          locked: false,
          valid: false,
          owner: null,
        });
      });
    });

    // ----------------------------------------------
    // Restoration compatibility
    // ----------------------------------------------

    describe("file restoration compatibility", () => {
      it.each(EXPORT_FILES)(
        "accepts the export and reproduces its manifest after restoring $name",
        async ({ relativePath }) => {
          const originalManifest =
            await createDirectoryManifest(
              environment.sourceDirectory,
            );

          const originalSnapshot =
            await captureFilesystemSnapshot(
              environment.sourceDirectory,
            );

          const substitution =
            await redirectExportFile(
              relativePath,
            );

          expect(
            (
              await inspectEmulatorExport(
                environment.sourceDirectory,
              )
            ).valid,
          ).toBe(false);

          await fs.unlink(
            substitution.target,
          );

          await fs.rename(
            substitution.externalFile,
            substitution.target,
          );

          expect(
            await inspectEmulatorExport(
              environment.sourceDirectory,
            ),
          ).toMatchObject({
            state:
              EXPORT_STATES.POPULATED,
            valid: true,
            populated: true,
          });

          expect(
            await createDirectoryManifest(
              environment.sourceDirectory,
            ),
          ).toEqual(originalManifest);

          expect(
            await captureFilesystemSnapshot(
              environment.sourceDirectory,
            ),
          ).toEqual(originalSnapshot);
        },
      );
    });
  },
);