import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_INITIAL_ENTITY_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  growthCareerHistorySchema,
  growthCareerHistoryRevisionSchema,
} from "@/lib/validation/growth/career";

import {
  growthCreateCareerHistoryPayloadSchema,
  growthCareerHistoryChangesSchema,
} from "@/lib/validation/growth/careerMutations";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  prepareGrowthCareerHistoryCreation,
  prepareGrowthCareerHistoryCorrection,
  prepareGrowthCareerHistoryVoid,
  prepareGrowthCareerHistoryRestore,
  assertGrowthCareerHistoryRevisionIntegrity,
} from "./careerHistoryPreparation";

/* =========================================================
   Fixtures
========================================================= */

const USER_ID = "user-001";

const TIMESTAMP =
  "2026-12-17T19:00:00.000Z";

const LATER_TIMESTAMP =
  "2026-12-17T20:00:00.000Z";

const CONTEXT: Readonly<{
  userId: string;
  timestamp: string;
}> = Object.freeze({
  userId: USER_ID,
  timestamp: TIMESTAMP,
});

function creationInput(
  overrides: Record<string, unknown> = {},
) {
  return {
    entityId: "history-001",
    revisionId: "revision-001",
    operationId: "operation-001",

    payload:
      growthCreateCareerHistoryPayloadSchema.parse({
        title: "Software Developer",
        experienceType: "employment",
        ...overrides,
      }),
  };
}

function populatedInput() {
  return creationInput({
    organizationName: "Example Company",
    location: "Remote",

    startDate: {
      precision: "month",
      value: "2022-05",
    },

    endDate: {
      precision: "day",
      value: "2025-09-01",
    },

    isCurrent: false,

    responsibilities: "Develop applications",
    accomplishments: "Delivered projects",
    notes: "Historical notes",

    organization: {
      kind: "domain",
      id: "domain-001",
    },

    directionIds: ["direction-001"],
    roleIds: ["role-001"],
    skillIds: ["skill-001"],
    tagIds: ["tag-001"],

    reason: "Initial historical record",
  });
}

function integrityInput(
  input = populatedInput(),
) {
  const result =
    prepareGrowthCareerHistoryCreation(
      CONTEXT,
      input,
    );

  return {
    documentId: input.entityId,
    revisionDocumentId: input.revisionId,
    entity: result.entity,
    revision: result.revision,
  };
}

function expectIntegrityError(
  operation: () => unknown,
): void {
  expect(operation).toThrow(
    expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }),
  );
}

/* =========================================================
   Initial historical preparation
========================================================= */

describe("Career history creation preparation", () => {
  it("prepares minimal canonical historical documents", () => {
    const input = creationInput();

    const result =
      prepareGrowthCareerHistoryCreation(
        CONTEXT,
        input,
      );

    const snapshot = {
      title: "Software Developer",
      experienceType: "employment",
      isCurrent: false,
      directionIds: [],
      roleIds: [],
      skillIds: [],
      tagIds: [],
      status: "recorded",
    };

    const entity = {
      id: input.entityId,
      userId: USER_ID,
      schemaVersion: GROWTH_SCHEMA_VERSION,
      version: GROWTH_INITIAL_ENTITY_VERSION,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,

      ...snapshot,

      currentRevisionId: input.revisionId,
      revisionNumber: 1,
    };

    const revision = {
      id: input.revisionId,
      userId: USER_ID,
      schemaVersion: GROWTH_SCHEMA_VERSION,
      entityType: "career-history",
      entityId: input.entityId,
      operationId: input.operationId,
      recordedAt: TIMESTAMP,
      action: "created",
      revisionNumber: 1,
      snapshot,
    };

    expect(result).toStrictEqual({
      entity,
      revision,
      changed: true,
      entityDocument: entity,
      revisionDocument: revision,
    });
  });

  it("prepares fully populated historical documents", () => {
    const input = populatedInput();

    const result =
      prepareGrowthCareerHistoryCreation(
        CONTEXT,
        input,
      );

    const { reason, ...fields } = input.payload;

    expect(result.revision.snapshot)
      .toStrictEqual({
        ...fields,
        status: "recorded",
      });

    expect(result.revision.reason).toBe(reason);

    expect(result.entityDocument)
      .toStrictEqual(result.entity);

    expect(result.revisionDocument)
      .toStrictEqual(result.revision);
  });

  it("returns canonical persistence documents", () => {
    const result =
      prepareGrowthCareerHistoryCreation(
        CONTEXT,
        populatedInput(),
      );

    expect(
      parseCanonicalGrowthDocument(
        result.entityDocument,
        growthCareerHistorySchema,
      ),
    ).toStrictEqual(result.entity);

    expect(
      parseCanonicalGrowthDocument(
        result.revisionDocument,
        growthCareerHistoryRevisionSchema,
      ),
    ).toStrictEqual(result.revision);
  });

  it("omits absent optional revision metadata", () => {
    const result =
      prepareGrowthCareerHistoryCreation(
        CONTEXT,
        creationInput(),
      );

    for (const revision of [
      result.revision,
      result.revisionDocument,
    ]) {
      expect(revision).not.toHaveProperty("reason");

      expect(revision).not.toHaveProperty(
        "previousRevisionId",
      );
    }
  });

  it("keeps revision reasons outside historical snapshots", () => {
    const result =
      prepareGrowthCareerHistoryCreation(
        CONTEXT,
        populatedInput(),
      );

    expect(result.revision.reason)
      .toBe("Initial historical record");

    expect(result.entity)
      .not.toHaveProperty("reason");

    expect(result.entityDocument)
      .not.toHaveProperty("reason");

    expect(result.revision.snapshot)
      .not.toHaveProperty("reason");
  });

  it.each([
    {
      precision: "year",
      value: "2022",
    },
    {
      precision: "month",
      value: "2022-05",
    },
    {
      precision: "day",
      value: "2022-05-15",
    },
  ])("preserves $precision date precision", (startDate) => {
    const result =
      prepareGrowthCareerHistoryCreation(
        CONTEXT,
        creationInput({ startDate }),
      );

    expect(result.entity.startDate)
      .toStrictEqual(startDate);

    expect(result.revision.snapshot.startDate)
      .toStrictEqual(startDate);

    expect(result.entityDocument.startDate)
      .toStrictEqual(startDate);
  });

  it("preserves unknown dates as absent fields", () => {
    const result =
      prepareGrowthCareerHistoryCreation(
        CONTEXT,
        creationInput(),
      );

    for (const document of [
      result.entity,
      result.entityDocument,
      result.revision.snapshot,
    ]) {
      expect(document).not.toHaveProperty("startDate");
      expect(document).not.toHaveProperty("endDate");
    }
  });

  it("supports current employment", () => {
    const result =
      prepareGrowthCareerHistoryCreation(
        CONTEXT,
        creationInput({
          isCurrent: true,

          startDate: {
            precision: "month",
            value: "2025-01",
          },
        }),
      );

    expect(result.entity.isCurrent).toBe(true);

    expect(result.revision.snapshot.isCurrent)
      .toBe(true);

    expect(result.entity)
      .not.toHaveProperty("endDate");

    expect(result.revision.snapshot)
      .not.toHaveProperty("endDate");
  });

  it("uses trusted execution identifiers", () => {
    const result =
      prepareGrowthCareerHistoryCreation(
        {
          userId: "another-user",
          timestamp: LATER_TIMESTAMP,
        },
        {
          ...creationInput(),
          entityId: "another-history",
          revisionId: "another-revision",
          operationId: "another-operation",
        },
      );

    expect(result.entity).toMatchObject({
      id: "another-history",
      userId: "another-user",
      createdAt: LATER_TIMESTAMP,
      updatedAt: LATER_TIMESTAMP,
      currentRevisionId: "another-revision",
    });

    expect(result.revision).toMatchObject({
      id: "another-revision",
      entityId: "another-history",
      userId: "another-user",
      operationId: "another-operation",
      recordedAt: LATER_TIMESTAMP,
    });
  });

  it("does not mutate creation inputs", () => {
    const input = populatedInput();
    const original = structuredClone(input);

    prepareGrowthCareerHistoryCreation(
      CONTEXT,
      input,
    );

    expect(input).toStrictEqual(original);
  });

  it("returns isolated entity and revision snapshots", () => {
    const input = populatedInput();
    const original = structuredClone(input);

    const result =
      prepareGrowthCareerHistoryCreation(
        CONTEXT,
        input,
      );

    const revisionBefore =
      structuredClone(result.revision);

    const entityDocumentBefore =
      structuredClone(result.entityDocument);

    const revisionDocumentBefore =
      structuredClone(result.revisionDocument);

    result.entity.directionIds.push("direction-new");
    result.entity.roleIds.push("role-new");
    result.entity.skillIds.push("skill-new");
    result.entity.tagIds.push("tag-new");

    expect(result.revision)
      .toStrictEqual(revisionBefore);

    expect(result.entityDocument)
      .toStrictEqual(entityDocumentBefore);

    expect(result.revisionDocument)
      .toStrictEqual(revisionDocumentBefore);

    expect(input).toStrictEqual(original);
  });

  it("isolates revision snapshot mutations", () => {
    const result =
      prepareGrowthCareerHistoryCreation(
        CONTEXT,
        populatedInput(),
      );

    const entityBefore =
      structuredClone(result.entity);

    const revisionDocumentBefore =
      structuredClone(result.revisionDocument);

    result.revision.snapshot.skillIds.push(
      "skill-new",
    );

    expect(result.entity)
      .toStrictEqual(entityBefore);

    expect(result.revisionDocument)
      .toStrictEqual(revisionDocumentBefore);
  });

  it("produces deterministic independent results", () => {
    const input = populatedInput();

    const first =
      prepareGrowthCareerHistoryCreation(
        CONTEXT,
        input,
      );

    const second =
      prepareGrowthCareerHistoryCreation(
        CONTEXT,
        input,
      );

    expect(first).toStrictEqual(second);

    expect(first.entity).not.toBe(second.entity);

    expect(first.revision).not.toBe(second.revision);

    expect(first.entityDocument)
      .not.toBe(second.entityDocument);

    expect(first.revisionDocument)
      .not.toBe(second.revisionDocument);
  });
});

/* =========================================================
   Current historical revision integrity
========================================================= */

describe("Career history current revision integrity", () => {
  it("accepts minimal canonical historical state", () => {
    expect(() =>
      assertGrowthCareerHistoryRevisionIntegrity(
        CONTEXT,
        integrityInput(creationInput()),
      ),
    ).not.toThrow();
  });

  it("accepts fully populated canonical historical state", () => {
    expect(() =>
      assertGrowthCareerHistoryRevisionIntegrity(
        CONTEXT,
        integrityInput(),
      ),
    ).not.toThrow();
  });

  it("rejects unexpected authoritative entity identity", () => {
    expectIntegrityError(() =>
      assertGrowthCareerHistoryRevisionIntegrity(
        CONTEXT,
        {
          ...integrityInput(),
          documentId: "unexpected-history",
        },
      ),
    );
  });

  it("rejects unexpected authoritative revision identity", () => {
    expectIntegrityError(() =>
      assertGrowthCareerHistoryRevisionIntegrity(
        CONTEXT,
        {
          ...integrityInput(),
          revisionDocumentId: "unexpected-revision",
        },
      ),
    );
  });

  it("rejects unexpected context ownership", () => {
    expectIntegrityError(() =>
      assertGrowthCareerHistoryRevisionIntegrity(
        {
          userId: "another-user",
        },
        integrityInput(),
      ),
    );
  });

  it.each([
    { id: "another-history" },
    { userId: "another-user" },
    { schemaVersion: 999 },
    { currentRevisionId: "another-revision" },
    { version: 2 },
    { revisionNumber: 2 },
    { updatedAt: LATER_TIMESTAMP },
    { title: "Different title" },
    { organizationName: "Different company" },
    { location: "Different location" },
    { responsibilities: "Different responsibilities" },
    { accomplishments: "Different accomplishments" },
    { notes: "Different notes" },
    { directionIds: ["another-direction"] },
    { roleIds: ["another-role"] },
    { skillIds: ["another-skill"] },
    { tagIds: ["another-tag"] },
    {
      organization: {
        kind: "domain",
        id: "another-domain",
      },
    },
    {
      startDate: {
        precision: "month",
        value: "2023-01",
      },
    },
    {
      endDate: {
        precision: "day",
        value: "2025-10-01",
      },
    },
  ])("rejects inconsistent entity fields %j", (overrides) => {
    const input = integrityInput();

    expectIntegrityError(() =>
      assertGrowthCareerHistoryRevisionIntegrity(
        CONTEXT,
        {
          ...input,
          entity: {
            ...input.entity,
            ...overrides,
          } as typeof input.entity,
        },
      ),
    );
  });

  it.each([
    { id: "another-revision" },
    { userId: "another-user" },
    { schemaVersion: 999 },
    { entityId: "another-history" },
    { entityType: "skill-assessment" },
    { recordedAt: LATER_TIMESTAMP },
    { revisionNumber: 2 },
    { previousRevisionId: "unexpected-predecessor" },
    { reason: undefined },
    { action: "voided" },
  ])("rejects inconsistent revision fields %j", (overrides) => {
    const input = integrityInput();

    expectIntegrityError(() =>
      assertGrowthCareerHistoryRevisionIntegrity(
        CONTEXT,
        {
          ...input,
          revision: {
            ...input.revision,
            ...overrides,
          } as typeof input.revision,
        },
      ),
    );
  });

  it.each([
    { title: "Different title" },
    { experienceType: "invalid" },
    { status: "voided" },
    { organizationName: "Different company" },
    { location: "Different location" },
    { responsibilities: "Different responsibilities" },
    { accomplishments: "Different accomplishments" },
    { notes: "Different notes" },
    { directionIds: ["another-direction"] },
    { roleIds: ["another-role"] },
    { skillIds: ["another-skill"] },
    { tagIds: ["another-tag"] },
    { startDate: undefined },
    { endDate: undefined },
    {
      organization: {
        kind: "domain",
        id: "another-domain",
      },
    },
  ])("rejects inconsistent snapshot fields %j", (overrides) => {
    const input = integrityInput();

    expectIntegrityError(() =>
      assertGrowthCareerHistoryRevisionIntegrity(
        CONTEXT,
        {
          ...input,
          revision: {
            ...input.revision,
            snapshot: {
              ...input.revision.snapshot,
              ...overrides,
            } as typeof input.revision.snapshot,
          },
        },
      ),
    );
  });

  it("rejects mismatched entity and revision counters", () => {
    const input = integrityInput();

    expectIntegrityError(() =>
      assertGrowthCareerHistoryRevisionIntegrity(
        CONTEXT,
        {
          ...input,
          entity: {
            ...input.entity,
            version: 2,
          },
        },
      ),
    );
  });

  it("rejects an initial revision recorded after creation", () => {
    const input = integrityInput();

    expectIntegrityError(() =>
      assertGrowthCareerHistoryRevisionIntegrity(
        CONTEXT,
        {
          ...input,

          entity: {
            ...input.entity,
            updatedAt: LATER_TIMESTAMP,
          },

          revision: {
            ...input.revision,
            recordedAt: LATER_TIMESTAMP,
          },
        },
      ),
    );
  });

  it("rejects noncanonical entity fields", () => {
    const input = integrityInput();

    expectIntegrityError(() =>
      assertGrowthCareerHistoryRevisionIntegrity(
        CONTEXT,
        {
          ...input,
          entity: {
            ...input.entity,
            title: " Software Developer ",
          },
        },
      ),
    );
  });

  it("rejects noncanonical revision snapshot fields", () => {
    const input = integrityInput();

    expectIntegrityError(() =>
      assertGrowthCareerHistoryRevisionIntegrity(
        CONTEXT,
        {
          ...input,
          revision: {
            ...input.revision,
            snapshot: {
              ...input.revision.snapshot,
              title: " Software Developer ",
            },
          },
        },
      ),
    );
  });

  it("rejects unexpected entity fields", () => {
    const input = integrityInput();

    const entity = {
      ...input.entity,
      unexpected: true,
    };

    expectIntegrityError(() =>
      assertGrowthCareerHistoryRevisionIntegrity(
        CONTEXT,
        {
          ...input,
          entity,
        },
      ),
    );
  });

  it("rejects unexpected revision fields", () => {
    const input = integrityInput();

    const revision = {
      ...input.revision,
      unexpected: true,
    };

    expectIntegrityError(() =>
      assertGrowthCareerHistoryRevisionIntegrity(
        CONTEXT,
        {
          ...input,
          revision,
        },
      ),
    );
  });

  it("does not mutate authoritative historical state", () => {
    const input = integrityInput();
    const original = structuredClone(input);

    assertGrowthCareerHistoryRevisionIntegrity(
      CONTEXT,
      input,
    );

    expect(input).toStrictEqual(original);
  });
});

/* =========================================================
   Historical correction fixtures
========================================================= */

const CORRECTION_CONTEXT = Object.freeze({
  userId: USER_ID,
  timestamp: LATER_TIMESTAMP,
});

function correctionInput(
  changes: Record<string, unknown> = {
    title: "Senior Software Developer",
  },
) {
  const authoritative = integrityInput();

  return {
    ...authoritative,

    expectedVersion:
      authoritative.entity.version,

    newRevisionId: "revision-002",

    operationId: "operation-002",

    changes:
      growthCareerHistoryChangesSchema.parse(
        changes,
      ),
  };
}

function expectHistoryError(
  operation: () => unknown,
  code: string,
): void {
  expect(operation).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Historical correction preparation
========================================================= */

describe("Career history correction preparation", () => {
  it("prepares a canonical successor revision", () => {
    const input = correctionInput();

    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      );

    const expectedEntity = {
      ...input.entity,

      title: "Senior Software Developer",

      version: input.entity.version + 1,

      updatedAt: LATER_TIMESTAMP,

      currentRevisionId: input.newRevisionId,

      revisionNumber:
        input.entity.revisionNumber + 1,
    };

    const expectedRevision = {
      id: input.newRevisionId,

      userId: USER_ID,

      schemaVersion: GROWTH_SCHEMA_VERSION,

      entityType: "career-history",

      entityId: input.entity.id,

      operationId: input.operationId,

      recordedAt: LATER_TIMESTAMP,

      action: "corrected",

      revisionNumber:
        input.revision.revisionNumber + 1,

      previousRevisionId: input.revision.id,

      snapshot: {
        ...input.revision.snapshot,
        title: "Senior Software Developer",
      },
    };

    expect(result).toStrictEqual({
      entity: expectedEntity,
      revision: expectedRevision,
      changed: true,
      entityDocument: expectedEntity,
      revisionDocument: expectedRevision,
    });
  });

  it("produces independently canonical documents", () => {
    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        correctionInput(),
      );

    expect(result.changed).toBe(true);

    if (!result.changed) {
      throw new Error("Expected a changed correction.");
    }

    expect(
      parseCanonicalGrowthDocument(
        result.entityDocument,
        growthCareerHistorySchema,
      ),
    ).toStrictEqual(result.entity);

    expect(
      parseCanonicalGrowthDocument(
        result.revisionDocument,
        growthCareerHistoryRevisionSchema,
      ),
    ).toStrictEqual(result.revision);
  });

  it("preserves original entity identity and creation time", () => {
    const input = correctionInput();

    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      );

    expect(result.entity).toMatchObject({
      id: input.entity.id,
      userId: input.entity.userId,
      schemaVersion: input.entity.schemaVersion,
      createdAt: input.entity.createdAt,
    });
  });

  it("records the correction reason only on the revision", () => {
    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        {
          ...correctionInput(),
          reason: "Correcting historical job title",
        },
      );

    expect(result.revision?.reason)
      .toBe("Correcting historical job title");

    expect(result.entity)
      .not.toHaveProperty("reason");

    expect(result.revision?.snapshot)
      .not.toHaveProperty("reason");
  });

  it("does not inherit the predecessor reason", () => {
    const input = correctionInput();

    expect(input.revision.reason).toBeDefined();

    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      );

    expect(result.revision)
      .not.toHaveProperty("reason");
  });

  it.each([
    { title: "Updated title" },
    { organizationName: "Updated company" },
    { location: "Updated location" },
    { description: "Updated description" },
    { responsibilities: "Updated responsibilities" },
    { accomplishments: "Updated accomplishments" },
    { notes: "Updated notes" },
    { directionIds: ["direction-002"] },
    { roleIds: ["role-002"] },
    { skillIds: ["skill-002"] },
    { tagIds: ["tag-002"] },
    {
      organization: {
        kind: "domain",
        id: "domain-002",
      },
    },
    {
      startDate: {
        precision: "year",
        value: "2021",
      },
    },
    {
      endDate: {
        precision: "month",
        value: "2025-10",
      },
    },
  ])("corrects historical fields %j", (changes) => {
    const input = correctionInput(changes);

    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      );

    expect(result.changed).toBe(true);

    expect(result.entity)
      .toMatchObject(changes);

    expect(result.revision?.snapshot)
      .toMatchObject(changes);

    expect(result.entity.version)
      .toBe(input.entity.version + 1);

    expect(result.entity.revisionNumber)
      .toBe(input.entity.revisionNumber + 1);
  });

  it.each([
    "organizationName",
    "location",
    "startDate",
    "endDate",
    "responsibilities",
    "accomplishments",
    "notes",
    "organization",
  ])("removes optional field %s canonically", (field) => {
    const input = correctionInput({
      [field]: null,
    });

    expect(input.entity).toHaveProperty(field);

    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      );

    expect(result.changed).toBe(true);

    for (const document of [
      result.entity,
      result.entityDocument,
      result.revision?.snapshot,
    ]) {
      expect(document).not.toHaveProperty(field);
    }
  });

  it.each([
    "directionIds",
    "roleIds",
    "skillIds",
    "tagIds",
  ])("clears association array %s", (field) => {
    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        correctionInput({
          [field]: [],
        }),
      );

    expect(result.changed).toBe(true);

    expect(result.entity)
      .toHaveProperty(field, []);

    expect(result.revision?.snapshot)
      .toHaveProperty(field, []);
  });

  it("supports becoming a current experience", () => {
    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        correctionInput({
          isCurrent: true,
          endDate: null,
        }),
      );

    expect(result.changed).toBe(true);

    expect(result.entity.isCurrent).toBe(true);

    expect(result.entity)
      .not.toHaveProperty("endDate");

    expect(result.revision?.snapshot.isCurrent)
      .toBe(true);

    expect(result.revision?.snapshot)
      .not.toHaveProperty("endDate");
  });

  it("advances both counters once for multiple changes", () => {
    const input = correctionInput({
      title: "Updated title",
      notes: "Updated notes",
      location: "Updated location",
      skillIds: ["skill-002"],
    });

    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      );

    expect(result.entity.version)
      .toBe(input.entity.version + 1);

    expect(result.entity.revisionNumber)
      .toBe(input.entity.revisionNumber + 1);

    expect(result.revision?.revisionNumber)
      .toBe(result.entity.version);
  });

  it("supports equal canonical recording timestamps", () => {
    const input = correctionInput();

    const result =
      prepareGrowthCareerHistoryCorrection(
        CONTEXT,
        input,
      );

    expect(result.changed).toBe(true);

    expect(result.entity.updatedAt)
      .toBe(TIMESTAMP);

    expect(result.revision?.recordedAt)
      .toBe(TIMESTAMP);
  });
});

/* =========================================================
   Unchanged historical corrections
========================================================= */

describe("Unchanged career history corrections", () => {
  it.each([
    { title: "Software Developer" },
    { organizationName: "Example Company" },
    { location: "Remote" },
    { responsibilities: "Develop applications" },
    { accomplishments: "Delivered projects" },
    { notes: "Historical notes" },
    { description: null },
    { isCurrent: false },
    { experienceType: "employment" },
    { directionIds: ["direction-001"] },
    { roleIds: ["role-001"] },
    { skillIds: ["skill-001"] },
    { tagIds: ["tag-001"] },
    {
      organization: {
        kind: "domain",
        id: "domain-001",
      },
    },
    {
      startDate: {
        precision: "month",
        value: "2022-05",
      },
    },
    {
      endDate: {
        precision: "day",
        value: "2025-09-01",
      },
    },
  ])("does not persist unchanged fields %j", (changes) => {
    const input = correctionInput(changes);

    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      );

    expect(result).toStrictEqual({
      entity: input.entity,
      revision: null,
      changed: false,
      entityDocument: null,
      revisionDocument: null,
    });

    expect(result.entity).not.toBe(input.entity);
  });

  it("does not advance history for a reason accompanying unchanged fields", () => {
    const input = correctionInput({
      title: "Software Developer",
    });

    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        {
          ...input,
          reason: "Additional explanation",
        },
      );

    expect(result).toStrictEqual({
      entity: input.entity,
      revision: null,
      changed: false,
      entityDocument: null,
      revisionDocument: null,
    });
  });

  it("returns an isolated unchanged entity", () => {
    const input = correctionInput({
      title: "Software Developer",
    });

    const original = structuredClone(input);

    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      );

    result.entity.skillIds.push("skill-new");

    expect(input).toStrictEqual(original);
  });
});

/* =========================================================
   Correction integrity and concurrency
========================================================= */

describe("Career history correction integrity", () => {
  it.each([
    "Software Developer",
    "Updated title",
  ])("rejects stale versions for title %s", (title) => {
    const input = correctionInput({ title });

    expectHistoryError(
      () =>
        prepareGrowthCareerHistoryCorrection(
          CORRECTION_CONTEXT,
          {
            ...input,
            expectedVersion:
              input.entity.version + 1,
          },
        ),
      "VERSION_CONFLICT",
    );
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid expected version %s", (expectedVersion) => {
    expectHistoryError(
      () =>
        prepareGrowthCareerHistoryCorrection(
          CORRECTION_CONTEXT,
          {
            ...correctionInput(),
            expectedVersion,
          },
        ),
      "VALIDATION_FAILED",
    );
  });

  it("rejects unexpected entity identity", () => {
    expectIntegrityError(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        {
          ...correctionInput(),
          documentId: "unexpected-history",
        },
      ),
    );
  });

  it("rejects unexpected revision identity", () => {
    expectIntegrityError(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        {
          ...correctionInput(),
          revisionDocumentId: "unexpected-revision",
        },
      ),
    );
  });

  it("rejects unexpected ownership", () => {
    expectIntegrityError(() =>
      prepareGrowthCareerHistoryCorrection(
        {
          ...CORRECTION_CONTEXT,
          userId: "unexpected-user",
        },
        correctionInput(),
      ),
    );
  });

  it("rejects reuse of the current revision identifier", () => {
    const input = correctionInput();

    expectIntegrityError(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        {
          ...input,
          newRevisionId: input.revision.id,
        },
      ),
    );
  });

  it("rejects a mismatched current revision pointer", () => {
    const input = correctionInput();

    expectIntegrityError(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        {
          ...input,

          entity: {
            ...input.entity,
            currentRevisionId: "unexpected-revision",
          },
        },
      ),
    );
  });

  it("rejects corrupted predecessor snapshots", () => {
    const input = correctionInput();

    expectIntegrityError(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        {
          ...input,

          revision: {
            ...input.revision,

            snapshot: {
              ...input.revision.snapshot,
              title: "Corrupted title",
            },
          },
        },
      ),
    );
  });

  it.each([
    "Software Developer",
    "Updated title",
  ])("rejects backward timestamps for title %s", (title) => {
    expectIntegrityError(() =>
      prepareGrowthCareerHistoryCorrection(
        {
          userId: USER_ID,
          timestamp: "2026-12-16T19:00:00.000Z",
        },
        correctionInput({ title }),
      ),
    );
  });

  it("rejects a correction resulting in reversed dates", () => {
    expect(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        correctionInput({
          startDate: {
            precision: "year",
            value: "2026",
          },
        }),
      ),
    ).toThrow();
  });

  it("rejects a current experience retaining an end date", () => {
    expect(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        correctionInput({
          isCurrent: true,
        }),
      ),
    ).toThrow();
  });
});

/* =========================================================
   Correction immutability and isolation
========================================================= */

describe("Career history correction isolation", () => {
  it("does not mutate the entity, predecessor or changes", () => {
    const input = correctionInput({
      title: "Updated title",
      skillIds: ["skill-002"],
    });

    const original = structuredClone(input);

    prepareGrowthCareerHistoryCorrection(
      CORRECTION_CONTEXT,
      input,
    );

    expect(input).toStrictEqual(original);
  });

  it("isolates resulting entity arrays from all other documents", () => {
    const input = correctionInput({
      skillIds: ["skill-002"],
    });

    const original = structuredClone(input);

    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      );

    const revisionBefore =
      structuredClone(result.revision);

    const entityDocumentBefore =
      structuredClone(result.entityDocument);

    const revisionDocumentBefore =
      structuredClone(result.revisionDocument);

    result.entity.skillIds.push("skill-new");

    expect(result.revision)
      .toStrictEqual(revisionBefore);

    expect(result.entityDocument)
      .toStrictEqual(entityDocumentBefore);

    expect(result.revisionDocument)
      .toStrictEqual(revisionDocumentBefore);

    expect(input).toStrictEqual(original);
  });

  it("isolates successor snapshot arrays", () => {
    const input = correctionInput();

    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      );

    if (!result.changed) {
      throw new Error("Expected a changed correction.");
    }

    const entityBefore =
      structuredClone(result.entity);

    const revisionDocumentBefore =
      structuredClone(result.revisionDocument);

    const predecessorBefore =
      structuredClone(input.revision);

    result.revision.snapshot.skillIds.push(
      "skill-new",
    );

    expect(result.entity)
      .toStrictEqual(entityBefore);

    expect(result.revisionDocument)
      .toStrictEqual(revisionDocumentBefore);

    expect(input.revision)
      .toStrictEqual(predecessorBefore);
  });

  it("produces deterministic independent successors", () => {
    const input = correctionInput();

    const first =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      );

    const second =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      );

    expect(first).toStrictEqual(second);

    expect(first.entity).not.toBe(second.entity);

    expect(first.revision).not.toBe(second.revision);

    expect(first.entityDocument)
      .not.toBe(second.entityDocument);

    expect(first.revisionDocument)
      .not.toBe(second.revisionDocument);
  });
});

/* =========================================================
   Historical lifecycle fixtures
========================================================= */

const RESTORE_CONTEXT = Object.freeze({
  userId: USER_ID,
  timestamp: "2026-12-17T21:00:00.000Z",
});

function voidInput() {
  const authoritative = integrityInput();

  return {
    ...authoritative,

    expectedVersion:
      authoritative.entity.version,

    newRevisionId: "revision-002",

    operationId: "operation-002",
  };
}

function restoreInput() {
  const input = voidInput();

  const result =
    prepareGrowthCareerHistoryVoid(
      CORRECTION_CONTEXT,
      input,
    );

  return {
    documentId: result.entity.id,

    revisionDocumentId: result.revision.id,

    entity: result.entity,

    revision: result.revision,

    expectedVersion: result.entity.version,

    newRevisionId: "revision-003",

    operationId: "operation-003",
  };
}

/* =========================================================
   Historical void preparation
========================================================= */

describe("Career history void preparation", () => {
  it("prepares a canonical voided successor", () => {
    const input = voidInput();

    const result =
      prepareGrowthCareerHistoryVoid(
        CORRECTION_CONTEXT,
        input,
      );

    const expectedEntity = {
      ...input.entity,

      status: "voided",

      version: input.entity.version + 1,

      revisionNumber:
        input.entity.revisionNumber + 1,

      currentRevisionId: input.newRevisionId,

      updatedAt: LATER_TIMESTAMP,
    };

    const expectedRevision = {
      id: input.newRevisionId,

      userId: USER_ID,

      schemaVersion: GROWTH_SCHEMA_VERSION,

      entityType: "career-history",

      entityId: input.entity.id,

      operationId: input.operationId,

      recordedAt: LATER_TIMESTAMP,

      action: "voided",

      revisionNumber:
        input.revision.revisionNumber + 1,

      previousRevisionId: input.revision.id,

      snapshot: {
        ...input.revision.snapshot,
        status: "voided",
      },
    };

    expect(result).toStrictEqual({
      entity: expectedEntity,
      revision: expectedRevision,
      changed: true,
      entityDocument: expectedEntity,
      revisionDocument: expectedRevision,
    });
  });

  it("preserves all historical content", () => {
    const input = voidInput();

    const result =
      prepareGrowthCareerHistoryVoid(
        CORRECTION_CONTEXT,
        input,
      );

    expect(result.revision.snapshot)
      .toStrictEqual({
        ...input.revision.snapshot,
        status: "voided",
      });
  });

  it("records an optional void reason", () => {
    const result =
      prepareGrowthCareerHistoryVoid(
        CORRECTION_CONTEXT,
        {
          ...voidInput(),
          reason: "Duplicate historical record",
        },
      );

    expect(result.revision.reason)
      .toBe("Duplicate historical record");

    expect(result.entity)
      .not.toHaveProperty("reason");

    expect(result.revision.snapshot)
      .not.toHaveProperty("reason");
  });

  it("does not inherit the predecessor reason", () => {
    const input = voidInput();

    expect(input.revision.reason).toBeDefined();

    const result =
      prepareGrowthCareerHistoryVoid(
        CORRECTION_CONTEXT,
        input,
      );

    expect(result.revision)
      .not.toHaveProperty("reason");
  });

  it("rejects repeated voiding", () => {
    expectHistoryError(
      () =>
        prepareGrowthCareerHistoryVoid(
          RESTORE_CONTEXT,
          restoreInput(),
        ),
      "INVALID_TRANSITION",
    );
  });

  it("rejects stale expected versions", () => {
    const input = voidInput();

    expectHistoryError(
      () =>
        prepareGrowthCareerHistoryVoid(
          CORRECTION_CONTEXT,
          {
            ...input,
            expectedVersion:
              input.entity.version + 1,
          },
        ),
      "VERSION_CONFLICT",
    );
  });

  it("rejects a reused revision identifier", () => {
    const input = voidInput();

    expectIntegrityError(() =>
      prepareGrowthCareerHistoryVoid(
        CORRECTION_CONTEXT,
        {
          ...input,
          newRevisionId: input.revision.id,
        },
      ),
    );
  });

  it("rejects backward recording timestamps", () => {
    expectIntegrityError(() =>
      prepareGrowthCareerHistoryVoid(
        {
          userId: USER_ID,
          timestamp: "2026-12-16T19:00:00.000Z",
        },
        voidInput(),
      ),
    );
  });

  it("supports equal recording timestamps", () => {
    const result =
      prepareGrowthCareerHistoryVoid(
        CONTEXT,
        voidInput(),
      );

    expect(result.entity.updatedAt)
      .toBe(TIMESTAMP);

    expect(result.revision.recordedAt)
      .toBe(TIMESTAMP);
  });

  it("does not mutate authoritative inputs", () => {
    const input = voidInput();
    const original = structuredClone(input);

    prepareGrowthCareerHistoryVoid(
      CORRECTION_CONTEXT,
      input,
    );

    expect(input).toStrictEqual(original);
  });
});

/* =========================================================
   Historical restoration preparation
========================================================= */

describe("Career history restoration preparation", () => {
  it("prepares a canonical restored successor", () => {
    const input = restoreInput();

    const result =
      prepareGrowthCareerHistoryRestore(
        RESTORE_CONTEXT,
        input,
      );

    const expectedEntity = {
      ...input.entity,

      status: "recorded",

      version: input.entity.version + 1,

      revisionNumber:
        input.entity.revisionNumber + 1,

      currentRevisionId: input.newRevisionId,

      updatedAt: RESTORE_CONTEXT.timestamp,
    };

    const expectedRevision = {
      id: input.newRevisionId,

      userId: USER_ID,

      schemaVersion: GROWTH_SCHEMA_VERSION,

      entityType: "career-history",

      entityId: input.entity.id,

      operationId: input.operationId,

      recordedAt: RESTORE_CONTEXT.timestamp,

      action: "restored",

      revisionNumber:
        input.revision.revisionNumber + 1,

      previousRevisionId: input.revision.id,

      snapshot: {
        ...input.revision.snapshot,
        status: "recorded",
      },
    };

    expect(result).toStrictEqual({
      entity: expectedEntity,
      revision: expectedRevision,
      changed: true,
      entityDocument: expectedEntity,
      revisionDocument: expectedRevision,
    });
  });

  it("preserves all historical content", () => {
    const input = restoreInput();

    const result =
      prepareGrowthCareerHistoryRestore(
        RESTORE_CONTEXT,
        input,
      );

    expect(result.revision.snapshot)
      .toStrictEqual({
        ...input.revision.snapshot,
        status: "recorded",
      });
  });

  it("records an optional restoration reason", () => {
    const result =
      prepareGrowthCareerHistoryRestore(
        RESTORE_CONTEXT,
        {
          ...restoreInput(),
          reason: "Record confirmed as valid",
        },
      );

    expect(result.revision.reason)
      .toBe("Record confirmed as valid");

    expect(result.entity)
      .not.toHaveProperty("reason");

    expect(result.revision.snapshot)
      .not.toHaveProperty("reason");
  });

  it("rejects restoration of recorded history", () => {
    expectHistoryError(
      () =>
        prepareGrowthCareerHistoryRestore(
          CORRECTION_CONTEXT,
          voidInput(),
        ),
      "INVALID_TRANSITION",
    );
  });

  it("rejects stale expected versions", () => {
    const input = restoreInput();

    expectHistoryError(
      () =>
        prepareGrowthCareerHistoryRestore(
          RESTORE_CONTEXT,
          {
            ...input,
            expectedVersion:
              input.entity.version - 1,
          },
        ),
      "VERSION_CONFLICT",
    );
  });

  it("rejects a reused revision identifier", () => {
    const input = restoreInput();

    expectIntegrityError(() =>
      prepareGrowthCareerHistoryRestore(
        RESTORE_CONTEXT,
        {
          ...input,
          newRevisionId: input.revision.id,
        },
      ),
    );
  });

  it("rejects backward recording timestamps", () => {
    expectIntegrityError(() =>
      prepareGrowthCareerHistoryRestore(
        CONTEXT,
        restoreInput(),
      ),
    );
  });

  it("supports equal recording timestamps", () => {
    const result =
      prepareGrowthCareerHistoryRestore(
        CORRECTION_CONTEXT,
        restoreInput(),
      );

    expect(result.entity.updatedAt)
      .toBe(LATER_TIMESTAMP);

    expect(result.revision.recordedAt)
      .toBe(LATER_TIMESTAMP);
  });

  it("does not mutate authoritative inputs", () => {
    const input = restoreInput();
    const original = structuredClone(input);

    prepareGrowthCareerHistoryRestore(
      RESTORE_CONTEXT,
      input,
    );

    expect(input).toStrictEqual(original);
  });
});

/* =========================================================
   Historical correction lifecycle restrictions
========================================================= */

describe("Career history correction lifecycle restrictions", () => {
  it.each([
    "Software Developer",
    "Updated historical title",
  ])("rejects correction of voided history: %s", (title) => {
    expectHistoryError(
      () =>
        prepareGrowthCareerHistoryCorrection(
          RESTORE_CONTEXT,
          {
            ...restoreInput(),

            changes:
              growthCareerHistoryChangesSchema.parse({
                title,
              }),
          },
        ),
      "INVALID_TRANSITION",
    );
  });

  it("allows correction after restoration", () => {
    const restored =
      prepareGrowthCareerHistoryRestore(
        RESTORE_CONTEXT,
        restoreInput(),
      );

    const result =
      prepareGrowthCareerHistoryCorrection(
        RESTORE_CONTEXT,
        {
          documentId: restored.entity.id,

          revisionDocumentId:
            restored.revision.id,

          entity: restored.entity,

          revision: restored.revision,

          expectedVersion:
            restored.entity.version,

          newRevisionId: "revision-004",

          operationId: "operation-004",

          changes:
            growthCareerHistoryChangesSchema.parse({
              title: "Corrected after restoration",
            }),
        },
      );

    expect(result.changed).toBe(true);

    expect(result.entity.status)
      .toBe("recorded");

    expect(result.entity.title)
      .toBe("Corrected after restoration");

    expect(result.entity.version).toBe(4);

    expect(result.entity.revisionNumber).toBe(4);

    expect(result.revision?.action)
      .toBe("corrected");

    expect(result.revision?.previousRevisionId)
      .toBe(restored.revision.id);
  });
});

/* =========================================================
   Complete historical lifecycle
========================================================= */

describe("Career history complete revision lifecycle", () => {
  it("preserves an immutable creation-correction-void-restore chain", () => {
    const creation =
      prepareGrowthCareerHistoryCreation(
        CONTEXT,
        populatedInput(),
      );

    const creationBefore =
      structuredClone(creation);

    const correction =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        {
          documentId: creation.entity.id,

          revisionDocumentId:
            creation.revision.id,

          entity: creation.entity,

          revision: creation.revision,

          expectedVersion:
            creation.entity.version,

          newRevisionId: "revision-002",

          operationId: "operation-002",

          changes:
            growthCareerHistoryChangesSchema.parse({
              title: "Senior Software Developer",
            }),
        },
      );

    if (!correction.changed) {
      throw new Error("Expected changed correction.");
    }

    const correctionBefore =
      structuredClone(correction);

    const voided =
      prepareGrowthCareerHistoryVoid(
        CORRECTION_CONTEXT,
        {
          documentId: correction.entity.id,

          revisionDocumentId:
            correction.revision.id,

          entity: correction.entity,

          revision: correction.revision,

          expectedVersion:
            correction.entity.version,

          newRevisionId: "revision-003",

          operationId: "operation-003",
        },
      );

    const voidedBefore =
      structuredClone(voided);

    const restored =
      prepareGrowthCareerHistoryRestore(
        RESTORE_CONTEXT,
        {
          documentId: voided.entity.id,

          revisionDocumentId:
            voided.revision.id,

          entity: voided.entity,

          revision: voided.revision,

          expectedVersion:
            voided.entity.version,

          newRevisionId: "revision-004",

          operationId: "operation-004",
        },
      );

    const revisions = [
      creation.revision,
      correction.revision,
      voided.revision,
      restored.revision,
    ];

    expect(
      revisions.map(
        (revision) => revision.action,
      ),
    ).toStrictEqual([
      "created",
      "corrected",
      "voided",
      "restored",
    ]);

    expect(
      revisions.map(
        (revision) => revision.revisionNumber,
      ),
    ).toStrictEqual([1, 2, 3, 4]);

    expect(
      revisions.map(
        (revision) => revision.previousRevisionId,
      ),
    ).toStrictEqual([
      undefined,
      "revision-001",
      "revision-002",
      "revision-003",
    ]);

    expect(
      revisions.map(
        (revision) => revision.snapshot.status,
      ),
    ).toStrictEqual([
      "recorded",
      "recorded",
      "voided",
      "recorded",
    ]);

    expect(restored.entity).toStrictEqual({
      ...correction.entity,

      version: 4,

      revisionNumber: 4,

      currentRevisionId: "revision-004",

      updatedAt: RESTORE_CONTEXT.timestamp,
    });

    expect(creation)
      .toStrictEqual(creationBefore);

    expect(correction)
      .toStrictEqual(correctionBefore);

    expect(voided)
      .toStrictEqual(voidedBefore);

    for (const result of [
      creation,
      correction,
      voided,
      restored,
    ]) {
      expect(() =>
        assertGrowthCareerHistoryRevisionIntegrity(
          CONTEXT,
          {
            documentId: result.entity.id,

            revisionDocumentId:
              result.revision.id,

            entity: result.entity,

            revision: result.revision,
          },
        ),
      ).not.toThrow();

      expect(
        parseCanonicalGrowthDocument(
          result.entityDocument,
          growthCareerHistorySchema,
        ),
      ).toStrictEqual(result.entity);

      expect(
        parseCanonicalGrowthDocument(
          result.revisionDocument,
          growthCareerHistoryRevisionSchema,
        ),
      ).toStrictEqual(result.revision);
    }
  });
});

/* =========================================================
   Historical counter boundary fixtures
========================================================= */

const MAXIMUM_HISTORY_VERSION =
  GROWTH_VALIDATION_LIMITS.maximumVersion;

function historyAtVersion(
  version: number,
  status: "recorded" | "voided" = "recorded",
) {
  const input =
    status === "recorded"
      ? voidInput()
      : restoreInput();

  return {
    ...input,

    expectedVersion: version,

    entity: {
      ...input.entity,

      version,

      revisionNumber: version,
    },

    revision: {
      ...input.revision,

      action:
        status === "recorded"
          ? "corrected" as const
          : "voided" as const,

      revisionNumber: version,

      previousRevisionId:
        "historical-predecessor",
    },
  };
}

function correctionAtVersion(
  version: number,
  title = "Updated historical title",
) {
  return {
    ...historyAtVersion(version),

    changes:
      growthCareerHistoryChangesSchema.parse({
        title,
      }),
  };
}

/* =========================================================
   Historical correction counter boundaries
========================================================= */

describe("Career history correction counter boundaries", () => {
  it("advances both counters to their maximum", () => {
    const input =
      correctionAtVersion(
        MAXIMUM_HISTORY_VERSION - 1,
      );

    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      );

    expect(result.changed).toBe(true);

    expect(result.entity.version)
      .toBe(MAXIMUM_HISTORY_VERSION);

    expect(result.entity.revisionNumber)
      .toBe(MAXIMUM_HISTORY_VERSION);

    expect(result.revision?.revisionNumber)
      .toBe(MAXIMUM_HISTORY_VERSION);
  });

  it("rejects meaningful corrections at maximum capacity", () => {
    const input =
      correctionAtVersion(
        MAXIMUM_HISTORY_VERSION,
      );

    expectHistoryError(
      () =>
        prepareGrowthCareerHistoryCorrection(
          CORRECTION_CONTEXT,
          input,
        ),
      "LIMIT_EXCEEDED",
    );
  });

  it("allows unchanged corrections at maximum capacity", () => {
    const input =
      correctionAtVersion(
        MAXIMUM_HISTORY_VERSION,
        "Software Developer",
      );

    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      );

    expect(result).toStrictEqual({
      entity: input.entity,
      revision: null,
      changed: false,
      entityDocument: null,
      revisionDocument: null,
    });

    expect(result.entity.version)
      .toBe(MAXIMUM_HISTORY_VERSION);

    expect(result.entity.revisionNumber)
      .toBe(MAXIMUM_HISTORY_VERSION);
  });

  it("rejects stale unchanged corrections at maximum capacity", () => {
    const input =
      correctionAtVersion(
        MAXIMUM_HISTORY_VERSION,
        "Software Developer",
      );

    expectHistoryError(
      () =>
        prepareGrowthCareerHistoryCorrection(
          CORRECTION_CONTEXT,
          {
            ...input,

            expectedVersion:
              MAXIMUM_HISTORY_VERSION - 1,
          },
        ),
      "VERSION_CONFLICT",
    );
  });

  it("does not mutate inputs when advancement fails", () => {
    const input =
      correctionAtVersion(
        MAXIMUM_HISTORY_VERSION,
      );

    const original =
      structuredClone(input);

    expectHistoryError(
      () =>
        prepareGrowthCareerHistoryCorrection(
          CORRECTION_CONTEXT,
          input,
        ),
      "LIMIT_EXCEEDED",
    );

    expect(input).toStrictEqual(original);
  });
});

/* =========================================================
   Historical lifecycle counter boundaries
========================================================= */

describe("Career history lifecycle counter boundaries", () => {
  it.each([
    {
      status: "recorded" as const,
      prepare: prepareGrowthCareerHistoryVoid,
      action: "voided",
      resultingStatus: "voided",
    },
    {
      status: "voided" as const,
      prepare: prepareGrowthCareerHistoryRestore,
      action: "restored",
      resultingStatus: "recorded",
    },
  ])(
    "advances $action to maximum capacity",
    ({
      status,
      prepare,
      action,
      resultingStatus,
    }) => {
      const input =
        historyAtVersion(
          MAXIMUM_HISTORY_VERSION - 1,
          status,
        );

      const result =
        prepare(
          RESTORE_CONTEXT,
          input,
        );

      expect(result.changed).toBe(true);

      expect(result.entity.version)
        .toBe(MAXIMUM_HISTORY_VERSION);

      expect(result.entity.revisionNumber)
        .toBe(MAXIMUM_HISTORY_VERSION);

      expect(result.revision.revisionNumber)
        .toBe(MAXIMUM_HISTORY_VERSION);

      expect(result.revision.action)
        .toBe(action);

      expect(result.entity.status)
        .toBe(resultingStatus);
    },
  );

  it.each([
    {
      status: "recorded" as const,
      prepare: prepareGrowthCareerHistoryVoid,
    },
    {
      status: "voided" as const,
      prepare: prepareGrowthCareerHistoryRestore,
    },
  ])(
    "rejects exhausted $status history",
    ({ status, prepare }) => {
      const input =
        historyAtVersion(
          MAXIMUM_HISTORY_VERSION,
          status,
        );

      const original =
        structuredClone(input);

      expectHistoryError(
        () =>
          prepare(
            RESTORE_CONTEXT,
            input,
          ),
        "LIMIT_EXCEEDED",
      );

      expect(input).toStrictEqual(original);
    },
  );
});

/* =========================================================
   Authoritative historical counter integrity
========================================================= */

describe("Career history authoritative counter integrity", () => {
  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    MAXIMUM_HISTORY_VERSION + 1,
  ])(
    "rejects invalid stored entity version %s",
    (version) => {
      const input = correctionInput();

      expectIntegrityError(() =>
        prepareGrowthCareerHistoryCorrection(
          CORRECTION_CONTEXT,
          {
            ...input,

            entity: {
              ...input.entity,
              version,
            },
          },
        ),
      );
    },
  );

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    MAXIMUM_HISTORY_VERSION + 1,
  ])(
    "rejects invalid stored revision number %s",
    (revisionNumber) => {
      const input = correctionInput();

      expectIntegrityError(() =>
        prepareGrowthCareerHistoryCorrection(
          CORRECTION_CONTEXT,
          {
            ...input,

            revision: {
              ...input.revision,
              revisionNumber,
            } as typeof input.revision,
          },
        ),
      );
    },
  );

  it("rejects divergent counters near maximum capacity", () => {
    const input =
      correctionAtVersion(
        MAXIMUM_HISTORY_VERSION - 1,
      );

    expectIntegrityError(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        {
          ...input,

          entity: {
            ...input.entity,

            version:
              MAXIMUM_HISTORY_VERSION,
          },

          expectedVersion:
            MAXIMUM_HISTORY_VERSION,
        },
      ),
    );
  });

  it("rejects divergent counters for unchanged corrections", () => {
    const input =
      correctionAtVersion(
        MAXIMUM_HISTORY_VERSION - 1,
        "Software Developer",
      );

    expectIntegrityError(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        {
          ...input,

          entity: {
            ...input.entity,

            version:
              MAXIMUM_HISTORY_VERSION,
          },

          expectedVersion:
            MAXIMUM_HISTORY_VERSION,
        },
      ),
    );
  });
});

/* =========================================================
   No-op authoritative integrity boundaries
========================================================= */

describe("Career history unchanged correction integrity", () => {
  it("rejects corrupted predecessor snapshots before returning unchanged", () => {
    const input = correctionInput({
      title: "Software Developer",
    });

    expectIntegrityError(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        {
          ...input,

          revision: {
            ...input.revision,

            snapshot: {
              ...input.revision.snapshot,

              title: "Corrupted title",
            },
          },
        },
      ),
    );
  });

  it("rejects mismatched revision pointers before returning unchanged", () => {
    const input = correctionInput({
      title: "Software Developer",
    });

    expectIntegrityError(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        {
          ...input,

          entity: {
            ...input.entity,

            currentRevisionId:
              "unexpected-revision",
          },
        },
      ),
    );
  });

  it("rejects unexpected ownership before returning unchanged", () => {
    expectIntegrityError(() =>
      prepareGrowthCareerHistoryCorrection(
        {
          ...CORRECTION_CONTEXT,

          userId: "unexpected-user",
        },

        correctionInput({
          title: "Software Developer",
        }),
      ),
    );
  });

  it("rejects noncanonical predecessor metadata before returning unchanged", () => {
    const input = correctionInput({
      title: "Software Developer",
    });

    expectIntegrityError(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        {
          ...input,

          revision: {
            ...input.revision,

            reason: undefined,
          },
        },
      ),
    );
  });
});

/* =========================================================
   Execution timestamp boundaries
========================================================= */

describe("Career history execution timestamp boundaries", () => {
  it.each([
    "",
    "not-a-timestamp",
    "2026-12-17",
    "2026-12-17T20:00:00Z",
    "2026-12-17T21:00:00.000+01:00",
    "2026-13-17T20:00:00.000Z",
  ])(
    "rejects noncanonical timestamp %s",
    (timestamp) => {
      const context = {
        userId: USER_ID,
        timestamp,
      };

      expect(() =>
        prepareGrowthCareerHistoryCorrection(
          context,
          correctionInput(),
        ),
      ).toThrow();

      expect(() =>
        prepareGrowthCareerHistoryCorrection(
          context,

          correctionInput({
            title: "Software Developer",
          }),
        ),
      ).toThrow();

      expect(() =>
        prepareGrowthCareerHistoryVoid(
          context,
          voidInput(),
        ),
      ).toThrow();

      expect(() =>
        prepareGrowthCareerHistoryRestore(
          context,
          restoreInput(),
        ),
      ).toThrow();
    },
  );
});

/* =========================================================
   Failed historical preparation isolation
========================================================= */

describe("Career history failed preparation isolation", () => {
  it("preserves authoritative state when resulting dates are invalid", () => {
    const input = correctionInput({
      startDate: {
        precision: "year",
        value: "2026",
      },
    });

    const original =
      structuredClone(input);

    expect(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      ),
    ).toThrow();

    expect(input).toStrictEqual(original);
  });

  it("preserves authoritative state when current experience dates conflict", () => {
    const input = correctionInput({
      isCurrent: true,
    });

    const original =
      structuredClone(input);

    expect(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        input,
      ),
    ).toThrow();

    expect(input).toStrictEqual(original);
  });

  it("preserves authoritative state after a rejected lifecycle transition", () => {
    const input = restoreInput();

    const original =
      structuredClone(input);

    expectHistoryError(
      () =>
        prepareGrowthCareerHistoryVoid(
          RESTORE_CONTEXT,
          input,
        ),
      "INVALID_TRANSITION",
    );

    expect(input).toStrictEqual(original);
  });
});

/* =========================================================
   Resulting historical state validation
========================================================= */

describe("Career history resulting state validation", () => {
  it("classifies reversed resulting dates as validation failure", () => {
    expectHistoryError(
      () =>
        prepareGrowthCareerHistoryCorrection(
          CORRECTION_CONTEXT,
          correctionInput({
            startDate: {
              precision: "year",
              value: "2026",
            },
          }),
        ),
      "VALIDATION_FAILED",
    );
  });

  it("classifies conflicting current experience dates as validation failure", () => {
    expectHistoryError(
      () =>
        prepareGrowthCareerHistoryCorrection(
          CORRECTION_CONTEXT,
          correctionInput({
            isCurrent: true,
          }),
        ),
      "VALIDATION_FAILED",
    );
  });

  it("accepts a coordinated correction resolving the date conflict", () => {
    const result =
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        correctionInput({
          isCurrent: true,
          endDate: null,
        }),
      );

    expect(result.changed).toBe(true);

    expect(result.entity.isCurrent)
      .toBe(true);

    expect(result.entity)
      .not.toHaveProperty("endDate");
  });

  it("continues classifying corrupted stored state as integrity failure", () => {
    const input = correctionInput();

    expectIntegrityError(() =>
      prepareGrowthCareerHistoryCorrection(
        CORRECTION_CONTEXT,
        {
          ...input,

          entity: {
            ...input.entity,

            isCurrent: true,
          },
        },
      ),
    );
  });
});
