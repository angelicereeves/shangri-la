import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import {
  describe,
  expect,
  it,
  beforeEach,
  afterEach,
} from "vitest";

import {
  createBackupName,
  createDirectoryManifest,
  areManifestsEqual,
  createEmulatorBackup,
  listEmulatorBackups,
} from "./backups.mjs";

let temporaryDirectory;
let sourceDirectory;
let backupDirectory;

// --------------------------------------------------
// Fixtures
// --------------------------------------------------

async function createExport(
  directory,
  { populated = true } = {},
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
      users: populated
        ? [{ localId: "test-user-001" }]
        : [],
    }),
  );

  await fs.writeFile(
    path.join(authDirectory, "config.json"),
    JSON.stringify({}),
  );

  await fs.writeFile(
    path.join(
      firestoreDirectory,
      "firestore_export.overall_export_metadata",
    ),
    "test-metadata",
  );

  if (populated) {
    const nestedDirectory = path.join(
      firestoreDirectory,
      "all_namespaces",
      "all_kinds",
    );

    await fs.mkdir(nestedDirectory, {
      recursive: true,
    });

    await fs.writeFile(
      path.join(nestedDirectory, "output-0"),
      "test-firestore-data",
    );
  }
}

beforeEach(async () => {
  temporaryDirectory = await fs.mkdtemp(
    path.join(
      os.tmpdir(),
      "shangri-la-backups-",
    ),
  );

  sourceDirectory = path.join(
    temporaryDirectory,
    "source",
  );

  backupDirectory = path.join(
    temporaryDirectory,
    "backups",
  );
});

afterEach(async () => {
  if (temporaryDirectory) {
    await fs.rm(temporaryDirectory, {
      recursive: true,
      force: true,
    });
  }
});

// --------------------------------------------------
// Backup names
// --------------------------------------------------

describe("createBackupName", () => {
  it("creates Windows-compatible names", () => {
    const name = createBackupName(
      new Date("2026-12-05T09:30:00.000Z"),
    );

    expect(name).toMatch(
      /^2026-12-05T09-30-00-000Z-/,
    );

    expect(name).not.toMatch(
      /[<>:"/\\|?*]/,
    );
  });

  it("creates unique names for identical timestamps", () => {
    const date = new Date(
      "2026-12-05T09:30:00.000Z",
    );

    expect(
      createBackupName(date),
    ).not.toBe(
      createBackupName(date),
    );
  });

  it("rejects invalid dates", () => {
    expect(() =>
      createBackupName(new Date("invalid")),
    ).toThrow("Invalid backup date");
  });
});

// --------------------------------------------------
// File integrity
// --------------------------------------------------

describe("directory manifests", () => {
  it("produces deterministic manifests", async () => {
    await createExport(sourceDirectory);

    const first =
      await createDirectoryManifest(
        sourceDirectory,
      );

    const second =
      await createDirectoryManifest(
        sourceDirectory,
      );

    expect(
      areManifestsEqual(first, second),
    ).toBe(true);
  });

  it("detects modified file contents", async () => {
    await createExport(sourceDirectory);

    const first =
      await createDirectoryManifest(
        sourceDirectory,
      );

    await fs.writeFile(
      path.join(
        sourceDirectory,
        "auth_export",
        "accounts.json",
      ),
      JSON.stringify({ users: [] }),
    );

    const second =
      await createDirectoryManifest(
        sourceDirectory,
      );

    expect(
      areManifestsEqual(first, second),
    ).toBe(false);
  });

  it("detects content changes with identical file sizes", async () => {
    await fs.mkdir(sourceDirectory);

    const file = path.join(
      sourceDirectory,
      "test.txt",
    );

    await fs.writeFile(file, "abc");

    const first =
      await createDirectoryManifest(
        sourceDirectory,
      );

    await fs.writeFile(file, "xyz");

    const second =
      await createDirectoryManifest(
        sourceDirectory,
      );

    expect(
      areManifestsEqual(first, second),
    ).toBe(false);
  });

  it("detects missing files", async () => {
    await createExport(sourceDirectory);

    const first =
      await createDirectoryManifest(
        sourceDirectory,
      );

    await fs.unlink(
      path.join(
        sourceDirectory,
        "auth_export",
        "config.json",
      ),
    );

    const second =
      await createDirectoryManifest(
        sourceDirectory,
      );

    expect(
      areManifestsEqual(first, second),
    ).toBe(false);
  });
});

// --------------------------------------------------
// Backup creation
// --------------------------------------------------

describe("createEmulatorBackup", () => {
  it("creates a verified populated backup", async () => {
    await createExport(sourceDirectory);

    const backup =
      await createEmulatorBackup({
        sourceDirectory,
        backupDirectory,
      });

    expect(backup.verified).toBe(true);
    expect(backup.populated).toBe(true);
    expect(backup.authAccountCount).toBe(1);
    expect(backup.firestoreDataFileCount).toBe(1);

    const source =
      await createDirectoryManifest(
        sourceDirectory,
      );

    const destination =
      await createDirectoryManifest(
        backup.directory,
      );

    expect(
      areManifestsEqual(source, destination),
    ).toBe(true);
  });

  it("preserves valid empty exports", async () => {
    await createExport(sourceDirectory, {
      populated: false,
    });

    const backup =
      await createEmulatorBackup({
        sourceDirectory,
        backupDirectory,
      });

    expect(backup.verified).toBe(true);
    expect(backup.populated).toBe(false);
    expect(backup.authAccountCount).toBe(0);
  });

  it("preserves previous backups", async () => {
    await createExport(sourceDirectory);

    const first =
      await createEmulatorBackup({
        sourceDirectory,
        backupDirectory,
      });

    const second =
      await createEmulatorBackup({
        sourceDirectory,
        backupDirectory,
      });

    expect(first.directory).not.toBe(
      second.directory,
    );

    expect(
      (await fs.stat(first.directory))
        .isDirectory(),
    ).toBe(true);

    expect(
      (await fs.stat(second.directory))
        .isDirectory(),
    ).toBe(true);
  });

  it("does not modify the source export", async () => {
    await createExport(sourceDirectory);

    const before =
      await createDirectoryManifest(
        sourceDirectory,
      );

    await createEmulatorBackup({
      sourceDirectory,
      backupDirectory,
    });

    const after =
      await createDirectoryManifest(
        sourceDirectory,
      );

    expect(
      areManifestsEqual(before, after),
    ).toBe(true);
  });

  it("rejects a missing source export", async () => {
    await expect(
      createEmulatorBackup({
        sourceDirectory,
        backupDirectory,
      }),
    ).rejects.toThrow(
      "Invalid emulator export",
    );
  });

  it("rejects an incomplete source export", async () => {
    await createExport(sourceDirectory);

    await fs.unlink(
      path.join(
        sourceDirectory,
        "auth_export",
        "accounts.json",
      ),
    );

    await expect(
      createEmulatorBackup({
        sourceDirectory,
        backupDirectory,
      }),
    ).rejects.toThrow(
      "Invalid emulator export",
    );
  });

  it("rejects identical source and backup directories", async () => {
    await createExport(sourceDirectory);

    await expect(
      createEmulatorBackup({
        sourceDirectory,
        backupDirectory: sourceDirectory,
      }),
    ).rejects.toThrow(
      "must be separate directories",
    );
  });

  it("rejects backup directories nested inside the source", async () => {
    await createExport(sourceDirectory);

    await expect(
      createEmulatorBackup({
        sourceDirectory,
        backupDirectory: path.join(
          sourceDirectory,
          "backups",
        ),
      }),
    ).rejects.toThrow(
      "must be separate directories",
    );
  });

  it("rejects a source nested inside the backup directory", async () => {
    await createExport(sourceDirectory);

    await expect(
      createEmulatorBackup({
        sourceDirectory,
        backupDirectory:
          temporaryDirectory,
      }),
    ).rejects.toThrow(
      "must be separate directories",
    );
  });

  it("leaves no incomplete directory after success", async () => {
    await createExport(sourceDirectory);

    await createEmulatorBackup({
      sourceDirectory,
      backupDirectory,
    });

    const entries = await fs.readdir(
      backupDirectory,
    );

    expect(entries).toHaveLength(1);

    expect(
      entries.some((entry) =>
        entry.startsWith(".incomplete-"),
      ),
    ).toBe(false);
  });
});

// --------------------------------------------------
// Backup discovery
// --------------------------------------------------

describe("listEmulatorBackups", () => {
  it("returns an empty list when no backups exist", async () => {
    expect(
      await listEmulatorBackups(
        backupDirectory,
      ),
    ).toEqual([]);
  });

  it("lists the newest backups first", async () => {
    await createExport(sourceDirectory);

    const older =
      await createEmulatorBackup({
        sourceDirectory,
        backupDirectory,
        date: new Date(
          "2026-12-04T10:00:00.000Z",
        ),
      });

    const newer =
      await createEmulatorBackup({
        sourceDirectory,
        backupDirectory,
        date: new Date(
          "2026-12-05T10:00:00.000Z",
        ),
      });

    const backups =
      await listEmulatorBackups(
        backupDirectory,
      );

    expect(
      backups.map((backup) => backup.name),
    ).toEqual([
      newer.name,
      older.name,
    ]);
  });

  it("ignores unrelated and incomplete directories", async () => {
    await fs.mkdir(backupDirectory, {
      recursive: true,
    });

    await fs.mkdir(
      path.join(
        backupDirectory,
        "unrelated",
      ),
    );

    await fs.mkdir(
      path.join(
        backupDirectory,
        ".incomplete-test",
      ),
    );

    expect(
      await listEmulatorBackups(
        backupDirectory,
      ),
    ).toEqual([]);
  });

  it("reports corrupted backups without deleting them", async () => {
    await createExport(sourceDirectory);

    const backup =
      await createEmulatorBackup({
        sourceDirectory,
        backupDirectory,
      });

    await fs.unlink(
      path.join(
        backup.directory,
        "auth_export",
        "accounts.json",
      ),
    );

    const backups =
      await listEmulatorBackups(
        backupDirectory,
      );

    expect(backups).toHaveLength(1);
    expect(backups[0].valid).toBe(false);
    expect(backups[0].state).toBe("invalid");

    expect(
      (await fs.stat(backup.directory))
        .isDirectory(),
    ).toBe(true);
  });
});