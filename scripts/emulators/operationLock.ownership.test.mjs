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
  createProtectedDirectory,
  captureFilesystemSnapshot,
  cleanupPathTestEnvironment,
} from "./testing/pathFixtures.mjs";

import {
  startLockProcess,
  cleanupLockProcesses,
} from "./testing/lockProcessHarness.mjs";

import {
  inspectOperationLock,
  getOperationLockDirectory,
  LOCK_METADATA_NAME,
  LOCK_ERROR_CODES,
} from "./operationLock.mjs";

// --------------------------------------------------
// Test configuration
// --------------------------------------------------

const TEST_TIMEOUT_MS = 60_000;

// --------------------------------------------------
// Test lifecycle
// --------------------------------------------------

let environment;
let workers;
let externalBefore;

beforeEach(async () => {
  workers = [];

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
  await cleanupLockProcesses(workers);

  await cleanupPathTestEnvironment(
    environment,
  );

  workers = [];
  environment = undefined;
  externalBefore = undefined;
}, TEST_TIMEOUT_MS);

// --------------------------------------------------
// Worker helpers
// --------------------------------------------------

async function startWorker() {
  const worker =
    await startLockProcess(environment);

  workers.push(worker);

  return worker;
}

function acquire(
  worker,
  operation = "ownership-test",
) {
  return worker.request(
    "acquire",
    {
      operation,
    },
  );
}

function release(worker) {
  return worker.request("release");
}

function inspect() {
  return inspectOperationLock(
    environment.stagingDirectory,
  );
}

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

async function expectExternalPreserved() {
  expect(
    await captureFilesystemSnapshot(
      environment.externalDirectory,
    ),
  ).toEqual(externalBefore);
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

async function expectOwner(
  worker,
  operation,
) {
  const inspection = await inspect();

  expect(inspection).toMatchObject({
    locked: true,
    valid: true,

    owner: {
      pid: worker.pid,
      operation,
    },

    errors: [],
  });

  return inspection;
}

async function expectReleaseRefused(
  worker,
  code,
) {
  const before =
    await captureFilesystemSnapshot(
      environment.root,
    );

  await expect(
    release(worker),
  ).rejects.toMatchObject({
    code,
  });

  expect(
    await captureFilesystemSnapshot(
      environment.root,
    ),
  ).toEqual(before);

  await expectExternalPreserved();
}

// --------------------------------------------------
// Unauthorized release attempts
// --------------------------------------------------

describe("cross-process unauthorized release", () => {
  it("refuses release by a process that has never acquired a lock", async () => {
    const worker = await startWorker();

    await expectReleaseRefused(
      worker,
      "no-owned-lock",
    );

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);

  it("does not allow a non-owning process to release another process's lock", async () => {
    const owner = await startWorker();
    const observer = await startWorker();

    await acquire(
      owner,
      "original-owner",
    );

    const ownership =
      await expectOwner(
        owner,
        "original-owner",
      );

    await expectReleaseRefused(
      observer,
      "no-owned-lock",
    );

    expect(
      await inspect(),
    ).toEqual(ownership);

    await release(owner);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);

  it("does not grant release ownership after failed acquisition", async () => {
    const owner = await startWorker();
    const contender = await startWorker();

    await acquire(
      owner,
      "protected-owner",
    );

    const ownership =
      await expectOwner(
        owner,
        "protected-owner",
      );

    await expect(
      acquire(
        contender,
        "failed-contender",
      ),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.ALREADY_LOCKED,
    });

    await expectReleaseRefused(
      contender,
      "no-owned-lock",
    );

    expect(
      await inspect(),
    ).toEqual(ownership);

    await release(owner);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);
});

// --------------------------------------------------
// Previously released handles
// --------------------------------------------------

describe("cross-process stale released handles", () => {
  it("does not remove a subsequent owner's lock during repeated release", async () => {
    const first = await startWorker();
    const second = await startWorker();

    await acquire(
      first,
      "former-owner",
    );

    await release(first);

    await expectUnlocked();

    await acquire(
      second,
      "current-owner",
    );

    const ownership =
      await expectOwner(
        second,
        "current-owner",
      );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    for (let index = 0; index < 5; index++) {
      expect(
        await release(first),
      ).toEqual({
        released: true,
      });
    }

    expect(
      await inspect(),
    ).toEqual(ownership);

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);

    await release(second);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);

  it("preserves the current owner after a former owner's failed reacquisition and repeated release", async () => {
    const first = await startWorker();
    const second = await startWorker();

    await acquire(
      first,
      "first-owner",
    );

    await release(first);

    await acquire(
      second,
      "second-owner",
    );

    const ownership =
      await expectOwner(
        second,
        "second-owner",
      );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      acquire(
        first,
        "failed-reacquisition",
      ),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.ALREADY_LOCKED,
    });

    await release(first);

    expect(
      await inspect(),
    ).toEqual(ownership);

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);

    await release(second);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);
});

// --------------------------------------------------
// Replacement ownership
// --------------------------------------------------

describe("cross-process replacement ownership", () => {
  it("refuses release through an unreleased handle after another process acquires a replacement lock", async () => {
    const original = await startWorker();
    const replacement = await startWorker();

    await acquire(
      original,
      "original-owner",
    );

    const originalOwnership =
      await expectOwner(
        original,
        "original-owner",
      );

    const preservedDirectory =
      path.join(
        environment.root,
        "preserved-original-lock",
      );

    // Simulate displacement of the original
    // lock without destroying its metadata.

    await fs.rename(
      lockDirectory(),
      preservedDirectory,
    );

    const preservedBefore =
      await captureFilesystemSnapshot(
        preservedDirectory,
      );

    await acquire(
      replacement,
      "replacement-owner",
    );

    const replacementOwnership =
      await expectOwner(
        replacement,
        "replacement-owner",
      );

    expect(
      replacementOwnership.owner.token,
    ).not.toBe(
      originalOwnership.owner.token,
    );

    await expectReleaseRefused(
      original,
      LOCK_ERROR_CODES.OWNERSHIP_MISMATCH,
    );

    expect(
      await inspect(),
    ).toEqual(replacementOwnership);

    expect(
      await captureFilesystemSnapshot(
        preservedDirectory,
      ),
    ).toEqual(preservedBefore);

    await release(replacement);

    await expectUnlocked();

    // Restore the original lock and verify
    // that its original owner can release it.

    await fs.rename(
      preservedDirectory,
      lockDirectory(),
    );

    expect(
      await inspect(),
    ).toEqual(originalOwnership);

    await release(original);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);

  it("refuses release when persisted ownership changes and permits retry after restoration", async () => {
    const owner = await startWorker();

    await acquire(
      owner,
      "token-restoration-owner",
    );

    const ownership =
      await expectOwner(
        owner,
        "token-restoration-owner",
      );

    const originalContents =
      await fs.readFile(
        metadataFile(),
      );

    await fs.writeFile(
      metadataFile(),
      JSON.stringify({
        ...ownership.owner,
        token: "replacement-ownership-token",
      }),
    );

    await expectReleaseRefused(
      owner,
      LOCK_ERROR_CODES.OWNERSHIP_MISMATCH,
    );

    await fs.writeFile(
      metadataFile(),
      originalContents,
    );

    expect(
      await inspect(),
    ).toEqual(ownership);

    await release(owner);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);
});

// --------------------------------------------------
// Invalid release conditions
// --------------------------------------------------

describe("cross-process invalid release protection", () => {
  it("refuses release when ownership metadata is missing and permits retry after restoration", async () => {
    const owner = await startWorker();
    const contender = await startWorker();

    await acquire(
      owner,
      "missing-metadata-owner",
    );

    const ownership =
      await expectOwner(
        owner,
        "missing-metadata-owner",
      );

    const preservedMetadata =
      path.join(
        environment.root,
        "preserved-owner.json",
      );

    await fs.rename(
      metadataFile(),
      preservedMetadata,
    );

    expect(
      await inspect(),
    ).toMatchObject({
      locked: true,
      valid: false,
      owner: null,
    });

    await expectReleaseRefused(
      owner,
      LOCK_ERROR_CODES.INVALID_LOCK,
    );

    await expect(
      acquire(
        contender,
        "blocked-contender",
      ),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.ALREADY_LOCKED,
    });

    await fs.rename(
      preservedMetadata,
      metadataFile(),
    );

    expect(
      await inspect(),
    ).toEqual(ownership);

    await release(owner);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);

  it("preserves unexpected lock contents when release is refused", async () => {
    const owner = await startWorker();

    await acquire(
      owner,
      "unexpected-contents-owner",
    );

    const unexpectedFile =
      path.join(
        lockDirectory(),
        "recovery-record.json",
      );

    const contents =
      JSON.stringify({
        protected: true,
        recoveryRequired: true,
      });

    await fs.writeFile(
      unexpectedFile,
      contents,
    );

    await expectReleaseRefused(
      owner,
      LOCK_ERROR_CODES.INVALID_LOCK,
    );

    expect(
      await fs.readFile(
        unexpectedFile,
        "utf8",
      ),
    ).toBe(contents);

    // Move the unexpected file rather than
    // deleting potentially recoverable data.

    const preservedFile =
      path.join(
        environment.root,
        "preserved-recovery-record.json",
      );

    await fs.rename(
      unexpectedFile,
      preservedFile,
    );

    await release(owner);

    await expectUnlocked();

    expect(
      await fs.readFile(
        preservedFile,
        "utf8",
      ),
    ).toBe(contents);
  }, TEST_TIMEOUT_MS);
});

// --------------------------------------------------
// Managed operation lifecycle
// --------------------------------------------------

describe("cross-process managed operation release", () => {
  it("releases ownership after a successful managed operation", async () => {
    const first = await startWorker();
    const second = await startWorker();

    const result =
      await first.request(
        "managed",
        {
          operation:
            "successful-managed-operation",
        },
      );

    expect(result).toEqual({
      completed: true,
      pid: first.pid,
    });

    expect(
      first.getEvents(),
    ).toContainEqual({
      type: "managed-entered",
      pid: first.pid,
    });

    await expectUnlocked();

    await acquire(
      second,
      "subsequent-owner",
    );

    await expectOwner(
      second,
      "subsequent-owner",
    );

    await release(second);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);

  it("releases ownership after a managed callback fails", async () => {
    const first = await startWorker();
    const second = await startWorker();

    await expect(
      first.request(
        "managed",
        {
          operation:
            "failing-managed-operation",

          fail: true,
        },
      ),
    ).rejects.toThrow(
      "Simulated managed operation failure.",
    );

    expect(
      first.getEvents(),
    ).toContainEqual({
      type: "managed-entered",
      pid: first.pid,
    });

    await expectUnlocked();

    await acquire(
      second,
      "owner-after-managed-failure",
    );

    await expectOwner(
      second,
      "owner-after-managed-failure",
    );

    await release(second);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);

  it("does not retain a release handle after a standalone managed operation", async () => {
    const first = await startWorker();
    const second = await startWorker();

    await first.request(
      "managed",
      {
        operation:
          "standalone-managed-operation",
      },
    );

    await expectUnlocked();

    await acquire(
      second,
      "current-owner",
    );

    const ownership =
      await expectOwner(
        second,
        "current-owner",
      );

    await expectReleaseRefused(
      first,
      "no-owned-lock",
    );

    expect(
      await inspect(),
    ).toEqual(ownership);

    await release(second);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);
});