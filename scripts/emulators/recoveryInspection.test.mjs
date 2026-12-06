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
  inspectRecoveryWorkspace,
  RECOVERY_WORKSPACE_STATES,
  RECOVERY_SNAPSHOT_ROLES,
} from "./recoveryInspection.mjs";

import {
  EXPORT_STATES,
} from "./persistence.mjs";

import {
  createPathTestEnvironment,
  createExportFixture,
  captureFilesystemSnapshot,
  cleanupPathTestEnvironment,
} from "./testing/pathFixtures.mjs";

// --------------------------------------------------
// Test lifecycle
// --------------------------------------------------

let environment;
let workspace;

beforeEach(async () => {
  environment =
    await createPathTestEnvironment();

  workspace = path.join(
    environment.stagingDirectory,
    "promotion-test",
  );
});

afterEach(async () => {
  await cleanupPathTestEnvironment(
    environment,
  );

  environment = undefined;
  workspace = undefined;
});

// --------------------------------------------------
// Test helpers
// --------------------------------------------------

async function createWorkspace() {
  await fs.mkdir(
    workspace,
    {
      recursive: true,
    },
  );
}

function snapshotDirectory(role) {
  return path.join(
    workspace,
    role,
  );
}

async function createSnapshot(
  role,
  options = {},
) {
  await createWorkspace();

  return createExportFixture(
    snapshotDirectory(role),
    options,
  );
}

function inspect(
  directory = workspace,
) {
  return inspectRecoveryWorkspace(
    directory,
    {
      stagingDirectory:
        environment.stagingDirectory,
    },
  );
}

async function inspectWithoutMutation(
  directory = workspace,
) {
  const before =
    await captureFilesystemSnapshot(
      environment.root,
    );

  const result =
    await inspect(directory);

  const after =
    await captureFilesystemSnapshot(
      environment.root,
    );

  expect(after).toEqual(before);

  return result;
}

function expectCandidate(
  result,
  role,
  state = EXPORT_STATES.POPULATED,
) {
  expect(
    result.candidates,
  ).toContainEqual({
    role,
    directory:
      snapshotDirectory(role),

    state,

    populated:
      state === EXPORT_STATES.POPULATED,

    structurallyValid: true,
    verified: false,
  });
}

// --------------------------------------------------
// Missing workspaces
// --------------------------------------------------

describe("missing recovery workspaces", () => {
  it("reports a missing workspace when staging does not exist", async () => {
    const result =
      await inspectWithoutMutation();

    expect(result).toMatchObject({
      directory: workspace,
      name: "promotion-test",

      state:
        RECOVERY_WORKSPACE_STATES.MISSING,

      exists: false,
      requiresReview: false,

      candidates: [],
      unexpectedEntries: [],
      errors: [],
    });
  });

  it("reports a missing workspace inside existing staging", async () => {
    await fs.mkdir(
      environment.stagingDirectory,
    );

    const result =
      await inspectWithoutMutation();

    expect(result).toMatchObject({
      state:
        RECOVERY_WORKSPACE_STATES.MISSING,

      exists: false,
      requiresReview: false,
    });
  });

  it("does not create missing snapshot directories", async () => {
    await createWorkspace();

    const result =
      await inspectWithoutMutation();

    for (
      const role of Object.values(
        RECOVERY_SNAPSHOT_ROLES,
      )
    ) {
      expect(
        result.snapshots[role].inspection.state,
      ).toBe(EXPORT_STATES.MISSING);

      await expect(
        fs.lstat(
          snapshotDirectory(role),
        ),
      ).rejects.toMatchObject({
        code: "ENOENT",
      });
    }
  });
});

// --------------------------------------------------
// Empty workspace
// --------------------------------------------------

describe("empty recovery workspace", () => {
  it("reports an empty workspace as requiring investigation", async () => {
    await createWorkspace();

    const result =
      await inspectWithoutMutation();

    expect(result).toMatchObject({
      state:
        RECOVERY_WORKSPACE_STATES.INSPECTED,

      exists: true,
      requiresReview: true,

      candidates: [],
      unexpectedEntries: [],
      errors: [],
    });
  });
});

// --------------------------------------------------
// Recognized recovery snapshots
// --------------------------------------------------

describe("recognized recovery snapshots", () => {
  it.each(
    Object.values(
      RECOVERY_SNAPSHOT_ROLES,
    ),
  )(
    "identifies a structurally valid %s snapshot",
    async (role) => {
      await createSnapshot(role);

      const result =
        await inspectWithoutMutation();

      expect(result).toMatchObject({
        state:
          RECOVERY_WORKSPACE_STATES.INSPECTED,

        exists: true,
        requiresReview: true,

        errors: [],
      });

      expect(
        result.snapshots[role],
      ).toMatchObject({
        role,

        directory:
          snapshotDirectory(role),

        structurallyValid: true,
        verified: false,

        inspection: {
          valid: true,
          populated: true,

          state:
            EXPORT_STATES.POPULATED,
        },
      });

      expect(
        result.candidates,
      ).toHaveLength(1);

      expectCandidate(
        result,
        role,
      );
    },
  );

  it("distinguishes a valid empty snapshot from a populated snapshot", async () => {
    await createSnapshot(
      RECOVERY_SNAPSHOT_ROLES.PREPARED,
      {
        auth: false,
        firestore: false,
      },
    );

    const result =
      await inspectWithoutMutation();

    expectCandidate(
      result,
      RECOVERY_SNAPSHOT_ROLES.PREPARED,
      EXPORT_STATES.EMPTY,
    );

    expect(
      result.snapshots.prepared.inspection,
    ).toMatchObject({
      valid: true,
      populated: false,
      authAccountCount: 0,
      firestoreDataFileCount: 0,
    });
  });

  it("reports multiple candidates without selecting one", async () => {
    await createSnapshot(
      RECOVERY_SNAPSHOT_ROLES.PREPARED,
      {
        userId: "incoming-user",
      },
    );

    await createSnapshot(
      RECOVERY_SNAPSHOT_ROLES.ROLLBACK,
      {
        userId: "original-user",
      },
    );

    const result =
      await inspectWithoutMutation();

    expect(
      result.candidates,
    ).toHaveLength(2);

    expectCandidate(
      result,
      RECOVERY_SNAPSHOT_ROLES.PREPARED,
    );

    expectCandidate(
      result,
      RECOVERY_SNAPSHOT_ROLES.ROLLBACK,
    );

    expect(
      result.requiresReview,
    ).toBe(true);
  });

  it("reports all three recognized snapshot locations", async () => {
    for (
      const role of Object.values(
        RECOVERY_SNAPSHOT_ROLES,
      )
    ) {
      await createSnapshot(
        role,
        {
          userId: `${role}-user`,
        },
      );
    }

    const result =
      await inspectWithoutMutation();

    expect(
      result.candidates.map(
        (candidate) =>
          candidate.role,
      ),
    ).toEqual([
      "prepared",
      "rollback",
      "failed-replacement",
    ]);

    expect(
      result.candidates.every(
        (candidate) =>
          candidate.verified === false,
      ),
    ).toBe(true);
  });
});

// --------------------------------------------------
// Invalid recovery snapshots
// --------------------------------------------------

describe("invalid recovery snapshots", () => {
  it("reports an incomplete snapshot without classifying it as a candidate", async () => {
    await createWorkspace();

    await fs.mkdir(
      snapshotDirectory("prepared"),
    );

    const result =
      await inspectWithoutMutation();

    expect(
      result.snapshots.prepared,
    ).toMatchObject({
      structurallyValid: false,
      verified: false,

      inspection: {
        valid: false,
      },
    });

    expect(
      result.candidates,
    ).toEqual([]);

    expect(
      result.errors.length,
    ).toBeGreaterThan(0);

    expect(
      result.requiresReview,
    ).toBe(true);
  });

  it("reports a malformed snapshot alongside a valid rollback", async () => {
    await createSnapshot(
      "prepared",
    );

    await createSnapshot(
      "rollback",
    );

    await fs.writeFile(
      path.join(
        snapshotDirectory("prepared"),
        "auth_export",
        "accounts.json",
      ),
      "{ invalid json",
    );

    const result =
      await inspectWithoutMutation();

    expect(
      result.snapshots.prepared.structurallyValid,
    ).toBe(false);

    expect(
      result.snapshots.rollback.structurallyValid,
    ).toBe(true);

    expect(
      result.candidates,
    ).toHaveLength(1);

    expectCandidate(
      result,
      "rollback",
    );

    expect(
      result.errors.some(
        (error) =>
          error.startsWith("prepared:"),
      ),
    ).toBe(true);
  });

  it("preserves a regular file occupying a snapshot location", async () => {
    await createWorkspace();

    await fs.writeFile(
      snapshotDirectory("rollback"),
      "Unexpected recovery evidence.",
    );

    const result =
      await inspectWithoutMutation();

    expect(
      result.snapshots.rollback.structurallyValid,
    ).toBe(false);

    expect(
      result.candidates,
    ).toEqual([]);

    expect(
      result.errors.length,
    ).toBeGreaterThan(0);
  });
});

// --------------------------------------------------
// Unexpected workspace contents
// --------------------------------------------------

describe("unexpected recovery workspace contents", () => {
  it("reports unexpected files and directories", async () => {
    await createWorkspace();

    await fs.writeFile(
      path.join(
        workspace,
        "notes.json",
      ),
      JSON.stringify({
        preserve: true,
      }),
    );

    await fs.mkdir(
      path.join(
        workspace,
        "unknown-directory",
      ),
    );

    const result =
      await inspectWithoutMutation();

    expect(
      result.unexpectedEntries,
    ).toEqual([
      {
        name: "notes.json",
        type: "file",
      },
      {
        name: "unknown-directory",
        type: "directory",
      },
    ]);

    expect(
      result.requiresReview,
    ).toBe(true);
  });

  it("reports unexpected entries alongside valid recovery candidates", async () => {
    await createSnapshot(
      "rollback",
    );

    await fs.writeFile(
      path.join(
        workspace,
        "recovery-notes.txt",
      ),
      "Preserve this evidence.",
    );

    const result =
      await inspectWithoutMutation();

    expectCandidate(
      result,
      "rollback",
    );

    expect(
      result.unexpectedEntries,
    ).toEqual([
      {
        name: "recovery-notes.txt",
        type: "file",
      },
    ]);
  });

  it("reports a regular file occupying the workspace location", async () => {
    await fs.mkdir(
      environment.stagingDirectory,
    );

    await fs.writeFile(
      workspace,
      "Unexpected workspace evidence.",
    );

    const result =
      await inspectWithoutMutation();

    expect(result).toMatchObject({
      state:
        RECOVERY_WORKSPACE_STATES.INVALID,

      exists: true,
      requiresReview: true,
      candidates: [],
    });

    expect(
      result.errors.length,
    ).toBeGreaterThan(0);
  });
});

// --------------------------------------------------
// Workspace location validation
// --------------------------------------------------

describe("recovery workspace location validation", () => {
  it("rejects a workspace outside staging", async () => {
    await expect(
      inspect(
        environment.externalDirectory,
      ),
    ).rejects.toThrow(
      "A recovery workspace must be a direct promotion directory inside staging.",
    );
  });

  it("rejects an unrecognized workspace name", async () => {
    await expect(
      inspect(
        path.join(
          environment.stagingDirectory,
          "unrecognized",
        ),
      ),
    ).rejects.toThrow(
      "A recovery workspace must be a direct promotion directory inside staging.",
    );
  });

  it("rejects a nested promotion workspace", async () => {
    await expect(
      inspect(
        path.join(
          environment.stagingDirectory,
          "nested",
          "promotion-test",
        ),
      ),
    ).rejects.toThrow(
      "A recovery workspace must be a direct promotion directory inside staging.",
    );
  });

  it("rejects an empty workspace path", async () => {
    await expect(
      inspect(""),
    ).rejects.toThrow(
      "A recovery workspace directory is required.",
    );
  });

  it("rejects an empty staging path", async () => {
    await expect(
      inspectRecoveryWorkspace(
        workspace,
        {
          stagingDirectory: "",
        },
      ),
    ).rejects.toThrow(
      "A staging directory is required.",
    );
  });
});