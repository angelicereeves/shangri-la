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
  LOCK_ERROR_CODES,
  LOCK_METADATA_NAME,
  getOperationLockDirectory,
  inspectOperationLock,
  acquireOperationLock,
  withOperationLock,
} from "./operationLock.mjs";

let temporaryDirectory;
let stagingDirectory;

// --------------------------------------------------
// Test environment
// --------------------------------------------------

beforeEach(async () => {
  temporaryDirectory = await fs.mkdtemp(
    path.join(
      os.tmpdir(),
      "shangri-la-operation-lock-",
    ),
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

function acquire(operation = "test-operation") {
  return acquireOperationLock({
    stagingDirectory,
    operation,
  });
}

function inspect() {
  return inspectOperationLock(
    stagingDirectory,
  );
}

function getMetadataPath() {
  return path.join(
    getOperationLockDirectory(
      stagingDirectory,
    ),
    LOCK_METADATA_NAME,
  );
}

// --------------------------------------------------
// Lock acquisition
// --------------------------------------------------

describe("operation lock acquisition", () => {
  it("reports an unlocked environment", async () => {
    const inspection = await inspect();

    expect(inspection.locked).toBe(false);
    expect(inspection.owner).toBeNull();
  });

  it("acquires a valid operation lock", async () => {
    const lock = await acquire();

    const inspection = await inspect();

    expect(inspection.locked).toBe(true);
    expect(inspection.valid).toBe(true);

    expect(
      inspection.owner.operation,
    ).toBe("test-operation");

    expect(
      inspection.owner.pid,
    ).toBe(process.pid);

    await lock.release();
  });

  it("rejects an empty operation name", async () => {
    await expect(
      acquire(""),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.INVALID_OPERATION,
    });
  });

  it("rejects whitespace-only operation names", async () => {
    await expect(
      acquire("   "),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.INVALID_OPERATION,
    });
  });

  it("normalizes operation names", async () => {
    const lock = await acquire(
      "  backup  ",
    );

    expect(lock.operation).toBe("backup");

    await lock.release();
  });

  it("rejects a competing operation", async () => {
    const first = await acquire("first");

    await expect(
      acquire("second"),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.ALREADY_LOCKED,
    });

    const inspection = await inspect();

    expect(
      inspection.owner.operation,
    ).toBe("first");

    await first.release();
  });

  it("permits only one simultaneous acquisition", async () => {
    const results = await Promise.allSettled([
      acquire("first"),
      acquire("second"),
      acquire("third"),
    ]);

    const successful = results.filter(
      (result) =>
        result.status === "fulfilled",
    );

    const rejected = results.filter(
      (result) =>
        result.status === "rejected",
    );

    expect(successful).toHaveLength(1);
    expect(rejected).toHaveLength(2);

    for (const result of rejected) {
      expect(result.reason.code).toBe(
        LOCK_ERROR_CODES.ALREADY_LOCKED,
      );
    }

    await successful[0].value.release();
  });
});

// --------------------------------------------------
// Lock release
// --------------------------------------------------

describe("operation lock release", () => {
  it("removes an owned lock", async () => {
    const lock = await acquire();

    await lock.release();

    expect(
      (await inspect()).locked,
    ).toBe(false);
  });

  it("allows another operation after release", async () => {
    const first = await acquire("first");

    await first.release();

    const second = await acquire("second");

    expect(second.operation).toBe("second");

    await second.release();
  });

  it("allows repeated release calls", async () => {
    const lock = await acquire();

    await lock.release();

    await expect(
      lock.release(),
    ).resolves.toBeUndefined();
  });

  it("allows simultaneous release calls", async () => {
    const lock = await acquire();

    await Promise.all([
      lock.release(),
      lock.release(),
      lock.release(),
    ]);

    expect(
      (await inspect()).locked,
    ).toBe(false);
  });

  it("does not release a lock owned by another operation", async () => {
    const lock = await acquire();

    const inspection = await inspect();

    await fs.writeFile(
      getMetadataPath(),
      JSON.stringify({
        ...inspection.owner,
        token: "different-owner",
      }),
    );

    await expect(
      lock.release(),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.OWNERSHIP_MISMATCH,
    });

    expect(
      (await inspect()).locked,
    ).toBe(true);
  });

  it("preserves unexpected files inside the lock", async () => {
    const lock = await acquire();

    const unexpectedFile = path.join(
      lock.directory,
      "recovery.txt",
    );

    await fs.writeFile(
      unexpectedFile,
      "Preserve this file.",
    );

    await expect(
      lock.release(),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.INVALID_LOCK,
    });

    expect(
      await fs.readFile(
        unexpectedFile,
        "utf8",
      ),
    ).toBe("Preserve this file.");
  });
});

// --------------------------------------------------
// Interrupted or invalid locks
// --------------------------------------------------

describe("invalid operation lock protection", () => {
  it("recognizes an incomplete lock directory", async () => {
    const directory =
      getOperationLockDirectory(
        stagingDirectory,
      );

    await fs.mkdir(directory, {
      recursive: true,
    });

    const inspection = await inspect();

    expect(inspection.locked).toBe(true);
    expect(inspection.valid).toBe(false);
    expect(inspection.errors).not.toHaveLength(0);
  });

  it("does not overwrite an incomplete lock", async () => {
    const directory =
      getOperationLockDirectory(
        stagingDirectory,
      );

    await fs.mkdir(directory, {
      recursive: true,
    });

    await expect(
      acquire(),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.ALREADY_LOCKED,
    });

    expect(
      (await fs.stat(directory)).isDirectory(),
    ).toBe(true);
  });

  it("preserves corrupted lock metadata", async () => {
    const lock = await acquire();

    await fs.writeFile(
      getMetadataPath(),
      "invalid-json",
    );

    const inspection = await inspect();

    expect(inspection.locked).toBe(true);
    expect(inspection.valid).toBe(false);

    await expect(
      lock.release(),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.INVALID_LOCK,
    });

    expect(
      await fs.readFile(
        getMetadataPath(),
        "utf8",
      ),
    ).toBe("invalid-json");
  });

  it("rejects a file occupying the lock path", async () => {
    await fs.mkdir(stagingDirectory, {
      recursive: true,
    });

    const directory =
      getOperationLockDirectory(
        stagingDirectory,
      );

    await fs.writeFile(
      directory,
      "unexpected-file",
    );

    const inspection = await inspect();

    expect(inspection.locked).toBe(true);
    expect(inspection.valid).toBe(false);

    await expect(
      acquire(),
    ).rejects.toMatchObject({
      code:
        LOCK_ERROR_CODES.ALREADY_LOCKED,
    });
  });
});

// --------------------------------------------------
// Managed operation lifecycle
// --------------------------------------------------

describe("withOperationLock", () => {
  it("holds the lock while the callback executes", async () => {
    const result = await withOperationLock(
      {
        stagingDirectory,
        operation: "managed-operation",
      },
      async () => {
        const inspection = await inspect();

        expect(inspection.locked).toBe(true);
        expect(inspection.valid).toBe(true);

        return "completed";
      },
    );

    expect(result).toBe("completed");

    expect(
      (await inspect()).locked,
    ).toBe(false);
  });

  it("releases the lock when the callback throws", async () => {
    await expect(
      withOperationLock(
        {
          stagingDirectory,
          operation: "failing-operation",
        },
        async () => {
          throw new Error(
            "Simulated operation failure.",
          );
        },
      ),
    ).rejects.toThrow(
      "Simulated operation failure.",
    );

    expect(
      (await inspect()).locked,
    ).toBe(false);
  });

  it("rejects an invalid callback without acquiring a lock", async () => {
    await expect(
      withOperationLock(
        {
          stagingDirectory,
          operation: "invalid-callback",
        },
        null,
      ),
    ).rejects.toThrow(
      "A persistence operation callback is required.",
    );

    expect(
      (await inspect()).locked,
    ).toBe(false);
  });

  it("preserves both operation and release failures", async () => {
    let caughtError;

    try {
      await withOperationLock(
        {
          stagingDirectory,
          operation: "multiple-failures",
        },
        async () => {
          await fs.writeFile(
            getMetadataPath(),
            "invalid-json",
          );

          throw new Error(
            "Simulated operation failure.",
          );
        },
      );
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(
      AggregateError,
    );

    expect(
      caughtError.errors,
    ).toHaveLength(2);

    expect(
      caughtError.errors[0].message,
    ).toBe(
      "Simulated operation failure.",
    );

    expect(
      caughtError.errors[1].code,
    ).toBe(
      LOCK_ERROR_CODES.INVALID_LOCK,
    );

    expect(
      (await inspect()).locked,
    ).toBe(true);
  });
});