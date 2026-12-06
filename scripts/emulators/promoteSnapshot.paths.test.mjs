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
  promoteEmulatorSnapshot,
  listPromotionWorkspaces,
  assertNoPendingPromotion,
} from "./promoteSnapshot.mjs";

import {
  PROTECTION_CODES,
} from "./protection.mjs";

import {
  inspectOperationLock,
} from "./operationLock.mjs";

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

function promote(overrides = {}) {
  return promoteEmulatorSnapshot({
    sourceDirectory:
      environment.sourceDirectory,

    dataDirectory:
      environment.dataDirectory,

    backupDirectory:
      environment.backupDirectory,

    stagingDirectory:
      environment.stagingDirectory,

    ...overrides,
  });
}

async function createIncoming() {
  await createExportFixture(
    environment.sourceDirectory,
    {
      userId: "incoming-user",
    },
  );
}

async function createPrimary() {
  await createExportFixture(
    environment.dataDirectory,
    {
      userId: "original-user",
    },
  );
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

async function expectRejectedPromotion(
  overrides = {},
  expectedError = UNSAFE_PATH_ERROR,
) {
  const before =
    await captureEnvironment();

  await expect(
    promote(overrides),
  ).rejects.toThrow(expectedError);

  await expectEnvironmentUnchanged(
    before,
  );
}

async function expectUnsafePrimary(
  overrides = {},
) {
  const before =
    await captureEnvironment();

  await expect(
    promote(overrides),
  ).rejects.toMatchObject({
    code: PROTECTION_CODES.INVALID_EXISTING,

    cause: {
      message: expect.stringMatching(
        UNSAFE_PATH_ERROR,
      ),
    },
  });

  await expectEnvironmentUnchanged(
    before,
  );
}

async function expectUnlocked(
  stagingDirectory =
    environment.stagingDirectory,
) {
  const inspection =
    await inspectOperationLock(
      stagingDirectory,
    );

  expect(inspection.locked).toBe(false);
}

// --------------------------------------------------
// Incoming snapshot protection
// --------------------------------------------------

describe("promotion incoming path protection", () => {
  it("rejects a redirected incoming snapshot", async () => {
    await createPrimary();

    await createExportFixture(
      environment.externalDirectory,
      {
        userId: "external-user",
      },
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    await expectRejectedPromotion();
  });

  it("rejects an incoming snapshot beneath a redirected ancestor", async () => {
    await createPrimary();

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

    await expectRejectedPromotion({
      sourceDirectory: path.join(
        environment.sourceDirectory,
        "incoming-export",
      ),
    });
  });

  it("rejects a missing incoming snapshot beneath a redirect", async () => {
    await createPrimary();

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.sourceDirectory,
    );

    await expectRejectedPromotion({
      sourceDirectory: path.join(
        environment.sourceDirectory,
        "missing-export",
      ),
    });
  });
});

// --------------------------------------------------
// Primary snapshot protection
// --------------------------------------------------

describe("promotion primary path protection", () => {
  it("rejects a redirected primary snapshot", async () => {
    await createIncoming();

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

    await expectUnsafePrimary();
  });

  it("rejects a primary snapshot beneath a redirected ancestor", async () => {
    await createIncoming();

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

    await expectUnsafePrimary({
      dataDirectory: path.join(
        environment.dataDirectory,
        "saved-primary",
      ),
    });
  });

  it("rejects a missing primary destination beneath a redirect", async () => {
    await createIncoming();

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.dataDirectory,
    );

    await expectUnsafePrimary({
      dataDirectory: path.join(
        environment.dataDirectory,
        "missing-primary",
      ),
    });
  });
});

// --------------------------------------------------
// Backup destination protection
// --------------------------------------------------

describe("promotion backup path protection", () => {
  it("rejects a redirected backup destination", async () => {
    await createIncoming();
    await createPrimary();

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.backupDirectory,
    );

    await expectRejectedPromotion();
  });

  it("rejects a backup destination beneath a redirected ancestor", async () => {
    await createIncoming();
    await createPrimary();

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.backupDirectory,
    );

    await expectRejectedPromotion({
      backupDirectory: path.join(
        environment.backupDirectory,
        "nested",
      ),
    });
  });

  it("rejects a missing backup destination beneath a redirect", async () => {
    await createIncoming();
    await createPrimary();

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.backupDirectory,
    );

    await expectRejectedPromotion({
      backupDirectory: path.join(
        environment.backupDirectory,
        "missing",
        "backups",
      ),
    });
  });

  it("rejects an unsafe backup destination even during first-time promotion", async () => {
    await createIncoming();

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.backupDirectory,
    );

    await expectRejectedPromotion();
  });
});

// --------------------------------------------------
// Staging directory protection
// --------------------------------------------------

describe("promotion staging path protection", () => {
  it("rejects a redirected staging directory", async () => {
    await createIncoming();
    await createPrimary();

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    await expectRejectedPromotion();
  });

  it("rejects staging beneath a redirected ancestor", async () => {
    await createIncoming();
    await createPrimary();

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    await expectRejectedPromotion({
      stagingDirectory: path.join(
        environment.stagingDirectory,
        "nested",
      ),
    });
  });

  it("rejects missing staging beneath a redirect", async () => {
    await createIncoming();
    await createPrimary();

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    await expectRejectedPromotion({
      stagingDirectory: path.join(
        environment.stagingDirectory,
        "missing",
        "operations",
      ),
    });
  });
});

// --------------------------------------------------
// Directory alias protection
// --------------------------------------------------

describe("promotion directory alias protection", () => {
  it("rejects a primary alias pointing to the incoming snapshot", async () => {
    await createIncoming();

    await createDirectoryRedirect(
      environment.sourceDirectory,
      environment.dataDirectory,
    );

    await expectUnsafePrimary();
  });

  it("rejects an incoming alias pointing to the primary snapshot", async () => {
    await createPrimary();

    await createDirectoryRedirect(
      environment.dataDirectory,
      environment.sourceDirectory,
    );

    await expectRejectedPromotion();
  });

  it("rejects a backup alias pointing to the primary snapshot", async () => {
    await createIncoming();
    await createPrimary();

    await createDirectoryRedirect(
      environment.dataDirectory,
      environment.backupDirectory,
    );

    await expectRejectedPromotion();
  });

  it("rejects a staging alias pointing to the primary snapshot", async () => {
    await createIncoming();
    await createPrimary();

    await createDirectoryRedirect(
      environment.dataDirectory,
      environment.stagingDirectory,
    );

    await expectRejectedPromotion();
  });

  it("rejects a backup alias pointing to the incoming snapshot", async () => {
    await createIncoming();
    await createPrimary();

    await createDirectoryRedirect(
      environment.sourceDirectory,
      environment.backupDirectory,
    );

    await expectRejectedPromotion();
  });

  it("rejects a staging alias pointing to the incoming snapshot", async () => {
    await createIncoming();
    await createPrimary();

    await createDirectoryRedirect(
      environment.sourceDirectory,
      environment.stagingDirectory,
    );

    await expectRejectedPromotion();
  });

  it("rejects a staging alias pointing to the backup directory", async () => {
    await createIncoming();
    await createPrimary();

    await createProtectedDirectory(
      environment.backupDirectory,
    );

    await createDirectoryRedirect(
      environment.backupDirectory,
      environment.stagingDirectory,
    );

    await expectRejectedPromotion();
  });
});

// --------------------------------------------------
// Recovery workspace discovery protection
// --------------------------------------------------

describe("promotion workspace discovery protection", () => {
  it("rejects workspace discovery through redirected staging", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    const before =
      await captureEnvironment();

    await expect(
      listPromotionWorkspaces(
        environment.stagingDirectory,
      ),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("rejects workspace discovery beneath a redirected ancestor", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    const before =
      await captureEnvironment();

    await expect(
      listPromotionWorkspaces(
        path.join(
          environment.stagingDirectory,
          "nested",
        ),
      ),
    ).rejects.toThrow(
      UNSAFE_PATH_ERROR,
    );

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("reports redirected promotion entries as unresolved workspaces", async () => {
    await fs.mkdir(
      environment.stagingDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    const workspace = path.join(
      environment.stagingDirectory,
      "promotion-redirected",
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      workspace,
    );

    const before =
      await captureEnvironment();

    const workspaces =
      await listPromotionWorkspaces(
        environment.stagingDirectory,
      );

    expect(workspaces).toEqual([
      workspace,
    ]);

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("blocks automatic promotion when a redirected workspace exists", async () => {
    await fs.mkdir(
      environment.stagingDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    const workspace = path.join(
      environment.stagingDirectory,
      "promotion-unresolved",
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      workspace,
    );

    const before =
      await captureEnvironment();

    await expect(
      assertNoPendingPromotion(
        environment.stagingDirectory,
      ),
    ).rejects.toMatchObject({
      code: "pending-promotion",
      workspaces: [workspace],
    });

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("preserves all data when promotion encounters a redirected pending workspace", async () => {
    await createIncoming();
    await createPrimary();

    await fs.mkdir(
      environment.stagingDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    const workspace = path.join(
      environment.stagingDirectory,
      "promotion-unresolved",
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      workspace,
    );

    const before =
      await captureEnvironment();

    await expect(
      promote(),
    ).rejects.toMatchObject({
      code: "pending-promotion",
      workspaces: [workspace],
    });

    await expectEnvironmentUnchanged(
      before,
    );

    await expectUnlocked();
  });

  it("reports regular and redirected pending workspaces together", async () => {
    await fs.mkdir(
      environment.stagingDirectory,
    );

    const regularWorkspace = path.join(
      environment.stagingDirectory,
      "promotion-regular",
    );

    const redirectedWorkspace = path.join(
      environment.stagingDirectory,
      "promotion-redirected",
    );

    await fs.mkdir(regularWorkspace);

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      redirectedWorkspace,
    );

    const before =
      await captureEnvironment();

    const workspaces =
      await listPromotionWorkspaces(
        environment.stagingDirectory,
      );

    expect(workspaces).toEqual(
      [
        regularWorkspace,
        redirectedWorkspace,
      ].sort(),
    );

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("reports no pending workspaces for a legitimate missing staging directory", async () => {
    const before =
      await captureEnvironment();

    await expect(
      listPromotionWorkspaces(
        environment.stagingDirectory,
      ),
    ).resolves.toEqual([]);

    await expect(
      assertNoPendingPromotion(
        environment.stagingDirectory,
      ),
    ).resolves.toBeUndefined();

    await expectEnvironmentUnchanged(
      before,
    );
  });
});

// --------------------------------------------------
// Legitimate promotion compatibility
// --------------------------------------------------

describe("legitimate promotion path compatibility", () => {
  it("promotes into a missing regular primary directory", async () => {
    await createIncoming();

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    const sourceBefore =
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      );

    const externalBefore =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    const result = await promote();

    expect(result).toMatchObject({
      promoted: true,
      verified: true,
      replacedExisting: false,
      backup: null,
      warnings: [],
    });

    expect(
      await captureFilesystemSnapshot(
        environment.dataDirectory,
      ),
    ).toEqual(sourceBefore);

    expect(
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      ),
    ).toEqual(sourceBefore);

    expect(
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      ),
    ).toEqual(externalBefore);

    await expectUnlocked();

    expect(
      await listPromotionWorkspaces(
        environment.stagingDirectory,
      ),
    ).toEqual([]);
  });

  it("preserves the original snapshot in a verified backup during replacement", async () => {
    await createIncoming();
    await createPrimary();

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

    const result = await promote();

    expect(result).toMatchObject({
      promoted: true,
      verified: true,
      replacedExisting: true,
      warnings: [],
    });

    expect(result.backup).not.toBeNull();

    expect(
      await captureFilesystemSnapshot(
        result.backup.directory,
      ),
    ).toEqual(primaryBefore);

    expect(
      await captureFilesystemSnapshot(
        environment.dataDirectory,
      ),
    ).toEqual(sourceBefore);

    expect(
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      ),
    ).toEqual(sourceBefore);

    expect(
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      ),
    ).toEqual(externalBefore);

    await expectUnlocked();

    expect(
      await listPromotionWorkspaces(
        environment.stagingDirectory,
      ),
    ).toEqual([]);
  });

  it("continues supporting incoming snapshots inside staging", async () => {
    const sourceDirectory = path.join(
      environment.stagingDirectory,
      "incoming-export",
    );

    await createExportFixture(
      sourceDirectory,
    );

    const sourceBefore =
      await captureFilesystemSnapshot(
        sourceDirectory,
      );

    const result = await promote({
      sourceDirectory,
    });

    expect(result).toMatchObject({
      promoted: true,
      verified: true,
      warnings: [],
    });

    expect(
      await captureFilesystemSnapshot(
        environment.dataDirectory,
      ),
    ).toEqual(sourceBefore);

    expect(
      await captureFilesystemSnapshot(
        sourceDirectory,
      ),
    ).toEqual(sourceBefore);

    await expectUnlocked();

    expect(
      await listPromotionWorkspaces(
        environment.stagingDirectory,
      ),
    ).toEqual([]);
  });

  it("supports nested regular backup and staging destinations", async () => {
    await createIncoming();
    await createPrimary();

    const backupDirectory = path.join(
      environment.backupDirectory,
      "nested",
      "backups",
    );

    const stagingDirectory = path.join(
      environment.stagingDirectory,
      "nested",
      "operations",
    );

    const primaryBefore =
      await captureFilesystemSnapshot(
        environment.dataDirectory,
      );

    const sourceBefore =
      await captureFilesystemSnapshot(
        environment.sourceDirectory,
      );

    const result = await promote({
      backupDirectory,
      stagingDirectory,
    });

    expect(result).toMatchObject({
      promoted: true,
      verified: true,
      replacedExisting: true,
      warnings: [],
    });

    expect(
      path.dirname(
        result.backup.directory,
      ),
    ).toBe(backupDirectory);

    expect(
      await captureFilesystemSnapshot(
        result.backup.directory,
      ),
    ).toEqual(primaryBefore);

    expect(
      await captureFilesystemSnapshot(
        environment.dataDirectory,
      ),
    ).toEqual(sourceBefore);

    await expectUnlocked(
      stagingDirectory,
    );

    expect(
      await listPromotionWorkspaces(
        stagingDirectory,
      ),
    ).toEqual([]);
  });
});