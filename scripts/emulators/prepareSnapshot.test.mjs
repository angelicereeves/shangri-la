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
  prepareEmulatorSnapshot,
  verifyPreparedSnapshot,
} from "./prepareSnapshot.mjs";

import {
  createDirectoryManifest,
  areManifestsEqual,
} from "./backups.mjs";

let temporaryDirectory;
let sourceDirectory;
let dataDirectory;
let stagingDirectory;

// --------------------------------------------------
// Export fixtures
// --------------------------------------------------

async function createExport(
  directory,
  {
    populated = true,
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
      users: populated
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
      path.join(
        nestedDirectory,
        "output-0",
      ),
      `firestore-data-${userId}`,
    );
  }
}

// --------------------------------------------------
// Test environment
// --------------------------------------------------

beforeEach(async () => {
  temporaryDirectory = await fs.mkdtemp(
    path.join(
      os.tmpdir(),
      "shangri-la-prepare-snapshot-",
    ),
  );

  sourceDirectory = path.join(
    temporaryDirectory,
    "incoming",
  );

  dataDirectory = path.join(
    temporaryDirectory,
    "primary",
  );

  stagingDirectory = path.join(
    temporaryDirectory,
    "staging",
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

function prepare(overrides = {}) {
  return prepareEmulatorSnapshot({
    sourceDirectory,
    dataDirectory,
    stagingDirectory,
    ...overrides,
  });
}

// --------------------------------------------------
// Successful preparation
// --------------------------------------------------

describe("snapshot preparation", () => {
  it("prepares a verified populated snapshot", async () => {
    await createExport(sourceDirectory);

    const prepared = await prepare();

    expect(prepared.verified).toBe(true);
    expect(prepared.inspection.valid).toBe(true);
    expect(prepared.inspection.populated).toBe(true);

    expect(
      prepared.inspection.authAccountCount,
    ).toBe(1);

    expect(
      prepared.inspection.firestoreDataFileCount,
    ).toBe(1);
  });

  it("prepares a valid empty snapshot", async () => {
    await createExport(sourceDirectory, {
      populated: false,
    });

    const prepared = await prepare();

    expect(prepared.verified).toBe(true);
    expect(prepared.inspection.populated).toBe(false);
  });

  it("preserves every source file", async () => {
    await createExport(sourceDirectory);

    const prepared = await prepare();

    const sourceManifest =
      await createDirectoryManifest(
        sourceDirectory,
      );

    const preparedManifest =
      await createDirectoryManifest(
        prepared.preparedDirectory,
      );

    expect(
      areManifestsEqual(
        sourceManifest,
        preparedManifest,
      ),
    ).toBe(true);
  });

  it("creates unique preparation workspaces", async () => {
    await createExport(sourceDirectory);

    const first = await prepare();
    const second = await prepare();

    expect(
      first.workspaceDirectory,
    ).not.toBe(
      second.workspaceDirectory,
    );

    expect(
      first.preparedDirectory,
    ).not.toBe(
      second.preparedDirectory,
    );
  });

  it("supports incoming exports located inside staging", async () => {
    const nestedSource = path.join(
      stagingDirectory,
      "incoming-export",
    );

    await createExport(nestedSource);

    const prepared = await prepare({
      sourceDirectory: nestedSource,
    });

    expect(prepared.verified).toBe(true);

    expect(
      prepared.sourceDirectory,
    ).toBe(nestedSource);
  });

  it("does not modify the incoming export", async () => {
    await createExport(sourceDirectory);

    const before =
      await createDirectoryManifest(
        sourceDirectory,
      );

    await prepare();

    const after =
      await createDirectoryManifest(
        sourceDirectory,
      );

    expect(
      areManifestsEqual(before, after),
    ).toBe(true);
  });
});

// --------------------------------------------------
// Primary snapshot protection
// --------------------------------------------------

describe("primary snapshot protection", () => {
  it("does not create a missing primary snapshot", async () => {
    await createExport(sourceDirectory);

    await prepare();

    await expect(
      fs.stat(dataDirectory),
    ).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("does not modify an existing primary snapshot", async () => {
    await createExport(dataDirectory, {
      userId: "existing-user",
    });

    await createExport(sourceDirectory, {
      userId: "incoming-user",
    });

    const before =
      await createDirectoryManifest(
        dataDirectory,
      );

    await prepare();

    const after =
      await createDirectoryManifest(
        dataDirectory,
      );

    expect(
      areManifestsEqual(before, after),
    ).toBe(true);
  });

  it("rejects the primary snapshot as an incoming source", async () => {
    await createExport(dataDirectory);

    await expect(
      prepare({
        sourceDirectory: dataDirectory,
      }),
    ).rejects.toThrow(
      "must not overlap",
    );
  });

  it("rejects a source nested inside the primary snapshot", async () => {
    const nestedSource = path.join(
      dataDirectory,
      "incoming",
    );

    await createExport(nestedSource);

    await expect(
      prepare({
        sourceDirectory: nestedSource,
      }),
    ).rejects.toThrow(
      "must not overlap",
    );
  });

  it("rejects staging inside the primary snapshot", async () => {
    await createExport(sourceDirectory);

    await expect(
      prepare({
        stagingDirectory: path.join(
          dataDirectory,
          "staging",
        ),
      }),
    ).rejects.toThrow(
      "must not overlap",
    );
  });

  it("rejects the primary snapshot inside staging", async () => {
    await createExport(sourceDirectory);

    await expect(
      prepare({
        dataDirectory: path.join(
          stagingDirectory,
          "primary",
        ),
      }),
    ).rejects.toThrow(
      "must not overlap",
    );
  });

  it("rejects staging inside the incoming snapshot", async () => {
    await createExport(sourceDirectory);

    await expect(
      prepare({
        stagingDirectory: path.join(
          sourceDirectory,
          "staging",
        ),
      }),
    ).rejects.toThrow(
      "cannot be inside",
    );
  });
});

// --------------------------------------------------
// Invalid incoming snapshots
// --------------------------------------------------

describe("invalid snapshot preparation", () => {
  it("rejects a missing source argument", async () => {
    await expect(
      prepare({
        sourceDirectory: undefined,
      }),
    ).rejects.toThrow(
      "An incoming snapshot directory is required",
    );
  });

  it("rejects a missing incoming export", async () => {
    await expect(
      prepare(),
    ).rejects.toThrow(
      "Invalid emulator export",
    );
  });

  it("rejects an incomplete incoming export", async () => {
    await createExport(sourceDirectory);

    await fs.unlink(
      path.join(
        sourceDirectory,
        "auth_export",
        "accounts.json",
      ),
    );

    await expect(
      prepare(),
    ).rejects.toThrow(
      "Invalid emulator export",
    );
  });

  it("does not create staging for an invalid incoming export", async () => {
    await expect(
      prepare(),
    ).rejects.toThrow();

    await expect(
      fs.stat(stagingDirectory),
    ).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("preserves the primary snapshot when preparation fails", async () => {
    await createExport(dataDirectory);

    const before =
      await createDirectoryManifest(
        dataDirectory,
      );

    await expect(
      prepare(),
    ).rejects.toThrow();

    const after =
      await createDirectoryManifest(
        dataDirectory,
      );

    expect(
      areManifestsEqual(before, after),
    ).toBe(true);
  });
});

// --------------------------------------------------
// Prepared snapshot verification
// --------------------------------------------------

describe("verifyPreparedSnapshot", () => {
  it("revalidates an unchanged prepared snapshot", async () => {
    await createExport(sourceDirectory);

    const prepared = await prepare();

    const inspection =
      await verifyPreparedSnapshot(
        prepared,
      );

    expect(inspection.valid).toBe(true);
    expect(inspection.populated).toBe(true);
  });

  it("rejects a missing prepared snapshot", async () => {
    await expect(
      verifyPreparedSnapshot(undefined),
    ).rejects.toThrow(
      "A verified prepared snapshot is required",
    );
  });

  it("rejects an unverified snapshot", async () => {
    await expect(
      verifyPreparedSnapshot({
        verified: false,
      }),
    ).rejects.toThrow(
      "A verified prepared snapshot is required",
    );
  });

  it("detects changes to valid prepared data", async () => {
    await createExport(sourceDirectory);

    const prepared = await prepare();

    await fs.writeFile(
      path.join(
        prepared.preparedDirectory,
        "auth_export",
        "accounts.json",
      ),
      JSON.stringify({
        users: [
          { localId: "modified-user" },
        ],
      }),
    );

    await expect(
      verifyPreparedSnapshot(prepared),
    ).rejects.toThrow(
      "has changed since verification",
    );
  });

  it("detects missing required files", async () => {
    await createExport(sourceDirectory);

    const prepared = await prepare();

    await fs.unlink(
      path.join(
        prepared.preparedDirectory,
        "auth_export",
        "config.json",
      ),
    );

    await expect(
      verifyPreparedSnapshot(prepared),
    ).rejects.toThrow(
      "Invalid emulator export",
    );
  });

  it("detects unexpected additional files", async () => {
    await createExport(sourceDirectory);

    const prepared = await prepare();

    await fs.writeFile(
      path.join(
        prepared.preparedDirectory,
        "unexpected.txt",
      ),
      "unexpected contents",
    );

    await expect(
      verifyPreparedSnapshot(prepared),
    ).rejects.toThrow(
      "has changed since verification",
    );
  });

  it("detects removal of the prepared directory", async () => {
    await createExport(sourceDirectory);

    const prepared = await prepare();

    await fs.rm(
      prepared.preparedDirectory,
      {
        recursive: true,
        force: true,
      },
    );

    await expect(
      verifyPreparedSnapshot(prepared),
    ).rejects.toThrow(
      "Invalid emulator export",
    );
  });
});