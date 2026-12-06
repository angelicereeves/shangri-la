import fs from "node:fs/promises";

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
} from "./pathFixtures.mjs";

import {
  startLockProcess,
  cleanupLockProcesses,
} from "./lockProcessHarness.mjs";

import {
  inspectOperationLock,
  LOCK_ERROR_CODES,
} from "../operationLock.mjs";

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
  // Workers must terminate before their
  // filesystem environment is removed.

  await cleanupLockProcesses(workers);

  await cleanupPathTestEnvironment(
    environment,
  );

  workers = [];
  environment = undefined;
}, 30_000);

// --------------------------------------------------
// Test helpers
// --------------------------------------------------

async function startWorker() {
  const worker =
    await startLockProcess(
      environment,
    );

  workers.push(worker);

  return worker;
}

function inspect() {
  return inspectOperationLock(
    environment.stagingDirectory,
  );
}

// --------------------------------------------------
// Worker startup
// --------------------------------------------------

describe("lock process worker startup", () => {
  it("starts an independent Node.js process", async () => {
    const worker = await startWorker();

    expect(
      Number.isSafeInteger(worker.pid),
    ).toBe(true);

    expect(worker.pid).toBeGreaterThan(0);

    expect(worker.pid).not.toBe(
      process.pid,
    );

    expect(worker.isClosed()).toBe(false);
  }, 30_000);

  it("starts workers with distinct process identities", async () => {
    const first = await startWorker();
    const second = await startWorker();

    expect(first.pid).not.toBe(
      second.pid,
    );
  }, 30_000);

  it("rejects an undefined test environment", async () => {
    await expect(
      startLockProcess(undefined),
    ).rejects.toThrow(
      "A test environment is required.",
    );
  });

  it("rejects an invalid worker timeout", async () => {
    await expect(
      startLockProcess(
        environment,
        {
          timeoutMs: 0,
        },
      ),
    ).rejects.toThrow(
      "A positive worker timeout is required.",
    );
  });

  it("refuses an unrecognized worker environment", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    await expect(
      startLockProcess({
        root:
          environment.externalDirectory,
      }),
    ).rejects.toThrow(
      "Unable to start lock worker.",
    );

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);
  }, 30_000);
});

// --------------------------------------------------
// IPC communication
// --------------------------------------------------

describe("lock process communication", () => {
  it("returns the worker's actual process identity", async () => {
    const worker = await startWorker();

    const result =
      await worker.request("ping");

    expect(result).toEqual({
      pid: worker.pid,
      platform: process.platform,
    });
  }, 30_000);

  it("supports repeated sequential requests", async () => {
    const worker = await startWorker();

    for (let index = 0; index < 5; index++) {
      expect(
        await worker.request("ping"),
      ).toMatchObject({
        pid: worker.pid,
      });
    }
  }, 30_000);

  it("propagates unknown command errors", async () => {
    const worker = await startWorker();

    await expect(
      worker.request(
        "unsupported-command",
      ),
    ).rejects.toMatchObject({
      code: "unknown-command",
    });
  }, 30_000);

  it("propagates production lock error codes", async () => {
    const worker = await startWorker();

    await expect(
      worker.request(
        "acquire",
        {
          operation: "",
        },
      ),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.INVALID_OPERATION,
    });

    expect(
      (await inspect()).locked,
    ).toBe(false);
  }, 30_000);

  it("reports managed operation entry events", async () => {
    const worker = await startWorker();

    const result =
      await worker.request(
        "managed",
        {
          operation:
            "managed-harness-test",
        },
      );

    expect(result).toEqual({
      completed: true,
      pid: worker.pid,
    });

    expect(
      worker.getEvents(),
    ).toContainEqual({
      type: "managed-entered",
      pid: worker.pid,
    });

    expect(
      (await inspect()).locked,
    ).toBe(false);
  }, 30_000);
});

// --------------------------------------------------
// Process termination
// --------------------------------------------------

describe("lock process termination", () => {
  it("supports normal worker termination", async () => {
    const worker = await startWorker();

    const result =
      await worker.exitNormally();

    expect(result).toEqual({
      code: 0,
      signal: null,
    });

    expect(worker.isClosed()).toBe(true);
  }, 30_000);

  it("supports forced worker termination", async () => {
    const worker = await startWorker();

    const result =
      await worker.terminate();

    expect(worker.isClosed()).toBe(true);

    expect(
      result.code !== null ||
        result.signal !== null,
    ).toBe(true);
  }, 30_000);

  it("supports repeated termination requests", async () => {
    const worker = await startWorker();

    const first =
      await worker.terminate();

    const second =
      await worker.terminate();

    expect(second).toEqual(first);
  }, 30_000);

  it("supports concurrent termination requests", async () => {
    const worker = await startWorker();

    const results = await Promise.all([
      worker.terminate(),
      worker.terminate(),
      worker.terminate(),
    ]);

    expect(results[1]).toEqual(
      results[0],
    );

    expect(results[2]).toEqual(
      results[0],
    );

    expect(worker.isClosed()).toBe(true);
  }, 30_000);

  it("rejects requests after worker termination", async () => {
    const worker = await startWorker();

    await worker.terminate();

    await expect(
      worker.request("ping"),
    ).rejects.toThrow(
      "The lock worker is not connected.",
    );
  }, 30_000);

  it("cleans up multiple independent workers", async () => {
    const first = await startWorker();
    const second = await startWorker();
    const third = await startWorker();

    await cleanupLockProcesses([
      first,
      second,
      third,
    ]);

    expect(first.isClosed()).toBe(true);
    expect(second.isClosed()).toBe(true);
    expect(third.isClosed()).toBe(true);
  }, 30_000);
});

// --------------------------------------------------
// Production interface compatibility
// --------------------------------------------------

describe("lock process production compatibility", () => {
  it("acquires and releases a real operation lock", async () => {
    const worker = await startWorker();

    const acquired =
      await worker.request(
        "acquire",
        {
          operation:
            "harness-compatibility",
        },
      );

    expect(acquired).toMatchObject({
      operation:
        "harness-compatibility",

      pid: worker.pid,
    });

    const active = await inspect();

    expect(active).toMatchObject({
      locked: true,
      valid: true,

      owner: {
        pid: worker.pid,

        operation:
          "harness-compatibility",
      },
    });

    expect(
      await worker.request("release"),
    ).toEqual({
      released: true,
    });

    expect(
      (await inspect()).locked,
    ).toBe(false);
  }, 30_000);

  it("does not create persistence directories when only communicating", async () => {
    const before =
      await captureFilesystemSnapshot(
        environment.root,
      );

    const worker = await startWorker();

    await worker.request("ping");
    await worker.request("inspect");
    await worker.exitNormally();

    await expect(
      fs.lstat(
        environment.stagingDirectory,
      ),
    ).rejects.toMatchObject({
      code: "ENOENT",
    });

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);
  }, 30_000);
});