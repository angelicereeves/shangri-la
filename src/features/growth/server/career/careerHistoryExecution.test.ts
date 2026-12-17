import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";

import {
  parseGrowthCareerRequest,
} from "@/lib/validation/growth/careerDispatch";

import type {
  GrowthCareerOperation,
  GrowthCareerRequestFor,
} from "@/lib/validation/growth/careerMutations";

import {
  growthCareerDirectionSchema,
  growthCareerHistorySchema,
  growthCareerHistoryRevisionSchema,
} from "@/lib/validation/growth/career";

import {
  createPersonalExecutionHarness,
} from "../personal/personalExecutionTestFixtures";

import {
  executeGrowthCareerDirection,
  executeGrowthCareerRole,
} from "./careerPlanningExecution";

import {
  executeGrowthCreateCareerHistory,
  executeGrowthCorrectCareerHistory,
  executeGrowthVoidCareerHistory,
  executeGrowthRestoreCareerHistory,
} from "./careerHistoryExecution";

const HISTORY_ID = "history-001";
const REVISION_ID = "revision-001";
const NEXT_REVISION_ID = "revision-002";
const DIRECTION_ID = "direction-001";
const ROLE_ID = "role-001";

function request<Operation extends GrowthCareerOperation>(
  operationType: Operation,
  payload: unknown,
  operationId = "operation-001",
): GrowthCareerRequestFor<Operation> {
  return parseGrowthCareerRequest({
    operationId,
    operationType,
    payload,
  }) as GrowthCareerRequestFor<Operation>;
}

async function createHistoryFixture() {
  const initial = createPersonalExecutionHarness();

  await executeGrowthCreateCareerHistory(
    initial.context,
    request("career.createHistory", {
      title: "Software Developer",
      experienceType: "employment",
      organizationName: "Example Company",
      notes: "Original notes",
    }),
    {
      entityId: HISTORY_ID,
      revisionId: REVISION_ID,
    },
  );

  const entity = growthCareerHistorySchema.parse(
    initial.create.mock.calls[0][1],
  );

  const revision = growthCareerHistoryRevisionSchema.parse(
    initial.create.mock.calls[1][1],
  );

  const harness = createPersonalExecutionHarness({
    userId: initial.context.userId,
    timestamp: "2026-12-17T13:00:00.000Z",
  });

  harness.seed(
    COLLECTIONS.GROWTH_CAREER_HISTORY,
    HISTORY_ID,
    entity,
  );

  harness.seed(
    COLLECTIONS.GROWTH_RECORD_REVISIONS,
    REVISION_ID,
    revision,
  );

  return {
    harness,
    entity,
    revision,
  };
}

describe("Career history execution", () => {
  it("creates the current entity and immutable initial revision", async () => {
    const harness = createPersonalExecutionHarness();

    const result = await executeGrowthCreateCareerHistory(
      harness.context,
      request("career.createHistory", {
        title: "Software Developer",
        experienceType: "employment",
        reason: "Initial record",
      }),
      {
        entityId: HISTORY_ID,
        revisionId: REVISION_ID,
      },
    );

    expect(result).toStrictEqual({
      entityId: HISTORY_ID,
      version: 1,
      changed: true,
    });

    expect(harness.create).toHaveBeenCalledTimes(2);
    expect(harness.set).not.toHaveBeenCalled();

    const [entityReference, entityDocument] =
      harness.create.mock.calls[0];

    const [revisionReference, revisionDocument] =
      harness.create.mock.calls[1];

    expect(entityReference.path).toBe(
      harness.path(
        COLLECTIONS.GROWTH_CAREER_HISTORY,
        HISTORY_ID,
      ),
    );

    expect(revisionReference.path).toBe(
      harness.path(
        COLLECTIONS.GROWTH_RECORD_REVISIONS,
        REVISION_ID,
      ),
    );

    const entity =
      growthCareerHistorySchema.parse(entityDocument);

    const revision =
      growthCareerHistoryRevisionSchema.parse(
        revisionDocument,
      );

    expect(entity).toMatchObject({
      version: 1,
      revisionNumber: 1,
      currentRevisionId: REVISION_ID,
      status: "recorded",
    });

    expect(revision).toMatchObject({
      entityId: HISTORY_ID,
      operationId: "operation-001",
      action: "created",
      revisionNumber: 1,
      reason: "Initial record",
    });

    expect(revision.snapshot.title).toBe(entity.title);
    expect(entity).not.toHaveProperty("reason");
  });

  it("corrects history and creates exactly one successor revision", async () => {
    const { harness, revision } =
      await createHistoryFixture();

    const result = await executeGrowthCorrectCareerHistory(
      harness.context,
      request(
        "career.correctHistory",
        {
          entityId: HISTORY_ID,
          expectedVersion: 1,
          changes: {
            title: "Full Stack Developer",
            notes: null,
          },
          reason: "Corrected job title",
        },
        "operation-002",
      ),
      { revisionId: NEXT_REVISION_ID },
    );

    expect(result).toStrictEqual({
      entityId: HISTORY_ID,
      version: 2,
      changed: true,
    });

    expect(harness.set).toHaveBeenCalledTimes(1);
    expect(harness.create).toHaveBeenCalledTimes(1);

    const updated = growthCareerHistorySchema.parse(
      harness.set.mock.calls[0][1],
    );

    const successor =
      growthCareerHistoryRevisionSchema.parse(
        harness.create.mock.calls[0][1],
      );

    expect(updated).toMatchObject({
      title: "Full Stack Developer",
      version: 2,
      revisionNumber: 2,
      currentRevisionId: NEXT_REVISION_ID,
    });

    expect(updated).not.toHaveProperty("notes");

    expect(successor).toMatchObject({
      action: "corrected",
      previousRevisionId: REVISION_ID,
      operationId: "operation-002",
      revisionNumber: 2,
      reason: "Corrected job title",
    });

    expect(successor.snapshot.title).toBe(updated.title);
    expect(successor.snapshot).not.toHaveProperty("notes");

    expect(
      harness.stored(
        COLLECTIONS.GROWTH_RECORD_REVISIONS,
        REVISION_ID,
      ),
    ).toStrictEqual(revision);
  });

  it("does not write an unchanged historical correction", async () => {
    const { harness } = await createHistoryFixture();

    const result = await executeGrowthCorrectCareerHistory(
      harness.context,
      request("career.correctHistory", {
        entityId: HISTORY_ID,
        expectedVersion: 1,
        changes: {
          title: "Software Developer",
        },
      }),
      { revisionId: NEXT_REVISION_ID },
    );

    expect(result).toStrictEqual({
      entityId: HISTORY_ID,
      version: 1,
      changed: false,
    });

    expect(harness.reads).toHaveLength(2);
    expect(harness.writes).toHaveLength(0);
  });

  it("voids and restores history through consecutive revisions", async () => {
    const { harness } = await createHistoryFixture();

    const voided = await executeGrowthVoidCareerHistory(
      harness.context,
      request(
        "career.voidHistory",
        {
          entityId: HISTORY_ID,
          expectedVersion: 1,
          reason: "Voided record",
        },
        "operation-002",
      ),
      { revisionId: NEXT_REVISION_ID },
    );

    expect(voided).toStrictEqual({
      entityId: HISTORY_ID,
      version: 2,
      changed: true,
    });

    const voidedEntity = growthCareerHistorySchema.parse(
      harness.set.mock.calls[0][1],
    );

    const voidedRevision =
      growthCareerHistoryRevisionSchema.parse(
        harness.create.mock.calls[0][1],
      );

    expect(voidedEntity.status).toBe("voided");

    expect(voidedRevision).toMatchObject({
      action: "voided",
      revisionNumber: 2,
      previousRevisionId: REVISION_ID,
    });

    const next = createPersonalExecutionHarness({
      userId: harness.context.userId,
      timestamp: "2026-12-17T14:00:00.000Z",
    });

    next.seed(
      COLLECTIONS.GROWTH_CAREER_HISTORY,
      HISTORY_ID,
      voidedEntity,
    );

    next.seed(
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
      NEXT_REVISION_ID,
      voidedRevision,
    );

    const restored =
      await executeGrowthRestoreCareerHistory(
        next.context,
        request(
          "career.restoreHistory",
          {
            entityId: HISTORY_ID,
            expectedVersion: 2,
          },
          "operation-003",
        ),
        { revisionId: "revision-003" },
      );

    expect(restored).toStrictEqual({
      entityId: HISTORY_ID,
      version: 3,
      changed: true,
    });

    expect(next.set.mock.calls[0][1]).toMatchObject({
      status: "recorded",
      version: 3,
      revisionNumber: 3,
      currentRevisionId: "revision-003",
    });

    expect(next.create.mock.calls[0][1]).toMatchObject({
      action: "restored",
      revisionNumber: 3,
      previousRevisionId: NEXT_REVISION_ID,
      operationId: "operation-003",
    });
  });

  it("rejects stale historical mutations without writes", async () => {
    const { harness } = await createHistoryFixture();

    await expect(
      executeGrowthCorrectCareerHistory(
        harness.context,
        request("career.correctHistory", {
          entityId: HISTORY_ID,
          expectedVersion: 2,
          changes: {
            title: "New title",
          },
        }),
        { revisionId: NEXT_REVISION_ID },
      ),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    expect(harness.writes).toHaveLength(0);
  });

  it("rejects restoring a recorded history entity", async () => {
    const { harness } = await createHistoryFixture();

    await expect(
      executeGrowthRestoreCareerHistory(
        harness.context,
        request("career.restoreHistory", {
          entityId: HISTORY_ID,
          expectedVersion: 1,
        }),
        { revisionId: NEXT_REVISION_ID },
      ),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    expect(harness.writes).toHaveLength(0);
  });

  it("rejects a missing current revision", async () => {
    const { harness } = await createHistoryFixture();

    harness.remove(
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
      REVISION_ID,
    );

    await expect(
      executeGrowthVoidCareerHistory(
        harness.context,
        request("career.voidHistory", {
          entityId: HISTORY_ID,
          expectedVersion: 1,
        }),
        { revisionId: NEXT_REVISION_ID },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.writes).toHaveLength(0);
  });

  it("rejects inconsistent current revision snapshots", async () => {
    const { harness, revision } =
      await createHistoryFixture();

    harness.seed(
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
      REVISION_ID,
      {
        ...revision,
        snapshot: {
          ...revision.snapshot,
          title: "Inconsistent title",
        },
      },
    );

    await expect(
      executeGrowthCorrectCareerHistory(
        harness.context,
        request("career.correctHistory", {
          entityId: HISTORY_ID,
          expectedVersion: 1,
          changes: {
            title: "New title",
          },
        }),
        { revisionId: NEXT_REVISION_ID },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.writes).toHaveLength(0);
  });
});

describe("Career historical association integration", () => {
  it.each([
    "directionIds",
    "roleIds",
    "skillIds",
    "tagIds",
  ] as const)(
    "rejects missing creation associations in %s",
    async (field) => {
      const harness = createPersonalExecutionHarness();

      await expect(
        executeGrowthCreateCareerHistory(
          harness.context,
          request("career.createHistory", {
            title: "Software Developer",
            experienceType: "employment",
            [field]: ["missing-reference"],
          }),
          {
            entityId: HISTORY_ID,
            revisionId: REVISION_ID,
          },
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.writes).toHaveLength(0);
    },
  );

  it("rejects a newly introduced missing role during correction", async () => {
    const { harness } = await createHistoryFixture();

    await expect(
      executeGrowthCorrectCareerHistory(
        harness.context,
        request("career.correctHistory", {
          entityId: HISTORY_ID,
          expectedVersion: 1,
          changes: {
            roleIds: ["missing-role"],
          },
        }),
        { revisionId: NEXT_REVISION_ID },
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(harness.writes).toHaveLength(0);
  });

  it("validates existing direction and role associations before historical writes", async () => {
    const initial = createPersonalExecutionHarness();

    await executeGrowthCareerDirection(
      initial.context,
      request("career.createDirection", {
        title: "Software Engineering",
      }),
      { entityId: DIRECTION_ID },
    );

    const roleHarness = createPersonalExecutionHarness();

    await executeGrowthCareerRole(
      roleHarness.context,
      request("career.createRole", {
        title: "Software Developer",
      }),
      { entityId: ROLE_ID },
    );

    const harness = createPersonalExecutionHarness();

    harness.seed(
      COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
      DIRECTION_ID,
      initial.create.mock.calls[0][1],
    );

    harness.seed(
      COLLECTIONS.GROWTH_CAREER_ROLES,
      ROLE_ID,
      roleHarness.create.mock.calls[0][1],
    );

    const result = await executeGrowthCreateCareerHistory(
      harness.context,
      request("career.createHistory", {
        title: "Software Developer",
        experienceType: "employment",
        directionIds: [DIRECTION_ID],
        roleIds: [ROLE_ID],
      }),
      {
        entityId: HISTORY_ID,
        revisionId: REVISION_ID,
      },
    );

    expect(result.version).toBe(1);
    expect(harness.reads).toHaveLength(2);
    expect(harness.create).toHaveBeenCalledTimes(2);

    expect(harness.create.mock.calls[0][1]).toMatchObject({
      directionIds: [DIRECTION_ID],
      roleIds: [ROLE_ID],
    });

    expect(harness.create.mock.calls[1][1]).toMatchObject({
      snapshot: {
        directionIds: [DIRECTION_ID],
        roleIds: [ROLE_ID],
      },
    });
  });

  it("preserves retained associations to archived directions", async () => {
    const initial = createPersonalExecutionHarness();

    await executeGrowthCareerDirection(
      initial.context,
      request("career.createDirection", {
        title: "Software Engineering",
      }),
      { entityId: DIRECTION_ID },
    );

    const direction = growthCareerDirectionSchema.parse(
      initial.create.mock.calls[0][1],
    );

    const creation = createPersonalExecutionHarness();

    creation.seed(
      COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
      DIRECTION_ID,
      direction,
    );

    await executeGrowthCreateCareerHistory(
      creation.context,
      request("career.createHistory", {
        title: "Software Developer",
        experienceType: "employment",
        directionIds: [DIRECTION_ID],
      }),
      {
        entityId: HISTORY_ID,
        revisionId: REVISION_ID,
      },
    );

    const harness = createPersonalExecutionHarness({
      timestamp: "2026-12-17T13:00:00.000Z",
    });

    harness.seed(
      COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
      DIRECTION_ID,
      {
        ...direction,
        archivedAt: harness.context.timestamp,
        updatedAt: harness.context.timestamp,
        version: 2,
      },
    );

    harness.seed(
      COLLECTIONS.GROWTH_CAREER_HISTORY,
      HISTORY_ID,
      creation.create.mock.calls[0][1],
    );

    harness.seed(
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
      REVISION_ID,
      creation.create.mock.calls[1][1],
    );

    const result = await executeGrowthCorrectCareerHistory(
      harness.context,
      request("career.correctHistory", {
        entityId: HISTORY_ID,
        expectedVersion: 1,
        changes: {
          title: "Full Stack Developer",
        },
      }),
      { revisionId: NEXT_REVISION_ID },
    );

    expect(result.version).toBe(2);

    expect(harness.set.mock.calls[0][1]).toMatchObject({
      directionIds: [DIRECTION_ID],
    });

    expect(harness.reads).toHaveLength(2);
  });
});
