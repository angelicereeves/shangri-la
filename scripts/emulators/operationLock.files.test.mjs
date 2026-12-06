import fs from "node:fs/promises";
import path from "node:path";

import {
  describe,
  expect,
  it,
  beforeEach,
  afterEach,
  vi,
} from "vitest";

import {
  acquireOperationLock,
  inspectOperationLock,
  withOperationLock,
  getOperationLockDirectory,
  LOCK_METADATA_NAME,
} from "./operationLock.mjs";

import {
  createPathTestEnvironment,
  createDirectoryRedirect,
  createProtectedDirectory,
  captureFilesystemSnapshot,
  cleanupPathTestEnvironment,
} from "./testing/pathFixtures.mjs";

let environment;
let externalBefore;

// --------------------------------------------------
// Test lifecycle
// --------------------------------------------------

beforeEach(async () => {
  environment =
    await createPathTestEnvironment();

  await createProtectedDirectory(
    environment.externalDirectory,
  );

  externalBefore =
    await captureFilesystemSnapshot(
      environment.externalDirectory,
    );
});

afterEach(async () => {
  vi.restoreAllMocks();

  try {
    await cleanupPathTestEnvironment(
      environment,
    );
  } finally {
    environment = undefined;
    externalBefore = undefined;
  }
});

// --------------------------------------------------
// Test helpers
// --------------------------------------------------

function lockDirectory() {
  return getOperationLockDirectory(
    environment.stagingDirectory,
  );
}

function metadataFile() {
  return path.join(
    lockDirectory(),
    LOCK_METADATA_NAME,
  );
}

function acquire(
  operation = "metadata-protection-test",
) {
  return acquireOperationLock({
    stagingDirectory:
      environment.stagingDirectory,
    operation,
  });
}

function inspect() {
  return inspectOperationLock(
    environment.stagingDirectory,
  );
}

async function expectExternalPreserved() {
  expect(
    await captureFilesystemSnapshot(
      environment.externalDirectory,
    ),
  ).toEqual(externalBefore);
}

async function expectInvalidLockedState() {
  const before =
    await captureFilesystemSnapshot(
      environment.root,
    );

  const inspection = await inspect();

  expect(inspection).toMatchObject({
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

  await expectExternalPreserved();

  return inspection;
}

async function expectAcquisitionRefused() {
  const before =
    await captureFilesystemSnapshot(
      environment.root,
    );

  await expect(
    acquire("competing-operation"),
  ).rejects.toThrow();

  expect(
    await captureFilesystemSnapshot(
      environment.root,
    ),
  ).toEqual(before);

  await expectExternalPreserved();
}

async function expectReleaseRefused(lock) {
  const before =
    await captureFilesystemSnapshot(
      environment.root,
    );

  await expect(
    lock.release(),
  ).rejects.toThrow();

  expect(
    await captureFilesystemSnapshot(
      environment.root,
    ),
  ).toEqual(before);

  await expectExternalPreserved();
}

async function preserveMetadata() {
  const target = metadataFile();

  const preserved = path.join(
    environment.root,
    "preserved-owner.json",
  );

  const contents =
    await fs.readFile(target);

  await fs.rename(
    target,
    preserved,
  );

  return {
    target,
    preserved,
    contents,
  };
}

async function expectMetadataPreserved(
  metadata,
) {
  expect(
    await fs.readFile(
      metadata.preserved,
    ),
  ).toEqual(metadata.contents);
}

async function expectUnlocked() {
  expect(
    await inspect(),
  ).toMatchObject({
    locked: false,
    valid: false,
    owner: null,
    errors: [],
  });

  await expectExternalPreserved();
}

// --------------------------------------------------
// Redirected metadata inspection
// --------------------------------------------------

describe("operation lock metadata redirection", () => {
  it("recognizes a junction replacing owner metadata as an invalid active lock", async () => {
    await acquire();

    const metadata =
      await preserveMetadata();

    await createDirectoryRedirect(
      environment.externalDirectory,
      metadata.target,
    );

    expect(
      (
        await fs.lstat(
          metadata.target,
        )
      ).isSymbolicLink(),
    ).toBe(true);

    await expectInvalidLockedState();

    await expectMetadataPreserved(
      metadata,
    );
  });

  it("refuses acquisition when existing owner metadata is redirected", async () => {
    await acquire();

    const metadata =
      await preserveMetadata();

    await createDirectoryRedirect(
      environment.externalDirectory,
      metadata.target,
    );

    await expectInvalidLockedState();
    await expectAcquisitionRefused();

    await expectMetadataPreserved(
      metadata,
    );
  });

  it("refuses release when owner metadata is redirected", async () => {
    const lock = await acquire();

    const metadata =
      await preserveMetadata();

    await createDirectoryRedirect(
      environment.externalDirectory,
      metadata.target,
    );

    await expectInvalidLockedState();

    await expectReleaseRefused(lock);

    expect(
      (
        await fs.lstat(
          metadata.target,
        )
      ).isSymbolicLink(),
    ).toBe(true);

    await expectMetadataPreserved(
      metadata,
    );
  });
});

// --------------------------------------------------
// Incorrect metadata entry types
// --------------------------------------------------

describe("operation lock metadata type enforcement", () => {
  it("recognizes a regular directory replacing metadata as an invalid active lock", async () => {
    await acquire();

    const metadata =
      await preserveMetadata();

    await createProtectedDirectory(
      metadata.target,
    );

    expect(
      (
        await fs.lstat(
          metadata.target,
        )
      ).isDirectory(),
    ).toBe(true);

    await expectInvalidLockedState();

    await expectMetadataPreserved(
      metadata,
    );
  });

  it("refuses acquisition when metadata is a regular directory", async () => {
    await acquire();

    const metadata =
      await preserveMetadata();

    await createProtectedDirectory(
      metadata.target,
    );

    await expectInvalidLockedState();
    await expectAcquisitionRefused();

    await expectMetadataPreserved(
      metadata,
    );
  });

  it("refuses release without deleting a directory occupying the metadata path", async () => {
    const lock = await acquire();

    const metadata =
      await preserveMetadata();

    await createProtectedDirectory(
      metadata.target,
    );

    const replacementBefore =
      await captureFilesystemSnapshot(
        metadata.target,
      );

    await expectReleaseRefused(lock);

    expect(
      await captureFilesystemSnapshot(
        metadata.target,
      ),
    ).toEqual(replacementBefore);

    await expectMetadataPreserved(
      metadata,
    );
  });
});

// --------------------------------------------------
// Missing metadata
// --------------------------------------------------

describe("missing operation lock metadata", () => {
  it("does not interpret a missing owner file as an unlocked state", async () => {
    await acquire();

    const metadata =
      await preserveMetadata();

    await expect(
      fs.lstat(metadata.target),
    ).rejects.toMatchObject({
      code: "ENOENT",
    });

    await expectInvalidLockedState();

    await expectMetadataPreserved(
      metadata,
    );
  });

  it("refuses acquisition when the lock directory exists without metadata", async () => {
    await acquire();

    const metadata =
      await preserveMetadata();

    await expectInvalidLockedState();
    await expectAcquisitionRefused();

    await expectMetadataPreserved(
      metadata,
    );
  });

  it("refuses release when ownership cannot be established", async () => {
    const lock = await acquire();

    const metadata =
      await preserveMetadata();

    await expectReleaseRefused(lock);

    expect(
      (
        await fs.lstat(
          lockDirectory(),
        )
      ).isDirectory(),
    ).toBe(true);

    await expectMetadataPreserved(
      metadata,
    );
  });
});

// --------------------------------------------------
// Malformed metadata
// --------------------------------------------------

describe("malformed operation lock metadata", () => {
  it.each([
    {
      name: "empty file",
      contents: "",
    },
    {
      name: "invalid JSON",
      contents: "{invalid-json",
    },
    {
      name: "JSON null",
      contents: "null",
    },
    {
      name: "JSON array",
      contents: "[]",
    },
    {
      name: "empty object",
      contents: "{}",
    },
    {
      name: "JSON string",
      contents: '"invalid-owner"',
    },
  ])(
    "preserves an invalid active lock containing $name",
    async ({ contents }) => {
      const lock = await acquire();

      const metadata =
        await preserveMetadata();

      await fs.writeFile(
        metadata.target,
        contents,
      );

      await expectInvalidLockedState();
      await expectAcquisitionRefused();
      await expectReleaseRefused(lock);

      expect(
        await fs.readFile(
          metadata.target,
          "utf8",
        ),
      ).toBe(contents);

      await expectMetadataPreserved(
        metadata,
      );
    },
  );
});

// --------------------------------------------------
// Ownership mismatch
// --------------------------------------------------

describe("operation lock ownership protection", () => {
  it("refuses release when the metadata contains a different ownership token", async () => {
    const lock = await acquire();

    const owner = JSON.parse(
      await fs.readFile(
        metadataFile(),
        "utf8",
      ),
    );

    await fs.writeFile(
      metadataFile(),
      JSON.stringify({
        ...owner,
        token: "different-owner-token",
      }),
    );

    const inspection = await inspect();

    expect(inspection).toMatchObject({
      locked: true,
      valid: true,
      owner: {
        token: "different-owner-token",
      },
    });

    await expectReleaseRefused(lock);
    await expectAcquisitionRefused();
  });

  it("does not remove unexpected regular files during release", async () => {
    const lock = await acquire();

    const unexpectedFile = path.join(
      lockDirectory(),
      "protected-record.json",
    );

    await fs.writeFile(
      unexpectedFile,
      JSON.stringify({
        protected: true,
      }),
    );

    await expectReleaseRefused(lock);

    expect(
      JSON.parse(
        await fs.readFile(
          unexpectedFile,
          "utf8",
        ),
      ),
    ).toEqual({
      protected: true,
    });
  });

  it("does not remove unexpected redirected entries during release", async () => {
    const lock = await acquire();

    const unexpectedEntry = path.join(
      lockDirectory(),
      "protected-records",
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      unexpectedEntry,
    );

    await expectReleaseRefused(lock);

    expect(
      (
        await fs.lstat(
          unexpectedEntry,
        )
      ).isSymbolicLink(),
    ).toBe(true);
  });
});

// --------------------------------------------------
// Managed operation protection
// --------------------------------------------------

describe("managed operation metadata protection", () => {
  it("never invokes a managed callback while owner metadata is redirected", async () => {
    await acquire();

    const metadata =
      await preserveMetadata();

    await createDirectoryRedirect(
      environment.externalDirectory,
      metadata.target,
    );

    const callback = vi.fn(
      async () => "unexpected-result",
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      withOperationLock(
        {
          stagingDirectory:
            environment.stagingDirectory,
          operation:
            "competing-managed-operation",
        },
        callback,
      ),
    ).rejects.toThrow();

    expect(callback)
      .not.toHaveBeenCalled();

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);

    await expectMetadataPreserved(
      metadata,
    );

    await expectExternalPreserved();
  });

  it("never invokes a managed callback while owner metadata is missing", async () => {
    await acquire();

    const metadata =
      await preserveMetadata();

    const callback = vi.fn(
      async () => "unexpected-result",
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      withOperationLock(
        {
          stagingDirectory:
            environment.stagingDirectory,
          operation:
            "competing-managed-operation",
        },
        callback,
      ),
    ).rejects.toThrow();

    expect(callback)
      .not.toHaveBeenCalled();

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);

    await expectMetadataPreserved(
      metadata,
    );

    await expectExternalPreserved();
  });
});

// --------------------------------------------------
// Metadata restoration compatibility
// --------------------------------------------------

describe("operation lock metadata restoration", () => {
  it("allows the original owner to release after a redirected metadata file is safely restored", async () => {
    const lock = await acquire();

    const metadata =
      await preserveMetadata();

    await createDirectoryRedirect(
      environment.externalDirectory,
      metadata.target,
    );

    await expectReleaseRefused(lock);

    // Remove only the junction itself.

    await fs.unlink(
      metadata.target,
    );

    await fs.rename(
      metadata.preserved,
      metadata.target,
    );

    expect(
      await inspect(),
    ).toMatchObject({
      locked: true,
      valid: true,
    });

    await lock.release();

    await expectUnlocked();
  });

  it("allows the original owner to release after missing metadata is restored", async () => {
    const lock = await acquire();

    const metadata =
      await preserveMetadata();

    await expectReleaseRefused(lock);

    await fs.rename(
      metadata.preserved,
      metadata.target,
    );

    expect(
      await inspect(),
    ).toMatchObject({
      locked: true,
      valid: true,
    });

    await lock.release();

    await expectUnlocked();
  });

  it("allows release after the original ownership token is restored", async () => {
    const lock = await acquire();

    const originalContents =
      await fs.readFile(
        metadataFile(),
      );

    const owner = JSON.parse(
      originalContents.toString("utf8"),
    );

    await fs.writeFile(
      metadataFile(),
      JSON.stringify({
        ...owner,
        token: "different-owner-token",
      }),
    );

    await expectReleaseRefused(lock);

    await fs.writeFile(
      metadataFile(),
      originalContents,
    );

    await lock.release();

    await expectUnlocked();
  });
});

// --------------------------------------------------
// Normal operation controls
// --------------------------------------------------

describe("legitimate lock metadata compatibility", () => {
  it("creates regular owner metadata and releases the lock normally", async () => {
    const lock = await acquire();

    const stats =
      await fs.lstat(
        metadataFile(),
      );

    expect(stats.isFile()).toBe(true);
    expect(
      stats.isSymbolicLink(),
    ).toBe(false);

    expect(
      await inspect(),
    ).toMatchObject({
      locked: true,
      valid: true,
      owner: {
        operation:
          "metadata-protection-test",
        pid: process.pid,
      },
      errors: [],
    });

    await lock.release();

    await expectUnlocked();
  });

  it("performs repeated lock inspections without modifying metadata", async () => {
    const lock = await acquire();

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const first = await inspect();
    const second = await inspect();
    const third = await inspect();

    expect(first.valid).toBe(true);
    expect(second).toEqual(first);
    expect(third).toEqual(first);

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);

    await lock.release();

    await expectUnlocked();
  });

  it("permits a subsequent legitimate operation after normal release", async () => {
    const first = await acquire(
      "first-operation",
    );

    await first.release();

    await expectUnlocked();

    const second = await acquire(
      "second-operation",
    );

    expect(
      await inspect(),
    ).toMatchObject({
      locked: true,
      valid: true,
      owner: {
        operation: "second-operation",
      },
    });

    await second.release();

    await expectUnlocked();
  });
});