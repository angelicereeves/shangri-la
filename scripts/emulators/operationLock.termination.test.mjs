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

beforeEach(async () => {
  workers = [];

  environment =
    await createPathTestEnvironment();
});

afterEach(async () => {
  await cleanupLockProcesses(workers);

  await cleanupPathTestEnvironment(
    environment,
  );

  workers = [];
  environment = undefined;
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

async function startWorkers(count) {
  const result = [];

  for (let index = 0; index < count; index++) {
    result.push(
      await startWorker(),
    );
  }

  return result;
}

function acquire(
  worker,
  operation = "termination-test",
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

async function expectUnlocked() {
  expect(
    await inspect(),
  ).toMatchObject({
    locked: false,
    valid: false,
    owner: null,
    errors: [],
  });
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

  expect(
    typeof inspection.owner.token,
  ).toBe("string");

  expect(
    inspection.owner.token.length,
  ).toBeGreaterThan(0);

  return inspection;
}

async function expectAcquisitionRefused(
  worker,
  operation = "competing-operation",
) {
  await expect(
    acquire(worker, operation),
  ).rejects.toMatchObject({
    code:
      LOCK_ERROR_CODES.ALREADY_LOCKED,
  });
}

async function terminateOwner(
  worker,
  operation = "interrupted-operation",
) {
  await acquire(worker, operation);

  const ownership =
    await expectOwner(
      worker,
      operation,
    );

  const before =
    await captureFilesystemSnapshot(
      environment.root,
    );

  await worker.terminate();

  expect(
    worker.isClosed(),
  ).toBe(true);

  expect(
    await inspect(),
  ).toEqual(ownership);

  expect(
    await captureFilesystemSnapshot(
      environment.root,
    ),
  ).toEqual(before);

  return ownership;
}

// --------------------------------------------------
// Termination without active ownership
// --------------------------------------------------

describe("process termination without active ownership", () => {
  it("does not create a lock when a worker terminates before acquisition", async () => {
    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const worker = await startWorker();

    await worker.terminate();

    expect(
      worker.isClosed(),
    ).toBe(true);

    await expectUnlocked();

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);
  }, TEST_TIMEOUT_MS);

  it("allows subsequent acquisition after a non-owning worker terminates", async () => {
    const first = await startWorker();

    await first.terminate();

    await expectUnlocked();

    const second = await startWorker();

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
});

// --------------------------------------------------
// Interrupted ownership
// --------------------------------------------------

describe("interrupted operation lock ownership", () => {
  it("preserves a valid active lock after forced owner termination", async () => {
    const owner = await startWorker();

    await terminateOwner(
      owner,
      "forced-termination-owner",
    );
  }, TEST_TIMEOUT_MS);

  it("preserves a lock when its owner exits normally without releasing it", async () => {
    const owner = await startWorker();

    await acquire(
      owner,
      "unreleased-normal-exit",
    );

    const ownership =
      await expectOwner(
        owner,
        "unreleased-normal-exit",
      );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const result =
      await owner.exitNormally();

    expect(result).toEqual({
      code: 0,
      signal: null,
    });

    expect(
      owner.isClosed(),
    ).toBe(true);

    expect(
      await inspect(),
    ).toEqual(ownership);

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);
  }, TEST_TIMEOUT_MS);

  it("retains the original ownership token and process metadata after termination", async () => {
    const owner = await startWorker();

    const original =
      await terminateOwner(
        owner,
        "metadata-preservation",
      );

    const observer =
      await startWorker();

    const observed =
      await observer.request(
        "inspect",
      );

    expect(observed).toEqual(original);

    expect(
      observed.owner.pid,
    ).toBe(owner.pid);

    expect(
      observed.owner.pid,
    ).not.toBe(observer.pid);

    expect(
      observed.owner.token,
    ).toBe(original.owner.token);

    expect(
      observed.owner.acquiredAt,
    ).toBe(original.owner.acquiredAt);
  }, TEST_TIMEOUT_MS);
});

// --------------------------------------------------
// Acquisition after interruption
// --------------------------------------------------

describe("acquisition after interrupted ownership", () => {
  it("refuses acquisition after the original owner has terminated", async () => {
    const owner = await startWorker();

    const ownership =
      await terminateOwner(owner);

    const contender =
      await startWorker();

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expectAcquisitionRefused(
      contender,
    );

    expect(
      await inspect(),
    ).toEqual(ownership);

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);
  }, TEST_TIMEOUT_MS);

  it("refuses acquisition by multiple independent processes after owner termination", async () => {
    const owner = await startWorker();

    const ownership =
      await terminateOwner(owner);

    const contenders =
      await startWorkers(5);

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await Promise.all(
      contenders.map(
        (worker, index) =>
          expectAcquisitionRefused(
            worker,
            `interrupted-contender-${index}`,
          ),
      ),
    );

    expect(
      await inspect(),
    ).toEqual(ownership);

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);
  }, TEST_TIMEOUT_MS);

  it("does not execute a managed operation while an interrupted lock remains", async () => {
    const owner = await startWorker();

    const ownership =
      await terminateOwner(owner);

    const contender =
      await startWorker();

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      contender.request(
        "managed",
        {
          operation:
            "blocked-after-interruption",
        },
      ),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.ALREADY_LOCKED,
    });

    expect(
      contender.getEvents(),
    ).not.toContainEqual({
      type: "managed-entered",
      pid: contender.pid,
    });

    expect(
      await inspect(),
    ).toEqual(ownership);

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);
  }, TEST_TIMEOUT_MS);

  it("preserves interrupted ownership during repeated inspection and acquisition attempts", async () => {
    const owner = await startWorker();

    const ownership =
      await terminateOwner(owner);

    const observer =
      await startWorker();

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    for (let round = 0; round < 5; round++) {
      expect(
        await observer.request(
          "inspect",
        ),
      ).toEqual(ownership);

      await expectAcquisitionRefused(
        observer,
        `interrupted-round-${round}`,
      );

      expect(
        await inspect(),
      ).toEqual(ownership);
    }

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);
  }, TEST_TIMEOUT_MS);
});

// --------------------------------------------------
// Protected data preservation
// --------------------------------------------------

describe("interrupted operation data preservation", () => {
  it("preserves incoming exports, primary data, backups, and unrelated files after owner termination", async () => {
    await createExportFixture(
      environment.sourceDirectory,
      {
        userId: "incoming-user",
      },
    );

    await createExportFixture(
      environment.dataDirectory,
      {
        userId: "primary-user",
      },
    );

    await createProtectedDirectory(
      environment.backupDirectory,
    );

    await createProtectedDirectory(
      environment.externalDirectory,
    );

    const protectedDirectories = [
      environment.sourceDirectory,
      environment.dataDirectory,
      environment.backupDirectory,
      environment.externalDirectory,
    ];

    const before = await Promise.all(
      protectedDirectories.map(
        (directory) =>
          captureFilesystemSnapshot(
            directory,
          ),
      ),
    );

    const owner = await startWorker();

    const ownership =
      await terminateOwner(
        owner,
        "protected-interrupted-owner",
      );

    const contenders =
      await startWorkers(3);

    await Promise.all(
      contenders.map(
        (worker, index) =>
          expectAcquisitionRefused(
            worker,
            `protected-contender-${index}`,
          ),
      ),
    );

    expect(
      await inspect(),
    ).toEqual(ownership);

    const after = await Promise.all(
      protectedDirectories.map(
        (directory) =>
          captureFilesystemSnapshot(
            directory,
          ),
      ),
    );

    expect(after).toEqual(before);
  }, TEST_TIMEOUT_MS);
});

// --------------------------------------------------
// Successful release before termination
// --------------------------------------------------

describe("termination after successful release", () => {
  it("does not recreate a released lock when its former owner is forcibly terminated", async () => {
    const owner = await startWorker();

    await acquire(
      owner,
      "released-before-termination",
    );

    await release(owner);

    await expectUnlocked();

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await owner.terminate();

    await expectUnlocked();

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);
  }, TEST_TIMEOUT_MS);

  it("allows another process to acquire after the former owner releases and terminates", async () => {
    const first = await startWorker();

    await acquire(
      first,
      "original-owner",
    );

    const original =
      await expectOwner(
        first,
        "original-owner",
      );

    await release(first);

    await first.terminate();

    await expectUnlocked();

    const second = await startWorker();

    await acquire(
      second,
      "replacement-owner",
    );

    const replacement =
      await expectOwner(
        second,
        "replacement-owner",
      );

    expect(
      replacement.owner.token,
    ).not.toBe(original.owner.token);

    await release(second);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);

  it("does not disturb a subsequent owner's lock when the former owner terminates", async () => {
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

    await first.terminate();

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