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

import {
  growthCareerDirectionSchema,
  growthCareerRoleSchema,
} from "@/lib/validation/growth/career";

import {
  createPersonalExecutionHarness,
} from "../personal/personalExecutionTestFixtures";

import {
  executeGrowthCareerDirection,
  executeGrowthCareerRole,
} from "./careerPlanningExecution";

import type {
  GrowthCareerDirectionRequest,
  GrowthCareerRoleRequest,
} from "./careerPlanningExecution";

const DIRECTION_ID = "direction-001";
const ROLE_ID = "role-001";

function directionRequest(
  operationType: GrowthCareerDirectionRequest["operationType"],
  payload: unknown,
): GrowthCareerDirectionRequest {
  return parseGrowthCareerRequest({
    operationId: "operation-001",
    operationType,
    payload,
  }) as GrowthCareerDirectionRequest;
}

function roleRequest(
  operationType: GrowthCareerRoleRequest["operationType"],
  payload: unknown,
): GrowthCareerRoleRequest {
  return parseGrowthCareerRequest({
    operationId: "operation-001",
    operationType,
    payload,
  }) as GrowthCareerRoleRequest;
}

async function createDirectionFixture() {
  const harness = createPersonalExecutionHarness();

  await executeGrowthCareerDirection(
    harness.context,
    directionRequest("career.createDirection", {
      title: "Software Engineering",
      notes: "Original notes",
    }),
    { entityId: DIRECTION_ID },
  );

  const document = harness.create.mock.calls[0][1];

  const next = createPersonalExecutionHarness({
    userId: harness.context.userId,
    timestamp: "2026-12-17T13:00:00.000Z",
  });

  next.seed(
    COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
    DIRECTION_ID,
    document,
  );

  return next;
}

async function createRoleFixture() {
  const harness = createPersonalExecutionHarness();

  await executeGrowthCareerRole(
    harness.context,
    roleRequest("career.createRole", {
      title: "Software Developer",
      notes: "Original notes",
    }),
    { entityId: ROLE_ID },
  );

  const document = harness.create.mock.calls[0][1];

  const next = createPersonalExecutionHarness({
    userId: harness.context.userId,
    timestamp: "2026-12-17T13:00:00.000Z",
  });

  next.seed(
    COLLECTIONS.GROWTH_CAREER_ROLES,
    ROLE_ID,
    document,
  );

  return next;
}

describe("Career direction execution", () => {
  it("creates a canonical version-one direction", async () => {
    const harness = createPersonalExecutionHarness();

    const result = await executeGrowthCareerDirection(
      harness.context,
      directionRequest("career.createDirection", {
        title: "Software Engineering",
      }),
      { entityId: DIRECTION_ID },
    );

    expect(result).toStrictEqual({
      entityId: DIRECTION_ID,
      version: 1,
      changed: true,
    });

    expect(harness.create).toHaveBeenCalledTimes(1);
    expect(harness.set).not.toHaveBeenCalled();

    const [reference, document] =
      harness.create.mock.calls[0];

    expect(reference.path).toBe(
      harness.path(
        COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
        DIRECTION_ID,
      ),
    );

    expect(
      growthCareerDirectionSchema.parse(document),
    ).toStrictEqual(document);
  });

  it("updates editable fields and advances version once", async () => {
    const harness = await createDirectionFixture();

    const result = await executeGrowthCareerDirection(
      harness.context,
      directionRequest("career.updateDirection", {
        entityId: DIRECTION_ID,
        expectedVersion: 1,
        changes: {
          title: "Full Stack Engineering",
          notes: null,
        },
      }),
      { entityId: DIRECTION_ID },
    );

    expect(result).toStrictEqual({
      entityId: DIRECTION_ID,
      version: 2,
      changed: true,
    });

    expect(harness.set).toHaveBeenCalledTimes(1);

    const document = growthCareerDirectionSchema.parse(
      harness.set.mock.calls[0][1],
    );

    expect(document.title).toBe("Full Stack Engineering");
    expect(document.version).toBe(2);
    expect(document).not.toHaveProperty("notes");
    expect(document.updatedAt).toBe(harness.context.timestamp);
  });

  it("does not write an unchanged update", async () => {
    const harness = await createDirectionFixture();

    const result = await executeGrowthCareerDirection(
      harness.context,
      directionRequest("career.updateDirection", {
        entityId: DIRECTION_ID,
        expectedVersion: 1,
        changes: {
          title: "Software Engineering",
        },
      }),
      { entityId: DIRECTION_ID },
    );

    expect(result).toStrictEqual({
      entityId: DIRECTION_ID,
      version: 1,
      changed: false,
    });

    expect(harness.writes).toHaveLength(0);
  });

  it("changes direction status", async () => {
    const harness = await createDirectionFixture();

    const stored = growthCareerDirectionSchema.parse(
      harness.stored(
        COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
        DIRECTION_ID,
      ),
    );

    const status =
      growthCareerDirectionSchema.shape.status.options.find(
        (value) => value !== stored.status,
      )!;

    const result = await executeGrowthCareerDirection(
      harness.context,
      directionRequest("career.changeDirectionStatus", {
        entityId: DIRECTION_ID,
        expectedVersion: 1,
        status,
      }),
      { entityId: DIRECTION_ID },
    );

    expect(result.version).toBe(2);
    expect(result.changed).toBe(true);

    expect(
      harness.set.mock.calls[0][1],
    ).toMatchObject({
      status,
      version: 2,
    });
  });

  it("does not write an unchanged status", async () => {
    const harness = await createDirectionFixture();

    const stored = growthCareerDirectionSchema.parse(
      harness.stored(
        COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
        DIRECTION_ID,
      ),
    );

    const result = await executeGrowthCareerDirection(
      harness.context,
      directionRequest("career.changeDirectionStatus", {
        entityId: DIRECTION_ID,
        expectedVersion: 1,
        status: stored.status,
      }),
      { entityId: DIRECTION_ID },
    );

    expect(result.changed).toBe(false);
    expect(result.version).toBe(1);
    expect(harness.writes).toHaveLength(0);
  });

  it("archives and restores a direction", async () => {
    const harness = await createDirectionFixture();

    const archived = await executeGrowthCareerDirection(
      harness.context,
      directionRequest("career.archiveDirection", {
        entityId: DIRECTION_ID,
        expectedVersion: 1,
      }),
      { entityId: DIRECTION_ID },
    );

    expect(archived.version).toBe(2);

    const archivedDocument =
      harness.set.mock.calls[0][1];

    expect(archivedDocument).toHaveProperty(
      "archivedAt",
      harness.context.timestamp,
    );

    const next = createPersonalExecutionHarness({
      userId: harness.context.userId,
      timestamp: "2026-12-17T14:00:00.000Z",
    });

    next.seed(
      COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
      DIRECTION_ID,
      archivedDocument,
    );

    const restored = await executeGrowthCareerDirection(
      next.context,
      directionRequest("career.restoreDirection", {
        entityId: DIRECTION_ID,
        expectedVersion: 2,
      }),
      { entityId: DIRECTION_ID },
    );

    expect(restored).toStrictEqual({
      entityId: DIRECTION_ID,
      version: 3,
      changed: true,
    });

    expect(
      next.set.mock.calls[0][1],
    ).not.toHaveProperty("archivedAt");
  });

  it("rejects stale versions without writes", async () => {
    const harness = await createDirectionFixture();

    await expect(
      executeGrowthCareerDirection(
        harness.context,
        directionRequest("career.updateDirection", {
          entityId: DIRECTION_ID,
          expectedVersion: 2,
          changes: {
            title: "New title",
          },
        }),
        { entityId: DIRECTION_ID },
      ),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    expect(harness.writes).toHaveLength(0);
  });

  it("rejects restoring an active direction", async () => {
    const harness = await createDirectionFixture();

    await expect(
      executeGrowthCareerDirection(
        harness.context,
        directionRequest("career.restoreDirection", {
          entityId: DIRECTION_ID,
          expectedVersion: 1,
        }),
        { entityId: DIRECTION_ID },
      ),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    expect(harness.writes).toHaveLength(0);
  });

  it("rejects missing skill associations before creation", async () => {
    const harness = createPersonalExecutionHarness();

    await expect(
      executeGrowthCareerDirection(
        harness.context,
        directionRequest("career.createDirection", {
          title: "Software Engineering",
          skillIds: ["missing-skill"],
        }),
        { entityId: DIRECTION_ID },
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(harness.writes).toHaveLength(0);
  });

  it("rejects newly introduced missing path associations", async () => {
    const harness = await createDirectionFixture();

    await expect(
      executeGrowthCareerDirection(
        harness.context,
        directionRequest("career.updateDirection", {
          entityId: DIRECTION_ID,
          expectedVersion: 1,
          changes: {
            pathIds: ["missing-path"],
          },
        }),
        { entityId: DIRECTION_ID },
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(harness.writes).toHaveLength(0);
  });
});

describe("Career role execution", () => {
  it("creates a canonical version-one role", async () => {
    const harness = createPersonalExecutionHarness();

    const result = await executeGrowthCareerRole(
      harness.context,
      roleRequest("career.createRole", {
        title: "Software Developer",
      }),
      { entityId: ROLE_ID },
    );

    expect(result).toStrictEqual({
      entityId: ROLE_ID,
      version: 1,
      changed: true,
    });

    expect(harness.create).toHaveBeenCalledTimes(1);

    const [reference, document] =
      harness.create.mock.calls[0];

    expect(reference.path).toBe(
      harness.path(
        COLLECTIONS.GROWTH_CAREER_ROLES,
        ROLE_ID,
      ),
    );

    expect(
      growthCareerRoleSchema.parse(document),
    ).toStrictEqual(document);
  });

  it("updates a role and removes cleared optional fields", async () => {
    const harness = await createRoleFixture();

    const result = await executeGrowthCareerRole(
      harness.context,
      roleRequest("career.updateRole", {
        entityId: ROLE_ID,
        expectedVersion: 1,
        changes: {
          title: "Senior Software Developer",
          notes: null,
        },
      }),
      { entityId: ROLE_ID },
    );

    expect(result.version).toBe(2);
    expect(result.changed).toBe(true);

    const document = growthCareerRoleSchema.parse(
      harness.set.mock.calls[0][1],
    );

    expect(document.title).toBe("Senior Software Developer");
    expect(document).not.toHaveProperty("notes");
  });

  it("does not write an unchanged role update", async () => {
    const harness = await createRoleFixture();

    const result = await executeGrowthCareerRole(
      harness.context,
      roleRequest("career.updateRole", {
        entityId: ROLE_ID,
        expectedVersion: 1,
        changes: {
          title: "Software Developer",
        },
      }),
      { entityId: ROLE_ID },
    );

    expect(result.changed).toBe(false);
    expect(result.version).toBe(1);
    expect(harness.writes).toHaveLength(0);
  });

  it("archives and restores a role", async () => {
    const harness = await createRoleFixture();

    const archived = await executeGrowthCareerRole(
      harness.context,
      roleRequest("career.archiveRole", {
        entityId: ROLE_ID,
        expectedVersion: 1,
      }),
      { entityId: ROLE_ID },
    );

    expect(archived.version).toBe(2);

    const document = harness.set.mock.calls[0][1];

    expect(document).toHaveProperty("archivedAt");

    const next = createPersonalExecutionHarness({
      userId: harness.context.userId,
      timestamp: "2026-12-17T14:00:00.000Z",
    });

    next.seed(
      COLLECTIONS.GROWTH_CAREER_ROLES,
      ROLE_ID,
      document,
    );

    const restored = await executeGrowthCareerRole(
      next.context,
      roleRequest("career.restoreRole", {
        entityId: ROLE_ID,
        expectedVersion: 2,
      }),
      { entityId: ROLE_ID },
    );

    expect(restored.version).toBe(3);
    expect(restored.changed).toBe(true);

    expect(
      next.set.mock.calls[0][1],
    ).not.toHaveProperty("archivedAt");
  });

  it("rejects missing direction associations", async () => {
    const harness = await createRoleFixture();

    await expect(
      executeGrowthCareerRole(
        harness.context,
        roleRequest("career.updateRole", {
          entityId: ROLE_ID,
          expectedVersion: 1,
          changes: {
            directionIds: ["missing-direction"],
          },
        }),
        { entityId: ROLE_ID },
      ),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(harness.writes).toHaveLength(0);
  });

  it("validates an existing direction before creating a role", async () => {
    const harness = await createDirectionFixture();

    const result = await executeGrowthCareerRole(
      harness.context,
      roleRequest("career.createRole", {
        title: "Software Developer",
        directionIds: [DIRECTION_ID],
      }),
      { entityId: ROLE_ID },
    );

    expect(result.version).toBe(1);
    expect(result.changed).toBe(true);

    expect(harness.reads).toHaveLength(1);
    expect(harness.create).toHaveBeenCalledTimes(1);

    expect(
      harness.create.mock.calls[0][1],
    ).toMatchObject({
      directionIds: [DIRECTION_ID],
    });
  });

  it("rejects missing mutation targets", async () => {
    const harness = createPersonalExecutionHarness();

    await expect(
      executeGrowthCareerRole(
        harness.context,
        roleRequest("career.archiveRole", {
          entityId: ROLE_ID,
          expectedVersion: 1,
        }),
        { entityId: ROLE_ID },
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect(harness.writes).toHaveLength(0);
  });
});
