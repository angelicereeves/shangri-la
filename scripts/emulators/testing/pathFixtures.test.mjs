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
  createPathTestEnvironment,
  createExportFixture,
  createDirectoryRedirect,
  createProtectedDirectory,
  captureFilesystemSnapshot,
  cleanupPathTestEnvironment,
} from "./pathFixtures.mjs";

import {
  inspectEmulatorExport,
  EXPORT_STATES,
} from "../persistence.mjs";

let environment;

beforeEach(async () => {
  environment =
    await createPathTestEnvironment();
});

afterEach(async () => {
  await cleanupPathTestEnvironment(
    environment,
  );

  environment = undefined;
});

// --------------------------------------------------
// Temporary environments
// --------------------------------------------------

describe("path test environments", () => {
  it("creates an isolated temporary root", async () => {
    const stats = await fs.lstat(
      environment.root,
    );

    expect(stats.isDirectory()).toBe(true);

    expect(
      path.basename(environment.root),
    ).toMatch(
      /^shangri-la-path-integration-/,
    );
  });

  it("provides distinct directory paths", () => {
    const directories = [
      environment.sourceDirectory,
      environment.dataDirectory,
      environment.backupDirectory,
      environment.stagingDirectory,
      environment.externalDirectory,
    ];

    expect(
      new Set(directories).size,
    ).toBe(5);

    for (const directory of directories) {
      expect(
        path.dirname(directory),
      ).toBe(environment.root);
    }
  });

  it("leaves persistence destinations uninitialized", async () => {
    for (const directory of [
      environment.sourceDirectory,
      environment.dataDirectory,
      environment.backupDirectory,
      environment.stagingDirectory,
    ]) {
      await expect(
        fs.lstat(directory),
      ).rejects.toMatchObject({
        code: "ENOENT",
      });
    }
  });

  it("creates independent environments", async () => {
    const second =
      await createPathTestEnvironment();

    try {
      expect(second.root).not.toBe(
        environment.root,
      );
    } finally {
      await cleanupPathTestEnvironment(
        second,
      );
    }
  });
});

// --------------------------------------------------
// Export fixtures
// --------------------------------------------------

describe("export fixtures", () => {
  it("creates a populated export", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expect(inspection).toMatchObject({
      state: EXPORT_STATES.POPULATED,
      valid: true,
      populated: true,
      authAccountCount: 1,
      firestoreDataFileCount: 1,
    });
  });

  it("creates an empty export", async () => {
    await createExportFixture(
      environment.sourceDirectory,
      {
        auth: false,
        firestore: false,
      },
    );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expect(inspection).toMatchObject({
      state: EXPORT_STATES.EMPTY,
      valid: true,
      populated: false,
      authAccountCount: 0,
      firestoreDataFileCount: 0,
    });
  });

  it("creates an authentication-only populated export", async () => {
    await createExportFixture(
      environment.sourceDirectory,
      {
        firestore: false,
      },
    );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expect(inspection).toMatchObject({
      state: EXPORT_STATES.POPULATED,
      valid: true,
      authAccountCount: 1,
      firestoreDataFileCount: 0,
    });
  });

  it("creates a Firestore-only populated export", async () => {
    await createExportFixture(
      environment.sourceDirectory,
      {
        auth: false,
      },
    );

    const inspection =
      await inspectEmulatorExport(
        environment.sourceDirectory,
      );

    expect(inspection).toMatchObject({
      state: EXPORT_STATES.POPULATED,
      valid: true,
      authAccountCount: 0,
      firestoreDataFileCount: 1,
    });
  });

  it("supports distinct fixture identities", async () => {
    await createExportFixture(
      environment.sourceDirectory,
      {
        userId: "incoming-user",
      },
    );

    await createExportFixture(
      environment.dataDirectory,
      {
        userId: "original-user",
      },
    );

    const incoming =
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      );

    const original =
      await captureFilesystemSnapshot(
        environment.dataDirectory,
      );

    expect(incoming).not.toEqual(original);
  });
});

// --------------------------------------------------
// Directory redirects
// --------------------------------------------------

describe("directory redirect fixtures", () => {
  it("creates a real directory redirect", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    const stats = await fs.lstat(
      environment.sourceDirectory,
    );

    expect(
      stats.isSymbolicLink(),
    ).toBe(true);

    const redirected = await fs.realpath(
      environment.sourceDirectory,
    );

    const target = await fs.realpath(
      environment.externalDirectory,
    );

    expect(redirected).toBe(target);
  });

  it("exposes target contents through the redirect", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    const contents = await fs.readFile(
      path.join(
        environment.sourceDirectory,
        "sentinel.txt",
      ),
      "utf8",
    );

    expect(contents).toBe(
      "Protected data must remain unchanged.",
    );
  });

  it("rejects regular files as directory targets", async () => {
    const target = path.join(
      environment.externalDirectory,
      "file.txt",
    );

    await fs.writeFile(target, "test");

    await expect(
      createDirectoryRedirect(
        target,
        environment.sourceDirectory,
      ),
    ).rejects.toThrow(
      "regular directory",
    );
  });
});

// --------------------------------------------------
// Independent integrity snapshots
// --------------------------------------------------

describe("filesystem integrity snapshots", () => {
  it("produces deterministic snapshots", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    const first =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    const second =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    expect(first).toEqual(second);
  });

  it("detects modified file contents", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    await fs.writeFile(
      path.join(
        environment.externalDirectory,
        "sentinel.txt",
      ),
      "Modified",
    );

    const after =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    expect(after).not.toEqual(before);
  });

  it("detects same-size content changes", async () => {
    const file = path.join(
      environment.externalDirectory,
      "same-size.txt",
    );

    await fs.writeFile(file, "abc");

    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    await fs.writeFile(file, "xyz");

    const after =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    expect(after).not.toEqual(before);
  });

  it("detects added files", async () => {
    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    await fs.writeFile(
      path.join(
        environment.externalDirectory,
        "added.txt",
      ),
      "new",
    );

    const after =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    expect(after).not.toEqual(before);
  });

  it("detects removed files", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    await fs.unlink(
      path.join(
        environment.externalDirectory,
        "sentinel.txt",
      ),
    );

    const after =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    expect(after).not.toEqual(before);
  });

  it("detects added empty directories", async () => {
    const before =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    await fs.mkdir(
      path.join(
        environment.externalDirectory,
        "new-empty-directory",
      ),
    );

    const after =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    expect(after).not.toEqual(before);
  });

  it("records redirects without traversing their targets", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    const snapshot =
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      );

    expect(snapshot).toHaveLength(1);

    expect(snapshot[0]).toMatchObject({
      path: ".",
      type: "symbolic-link",
    });
  });
});

// --------------------------------------------------
// Fixture cleanup
// --------------------------------------------------

describe("path fixture cleanup", () => {
  it("removes the temporary environment", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await cleanupPathTestEnvironment(
      environment,
    );

    await expect(
      fs.lstat(environment.root),
    ).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("supports repeated cleanup", async () => {
    await cleanupPathTestEnvironment(
      environment,
    );

    await expect(
      cleanupPathTestEnvironment(
        environment,
      ),
    ).resolves.toBeUndefined();
  });

  it("refuses unrecognized cleanup locations", async () => {
    await expect(
      cleanupPathTestEnvironment({
        root: environment.externalDirectory,
      }),
    ).rejects.toThrow(
      "unrecognized test environment",
    );

    const stats = await fs.lstat(
      environment.externalDirectory,
    );

    expect(stats.isDirectory()).toBe(true);
  });

  it("removes redirects without deleting external targets", async () => {
    const second =
      await createPathTestEnvironment();

    try {
      await createProtectedDirectory(
        second.externalDirectory,
      );

      const before =
        await captureFilesystemSnapshot(
          second.externalDirectory,
        );

      await createDirectoryRedirect(
        second.externalDirectory,
        environment.sourceDirectory,
      );

      await cleanupPathTestEnvironment(
        environment,
      );

      const after =
        await captureFilesystemSnapshot(
          second.externalDirectory,
        );

      expect(after).toEqual(before);
    } finally {
      await cleanupPathTestEnvironment(
        second,
      );
    }
  });
});