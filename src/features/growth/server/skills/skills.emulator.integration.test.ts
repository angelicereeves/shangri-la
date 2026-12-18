import { testFirestoreHost } from "@/features/growth/testing/serverEmulators";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { randomUUID } from "node:crypto";

import {
  initializeApp,
  deleteApp,
  type App,
} from "firebase-admin/app";

import {
  getFirestore,
  type Firestore,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";

import {
  executeGrowthSkillMutation,
} from "./executeMutation";

import {
  executeGrowthOrganizationMutation,
} from "../organization/executeMutation";

import type {
  GrowthSkillOperation,
} from "@/lib/validation/growth/skillMutations";

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const EMULATOR_HOST = testFirestoreHost;
const PREFIX = "growth-skills-test-";

const TIMESTAMP = "2026-12-16T12:00:00.000Z";
const OLDER = "2026-12-14T12:00:00.000Z";
const NEWER = "2026-12-15T12:00:00.000Z";

const describeEmulator =
  ENABLED ? describe : describe.skip;

describeEmulator("Skills Firestore integration", () => {
  let app: App | undefined;
  let database: Firestore;
  let originalHost: string | undefined;
  let configured = false;

  const users = new Set<string>();

  beforeAll(() => {
    originalHost =
      process.env.FIRESTORE_EMULATOR_HOST;

    if (
      originalHost !== undefined &&
      originalHost !== EMULATOR_HOST
    ) {
      throw new Error("Unsafe emulator host.");
    }

    process.env.FIRESTORE_EMULATOR_HOST =
      EMULATOR_HOST;

    configured = true;

    app = initializeApp(
      { projectId: PROJECT_ID },
      `growth-skills-integration-${randomUUID()}`,
    );

    database = getFirestore(app);

    if (app.options.projectId !== PROJECT_ID) {
      throw new Error("Unsafe emulator project.");
    }
  });

  afterEach(async () => {
    if (!database || !configured) {
      return;
    }

    if (
      app?.options.projectId !== PROJECT_ID ||
      process.env.FIRESTORE_EMULATOR_HOST !== EMULATOR_HOST
    ) {
      throw new Error("Unsafe cleanup environment.");
    }

    for (const userId of users) {
      if (!userId.startsWith(PREFIX)) {
        throw new Error("Unsafe test user.");
      }

      for (const name of [
        COLLECTIONS.GROWTH_SKILLS,
        COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
        COLLECTIONS.GROWTH_RECORD_REVISIONS,
        COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
        COLLECTIONS.GROWTH_DOMAINS,
        COLLECTIONS.GROWTH_CATEGORIES,
        COLLECTIONS.GROWTH_TAGS,
        COLLECTIONS.GROWTH_UNIQUE_KEYS,
        COLLECTIONS.GROWTH_METADATA,
      ]) {
        const snapshot =
          await collection(userId, name).get();

        if (!snapshot.empty) {
          const batch = database.batch();

          for (const document of snapshot.docs) {
            batch.delete(document.ref);
          }

          await batch.commit();
        }
      }

      users.delete(userId);
    }
  }, 30000);

  afterAll(async () => {
    try {
      if (app) {
        await deleteApp(app);
      }
    } finally {
      if (configured) {
        if (originalHost === undefined) {
          delete process.env.FIRESTORE_EMULATOR_HOST;
        } else {
          process.env.FIRESTORE_EMULATOR_HOST =
            originalHost;
        }
      }
    }
  });

  function user(): string {
    const id = `${PREFIX}${randomUUID()}`;
    users.add(id);
    return id;
  }

  function collection(
    userId: string,
    name: string,
  ) {
    return database
      .collection(COLLECTIONS.USERS)
      .doc(userId)
      .collection(name);
  }

  function mutate(
    userId: string,
    operationType: GrowthSkillOperation,
    payload: object,
    operationId = randomUUID(),
    timestamp = TIMESTAMP,
  ) {
    return executeGrowthSkillMutation(
      {
        userId,
        request: {
          operationId,
          operationType,
          payload,
        },
      },
      {
        database,
        createTimestamp: () => timestamp,
      },
    );
  }

  async function createSkill(
    userId: string,
    payload: object = {},
  ) {
    return mutate(
      userId,
      "skill.createSkill",
      {
        title: "TypeScript",
        ...payload,
      },
    );
  }

  async function skill(
    userId: string,
    id: string,
  ) {
    const snapshot = await collection(
      userId,
      COLLECTIONS.GROWTH_SKILLS,
    ).doc(id).get();

    return snapshot.data();
  }

  async function assessment(
    userId: string,
    id: string,
  ) {
    const snapshot = await collection(
      userId,
      COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
    ).doc(id).get();

    return snapshot.data();
  }

  async function count(
    userId: string,
    name: string,
  ): Promise<number> {
    return (await collection(userId, name).get()).size;
  }

  function record(
    userId: string,
    skillId: string,
    proficiency: number,
    assessedAt = NEWER,
    operationId = randomUUID(),
  ) {
    return mutate(
      userId,
      "skill.recordAssessment",
      {
        skillId,
        proficiency,
        assessedAt,
      },
      operationId,
    );
  }

  function organizationMutation(
    userId: string,
    operationType: string,
    payload: object,
    operationId = randomUUID(),
  ) {
    return executeGrowthOrganizationMutation(
      {
        userId,
        request: {
          operationId,
          operationType,
          payload,
        },
      },
      {
        database,
        createTimestamp: () => TIMESTAMP,
        generateEntityId: () => randomUUID(),
      },
    );
  }

  /* =====================================================
     Skill definitions
  ===================================================== */

  it("creates a canonical unassessed skill", async () => {
    const owner = user();

    const result = await createSkill(owner, {
      title: "  TypeScript  ",
      targetProficiency: 5,
    });

    expect(result).toMatchObject({
      version: 1,
      changed: true,
    });

    expect(await skill(owner, result.entityId))
      .toMatchObject({
        id: result.entityId,
        userId: owner,
        title: "TypeScript",
        normalizedTitle: "typescript",
        currentProficiency: 0,
        targetProficiency: 5,
        favorite: false,
        tagIds: [],
        dependencyIds: [],
        version: 1,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      });

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);
  });

  it("updates editable fields and clears optional fields", async () => {
    const owner = user();

    const created = await createSkill(owner, {
      description: "Original description",
      targetProficiency: 4,
    });

    const result = await mutate(
      owner,
      "skill.updateSkill",
      {
        entityId: created.entityId,
        expectedVersion: 1,
        changes: {
          title: "Advanced TypeScript",
          description: null,
          targetProficiency: null,
          favorite: true,
        },
      },
    );

    expect(result.version).toBe(2);

    const stored = await skill(
      owner,
      created.entityId,
    );

    expect(stored).toMatchObject({
      title: "Advanced TypeScript",
      normalizedTitle: "advanced typescript",
      favorite: true,
      currentProficiency: 0,
      version: 2,
    });

    expect(stored).not.toHaveProperty("description");
    expect(stored).not.toHaveProperty("targetProficiency");
  });

  it("preserves version and entity data for unchanged updates", async () => {
    const owner = user();
    const created = await createSkill(owner);

    const before = await skill(owner, created.entityId);

    const result = await mutate(
      owner,
      "skill.updateSkill",
      {
        entityId: created.entityId,
        expectedVersion: 1,
        changes: { title: "TypeScript" },
      },
    );

    expect(result).toEqual({
      entityId: created.entityId,
      version: 1,
      changed: false,
    });

    expect(await skill(owner, created.entityId))
      .toEqual(before);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(2);
  });

  it("archives and restores without discarding history", async () => {
    const owner = user();
    const created = await createSkill(owner);

    await record(owner, created.entityId, 3);

    await mutate(owner, "skill.archiveSkill", {
      entityId: created.entityId,
      expectedVersion: 2,
    });

    expect(await skill(owner, created.entityId))
      .toMatchObject({
        archivedAt: TIMESTAMP,
        currentProficiency: 3,
        version: 3,
      });

    await expect(
      record(owner, created.entityId, 4),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    await expect(
      mutate(owner, "skill.updateSkill", {
        entityId: created.entityId,
        expectedVersion: 3,
        changes: { favorite: true },
      }),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    await mutate(owner, "skill.restoreSkill", {
      entityId: created.entityId,
      expectedVersion: 3,
    });

    const restored = await skill(
      owner,
      created.entityId,
    );

    expect(restored).not.toHaveProperty("archivedAt");

    expect(restored).toMatchObject({
      version: 4,
      currentProficiency: 3,
    });

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
    )).toBe(1);
  });

  it("rejects stale versions without creating receipts", async () => {
    const owner = user();
    const created = await createSkill(owner);

    await expect(
      mutate(owner, "skill.updateSkill", {
        entityId: created.entityId,
        expectedVersion: 2,
        changes: { favorite: true },
      }),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);
  });

  /* =====================================================
     Associations and dependencies
  ===================================================== */

  it("rejects missing organization and tag references", async () => {
    const owner = user();

    for (const payload of [
      {
        organization: {
          kind: "domain",
          id: "missing-domain",
        },
      },
      { tagIds: ["missing-tag"] },
    ]) {
      await expect(
        createSkill(owner, payload),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });
    }

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_SKILLS,
    )).toBe(0);
  });

  it("validates organization availability and preserves archived associations", async () => {
    const owner = user();

    const domain = await organizationMutation(
      owner,
      "organization.createDomain",
      {
        name: "Professional development",
        color: "#123456",
        order: 0,
      },
    );

    const organization = {
      kind: "domain",
      id: domain.entityId,
    };

    const created = await createSkill(owner, {
      organization,
    });

    await organizationMutation(
      owner,
      "organization.archiveDomain",
      {
        entityId: domain.entityId,
        expectedVersion: 1,
      },
    );

    await expect(
      createSkill(owner, { organization }),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    await mutate(owner, "skill.updateSkill", {
      entityId: created.entityId,
      expectedVersion: 1,
      changes: { favorite: true },
    });

    expect(await skill(owner, created.entityId))
      .toMatchObject({
        organization,
        favorite: true,
      });
  });

  it("rejects new category associations beneath archived ancestors", async () => {
    const owner = user();

    const domain = await organizationMutation(
      owner,
      "organization.createDomain",
      {
        name: "Professional development",
        color: "#123456",
        order: 0,
      },
    );

    const category = await organizationMutation(
      owner,
      "organization.createCategory",
      {
        domainId: domain.entityId,
        name: "Software development",
        order: 0,
      },
    );

    const organization = {
      kind: "category",
      id: category.entityId,
    };

    const associated = await createSkill(owner, {
      organization,
    });

    const unassociated = await createSkill(owner, {
      title: "JavaScript",
    });

    await organizationMutation(
      owner,
      "organization.archiveDomain",
      {
        entityId: domain.entityId,
        expectedVersion: 1,
      },
    );

    const before = await skill(
      owner,
      unassociated.entityId,
    );

    const receiptsBefore = await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    );

    await expect(
      createSkill(owner, { organization }),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    await expect(
      mutate(owner, "skill.updateSkill", {
        entityId: unassociated.entityId,
        expectedVersion: 1,
        changes: { organization },
      }),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    expect(await skill(owner, unassociated.entityId))
      .toEqual(before);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_SKILLS,
    )).toBe(2);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(receiptsBefore);

    await mutate(owner, "skill.updateSkill", {
      entityId: associated.entityId,
      expectedVersion: 1,
      changes: {
        organization,
        favorite: true,
      },
    });

    expect(await skill(owner, associated.entityId))
      .toMatchObject({
        organization,
        favorite: true,
        version: 2,
      });

    await organizationMutation(
      owner,
      "organization.restoreDomain",
      {
        entityId: domain.entityId,
        expectedVersion: 2,
      },
    );

    await mutate(owner, "skill.updateSkill", {
      entityId: unassociated.entityId,
      expectedVersion: 1,
      changes: { organization },
    });

    expect(await skill(owner, unassociated.entityId))
      .toMatchObject({
        organization,
        version: 2,
      });
  }, 60000);

  it("rejects newly assigned archived tags while preserving existing associations", async () => {
    const owner = user();

    const tag = await organizationMutation(
      owner,
      "organization.createTag",
      {
        name: "Frontend",
        color: "#123456",
      },
    );

    const tagIds = [tag.entityId];

    const associated = await createSkill(owner, {
      tagIds,
    });

    const unassociated = await createSkill(owner, {
      title: "JavaScript",
    });

    await organizationMutation(
      owner,
      "organization.archiveTag",
      {
        entityId: tag.entityId,
        expectedVersion: 1,
      },
    );

    const before = await skill(
      owner,
      unassociated.entityId,
    );

    const receiptsBefore = await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    );

    await expect(
      createSkill(owner, { tagIds }),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    await expect(
      mutate(owner, "skill.updateSkill", {
        entityId: unassociated.entityId,
        expectedVersion: 1,
        changes: { tagIds },
      }),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    expect(await skill(owner, unassociated.entityId))
      .toEqual(before);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_SKILLS,
    )).toBe(2);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(receiptsBefore);

    await mutate(owner, "skill.updateSkill", {
      entityId: associated.entityId,
      expectedVersion: 1,
      changes: {
        tagIds,
        favorite: true,
      },
    });

    expect(await skill(owner, associated.entityId))
      .toMatchObject({
        tagIds,
        favorite: true,
        version: 2,
      });

    await mutate(owner, "skill.updateSkill", {
      entityId: associated.entityId,
      expectedVersion: 2,
      changes: { tagIds: [] },
    });

    expect(await skill(owner, associated.entityId))
      .toMatchObject({
        tagIds: [],
        version: 3,
      });

    await expect(
      mutate(owner, "skill.updateSkill", {
        entityId: associated.entityId,
        expectedVersion: 3,
        changes: { tagIds },
      }),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    await organizationMutation(
      owner,
      "organization.restoreTag",
      {
        entityId: tag.entityId,
        expectedVersion: 2,
      },
    );

    await mutate(owner, "skill.updateSkill", {
      entityId: associated.entityId,
      expectedVersion: 3,
      changes: { tagIds },
    });

    expect(await skill(owner, associated.entityId))
      .toMatchObject({
        tagIds,
        version: 4,
      });
  }, 60000);

  it("rejects missing and newly archived dependencies", async () => {
    const owner = user();

    await expect(
      createSkill(owner, {
        dependencyIds: ["missing-skill"],
      }),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    const prerequisite = await createSkill(owner);

    await mutate(owner, "skill.archiveSkill", {
      entityId: prerequisite.entityId,
      expectedVersion: 1,
    });

    await expect(
      createSkill(owner, {
        dependencyIds: [prerequisite.entityId],
      }),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });
  });

  it("rejects self-references and indirect dependency cycles", async () => {
    const owner = user();

    const a = await createSkill(owner);

    const b = await createSkill(owner, {
      dependencyIds: [a.entityId],
    });

    const c = await createSkill(owner, {
      dependencyIds: [b.entityId],
    });

    for (const dependencyId of [
      a.entityId,
      c.entityId,
    ]) {
      await expect(
        mutate(owner, "skill.updateSkill", {
          entityId: a.entityId,
          expectedVersion: 1,
          changes: {
            dependencyIds: [dependencyId],
          },
        }),
      ).rejects.toMatchObject({
        code: "DEPENDENCY_CYCLE",
      });
    }

    expect(await skill(owner, a.entityId))
      .toMatchObject({
        dependencyIds: [],
        version: 1,
      });
  });

  it("prevents concurrent dependency changes from introducing a cycle", async () => {
    const owner = user();

    const a = await createSkill(owner);
    const b = await createSkill(owner);

    const outcomes = await Promise.allSettled([
      mutate(owner, "skill.updateSkill", {
        entityId: a.entityId,
        expectedVersion: 1,
        changes: {
          dependencyIds: [b.entityId],
        },
      }),

      mutate(owner, "skill.updateSkill", {
        entityId: b.entityId,
        expectedVersion: 1,
        changes: {
          dependencyIds: [a.entityId],
        },
      }),
    ]);

    expect(outcomes.filter(
      (result) => result.status === "fulfilled",
    )).toHaveLength(1);

    const rejected = outcomes.find(
      (result) => result.status === "rejected",
    );

    expect(rejected).toMatchObject({
      status: "rejected",
      reason: { code: "DEPENDENCY_CYCLE" },
    });

    const storedA = await skill(owner, a.entityId);
    const storedB = await skill(owner, b.entityId);

    expect(
      storedA?.dependencyIds.length +
      storedB?.dependencyIds.length,
    ).toBe(1);
  }, 60000);

  /* =====================================================
     Assessment history and proficiency
  ===================================================== */

  it("records an assessment, revision and proficiency atomically", async () => {
    const owner = user();
    const created = await createSkill(owner);

    const result = await record(
      owner,
      created.entityId,
      3,
    );

    const stored = await assessment(
      owner,
      result.entityId,
    );

    expect(stored).toMatchObject({
      skillId: created.entityId,
      proficiency: 3,
      status: "recorded",
      version: 1,
      revisionNumber: 1,
    });

    const revision = await collection(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    ).doc(stored?.currentRevisionId).get();

    expect(revision.data()).toMatchObject({
      entityType: "skill-assessment",
      entityId: result.entityId,
      action: "created",
      revisionNumber: 1,
      snapshot: {
        skillId: created.entityId,
        proficiency: 3,
        status: "recorded",
      },
    });

    expect(await skill(owner, created.entityId))
      .toMatchObject({
        currentProficiency: 3,
        currentAssessmentId: result.entityId,
        version: 2,
      });
  });

  it("preserves the latest proficiency when recording retrospective assessments", async () => {
    const owner = user();
    const created = await createSkill(owner);

    const latest = await record(
      owner,
      created.entityId,
      4,
      NEWER,
    );

    await record(
      owner,
      created.entityId,
      2,
      OLDER,
    );

    expect(await skill(owner, created.entityId))
      .toMatchObject({
        currentProficiency: 4,
        currentAssessmentId: latest.entityId,
        version: 3,
      });
  });

  it("corrects, voids and restores assessments with immutable revision history", async () => {
    const owner = user();
    const created = await createSkill(owner);

    const older = await record(
      owner,
      created.entityId,
      2,
      OLDER,
    );

    const latest = await record(
      owner,
      created.entityId,
      4,
      NEWER,
    );

    const initial = await assessment(
      owner,
      latest.entityId,
    );

    const revisions = collection(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    );

    const originalRevision = await revisions
      .doc(initial?.currentRevisionId).get();

    await mutate(owner, "skill.correctAssessment", {
      entityId: latest.entityId,
      expectedVersion: 1,
      changes: { proficiency: 5 },
      reason: "Corrected assessment",
    });

    expect(await skill(owner, created.entityId))
      .toMatchObject({
        currentProficiency: 5,
        version: 4,
      });

    const corrected = await assessment(
      owner,
      latest.entityId,
    );

    expect(await revisions
      .doc(corrected?.currentRevisionId)
      .get()
      .then((snapshot) => snapshot.data()))
      .toMatchObject({
        action: "corrected",
        revisionNumber: 2,
        previousRevisionId: initial?.currentRevisionId,
        reason: "Corrected assessment",
        snapshot: { proficiency: 5 },
      });

    await mutate(owner, "skill.voidAssessment", {
      entityId: latest.entityId,
      expectedVersion: 2,
    });

    expect(await skill(owner, created.entityId))
      .toMatchObject({
        currentProficiency: 2,
        currentAssessmentId: older.entityId,
        version: 5,
      });

    await mutate(owner, "skill.restoreAssessment", {
      entityId: latest.entityId,
      expectedVersion: 3,
    });

    expect(await skill(owner, created.entityId))
      .toMatchObject({
        currentProficiency: 5,
        currentAssessmentId: latest.entityId,
        version: 6,
      });

    expect(await assessment(owner, latest.entityId))
      .toMatchObject({
        revisionNumber: 4,
        version: 4,
        status: "recorded",
      });

    expect(await revisions
      .doc(originalRevision.id)
      .get()
      .then((snapshot) => snapshot.data()))
      .toEqual(originalRevision.data());

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    )).toBe(5);
  });

  it("returns to unassessed when all assessments are voided", async () => {
    const owner = user();
    const created = await createSkill(owner);

    const result = await record(
      owner,
      created.entityId,
      3,
    );

    await mutate(owner, "skill.voidAssessment", {
      entityId: result.entityId,
      expectedVersion: 1,
    });

    const stored = await skill(
      owner,
      created.entityId,
    );

    expect(stored?.currentProficiency).toBe(0);

    expect(stored)
      .not.toHaveProperty("currentAssessmentId");
  });

  it("does not create revisions for unchanged corrections", async () => {
    const owner = user();
    const created = await createSkill(owner);

    const result = await record(
      owner,
      created.entityId,
      3,
    );

    const before = await skill(
      owner,
      created.entityId,
    );

    const correction = await mutate(
      owner,
      "skill.correctAssessment",
      {
        entityId: result.entityId,
        expectedVersion: 1,
        changes: { proficiency: 3 },
      },
    );

    expect(correction).toMatchObject({
      version: 1,
      changed: false,
    });

    expect(await skill(owner, created.entityId))
      .toEqual(before);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    )).toBe(1);
  });

  it("allows historical corrections on archived skills", async () => {
    const owner = user();
    const created = await createSkill(owner);

    const result = await record(
      owner,
      created.entityId,
      3,
    );

    await mutate(owner, "skill.archiveSkill", {
      entityId: created.entityId,
      expectedVersion: 2,
    });

    await mutate(owner, "skill.correctAssessment", {
      entityId: result.entityId,
      expectedVersion: 1,
      changes: { proficiency: 4 },
    });

    expect(await skill(owner, created.entityId))
      .toMatchObject({
        archivedAt: TIMESTAMP,
        currentProficiency: 4,
        version: 4,
      });
  });

  it("rejects invalid assessment transitions", async () => {
    const owner = user();
    const created = await createSkill(owner);

    const result = await record(
      owner,
      created.entityId,
      3,
    );

    await expect(
      mutate(owner, "skill.restoreAssessment", {
        entityId: result.entityId,
        expectedVersion: 1,
      }),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    await mutate(owner, "skill.voidAssessment", {
      entityId: result.entityId,
      expectedVersion: 1,
    });

    await expect(
      mutate(owner, "skill.correctAssessment", {
        entityId: result.entityId,
        expectedVersion: 2,
        changes: { proficiency: 4 },
      }),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    await expect(
      mutate(owner, "skill.voidAssessment", {
        entityId: result.entityId,
        expectedVersion: 2,
      }),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    )).toBe(2);
  });

  it("serializes concurrent assessments without losing proficiency updates", async () => {
    const owner = user();
    const created = await createSkill(owner);

    const [, latest] = await Promise.all([
      record(owner, created.entityId, 2, OLDER),
      record(owner, created.entityId, 5, NEWER),
    ]);

    expect(await skill(owner, created.entityId))
      .toMatchObject({
        currentProficiency: 5,
        currentAssessmentId: latest.entityId,
        version: 3,
      });

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
    )).toBe(2);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    )).toBe(2);
  }, 60000);

  it("preserves concurrent assessments with independently generated timestamps", async () => {
    const owner = user();
    const created = await createSkill(owner);

    let clock = Date.parse(TIMESTAMP);

    function recordWithClock(
      proficiency: number,
      assessedAt: string,
    ) {
      return executeGrowthSkillMutation(
        {
          userId: owner,
          request: {
            operationId: randomUUID(),
            operationType: "skill.recordAssessment",
            payload: {
              skillId: created.entityId,
              proficiency,
              assessedAt,
            },
          },
        },
        {
          database,
          createTimestamp: () =>
            new Date(++clock).toISOString(),
        },
      );
    }

    const [older, latest] = await Promise.all([
      recordWithClock(2, OLDER),
      recordWithClock(5, NEWER),
    ]);

    expect(older.entityId).not.toBe(latest.entityId);

    expect(await skill(owner, created.entityId))
      .toMatchObject({
        currentProficiency: 5,
        currentAssessmentId: latest.entityId,
        version: 3,
      });

    const first = await assessment(
      owner,
      older.entityId,
    );

    const second = await assessment(
      owner,
      latest.entityId,
    );

    expect(first?.createdAt)
      .not.toBe(second?.createdAt);

    const stored = await skill(
      owner,
      created.entityId,
    );

    expect(stored?.updatedAt).toBe(
      [first?.updatedAt, second?.updatedAt]
        .sort()
        .at(-1),
    );

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
    )).toBe(2);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    )).toBe(2);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(3);
  }, 60000);

  /* =====================================================
     Receipts and ownership
  ===================================================== */

  it("replays skill creation without duplicating entities", async () => {
    const owner = user();
    const operationId = randomUUID();

    const first = await mutate(
      owner,
      "skill.createSkill",
      { title: "TypeScript" },
      operationId,
    );

    const replay = await mutate(
      owner,
      "skill.createSkill",
      { title: "TypeScript" },
      operationId,
    );

    expect(replay).toEqual(first);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_SKILLS,
    )).toBe(1);

    await expect(
      mutate(
        owner,
        "skill.createSkill",
        { title: "JavaScript" },
        operationId,
      ),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });
  });

  it("replays assessment recording without duplicating history", async () => {
    const owner = user();
    const created = await createSkill(owner);
    const operationId = randomUUID();

    const first = await record(
      owner,
      created.entityId,
      3,
      NEWER,
      operationId,
    );

    const replay = await record(
      owner,
      created.entityId,
      3,
      NEWER,
      operationId,
    );

    expect(replay).toEqual(first);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    )).toBe(1);

    expect(await skill(owner, created.entityId))
      .toMatchObject({ version: 2 });
  });

  it("rejects cross-workspace receipt conflicts in both directions", async () => {
    const owner = user();

    const organizationId = randomUUID();
    const skillId = randomUUID();

    await organizationMutation(
      owner,
      "organization.createDomain",
      {
        name: "Professional development",
        color: "#123456",
        order: 0,
      },
      organizationId,
    );

    await expect(
      mutate(
        owner,
        "skill.createSkill",
        { title: "TypeScript" },
        organizationId,
      ),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    await mutate(
      owner,
      "skill.createSkill",
      { title: "TypeScript" },
      skillId,
    );

    await expect(
      organizationMutation(
        owner,
        "organization.createDomain",
        {
          name: "Personal development",
          color: "#654321",
          order: 1,
        },
        skillId,
      ),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(2);
  });

  it("isolates skills, assessments and receipts between users", async () => {
    const owner = user();
    const outsider = user();

    const operationId = randomUUID();

    const created = await mutate(
      owner,
      "skill.createSkill",
      { title: "TypeScript" },
      operationId,
    );

    const recorded = await record(
      owner,
      created.entityId,
      3,
    );

    await expect(
      mutate(outsider, "skill.updateSkill", {
        entityId: created.entityId,
        expectedVersion: 2,
        changes: { favorite: true },
      }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await expect(
      record(outsider, created.entityId, 5),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    await expect(
      mutate(outsider, "skill.voidAssessment", {
        entityId: recorded.entityId,
        expectedVersion: 1,
      }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const independent = await mutate(
      outsider,
      "skill.createSkill",
      { title: "JavaScript" },
      operationId,
    );

    expect(independent.entityId)
      .not.toBe(created.entityId);

    expect(await skill(owner, created.entityId))
      .toMatchObject({
        currentProficiency: 3,
        favorite: false,
        version: 2,
      });
  });

  /* =====================================================
     Integrity and atomic rollback
  ===================================================== */

  it("rejects future assessments without partial writes", async () => {
    const owner = user();
    const created = await createSkill(owner);

    const before = await skill(
      owner,
      created.entityId,
    );

    await expect(
      record(
        owner,
        created.entityId,
        3,
        "2026-12-17T12:00:00.000Z",
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(await skill(owner, created.entityId))
      .toEqual(before);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
    )).toBe(0);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    )).toBe(0);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);
  });

  it("rolls back staged assessment writes when the parent timestamp cannot advance", async () => {
    const owner = user();
    const created = await createSkill(owner);

    const before = await skill(
      owner,
      created.entityId,
    );

    await expect(
      mutate(
        owner,
        "skill.recordAssessment",
        {
          skillId: created.entityId,
          proficiency: 3,
          assessedAt: OLDER,
        },
        randomUUID(),
        NEWER,
      ),
    ).rejects.toThrow();

    expect(await skill(owner, created.entityId))
      .toEqual(before);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
    )).toBe(0);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    )).toBe(0);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);
  });

  it("rejects inconsistent current revision snapshots", async () => {
    const owner = user();
    const created = await createSkill(owner);

    const result = await record(
      owner,
      created.entityId,
      3,
    );

    const stored = await assessment(
      owner,
      result.entityId,
    );

    await collection(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    ).doc(stored?.currentRevisionId).update({
      "snapshot.proficiency": 5,
    });

    await expect(
      mutate(owner, "skill.correctAssessment", {
        entityId: result.entityId,
        expectedVersion: 1,
        changes: { proficiency: 4 },
      }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(await assessment(owner, result.entityId))
      .toEqual(stored);

    expect(await skill(owner, created.entityId))
      .toMatchObject({
        currentProficiency: 3,
        version: 2,
      });
  });
});
