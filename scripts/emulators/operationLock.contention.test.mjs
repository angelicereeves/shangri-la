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
let environments;
let workers;

beforeEach(async () => {
  environments = [];
  workers = [];

  environment =
    await createPathTestEnvironment();

  environments.push(environment);
});

afterEach(async () => {
  // Never remove an environment while a
  // worker may still be accessing it.

  await cleanupLockProcesses(workers);

  for (const testEnvironment of environments) {
    await cleanupPathTestEnvironment(
      testEnvironment,
    );
  }

  workers = [];
  environments = [];
  environment = undefined;
}, TEST_TIMEOUT_MS);

// --------------------------------------------------
// Worker helpers
// --------------------------------------------------

async function startWorker(
  testEnvironment = environment,
) {
  const worker = await startLockProcess(
    testEnvironment,
  );

  workers.push(worker);

  return worker;
}

async function startWorkers(count) {
  const result = [];

  // Start sequentially so every successful
  // worker is registered for cleanup.

  for (let index = 0; index < count; index++) {
    result.push(
      await startWorker(),
    );
  }

  return result;
}

function acquire(
  worker,
  operation = "contention-test",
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

function inspect(
  testEnvironment = environment,
) {
  return inspectOperationLock(
    testEnvironment.stagingDirectory,
  );
}

async function expectUnlocked(
  testEnvironment = environment,
) {
  const inspection = await inspect(
    testEnvironment,
  );

  expect(inspection).toMatchObject({
    locked: false,
    valid: false,
    owner: null,
    errors: [],
  });
}

async function expectOwner(
  worker,
  operation,
  testEnvironment = environment,
) {
  const inspection = await inspect(
    testEnvironment,
  );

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

async function expectContentionFailure(
  worker,
  operation = "competing-operation",
) {
  await expect(
    acquire(worker, operation),
  ).rejects.toMatchObject({
    code: LOCK_ERROR_CODES.ALREADY_LOCKED,
  });
}

// --------------------------------------------------
// Concurrent acquisition helper
// --------------------------------------------------

async function runContentionRound(
  count,
) {
  const contenders =
    await startWorkers(count);

  expect(
    new Set(
      contenders.map(
        (worker) => worker.pid,
      ),
    ).size,
  ).toBe(count);

  const operations = contenders.map(
    (_, index) =>
      `contender-${index + 1}`,
  );

  const results =
    await Promise.allSettled(
      contenders.map(
        (worker, index) =>
          acquire(
            worker,
            operations[index],
          ),
      ),
    );

  const successfulIndexes = [];
  const rejectedIndexes = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      successfulIndexes.push(index);
    } else {
      rejectedIndexes.push(index);
    }
  });

  expect(successfulIndexes).toHaveLength(1);

  expect(rejectedIndexes).toHaveLength(
    count - 1,
  );

  for (const index of rejectedIndexes) {
    expect(
      results[index].reason,
    ).toMatchObject({
      code:
        LOCK_ERROR_CODES.ALREADY_LOCKED,
    });
  }

  const winnerIndex =
    successfulIndexes[0];

  const winner =
    contenders[winnerIndex];

  const operation =
    operations[winnerIndex];

  expect(
    results[winnerIndex].value,
  ).toMatchObject({
    pid: winner.pid,
    operation,
  });

  const ownership = await expectOwner(
    winner,
    operation,
  );

  // Every independent process must observe
  // the same persisted ownership metadata.

  for (const worker of contenders) {
    const observed =
      await worker.request("inspect");

    expect(observed).toEqual(ownership);
  }

  await release(winner);

  await expectUnlocked();

  return {
    contenders,
    winner,
    winnerIndex,
    rejectedIndexes,
  };
}

// --------------------------------------------------
// Concurrent acquisition
// --------------------------------------------------

describe("cross-process concurrent acquisition", () => {
  it("allows exactly one of two competing processes to acquire the lock", async () => {
    await runContentionRound(2);
  }, TEST_TIMEOUT_MS);

  it("allows exactly one of five competing processes to acquire the lock", async () => {
    await runContentionRound(5);
  }, TEST_TIMEOUT_MS);

  it("allows exactly one of ten competing processes to acquire the lock", async () => {
    await runContentionRound(10);
  }, TEST_TIMEOUT_MS);
});

// --------------------------------------------------
// Existing ownership protection
// --------------------------------------------------

describe("cross-process ownership protection", () => {
  it("rejects a competing process while another process owns the lock", async () => {
    const owner = await startWorker();
    const contender = await startWorker();

    await acquire(
      owner,
      "original-owner",
    );

    const before = await expectOwner(
      owner,
      "original-owner",
    );

    await expectContentionFailure(
      contender,
    );

    expect(
      await inspect(),
    ).toEqual(before);

    await release(owner);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);

  it("preserves ownership during repeated acquisition attempts", async () => {
    const owner = await startWorker();

    const contenders =
      await startWorkers(3);

    await acquire(
      owner,
      "persistent-owner",
    );

    const before = await expectOwner(
      owner,
      "persistent-owner",
    );

    const filesystemBefore =
      await captureFilesystemSnapshot(
        environment.root,
      );

    for (let round = 0; round < 5; round++) {
      await Promise.all(
        contenders.map(
          (worker, index) =>
            expectContentionFailure(
              worker,
              `round-${round}-worker-${index}`,
            ),
        ),
      );

      expect(
        await inspect(),
      ).toEqual(before);
    }

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(filesystemBefore);

    await release(owner);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);

  it("prevents a competing managed operation from entering its callback", async () => {
    const owner = await startWorker();
    const contender = await startWorker();

    await acquire(
      owner,
      "managed-operation-blocker",
    );

    const before = await expectOwner(
      owner,
      "managed-operation-blocker",
    );

    await expect(
      contender.request(
        "managed",
        {
          operation:
            "blocked-managed-operation",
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
    ).toEqual(before);

    await release(owner);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);
});

// --------------------------------------------------
// Independent lock environments
// --------------------------------------------------

describe("cross-process environment isolation", () => {
  it("allows independent processes to own locks in separate staging directories", async () => {
    const secondEnvironment =
      await createPathTestEnvironment();

    environments.push(
      secondEnvironment,
    );

    const first = await startWorker(
      environment,
    );

    const second = await startWorker(
      secondEnvironment,
    );

    await Promise.all([
      acquire(
        first,
        "first-environment",
      ),

      acquire(
        second,
        "second-environment",
      ),
    ]);

    const firstOwnership =
      await expectOwner(
        first,
        "first-environment",
        environment,
      );

    const secondOwnership =
      await expectOwner(
        second,
        "second-environment",
        secondEnvironment,
      );

    expect(
      firstOwnership.owner.token,
    ).not.toBe(
      secondOwnership.owner.token,
    );

    await release(first);

    await expectUnlocked(
      environment,
    );

    expect(
      await inspect(secondEnvironment),
    ).toEqual(secondOwnership);

    await release(second);

    await expectUnlocked(
      secondEnvironment,
    );
  }, TEST_TIMEOUT_MS);
});

// --------------------------------------------------
// Lock handoff
// --------------------------------------------------

describe("cross-process lock handoff", () => {
  it("allows a previously rejected process to acquire after release", async () => {
    const first = await startWorker();
    const second = await startWorker();

    await acquire(
      first,
      "first-owner",
    );

    const firstOwnership =
      await expectOwner(
        first,
        "first-owner",
      );

    await expectContentionFailure(
      second,
    );

    await release(first);

    await expectUnlocked();

    await acquire(
      second,
      "second-owner",
    );

    const secondOwnership =
      await expectOwner(
        second,
        "second-owner",
      );

    expect(
      secondOwnership.owner.token,
    ).not.toBe(
      firstOwnership.owner.token,
    );

    await release(second);

    await expectUnlocked();
  }, TEST_TIMEOUT_MS);

  it("supports repeated handoffs without retaining stale ownership", async () => {
    const contenders =
      await startWorkers(3);

    const tokens = new Set();

    for (let round = 0; round < 9; round++) {
      const ownerIndex =
        round % contenders.length;

      const owner =
        contenders[ownerIndex];

      const operation =
        `handoff-round-${round}`;

      await acquire(
        owner,
        operation,
      );

      const ownership =
        await expectOwner(
          owner,
          operation,
        );

      expect(
        tokens.has(
          ownership.owner.token,
        ),
      ).toBe(false);

      tokens.add(
        ownership.owner.token,
      );

      for (
        let index = 0;
        index < contenders.length;
        index++
      ) {
        if (index === ownerIndex) {
          continue;
        }

        await expectContentionFailure(
          contenders[index],
        );
      }

      await release(owner);

      await expectUnlocked();
    }

    expect(tokens.size).toBe(9);
  }, TEST_TIMEOUT_MS);
});

// --------------------------------------------------
// Protected filesystem data
// --------------------------------------------------

describe("cross-process contention data preservation", () => {
  it("preserves incoming exports, primary data, backups, and unrelated files", async () => {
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

    const contenders =
      await startWorkers(4);

    await acquire(
      owner,
      "protected-data-owner",
    );

    const ownership =
      await expectOwner(
        owner,
        "protected-data-owner",
      );

    const lockedEnvironment =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await Promise.all(
      contenders.map(
        (worker, index) =>
          expectContentionFailure(
            worker,
            `protected-contender-${index}`,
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
    ).toEqual(lockedEnvironment);

    await release(owner);

    await expectUnlocked();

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