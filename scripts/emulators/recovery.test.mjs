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
  inspectEmulatorRecovery,
  RECOVERY_STATES,
  RECOVERY_FINDINGS,
} from "./recovery.mjs";

import {
  inspectRecoveryWorkspace,
  RECOVERY_WORKSPACE_STATES,
} from "./recoveryInspection.mjs";

import {
  acquireOperationLock,
  getOperationLockDirectory,
} from "./operationLock.mjs";

import {
  createEmulatorBackup,
} from "./backups.mjs";

import {
  EXPORT_STATES,
} from "./persistence.mjs";

import {
  createPathTestEnvironment,
  createExportFixture,
  createDirectoryRedirect,
  createProtectedDirectory,
  captureFilesystemSnapshot,
  cleanupPathTestEnvironment,
} from "./testing/pathFixtures.mjs";

let environment;

beforeEach(async () => {
  environment = await createPathTestEnvironment();
});

afterEach(async () => {
  await cleanupPathTestEnvironment(environment);
  environment = undefined;
});

function workspacePath(name = "promotion-test") {
  return path.join(
    environment.stagingDirectory,
    name,
  );
}

async function createWorkspace(
  name = "promotion-test",
) {
  const directory = workspacePath(name);

  await fs.mkdir(directory, {
    recursive: true,
  });

  return directory;
}

async function createRecoverySnapshot(
  role,
  name = "promotion-test",
  options = {},
) {
  const workspace = await createWorkspace(name);

  return createExportFixture(
    path.join(workspace, role),
    options,
  );
}

async function inspect() {
  const before = await captureFilesystemSnapshot(
    environment.root,
  );

  const result = await inspectEmulatorRecovery({
    dataDirectory: environment.dataDirectory,
    backupDirectory: environment.backupDirectory,
    stagingDirectory: environment.stagingDirectory,
  });

  const after = await captureFilesystemSnapshot(
    environment.root,
  );

  expect(after).toEqual(before);

  return result;
}

function expectFinding(result, code) {
  expect(
    result.findings.map((finding) => finding.code),
  ).toContain(code);
}

function expectReview(result) {
  expect(result).toMatchObject({
    state: RECOVERY_STATES.REVIEW_REQUIRED,
    requiresReview: true,
    atomic: false,
  });
}

describe("normal persistence states", () => {
  it("reports a clean first startup", async () => {
    const result = await inspect();

    expect(result).toMatchObject({
      state: RECOVERY_STATES.CLEAR,
      requiresReview: false,
      atomic: false,

      primary: {
        state: EXPORT_STATES.MISSING,
      },

      lock: {
        locked: false,
      },

      workspaces: [],
      backups: [],
      incompleteBackups: [],
      candidates: [],
      findings: [],
      errors: [],
    });
  });

  it.each([
    [true, EXPORT_STATES.POPULATED],
    [false, EXPORT_STATES.EMPTY],
  ])(
    "accepts a valid primary with populated=%s",
    async (populated, state) => {
      await createExportFixture(
        environment.dataDirectory,
        {
          auth: populated,
          firestore: populated,
        },
      );

      const result = await inspect();

      expect(result.state).toBe(
        RECOVERY_STATES.CLEAR,
      );

      expect(result.primary.state).toBe(state);
      expect(result.requiresReview).toBe(false);
    },
  );

  it("reports a valid published backup without requiring recovery", async () => {
    await createExportFixture(
      environment.dataDirectory,
    );

    const backup = await createEmulatorBackup({
      sourceDirectory: environment.dataDirectory,
      backupDirectory: environment.backupDirectory,
    });

    const result = await inspect();

    expect(result.state).toBe(
      RECOVERY_STATES.CLEAR,
    );

    expect(result.backups).toHaveLength(1);

    expect(result.backups[0]).toMatchObject({
      directory: backup.directory,
      valid: true,
      populated: true,
    });
  });
});

describe("operation lock recovery evidence", () => {
  it("reports an existing lock without removing it", async () => {
    const lock = await acquireOperationLock({
      stagingDirectory: environment.stagingDirectory,
      operation: "recovery-test",
    });

    try {
      const result = await inspect();

      expectReview(result);

      expectFinding(
        result,
        RECOVERY_FINDINGS.LOCK_PRESENT,
      );

      expect(result.lock).toMatchObject({
        locked: true,
        valid: true,

        owner: {
          operation: "recovery-test",
          pid: process.pid,
        },
      });
    } finally {
      await lock.release();
    }
  });

  it("preserves an incomplete lock", async () => {
    await fs.mkdir(
      getOperationLockDirectory(
        environment.stagingDirectory,
      ),
      { recursive: true },
    );

    const result = await inspect();

    expectReview(result);

    expectFinding(
      result,
      RECOVERY_FINDINGS.INVALID_LOCK,
    );

    expect(result.lock).toMatchObject({
      locked: true,
      valid: false,
    });
  });
});

describe("interrupted promotion scenarios", () => {
  it("reports a prepared snapshot alongside an existing primary", async () => {
    await createExportFixture(
      environment.dataDirectory,
    );

    await createRecoverySnapshot("prepared");

    const result = await inspect();

    expectReview(result);

    expectFinding(
      result,
      RECOVERY_FINDINGS.PREPARED_PRESENT,
    );

    expect(result.candidates).toHaveLength(1);

    expect(result.candidates[0]).toMatchObject({
      role: "prepared",
      structurallyValid: true,
      verified: false,
    });
  });

  it("identifies a rollback candidate when the primary is missing", async () => {
    await createRecoverySnapshot("rollback");

    const result = await inspect();

    expectReview(result);

    expectFinding(
      result,
      RECOVERY_FINDINGS.MISSING_PRIMARY,
    );

    expectFinding(
      result,
      RECOVERY_FINDINGS.ROLLBACK_PRESENT,
    );

    expect(result.candidates[0]).toMatchObject({
      role: "rollback",
      verified: false,
    });
  });

  it("preserves a rollback alongside a valid primary", async () => {
    await createExportFixture(
      environment.dataDirectory,
      { userId: "replacement-user" },
    );

    await createRecoverySnapshot(
      "rollback",
      "promotion-test",
      { userId: "original-user" },
    );

    const result = await inspect();

    expectReview(result);

    expect(result.primary.valid).toBe(true);

    expectFinding(
      result,
      RECOVERY_FINDINGS.ROLLBACK_PRESENT,
    );
  });

  it("reports failed replacement evidence", async () => {
    await createExportFixture(
      environment.dataDirectory,
    );

    await createRecoverySnapshot(
      "failed-replacement",
    );

    const result = await inspect();

    expectReview(result);

    expectFinding(
      result,
      RECOVERY_FINDINGS.FAILED_REPLACEMENT_PRESENT,
    );
  });

  it("reports an empty unresolved workspace", async () => {
    await createWorkspace();

    const result = await inspect();

    expectReview(result);

    expectFinding(
      result,
      RECOVERY_FINDINGS.EMPTY_WORKSPACE,
    );

    expect(result.candidates).toEqual([]);
  });

  it("reports multiple workspaces without choosing a recovery candidate", async () => {
    await createRecoverySnapshot(
      "prepared",
      "promotion-first",
    );

    await createRecoverySnapshot(
      "rollback",
      "promotion-second",
    );

    const result = await inspect();

    expectReview(result);

    expectFinding(
      result,
      RECOVERY_FINDINGS.MULTIPLE_WORKSPACES,
    );

    expect(result.workspaces).toHaveLength(2);
    expect(result.candidates).toHaveLength(2);

    expect(
      result.candidates.every(
        (candidate) => candidate.verified === false,
      ),
    ).toBe(true);
  });

  it("reports unexpected workspace contents", async () => {
    const workspace = await createWorkspace();

    await fs.writeFile(
      path.join(workspace, "unexpected.txt"),
      "Preserve this evidence.",
    );

    const result = await inspect();

    expectReview(result);

    expectFinding(
      result,
      RECOVERY_FINDINGS.UNEXPECTED_ENTRIES,
    );
  });

  it("reports a malformed prepared snapshot", async () => {
    const prepared =
      await createRecoverySnapshot("prepared");

    await fs.writeFile(
      path.join(
        prepared,
        "auth_export",
        "accounts.json",
      ),
      "{ invalid json",
    );

    const result = await inspect();

    expectReview(result);

    expectFinding(
      result,
      RECOVERY_FINDINGS.INVALID_SNAPSHOT,
    );

    expect(result.candidates).toEqual([]);
  });
});

describe("primary and backup recovery evidence", () => {
  it("reports an invalid primary", async () => {
    await fs.mkdir(
      environment.dataDirectory,
    );

    const result = await inspect();

    expectReview(result);

    expectFinding(
      result,
      RECOVERY_FINDINGS.INVALID_PRIMARY,
    );
  });

  it("reports a missing primary when a published backup exists", async () => {
    await createExportFixture(
      environment.sourceDirectory,
    );

    await createEmulatorBackup({
      sourceDirectory: environment.sourceDirectory,
      backupDirectory: environment.backupDirectory,
    });

    const result = await inspect();

    expectReview(result);

    expectFinding(
      result,
      RECOVERY_FINDINGS.MISSING_PRIMARY,
    );

    expect(result.backups).toHaveLength(1);
  });

  it("reports a malformed published backup", async () => {
    await createExportFixture(
      environment.dataDirectory,
    );

    const backup = await createEmulatorBackup({
      sourceDirectory: environment.dataDirectory,
      backupDirectory: environment.backupDirectory,
    });

    await fs.writeFile(
      path.join(
        backup.directory,
        "auth_export",
        "accounts.json",
      ),
      "{ invalid json",
    );

    const result = await inspect();

    expectReview(result);

    expectFinding(
      result,
      RECOVERY_FINDINGS.INVALID_BACKUP,
    );

    expect(result.backups[0].valid).toBe(false);
  });

  it("preserves incomplete backup directories", async () => {
    const directory = path.join(
      environment.backupDirectory,
      ".incomplete-test",
    );

    await createExportFixture(directory);

    const result = await inspect();

    expectReview(result);

    expectFinding(
      result,
      RECOVERY_FINDINGS.INCOMPLETE_BACKUP,
    );

    expect(result.backups).toEqual([]);

    expect(result.incompleteBackups).toEqual([
      {
        name: ".incomplete-test",
        directory,
        type: "directory",
      },
    ]);
  });
});

describe("unsafe recovery paths", () => {
  it("refuses a redirected promotion workspace", async () => {
    await createExportFixture(
      environment.externalDirectory,
    );

    await fs.mkdir(
      environment.stagingDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      workspacePath(),
    );

    const result = await inspect();

    expectReview(result);

    expectFinding(
      result,
      RECOVERY_FINDINGS.INVALID_WORKSPACE,
    );

    expect(result.workspaces[0]).toMatchObject({
      state: RECOVERY_WORKSPACE_STATES.INVALID,
      exists: true,
      candidates: [],
    });
  });

  it.each([
    "prepared",
    "rollback",
    "failed-replacement",
  ])(
    "refuses a redirected %s snapshot",
    async (role) => {
      await createExportFixture(
        environment.externalDirectory,
      );

      const workspace = await createWorkspace();

      await createDirectoryRedirect(
        environment.externalDirectory,
        path.join(workspace, role),
      );

      const result = await inspect();

      expectReview(result);

      expectFinding(
        result,
        RECOVERY_FINDINGS.INVALID_SNAPSHOT,
      );

      expect(result.candidates).toEqual([]);

      expect(
        result.workspaces[0].snapshots[role]
          .structurallyValid,
      ).toBe(false);
    },
  );

  it("reports an unexpected junction without traversing it", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    const workspace = await createWorkspace();

    await createDirectoryRedirect(
      environment.externalDirectory,
      path.join(workspace, "unknown"),
    );

    const result = await inspect();

    expectReview(result);

    expect(
      result.workspaces[0].unexpectedEntries,
    ).toEqual([
      {
        name: "unknown",
        type: "symbolic-link",
      },
    ]);
  });

  it("refuses a redirected staging directory", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.stagingDirectory,
    );

    const result = await inspect();

    expect(result).toMatchObject({
      state: RECOVERY_STATES.INSPECTION_FAILED,
      requiresReview: true,
      candidates: [],
    });

    expectFinding(
      result,
      RECOVERY_FINDINGS.INVALID_LOCK,
    );
  });

  it("refuses a redirected backup directory", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.backupDirectory,
    );

    const result = await inspect();

    expect(result).toMatchObject({
      state: RECOVERY_STATES.INSPECTION_FAILED,
      requiresReview: true,
      backups: [],
    });
  });

  it("refuses a redirected primary snapshot", async () => {
    await createExportFixture(
      environment.externalDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      environment.dataDirectory,
    );

    const result = await inspect();

    expectReview(result);

    expectFinding(
      result,
      RECOVERY_FINDINGS.INVALID_PRIMARY,
    );
  });

  it("preserves a redirected incomplete backup", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await fs.mkdir(
      environment.backupDirectory,
    );

    const directory = path.join(
      environment.backupDirectory,
      ".incomplete-test",
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      directory,
    );

    const result = await inspect();

    expectReview(result);

    expect(result.incompleteBackups).toEqual([
      {
        name: ".incomplete-test",
        directory,
        type: "symbolic-link",
      },
    ]);
  });

  it("directly rejects a redirected workspace without changing its target", async () => {
    await createProtectedDirectory(
      environment.externalDirectory,
    );

    await fs.mkdir(
      environment.stagingDirectory,
    );

    await createDirectoryRedirect(
      environment.externalDirectory,
      workspacePath(),
    );

    const before = await captureFilesystemSnapshot(
      environment.root,
    );

    const result = await inspectRecoveryWorkspace(
      workspacePath(),
      {
        stagingDirectory:
          environment.stagingDirectory,
      },
    );

    expect(result).toMatchObject({
      state: RECOVERY_WORKSPACE_STATES.INVALID,
      requiresReview: true,
      candidates: [],
    });

    expect(
      await captureFilesystemSnapshot(
        environment.root,
      ),
    ).toEqual(before);
  });
});