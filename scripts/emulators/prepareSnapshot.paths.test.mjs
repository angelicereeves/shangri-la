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
  prepareEmulatorSnapshot,
  verifyPreparedSnapshot,
} from "./prepareSnapshot.mjs";

import {
  createPathTestEnvironment,
  createExportFixture,
  createDirectoryRedirect,
  createProtectedDirectory,
  captureFilesystemSnapshot,
  cleanupPathTestEnvironment,
} from "./testing/pathFixtures.mjs";

let environment;

const UNSAFE_PATH_ERROR =
  /symbolic link|junction/i;

// --------------------------------------------------
// Test lifecycle
// --------------------------------------------------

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
// Test helpers
// --------------------------------------------------

function prepare(overrides = {}) {
  return prepareEmulatorSnapshot({
    sourceDirectory:
      environment.sourceDirectory,

    dataDirectory:
      environment.dataDirectory,

    stagingDirectory:
      environment.stagingDirectory,

    ...overrides,
  });
}

async function captureEnvironment() {
  return captureFilesystemSnapshot(
    environment.root,
  );
}

async function expectEnvironmentUnchanged(
  before,
) {
  expect(
    await captureEnvironment(),
  ).toEqual(before);
}

async function expectUnsafePreparation(
  overrides = {},
) {
  const before =
    await captureEnvironment();

  await expect(
    prepare(overrides),
  ).rejects.toThrow(
    UNSAFE_PATH_ERROR,
  );

  await expectEnvironmentUnchanged(
    before,
  );
}

// --------------------------------------------------
// Incoming snapshot protection
// --------------------------------------------------

describe("incoming snapshot path protection", () => {
  it("rejects a redirected incoming snapshot", async () => {
    await createExportFixture(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    await expectUnsafePreparation();
  });

  it("rejects an incoming snapshot beneath a redirected ancestor", async () => {
    await createExportFixture(
      path.join(
        environment.externalDirectory,
        "incoming-export",
      ),
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    await expectUnsafePreparation({
      sourceDirectory: path.join(
        environment.sourceDirectory,
        "incoming-export",
      ),
    });
  });

  it("rejects a missing incoming snapshot beneath a redirect", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    await expectUnsafePreparation({
      sourceDirectory: path.join(
        environment.sourceDirectory,
        "missing-export",
      ),
    });
  });

  it("rejects redirected authentication contents", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createExportFixture(
      environment.externalDirectory,
    );

    const authDirectory = path.join(
      environment.sourceDirectory,
      "auth_export",
    );

    await fs.rm(authDirectory, {
      recursive: true,
      force: true,
    });

    await createDirectoryRedirect(
      path.join(
        environment.externalDirectory,
        "auth_export",
      ),
      authDirectory,
    );

    await expectUnsafePreparation();
  });

  it("rejects redirected nested Firestore contents", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createExportFixture(
      environment.externalDirectory,
    );

    const namespaceDirectory = path.join(
      environment.sourceDirectory,
      "firestore_export",
      "all_namespaces",
    );

    await fs.rm(namespaceDirectory, {
      recursive: true,
      force: true,
    });

    await createDirectoryRedirect(
      path.join(
        environment.externalDirectory,
        "firestore_export",
        "all_namespaces",
      ),
      namespaceDirectory,
    );

    await expectUnsafePreparation();
  });

  it("rejects unexpected redirected directories inside the incoming export", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      path.join(
        environment.sourceDirectory,
        "unexpected-directory",
      ),
    );

    await expectUnsafePreparation();
  });
});

// --------------------------------------------------
// Primary snapshot protection
// --------------------------------------------------

describe("primary snapshot path protection", () => {
  it("rejects a redirected primary snapshot", async () => {
    await createExportFixture(
      environment.sourceDirectory,
      {
        userId: "incoming-user",
      },
    );

    await createExportFixture(
      environment.externalDirectory,
      {
        userId: "original-user",
      },
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.dataDirectory,
    );

    await expectUnsafePreparation();
  });

  it("rejects a primary snapshot beneath a redirected ancestor", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createExportFixture(
      path.join(
        environment.externalDirectory,
        "saved-primary",
      ),
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.dataDirectory,
    );

    await expectUnsafePreparation({
      dataDirectory: path.join(
        environment.dataDirectory,
        "saved-primary",
      ),
    });
  });

  it("rejects a missing primary destination beneath a redirect", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.dataDirectory,
    );

    await expectUnsafePreparation({
      dataDirectory: path.join(
        environment.dataDirectory,
        "missing-primary",
      ),
    });
  });
});

// --------------------------------------------------
// Staging directory protection
// --------------------------------------------------

describe("snapshot staging path protection", () => {
  it("rejects a redirected staging directory", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    await expectUnsafePreparation();
  });

  it("rejects staging beneath a redirected ancestor", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    await expectUnsafePreparation({
      stagingDirectory: path.join(
        environment.stagingDirectory,
        "nested",
      ),
    });
  });

  it("rejects missing staging directories beneath a redirect", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    await expectUnsafePreparation({
      stagingDirectory: path.join(
        environment.stagingDirectory,
        "missing",
        "workspace",
      ),
    });
  });

  it("preserves an existing primary export when staging is unsafe", async () => {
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

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    await expectUnsafePreparation();
  });
});

// --------------------------------------------------
// Directory overlap protection
// --------------------------------------------------

describe("snapshot preparation overlap protection", () => {
  it("rejects an incoming snapshot identical to the primary snapshot", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const before =
      await captureEnvironment();

    await expect(
      prepare({
        dataDirectory:
          environment.sourceDirectory,
      }),
    ).rejects.toThrow(
      /overlap/i,
    );

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("rejects staging inside the primary snapshot", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createExportFixture(
      environment.dataDirectory,
    );

    const before =
      await captureEnvironment();

    await expect(
      prepare({
        stagingDirectory: path.join(
          environment.dataDirectory,
          "staging",
        ),
      }),
    ).rejects.toThrow(
      /overlap/i,
    );

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("rejects staging inside the incoming snapshot", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const before =
      await captureEnvironment();

    await expect(
      prepare({
        stagingDirectory: path.join(
          environment.sourceDirectory,
          "staging",
        ),
      }),
    ).rejects.toThrow(
      /cannot be inside/i,
    );

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("rejects a primary alias pointing to the incoming snapshot", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createDirectoryRedirect(
      environment.sourceDirectory,
      environment.dataDirectory,
    );

    await expectUnsafePreparation();
  });

  it("rejects a staging alias pointing to the incoming snapshot", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createDirectoryRedirect(
      environment.sourceDirectory,
      environment.stagingDirectory,
    );

    await expectUnsafePreparation();
  });
});

// --------------------------------------------------
// Prepared snapshot revalidation
// --------------------------------------------------

describe("prepared snapshot path revalidation", () => {
  it("rejects a prepared directory replaced by a redirect", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const prepared = await prepare();

    const preservedDirectory = path.join(
      environment.externalDirectory,
      "preserved-prepared",
    );

    await fs.rename(
      prepared.preparedDirectory,
      preservedDirectory,
    );

    await createDirectoryRedirect(
      preservedDirectory,
      prepared.preparedDirectory,
    );

    const before =
      await captureEnvironment();

    await expect(
      verifyPreparedSnapshot(prepared),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("rejects a prepared snapshot beneath a redirected workspace", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const prepared = await prepare();

    const preservedWorkspace = path.join(
      environment.externalDirectory,
      "preserved-workspace",
    );

    await fs.rename(
      prepared.workspaceDirectory,
      preservedWorkspace,
    );

    await createDirectoryRedirect(
      preservedWorkspace,
      prepared.workspaceDirectory,
    );

    const before =
      await captureEnvironment();

    await expect(
      verifyPreparedSnapshot(prepared),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("rejects a prepared snapshot beneath redirected staging", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const prepared = await prepare();

    const preservedStaging = path.join(
      environment.externalDirectory,
      "preserved-staging",
    );

    await fs.rename(
      environment.stagingDirectory,
      preservedStaging,
    );

    await createDirectoryRedirect(
      preservedStaging,
      environment.stagingDirectory,
    );

    const before =
      await captureEnvironment();

    await expect(
      verifyPreparedSnapshot(prepared),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("rejects redirected authentication after preparation", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const prepared = await prepare();

    const authDirectory = path.join(
      prepared.preparedDirectory,
      "auth_export",
    );

    const preservedAuth = path.join(
      environment.externalDirectory,
      "preserved-auth",
    );

    await fs.rename(
      authDirectory,
      preservedAuth,
    );

    await createDirectoryRedirect(
      preservedAuth,
      authDirectory,
    );

    const before =
      await captureEnvironment();

    await expect(
      verifyPreparedSnapshot(prepared),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("rejects redirected Firestore contents after preparation", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const prepared = await prepare();

    const firestoreDirectory = path.join(
      prepared.preparedDirectory,
      "firestore_export",
    );

    const preservedFirestore = path.join(
      environment.externalDirectory,
      "preserved-firestore",
    );

    await fs.rename(
      firestoreDirectory,
      preservedFirestore,
    );

    await createDirectoryRedirect(
      preservedFirestore,
      firestoreDirectory,
    );

    const before =
      await captureEnvironment();

    await expect(
      verifyPreparedSnapshot(prepared),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("allows verification after the original safe directory is restored", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const prepared = await prepare();

    const preservedDirectory = path.join(
      environment.externalDirectory,
      "preserved-prepared",
    );

    await fs.rename(
      prepared.preparedDirectory,
      preservedDirectory,
    );

    await createDirectoryRedirect(
      preservedDirectory,
      prepared.preparedDirectory,
    );

    await expect(
      verifyPreparedSnapshot(prepared),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await fs.unlink(
      prepared.preparedDirectory,
    );

    await fs.rename(
      preservedDirectory,
      prepared.preparedDirectory,
    );

    const inspection =
      await verifyPreparedSnapshot(
        prepared,
      );

    expect(inspection.valid).toBe(true);
  });
});

// --------------------------------------------------
// Legitimate path compatibility
// --------------------------------------------------

describe("legitimate snapshot preparation paths", () => {
  it("prepares a snapshot without changing the source or primary export", async () => {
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

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    const sourceBefore =
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      );

    const primaryBefore =
      await captureFilesystemSnapshot(
        environment.dataDirectory,
      );

    const externalBefore =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    const prepared = await prepare();

    expect(prepared.verified).toBe(true);

    expect(
      await captureFilesystemSnapshot(
        prepared.preparedDirectory,
      ),
    ).toEqual(sourceBefore);

    expect(
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      ),
    ).toEqual(sourceBefore);

    expect(
      await captureFilesystemSnapshot(
        environment.dataDirectory,
      ),
    ).toEqual(primaryBefore);

    expect(
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      ),
    ).toEqual(externalBefore);
  });

  it("supports a legitimate missing primary directory", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const prepared = await prepare();

    expect(prepared.verified).toBe(true);

    await expect(
      fs.lstat(
        environment.dataDirectory,
      ),
    ).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("supports deeply nested regular staging directories", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    const stagingDirectory = path.join(
      environment.stagingDirectory,
      "nested",
      "operations",
    );

    const prepared = await prepare({
      stagingDirectory,
    });

    expect(prepared.verified).toBe(true);

    expect(
      path.dirname(
        prepared.workspaceDirectory,
      ),
    ).toBe(stagingDirectory);
  });

  it("continues supporting incoming exports inside staging", async () => {
    const sourceDirectory = path.join(
      environment.stagingDirectory,
      "incoming-export",
    );

    await createExportFixture(
      sourceDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        sourceDirectory,
      );

    const prepared = await prepare({
      sourceDirectory,
    });

    expect(prepared.verified).toBe(true);

    expect(
      await captureFilesystemSnapshot(
        prepared.preparedDirectory,
      ),
    ).toEqual(before);

    expect(
      await captureFilesystemSnapshot(
        sourceDirectory,
      ),
    ).toEqual(before);
  });

  it("continues supporting empty incoming exports", async () => {
    await createExportFixture(
      environment.sourceDirectory,
      {
        auth: false,
        firestore: false,
      },
    );

    const prepared = await prepare();

    expect(prepared.verified).toBe(true);

    const inspection =
      await verifyPreparedSnapshot(
        prepared,
      );

    expect(inspection).toMatchObject({
      valid: true,
      populated: false,
      authAccountCount: 0,
      firestoreDataFileCount: 0,
    });
  });
});