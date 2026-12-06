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
  acquireOperationLock,
  inspectOperationLock,
  getOperationLockDirectory,
  withOperationLock,
  LOCK_METADATA_NAME,
  LOCK_ERROR_CODES,
} from "./operationLock.mjs";

import {
  createPathTestEnvironment,
  createDirectoryRedirect,
  createProtectedDirectory,
  captureFilesystemSnapshot,
  cleanupPathTestEnvironment,
} from "./testing/pathFixtures.mjs";

let environment;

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

function acquire(overrides = {}) {
  return acquireOperationLock({
    stagingDirectory:
      environment.stagingDirectory,

    operation: "path-protection-test",

    ...overrides,
  });
}

function inspect(
  stagingDirectory =
    environment.stagingDirectory,
) {
  return inspectOperationLock(
    stagingDirectory,
  );
}

function lockDirectory() {
  return getOperationLockDirectory(
    environment.stagingDirectory,
  );
}

async function expectEnvironmentUnchanged(
  before,
) {
  const after =
    await captureFilesystemSnapshot(
      environment.root,
    );

  expect(after).toEqual(before);
}

function expectUnsafeLock(inspection) {
  expect(inspection).toMatchObject({
    locked: true,
    valid: false,
    owner: null,
  });

  expect(
    inspection.errors.length,
  ).toBeGreaterThan(0);

  expect(
    inspection.errors.join(" "),
  ).toMatch(
    /symbolic link|junction/i,
  );
}

// --------------------------------------------------
// Staging directory protection
// --------------------------------------------------

describe("operation lock staging protection", () => {
  it("rejects acquisition through a redirected staging directory", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      acquire(),
    ).rejects.toMatchObject({
      code: LOCK_ERROR_CODES.INVALID_LOCK,
    });

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("rejects acquisition beneath a redirected staging ancestor", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      acquire({
        stagingDirectory: path.join(
          environment.stagingDirectory,
          "nested",
        ),
      }),
    ).rejects.toMatchObject({
      code: LOCK_ERROR_CODES.INVALID_LOCK,
    });

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("rejects a missing staging destination beneath a redirect", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      acquire({
        stagingDirectory: path.join(
          environment.stagingDirectory,
          "missing",
          "nested",
        ),
      }),
    ).rejects.toMatchObject({
      code: LOCK_ERROR_CODES.INVALID_LOCK,
    });

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("fails closed when inspecting a redirected staging directory", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const inspection = await inspect();

    expectUnsafeLock(inspection);

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("fails closed when inspecting beneath a redirected ancestor", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const inspection = await inspect(
      path.join(
        environment.stagingDirectory,
        "missing",
      ),
    );

    expectUnsafeLock(inspection);

    await expectEnvironmentUnchanged(
      before,
    );
  });
});

// --------------------------------------------------
// Lock directory protection
// --------------------------------------------------

describe("operation lock directory protection", () => {
  it("fails closed when the lock directory is redirected", async () => {
    await fs.mkdir(
      environment.stagingDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      lockDirectory(),
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const inspection = await inspect();

    expectUnsafeLock(inspection);

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("refuses acquisition when a redirected lock already exists", async () => {
    await fs.mkdir(
      environment.stagingDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      lockDirectory(),
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      acquire(),
    ).rejects.toMatchObject({
      code: LOCK_ERROR_CODES.ALREADY_LOCKED,
    });

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("does not accept valid lock metadata through a redirected directory", async () => {
    const externalLock =
      await acquireOperationLock({
        stagingDirectory:
          environment.externalDirectory,

        operation: "external-operation",
      });

    try {
      await fs.mkdir(
        environment.stagingDirectory,
      );

      await createDirectoryRedirect(
        externalLock.directory,
        lockDirectory(),
      );

      const before =
        await captureFilesystemSnapshot(
          environment.root,
        );

      const inspection = await inspect();

      expectUnsafeLock(inspection);

      await expectEnvironmentUnchanged(
        before,
      );
    } finally {
      await externalLock.release();
    }
  });

  it("does not modify another lock through a redirected staging directory", async () => {
    const externalLock =
      await acquireOperationLock({
        stagingDirectory:
          environment.externalDirectory,

        operation: "external-operation",
      });

    try {
      await createDirectoryRedirect(
        environment.externalDirectory,
        environment.stagingDirectory,
      );

      const before =
        await captureFilesystemSnapshot(
          environment.root,
        );

      await expect(
        acquire(),
      ).rejects.toMatchObject({
        code: LOCK_ERROR_CODES.INVALID_LOCK,
      });

      await expectEnvironmentUnchanged(
        before,
      );

      const externalInspection =
        await inspect(
          environment.externalDirectory,
        );

      expect(
        externalInspection,
      ).toMatchObject({
        locked: true,
        valid: true,
      });
    } finally {
      await externalLock.release();
    }
  });
});

// --------------------------------------------------
// Lock release protection
// --------------------------------------------------

describe("operation lock release path protection", () => {
  it("refuses release after the lock directory is replaced by a redirect", async () => {
    const lock = await acquire();

    const preservedLock = path.join(
      environment.externalDirectory,
      "preserved-lock",
    );

    await fs.rename(
      lock.directory,
      preservedLock,
    );

    await createDirectoryRedirect(
      preservedLock,
      lock.directory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      lock.release(),
    ).rejects.toMatchObject({
      code: LOCK_ERROR_CODES.INVALID_LOCK,
    });

    await expectEnvironmentUnchanged(
      before,
    );

    expect(
      await fs.readFile(
        path.join(
          preservedLock,
          LOCK_METADATA_NAME,
        ),
        "utf8",
      ),
    ).not.toBe("");
  });

  it("refuses release after the staging directory is replaced by a redirect", async () => {
    const lock = await acquire();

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
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      lock.release(),
    ).rejects.toMatchObject({
      code: LOCK_ERROR_CODES.INVALID_LOCK,
    });

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("preserves unrelated external files when release is refused", async () => {
    const lock = await acquire();

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await fs.rename(
      lock.directory,
      path.join(
        environment.stagingDirectory,
        "original-lock",
      ),
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      lock.directory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      lock.release(),
    ).rejects.toMatchObject({
      code: LOCK_ERROR_CODES.INVALID_LOCK,
    });

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("allows release to be retried after the original directory is restored", async () => {
    const lock = await acquire();

    const preservedLock = path.join(
      environment.externalDirectory,
      "preserved-lock",
    );

    await fs.rename(
      lock.directory,
      preservedLock,
    );

    await createDirectoryRedirect(
      preservedLock,
      lock.directory,
    );

    await expect(
      lock.release(),
    ).rejects.toMatchObject({
      code: LOCK_ERROR_CODES.INVALID_LOCK,
    });

    await fs.unlink(
      lock.directory,
    );

    await fs.rename(
      preservedLock,
      lock.directory,
    );

    await expect(
      lock.release(),
    ).resolves.toBeUndefined();

    const inspection = await inspect();

    expect(inspection.locked).toBe(false);
  });
});

// --------------------------------------------------
// Managed operation protection
// --------------------------------------------------

describe("managed operation path protection", () => {
  it("does not execute an operation through redirected staging", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    let executed = false;

    await expect(
      withOperationLock(
        {
          stagingDirectory:
            environment.stagingDirectory,

          operation: "unsafe-operation",
        },
        async () => {
          executed = true;
        },
      ),
    ).rejects.toMatchObject({
      code: LOCK_ERROR_CODES.INVALID_LOCK,
    });

    expect(executed).toBe(false);

    await expectEnvironmentUnchanged(
      before,
    );
  });

  it("does not execute an operation when the lock directory is redirected", async () => {
    await fs.mkdir(
      environment.stagingDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      lockDirectory(),
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    let executed = false;

    await expect(
      withOperationLock(
        {
          stagingDirectory:
            environment.stagingDirectory,

          operation: "unsafe-operation",
        },
        async () => {
          executed = true;
        },
      ),
    ).rejects.toMatchObject({
      code: LOCK_ERROR_CODES.ALREADY_LOCKED,
    });

    expect(executed).toBe(false);

    await expectEnvironmentUnchanged(
      before,
    );
  });
});

// --------------------------------------------------
// Legitimate path compatibility
// --------------------------------------------------

describe("legitimate operation lock paths", () => {
  it("reports a legitimate missing staging directory as unlocked", async () => {
    const inspection = await inspect();

    expect(inspection).toMatchObject({
      locked: false,
      valid: false,
      owner: null,
      errors: [],
    });
  });

  it("creates and releases a lock in a missing regular staging directory", async () => {
    const lock = await acquire();

    const active = await inspect();

    expect(active).toMatchObject({
      locked: true,
      valid: true,
    });

    await lock.release();

    const released = await inspect();

    expect(released).toMatchObject({
      locked: false,
      owner: null,
      errors: [],
    });
  });

  it("supports deeply nested regular staging directories", async () => {
    const stagingDirectory = path.join(
      environment.stagingDirectory,
      "nested",
      "operations",
    );

    const lock = await acquire({
      stagingDirectory,
    });

    const active = await inspect(
      stagingDirectory,
    );

    expect(active).toMatchObject({
      locked: true,
      valid: true,
    });

    await lock.release();

    const released = await inspect(
      stagingDirectory,
    );

    expect(released.locked).toBe(false);
  });

  it("executes legitimate managed operations without changing external data", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    const externalBefore =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    const result = await withOperationLock(
      {
        stagingDirectory:
          environment.stagingDirectory,

        operation: "safe-operation",
      },
      async () => {
        const active = await inspect();

        expect(active).toMatchObject({
          locked: true,
          valid: true,
        });

        return "completed";
      },
    );

    expect(result).toBe("completed");

    const released = await inspect();

    expect(released.locked).toBe(false);

    const externalAfter =
      await captureFilesystemSnapshot(
        environment.externalDirectory,
      );

    expect(externalAfter).toEqual(
      externalBefore,
    );
  });
});