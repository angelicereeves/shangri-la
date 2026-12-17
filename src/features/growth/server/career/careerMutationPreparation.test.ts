import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  growthCreateCareerDirectionPayloadSchema,
  growthCreateCareerRolePayloadSchema,
  growthCareerDirectionChangesSchema,
  growthCareerRoleChangesSchema,
} from "@/lib/validation/growth/careerMutations";

import {
  growthCareerDirectionSchema,
  growthCareerRoleSchema,
} from "@/lib/validation/growth/career";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  createGrowthCareerDirectionCandidate,
  createGrowthCareerDirectionUpdateCandidate,
  createGrowthCareerRoleCandidate,
  createGrowthCareerRoleUpdateCandidate,
} from "./careerCandidates";

import {
  prepareGrowthCareerDirectionMutation,
  prepareGrowthCareerRoleMutation,
  prepareGrowthCareerDirectionCreation,
  prepareGrowthCareerRoleCreation,
  prepareGrowthCareerDirectionStatus,
  prepareGrowthCareerDirectionLifecycle,
  prepareGrowthCareerRoleLifecycle,
} from "./careerMutationPreparation";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_INITIAL_ENTITY_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_INITIAL_STATUSES,
} from "@/types/growth/lifecycle";

/* =========================================================
   Canonical fixtures
========================================================= */

const USER_ID = "user-001";

const CREATED_AT =
  "2026-12-16T08:00:00.000Z";

const UPDATED_AT =
  "2026-12-16T12:00:00.000Z";

const TIMESTAMP =
  "2026-12-17T19:00:00.000Z";

const VERSION = 7;

const CREATION_CONTEXT = Object.freeze({
  userId: USER_ID,
  timestamp: CREATED_AT,
});

const CONTEXT: Readonly<{
  userId: string;
  timestamp: string;
}> = Object.freeze({
  userId: USER_ID,
  timestamp: TIMESTAMP,
});

function createStoredDirection() {
  return {
    ...createGrowthCareerDirectionCandidate(
      CREATION_CONTEXT,
      {
        entityId: "direction-001",

        payload:
          growthCreateCareerDirectionPayloadSchema.parse({
            title: "Software engineering",
            description: "Original description",
            notes: "Original notes",
            motivation: "Original motivation",
            desiredOutcome: "Original outcome",
            targetDate: "2027-06-01",
            favorite: true,
            organization: {
              kind: "domain",
              id: "domain-001",
            },
            tagIds: ["tag-001"],
            skillIds: ["skill-001"],
            pathIds: ["path-001"],
          }),
      },
    ),

    version: VERSION,
    updatedAt: UPDATED_AT,
  };
}

function createStoredRole() {
  return {
    ...createGrowthCareerRoleCandidate(
      CREATION_CONTEXT,
      {
        entityId: "role-001",

        payload:
          growthCreateCareerRolePayloadSchema.parse({
            title: "Frontend developer",
            description: "Original description",
            notes: "Original notes",
            responsibilities: "Original responsibilities",
            qualifications: "Original qualifications",
            favorite: true,
            organization: {
              kind: "domain",
              id: "domain-001",
            },
            tagIds: ["tag-001"],
            directionIds: ["direction-001"],
            skillRequirements: [
              {
                skillId: "skill-001",
                requiredProficiency: 3,
                notes: "Original requirement",
              },
            ],
          }),
      },
    ),

    version: VERSION,
    updatedAt: UPDATED_AT,
  };
}

function directionInput(
  changes: Record<string, unknown> = {},
) {
  const stored = createStoredDirection();

  return {
    documentId: stored.id,
    stored,

    candidate:
      Object.keys(changes).length === 0
        ? structuredClone(stored)
        : createGrowthCareerDirectionUpdateCandidate(
            stored,
            growthCareerDirectionChangesSchema.parse(
              changes,
            ),
          ),

    expectedVersion: stored.version,
  };
}

function roleInput(
  changes: Record<string, unknown> = {},
) {
  const stored = createStoredRole();

  return {
    documentId: stored.id,
    stored,

    candidate:
      Object.keys(changes).length === 0
        ? structuredClone(stored)
        : createGrowthCareerRoleUpdateCandidate(
            stored,
            growthCareerRoleChangesSchema.parse(
              changes,
            ),
          ),

    expectedVersion: stored.version,
  };
}

function expectError(
  operation: () => unknown,
  code: string,
): void {
  expect(operation).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Meaningful career direction changes
========================================================= */

describe("Career direction mutation preparation", () => {
  it.each([
    ["title", "Advanced software engineering"],
    ["description", "Updated description"],
    ["notes", "Updated notes"],
    ["motivation", "Updated motivation"],
    ["desiredOutcome", "Updated outcome"],
    ["targetDate", "2027-09-01"],
    ["favorite", false],
    ["tagIds", ["tag-002"]],
    ["skillIds", ["skill-002"]],
    ["pathIds", ["path-002"]],
    [
      "organization",
      {
        kind: "domain",
        id: "domain-002",
      },
    ],
  ] as const)(
    "prepares meaningful %s changes",
    (field, value) => {
      const input = directionInput({
        [field]: value,
      });

      const result =
        prepareGrowthCareerDirectionMutation(
          CONTEXT,
          input,
        );

      expect(result.changed).toBe(true);

      expect(result.entity[field])
        .toStrictEqual(value);

      expect(result.entity.version)
        .toBe(VERSION + 1);

      expect(result.entity.updatedAt)
        .toBe(TIMESTAMP);

      expect(result.entity.createdAt)
        .toBe(CREATED_AT);

      expect(result.entity.status)
        .toBe(input.stored.status);

      expect(result.document)
        .toStrictEqual(result.entity);

      expect(
        parseCanonicalGrowthDocument(
          result.document,
          growthCareerDirectionSchema,
        ),
      ).toStrictEqual(result.entity);
    },
  );

  it.each([
    "description",
    "notes",
    "motivation",
    "desiredOutcome",
    "targetDate",
    "organization",
  ] as const)(
    "prepares explicit removal of %s",
    (field) => {
      const result =
        prepareGrowthCareerDirectionMutation(
          CONTEXT,
          directionInput({
            [field]: null,
          }),
        );

      expect(result.changed).toBe(true);

      expect(result.entity)
        .not.toHaveProperty(field);

      expect(result.document)
        .not.toHaveProperty(field);

      expect(result.entity.version)
        .toBe(VERSION + 1);
    },
  );

  it.each([
    "title",
    "description",
    "notes",
    "motivation",
    "desiredOutcome",
    "targetDate",
    "favorite",
    "organization",
    "tagIds",
    "skillIds",
    "pathIds",
  ] as const)(
    "preserves version for identical %s",
    (field) => {
      const stored = createStoredDirection();

      const result =
        prepareGrowthCareerDirectionMutation(
          CONTEXT,
          directionInput({
            [field]: stored[field],
          }),
        );

      expect(result).toStrictEqual({
        entity: stored,
        changed: false,
        document: null,
      });
    },
  );
});

/* =========================================================
   Meaningful career role changes
========================================================= */

describe("Career role mutation preparation", () => {
  it.each([
    ["title", "Senior frontend developer"],
    ["description", "Updated description"],
    ["notes", "Updated notes"],
    ["responsibilities", "Updated responsibilities"],
    ["qualifications", "Updated qualifications"],
    ["favorite", false],
    ["tagIds", ["tag-002"]],
    ["directionIds", ["direction-002"]],
    [
      "organization",
      {
        kind: "domain",
        id: "domain-002",
      },
    ],
    [
      "skillRequirements",
      [
        {
          skillId: "skill-002",
          requiredProficiency: 4,
          notes: "Updated requirement",
        },
      ],
    ],
  ] as const)(
    "prepares meaningful %s changes",
    (field, value) => {
      const result =
        prepareGrowthCareerRoleMutation(
          CONTEXT,
          roleInput({
            [field]: value,
          }),
        );

      expect(result.changed).toBe(true);

      expect(result.entity[field])
        .toStrictEqual(value);

      expect(result.entity.version)
        .toBe(VERSION + 1);

      expect(result.entity.updatedAt)
        .toBe(TIMESTAMP);

      expect(result.entity.createdAt)
        .toBe(CREATED_AT);

      expect(result.document)
        .toStrictEqual(result.entity);

      expect(
        parseCanonicalGrowthDocument(
          result.document,
          growthCareerRoleSchema,
        ),
      ).toStrictEqual(result.entity);
    },
  );

  it.each([
    "description",
    "notes",
    "responsibilities",
    "qualifications",
    "organization",
  ] as const)(
    "prepares explicit removal of %s",
    (field) => {
      const result =
        prepareGrowthCareerRoleMutation(
          CONTEXT,
          roleInput({
            [field]: null,
          }),
        );

      expect(result.changed).toBe(true);

      expect(result.entity)
        .not.toHaveProperty(field);

      expect(result.document)
        .not.toHaveProperty(field);
    },
  );

  it.each([
    "title",
    "description",
    "notes",
    "responsibilities",
    "qualifications",
    "favorite",
    "organization",
    "tagIds",
    "directionIds",
    "skillRequirements",
  ] as const)(
    "preserves version for identical %s",
    (field) => {
      const stored = createStoredRole();

      const result =
        prepareGrowthCareerRoleMutation(
          CONTEXT,
          roleInput({
            [field]: stored[field],
          }),
        );

      expect(result).toStrictEqual({
        entity: stored,
        changed: false,
        document: null,
      });
    },
  );
});

/* =========================================================
   Direction integrity
========================================================= */

describe("Career direction preparation integrity", () => {
  it.each([
    {},
    { title: "Changed title" },
  ])("rejects stale versions for %j", (changes) => {
    const input = directionInput(changes);

    expectError(
      () =>
        prepareGrowthCareerDirectionMutation(
          CONTEXT,
          {
            ...input,
            expectedVersion: VERSION - 1,
          },
        ),
      "VERSION_CONFLICT",
    );
  });

  it.each([
    { id: "different-direction" },
    { userId: "different-user" },
    { version: VERSION + 1 },
    { schemaVersion: 999 },
    { createdAt: UPDATED_AT },
    { updatedAt: TIMESTAMP },
    { archivedAt: UPDATED_AT },
    { status: "pursuing" },
  ])("rejects controlled field changes %j", (overrides) => {
    const input = directionInput();

    expectError(
      () =>
        prepareGrowthCareerDirectionMutation(
          CONTEXT,
          {
            ...input,
            candidate: {
              ...input.candidate,
              ...overrides,
            } as typeof input.candidate,
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unexpected document identifier", () => {
    expectError(
      () =>
        prepareGrowthCareerDirectionMutation(
          CONTEXT,
          {
            ...directionInput(),
            documentId: "different-document",
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unexpected context owner", () => {
    expectError(
      () =>
        prepareGrowthCareerDirectionMutation(
          {
            ...CONTEXT,
            userId: "different-user",
          },
          directionInput(),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects archived direction updates", () => {
    const input = directionInput();

    const archived = {
      ...input.stored,
      archivedAt: UPDATED_AT,
    };

    expectError(
      () =>
        prepareGrowthCareerDirectionMutation(
          CONTEXT,
          {
            ...input,
            stored: archived,
            candidate: structuredClone(archived),
          },
        ),
      "INVALID_TRANSITION",
    );
  });

  it("rejects corrupt stored state despite a valid candidate", () => {
    const input = directionInput();

    expectError(
      () =>
        prepareGrowthCareerDirectionMutation(
          CONTEXT,
          {
            ...input,
            stored: {
              ...input.stored,
              normalizedTitle: "incorrect",
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects noncanonical candidate data", () => {
    const input = directionInput();

    expectError(
      () =>
        prepareGrowthCareerDirectionMutation(
          CONTEXT,
          {
            ...input,
            candidate: {
              ...input.candidate,
              description: undefined,
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects backward update timestamps", () => {
    expectError(
      () =>
        prepareGrowthCareerDirectionMutation(
          {
            ...CONTEXT,
            timestamp: CREATED_AT,
          },
          directionInput({
            notes: "Changed notes",
          }),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("does not mutate preparation inputs", () => {
    const input = directionInput({
      title: "Changed title",
      skillIds: ["skill-002"],
    });

    const original = structuredClone(input);

    prepareGrowthCareerDirectionMutation(
      CONTEXT,
      input,
    );

    expect(input).toStrictEqual(original);
  });

  it("returns an isolated unchanged entity", () => {
    const input = directionInput();

    const result =
      prepareGrowthCareerDirectionMutation(
        CONTEXT,
        input,
      );

    expect(result.changed).toBe(false);
    expect(result.entity).not.toBe(input.stored);

    expect(result.entity.skillIds)
      .not.toBe(input.stored.skillIds);
  });
});

/* =========================================================
   Role integrity
========================================================= */

describe("Career role preparation integrity", () => {
  it.each([
    {},
    { title: "Changed title" },
  ])("rejects stale versions for %j", (changes) => {
    const input = roleInput(changes);

    expectError(
      () =>
        prepareGrowthCareerRoleMutation(
          CONTEXT,
          {
            ...input,
            expectedVersion: VERSION - 1,
          },
        ),
      "VERSION_CONFLICT",
    );
  });

  it.each([
    { id: "different-role" },
    { userId: "different-user" },
    { version: VERSION + 1 },
    { schemaVersion: 999 },
    { createdAt: UPDATED_AT },
    { updatedAt: TIMESTAMP },
    { archivedAt: UPDATED_AT },
  ])("rejects controlled field changes %j", (overrides) => {
    const input = roleInput();

    expectError(
      () =>
        prepareGrowthCareerRoleMutation(
          CONTEXT,
          {
            ...input,
            candidate: {
              ...input.candidate,
              ...overrides,
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unexpected document identifier", () => {
    expectError(
      () =>
        prepareGrowthCareerRoleMutation(
          CONTEXT,
          {
            ...roleInput(),
            documentId: "different-document",
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unexpected context owner", () => {
    expectError(
      () =>
        prepareGrowthCareerRoleMutation(
          {
            ...CONTEXT,
            userId: "different-user",
          },
          roleInput(),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects archived role updates", () => {
    const input = roleInput();

    const archived = {
      ...input.stored,
      archivedAt: UPDATED_AT,
    };

    expectError(
      () =>
        prepareGrowthCareerRoleMutation(
          CONTEXT,
          {
            ...input,
            stored: archived,
            candidate: structuredClone(archived),
          },
        ),
      "INVALID_TRANSITION",
    );
  });

  it("rejects corrupt stored state despite a valid candidate", () => {
    const input = roleInput();

    expectError(
      () =>
        prepareGrowthCareerRoleMutation(
          CONTEXT,
          {
            ...input,
            stored: {
              ...input.stored,
              normalizedTitle: "incorrect",
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects noncanonical candidate data", () => {
    const input = roleInput();

    expectError(
      () =>
        prepareGrowthCareerRoleMutation(
          CONTEXT,
          {
            ...input,
            candidate: {
              ...input.candidate,
              notes: undefined,
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects backward update timestamps", () => {
    expectError(
      () =>
        prepareGrowthCareerRoleMutation(
          {
            ...CONTEXT,
            timestamp: CREATED_AT,
          },
          roleInput({
            notes: "Changed notes",
          }),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("does not mutate preparation inputs", () => {
    const input = roleInput({
      title: "Changed title",
      skillRequirements: [
        {
          skillId: "skill-002",
          requiredProficiency: 4,
        },
      ],
    });

    const original = structuredClone(input);

    prepareGrowthCareerRoleMutation(
      CONTEXT,
      input,
    );

    expect(input).toStrictEqual(original);
  });

  it("returns isolated unchanged skill requirements", () => {
    const input = roleInput();

    const result =
      prepareGrowthCareerRoleMutation(
        CONTEXT,
        input,
      );

    expect(result.changed).toBe(false);
    expect(result.entity).not.toBe(input.stored);

    expect(result.entity.skillRequirements)
      .not.toBe(input.stored.skillRequirements);

    expect(result.entity.skillRequirements[0])
      .not.toBe(input.stored.skillRequirements[0]);
  });
});

/* =========================================================
   Creation preparation fixtures
========================================================= */

function directionCreationInput(
  overrides: Record<string, unknown> = {},
) {
  const entityId = "new-direction-001";

  return {
    documentId: entityId,

    candidate: createGrowthCareerDirectionCandidate(
      CONTEXT,
      {
        entityId,

        payload:
          growthCreateCareerDirectionPayloadSchema.parse({
            title: "Software engineering",
            ...overrides,
          }),
      },
    ),
  };
}

function roleCreationInput(
  overrides: Record<string, unknown> = {},
) {
  const entityId = "new-role-001";

  return {
    documentId: entityId,

    candidate: createGrowthCareerRoleCandidate(
      CONTEXT,
      {
        entityId,

        payload:
          growthCreateCareerRolePayloadSchema.parse({
            title: "Frontend developer",
            ...overrides,
          }),
      },
    ),
  };
}

/* =========================================================
   Career direction creation preparation
========================================================= */

describe("Career direction creation preparation", () => {
  it("prepares a minimal canonical direction", () => {
    const input = directionCreationInput();

    const result =
      prepareGrowthCareerDirectionCreation(
        CONTEXT,
        input,
      );

    expect(result.changed).toBe(true);

    expect(result.entity)
      .toStrictEqual(input.candidate);

    expect(result.document)
      .toStrictEqual(result.entity);

    expect(
      parseCanonicalGrowthDocument(
        result.document,
        growthCareerDirectionSchema,
      ),
    ).toStrictEqual(result.entity);
  });

  it("preserves trusted initial metadata", () => {
    const input = directionCreationInput();

    const result =
      prepareGrowthCareerDirectionCreation(
        CONTEXT,
        input,
      );

    expect(result.entity).toMatchObject({
      id: input.documentId,
      userId: USER_ID,
      schemaVersion: GROWTH_SCHEMA_VERSION,
      version: GROWTH_INITIAL_ENTITY_VERSION,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
      status: GROWTH_INITIAL_STATUSES.careerDirection,
    });

    expect(result.entity)
      .not.toHaveProperty("archivedAt");
  });

  it("preserves populated creation fields", () => {
    const fields = {
      description: "Professional direction",
      notes: "Long-term planning",
      motivation: "Develop technical expertise",
      desiredOutcome: "Senior engineer",
      targetDate: "2027-12-01",
      favorite: true,
      organization: {
        kind: "domain",
        id: "domain-001",
      },
      tagIds: ["tag-001", "tag-002"],
      skillIds: ["skill-001", "skill-002"],
      pathIds: ["path-001", "path-002"],
    };

    const result =
      prepareGrowthCareerDirectionCreation(
        CONTEXT,
        directionCreationInput(fields),
      );

    expect(result.entity).toMatchObject(fields);

    expect(result.document)
      .toStrictEqual(result.entity);
  });

  it.each([
    "description",
    "notes",
    "motivation",
    "desiredOutcome",
    "targetDate",
    "organization",
    "archivedAt",
  ])("omits absent optional field %s", (field) => {
    const result =
      prepareGrowthCareerDirectionCreation(
        CONTEXT,
        directionCreationInput(),
      );

    expect(result.entity)
      .not.toHaveProperty(field);

    expect(result.document)
      .not.toHaveProperty(field);
  });

  it.each([
    { id: "unexpected-direction" },
    { userId: "unexpected-user" },
    { schemaVersion: 999 },
    { version: GROWTH_INITIAL_ENTITY_VERSION + 1 },
    { createdAt: CREATED_AT },
    { updatedAt: UPDATED_AT },
    { archivedAt: TIMESTAMP },
    { status: "pursuing" },
  ])("rejects unexpected controlled fields %j", (overrides) => {
    const input = directionCreationInput();

    expectError(
      () =>
        prepareGrowthCareerDirectionCreation(
          CONTEXT,
          {
            ...input,
            candidate: {
              ...input.candidate,
              ...overrides,
            } as typeof input.candidate,
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unexpected trusted document identifier", () => {
    expectError(
      () =>
        prepareGrowthCareerDirectionCreation(
          CONTEXT,
          {
            ...directionCreationInput(),
            documentId: "different-direction",
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unexpected trusted owner", () => {
    expectError(
      () =>
        prepareGrowthCareerDirectionCreation(
          {
            ...CONTEXT,
            userId: "different-user",
          },
          directionCreationInput(),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unexpected trusted timestamp", () => {
    expectError(
      () =>
        prepareGrowthCareerDirectionCreation(
          {
            ...CONTEXT,
            timestamp: UPDATED_AT,
          },
          directionCreationInput(),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects noncanonical normalized titles", () => {
    const input = directionCreationInput();

    expectError(
      () =>
        prepareGrowthCareerDirectionCreation(
          CONTEXT,
          {
            ...input,
            candidate: {
              ...input.candidate,
              normalizedTitle: "incorrect",
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects explicitly undefined optional fields", () => {
    const input = directionCreationInput();

    expectError(
      () =>
        prepareGrowthCareerDirectionCreation(
          CONTEXT,
          {
            ...input,
            candidate: {
              ...input.candidate,
              description: undefined,
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects unknown persisted fields", () => {
    const input = directionCreationInput();

    const candidate = {
      ...input.candidate,
      unexpectedField: true,
    };

    expectError(
      () =>
        prepareGrowthCareerDirectionCreation(
          CONTEXT,
          {
            ...input,
            candidate,
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("does not mutate creation inputs", () => {
    const input = directionCreationInput({
      tagIds: ["tag-001"],
      skillIds: ["skill-001"],
      pathIds: ["path-001"],
    });

    const original = structuredClone(input);

    prepareGrowthCareerDirectionCreation(
      CONTEXT,
      input,
    );

    expect(input).toStrictEqual(original);
  });

  it("returns isolated prepared data", () => {
    const input = directionCreationInput({
      skillIds: ["skill-001"],
    });

    const result =
      prepareGrowthCareerDirectionCreation(
        CONTEXT,
        input,
      );

    expect(result.entity)
      .not.toBe(input.candidate);

    expect(result.entity.skillIds)
      .not.toBe(input.candidate.skillIds);

    expect(result.entity.skillIds)
      .not.toBe(result.document.skillIds);
  });

  it("produces deterministic creation results", () => {
    const input = directionCreationInput();

    expect(
      prepareGrowthCareerDirectionCreation(
        CONTEXT,
        input,
      ),
    ).toStrictEqual(
      prepareGrowthCareerDirectionCreation(
        CONTEXT,
        input,
      ),
    );
  });
});

/* =========================================================
   Career role creation preparation
========================================================= */

describe("Career role creation preparation", () => {
  it("prepares a minimal canonical role", () => {
    const input = roleCreationInput();

    const result =
      prepareGrowthCareerRoleCreation(
        CONTEXT,
        input,
      );

    expect(result.changed).toBe(true);

    expect(result.entity)
      .toStrictEqual(input.candidate);

    expect(result.document)
      .toStrictEqual(result.entity);

    expect(
      parseCanonicalGrowthDocument(
        result.document,
        growthCareerRoleSchema,
      ),
    ).toStrictEqual(result.entity);
  });

  it("preserves trusted initial metadata", () => {
    const input = roleCreationInput();

    const result =
      prepareGrowthCareerRoleCreation(
        CONTEXT,
        input,
      );

    expect(result.entity).toMatchObject({
      id: input.documentId,
      userId: USER_ID,
      schemaVersion: GROWTH_SCHEMA_VERSION,
      version: GROWTH_INITIAL_ENTITY_VERSION,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
    });

    expect(result.entity)
      .not.toHaveProperty("archivedAt");
  });

  it("preserves populated creation fields", () => {
    const fields = {
      description: "Frontend engineering",
      notes: "Professional development",
      responsibilities: "Build web applications",
      qualifications: "TypeScript and React",
      favorite: true,
      organization: {
        kind: "domain",
        id: "domain-001",
      },
      tagIds: ["tag-001"],
      directionIds: ["direction-001"],
      skillRequirements: [
        {
          skillId: "skill-001",
          requiredProficiency: 3,
          notes: "Strong fundamentals",
        },
        {
          skillId: "skill-002",
          requiredProficiency: 4,
        },
      ],
    };

    const result =
      prepareGrowthCareerRoleCreation(
        CONTEXT,
        roleCreationInput(fields),
      );

    expect(result.entity).toMatchObject(fields);

    expect(result.document)
      .toStrictEqual(result.entity);
  });

  it.each([
    "description",
    "notes",
    "responsibilities",
    "qualifications",
    "organization",
    "archivedAt",
  ])("omits absent optional field %s", (field) => {
    const result =
      prepareGrowthCareerRoleCreation(
        CONTEXT,
        roleCreationInput(),
      );

    expect(result.entity)
      .not.toHaveProperty(field);

    expect(result.document)
      .not.toHaveProperty(field);
  });

  it.each([
    { id: "unexpected-role" },
    { userId: "unexpected-user" },
    { schemaVersion: 999 },
    { version: GROWTH_INITIAL_ENTITY_VERSION + 1 },
    { createdAt: CREATED_AT },
    { updatedAt: UPDATED_AT },
    { archivedAt: TIMESTAMP },
  ])("rejects unexpected controlled fields %j", (overrides) => {
    const input = roleCreationInput();

    expectError(
      () =>
        prepareGrowthCareerRoleCreation(
          CONTEXT,
          {
            ...input,
            candidate: {
              ...input.candidate,
              ...overrides,
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unexpected trusted document identifier", () => {
    expectError(
      () =>
        prepareGrowthCareerRoleCreation(
          CONTEXT,
          {
            ...roleCreationInput(),
            documentId: "different-role",
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unexpected trusted owner", () => {
    expectError(
      () =>
        prepareGrowthCareerRoleCreation(
          {
            ...CONTEXT,
            userId: "different-user",
          },
          roleCreationInput(),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects an unexpected trusted timestamp", () => {
    expectError(
      () =>
        prepareGrowthCareerRoleCreation(
          {
            ...CONTEXT,
            timestamp: UPDATED_AT,
          },
          roleCreationInput(),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects noncanonical normalized titles", () => {
    const input = roleCreationInput();

    expectError(
      () =>
        prepareGrowthCareerRoleCreation(
          CONTEXT,
          {
            ...input,
            candidate: {
              ...input.candidate,
              normalizedTitle: "incorrect",
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects explicitly undefined optional fields", () => {
    const input = roleCreationInput();

    expectError(
      () =>
        prepareGrowthCareerRoleCreation(
          CONTEXT,
          {
            ...input,
            candidate: {
              ...input.candidate,
              notes: undefined,
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects unknown persisted fields", () => {
    const input = roleCreationInput();

    const candidate = {
      ...input.candidate,
      unexpectedField: true,
    };

    expectError(
      () =>
        prepareGrowthCareerRoleCreation(
          CONTEXT,
          {
            ...input,
            candidate,
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects derived readiness fields", () => {
    const input = roleCreationInput();

    const candidate = {
      ...input.candidate,
      readinessBasisPoints: 5000,
    };

    expectError(
      () =>
        prepareGrowthCareerRoleCreation(
          CONTEXT,
          {
            ...input,
            candidate,
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects derived proficiency inside requirements", () => {
    const input = roleCreationInput({
      skillRequirements: [
        {
          skillId: "skill-001",
          requiredProficiency: 4,
        },
      ],
    });

    const candidate = {
      ...input.candidate,

      skillRequirements:
        input.candidate.skillRequirements.map(
          (requirement) => ({
            ...requirement,
            currentProficiency: 2,
          }),
        ),
    };

    expectError(
      () =>
        prepareGrowthCareerRoleCreation(
          CONTEXT,
          {
            ...input,
            candidate,
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects duplicate skill requirements", () => {
    const input = roleCreationInput({
      skillRequirements: [
        {
          skillId: "skill-001",
          requiredProficiency: 3,
        },
      ],
    });

    expectError(
      () =>
        prepareGrowthCareerRoleCreation(
          CONTEXT,
          {
            ...input,
            candidate: {
              ...input.candidate,

              skillRequirements: [
                ...input.candidate.skillRequirements,
                {
                  skillId: "skill-001",
                  requiredProficiency: 4,
                },
              ],
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("does not mutate creation inputs", () => {
    const input = roleCreationInput({
      directionIds: ["direction-001"],
      skillRequirements: [
        {
          skillId: "skill-001",
          requiredProficiency: 3,
        },
      ],
    });

    const original = structuredClone(input);

    prepareGrowthCareerRoleCreation(
      CONTEXT,
      input,
    );

    expect(input).toStrictEqual(original);
  });

  it("returns isolated prepared skill requirements", () => {
    const input = roleCreationInput({
      skillRequirements: [
        {
          skillId: "skill-001",
          requiredProficiency: 3,
        },
      ],
    });

    const result =
      prepareGrowthCareerRoleCreation(
        CONTEXT,
        input,
      );

    expect(result.entity)
      .not.toBe(input.candidate);

    expect(result.entity.skillRequirements)
      .not.toBe(input.candidate.skillRequirements);

    expect(result.entity.skillRequirements[0])
      .not.toBe(input.candidate.skillRequirements[0]);

    expect(result.entity.skillRequirements)
      .not.toBe(result.document.skillRequirements);
  });

  it("produces deterministic creation results", () => {
    const input = roleCreationInput();

    expect(
      prepareGrowthCareerRoleCreation(
        CONTEXT,
        input,
      ),
    ).toStrictEqual(
      prepareGrowthCareerRoleCreation(
        CONTEXT,
        input,
      ),
    );
  });
});

/* =========================================================
   Career direction concurrency boundaries
========================================================= */

describe("Career direction concurrency boundaries", () => {
  const maximumVersion =
    GROWTH_VALIDATION_LIMITS.maximumVersion;

  it("allows the final valid version advancement", () => {
    const input = directionInput({
      notes: "Final valid update",
    });

    const result =
      prepareGrowthCareerDirectionMutation(
        CONTEXT,
        {
          ...input,

          stored: {
            ...input.stored,
            version: maximumVersion - 1,
          },

          candidate: {
            ...input.candidate,
            version: maximumVersion - 1,
          },

          expectedVersion: maximumVersion - 1,
        },
      );

    expect(result.changed).toBe(true);
    expect(result.entity.version).toBe(maximumVersion);
    expect(result.entity.updatedAt).toBe(TIMESTAMP);
    expect(result.document).toStrictEqual(result.entity);
  });

  it("rejects meaningful changes at maximum version", () => {
    const input = directionInput({
      notes: "Cannot advance",
    });

    expectError(
      () =>
        prepareGrowthCareerDirectionMutation(
          CONTEXT,
          {
            ...input,

            stored: {
              ...input.stored,
              version: maximumVersion,
            },

            candidate: {
              ...input.candidate,
              version: maximumVersion,
            },

            expectedVersion: maximumVersion,
          },
        ),
      "LIMIT_EXCEEDED",
    );
  });

  it("allows unchanged mutations at maximum version", () => {
    const input = directionInput();

    const stored = {
      ...input.stored,
      version: maximumVersion,
    };

    const result =
      prepareGrowthCareerDirectionMutation(
        CONTEXT,
        {
          ...input,
          stored,
          candidate: structuredClone(stored),
          expectedVersion: maximumVersion,
        },
      );

    expect(result).toStrictEqual({
      entity: stored,
      changed: false,
      document: null,
    });
  });

  it("rejects stale no-op mutations at maximum version", () => {
    const input = directionInput();

    const stored = {
      ...input.stored,
      version: maximumVersion,
    };

    expectError(
      () =>
        prepareGrowthCareerDirectionMutation(
          CONTEXT,
          {
            ...input,
            stored,
            candidate: structuredClone(stored),
            expectedVersion: maximumVersion - 1,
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
    -Infinity,
    maximumVersion + 1,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid expected version %s", (version) => {
    expectError(
      () =>
        prepareGrowthCareerDirectionMutation(
          CONTEXT,
          {
            ...directionInput(),
            expectedVersion: version,
          },
        ),
      "VALIDATION_FAILED",
    );
  });

  it.each([
    0,
    -1,
    1.5,
    maximumVersion + 1,
  ])("rejects invalid stored version %s", (version) => {
    const input = directionInput();

    expectError(
      () =>
        prepareGrowthCareerDirectionMutation(
          CONTEXT,
          {
            ...input,

            stored: {
              ...input.stored,
              version,
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("advances the version only once for multiple changes", () => {
    const result =
      prepareGrowthCareerDirectionMutation(
        CONTEXT,
        directionInput({
          title: "New direction",
          notes: "New notes",
          favorite: false,
          skillIds: ["skill-002", "skill-003"],
          pathIds: [],
          description: null,
        }),
      );

    expect(result.changed).toBe(true);
    expect(result.entity.version).toBe(VERSION + 1);
    expect(result.entity.updatedAt).toBe(TIMESTAMP);
  });

  it("allows a meaningful change at the same timestamp", () => {
    const result =
      prepareGrowthCareerDirectionMutation(
        {
          ...CONTEXT,
          timestamp: UPDATED_AT,
        },
        directionInput({
          notes: "Changed notes",
        }),
      );

    expect(result.changed).toBe(true);
    expect(result.entity.version).toBe(VERSION + 1);
    expect(result.entity.updatedAt).toBe(UPDATED_AT);
  });
});

/* =========================================================
   Career role concurrency boundaries
========================================================= */

describe("Career role concurrency boundaries", () => {
  const maximumVersion =
    GROWTH_VALIDATION_LIMITS.maximumVersion;

  it("allows the final valid version advancement", () => {
    const input = roleInput({
      notes: "Final valid update",
    });

    const result =
      prepareGrowthCareerRoleMutation(
        CONTEXT,
        {
          ...input,

          stored: {
            ...input.stored,
            version: maximumVersion - 1,
          },

          candidate: {
            ...input.candidate,
            version: maximumVersion - 1,
          },

          expectedVersion: maximumVersion - 1,
        },
      );

    expect(result.changed).toBe(true);
    expect(result.entity.version).toBe(maximumVersion);
    expect(result.entity.updatedAt).toBe(TIMESTAMP);
    expect(result.document).toStrictEqual(result.entity);
  });

  it("rejects meaningful changes at maximum version", () => {
    const input = roleInput({
      notes: "Cannot advance",
    });

    expectError(
      () =>
        prepareGrowthCareerRoleMutation(
          CONTEXT,
          {
            ...input,

            stored: {
              ...input.stored,
              version: maximumVersion,
            },

            candidate: {
              ...input.candidate,
              version: maximumVersion,
            },

            expectedVersion: maximumVersion,
          },
        ),
      "LIMIT_EXCEEDED",
    );
  });

  it("allows unchanged mutations at maximum version", () => {
    const input = roleInput();

    const stored = {
      ...input.stored,
      version: maximumVersion,
    };

    const result =
      prepareGrowthCareerRoleMutation(
        CONTEXT,
        {
          ...input,
          stored,
          candidate: structuredClone(stored),
          expectedVersion: maximumVersion,
        },
      );

    expect(result).toStrictEqual({
      entity: stored,
      changed: false,
      document: null,
    });
  });

  it("rejects stale no-op mutations at maximum version", () => {
    const input = roleInput();

    const stored = {
      ...input.stored,
      version: maximumVersion,
    };

    expectError(
      () =>
        prepareGrowthCareerRoleMutation(
          CONTEXT,
          {
            ...input,
            stored,
            candidate: structuredClone(stored),
            expectedVersion: maximumVersion - 1,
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
    -Infinity,
    maximumVersion + 1,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid expected version %s", (version) => {
    expectError(
      () =>
        prepareGrowthCareerRoleMutation(
          CONTEXT,
          {
            ...roleInput(),
            expectedVersion: version,
          },
        ),
      "VALIDATION_FAILED",
    );
  });

  it.each([
    0,
    -1,
    1.5,
    maximumVersion + 1,
  ])("rejects invalid stored version %s", (version) => {
    const input = roleInput();

    expectError(
      () =>
        prepareGrowthCareerRoleMutation(
          CONTEXT,
          {
            ...input,

            stored: {
              ...input.stored,
              version,
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("advances the version only once for multiple changes", () => {
    const result =
      prepareGrowthCareerRoleMutation(
        CONTEXT,
        roleInput({
          title: "Senior engineer",
          notes: "New notes",
          favorite: false,
          description: null,
          directionIds: [],
          skillRequirements: [
            {
              skillId: "skill-002",
              requiredProficiency: 4,
            },
          ],
        }),
      );

    expect(result.changed).toBe(true);
    expect(result.entity.version).toBe(VERSION + 1);
    expect(result.entity.updatedAt).toBe(TIMESTAMP);
  });

  it("allows a meaningful change at the same timestamp", () => {
    const result =
      prepareGrowthCareerRoleMutation(
        {
          ...CONTEXT,
          timestamp: UPDATED_AT,
        },
        roleInput({
          notes: "Changed notes",
        }),
      );

    expect(result.changed).toBe(true);
    expect(result.entity.version).toBe(VERSION + 1);
    expect(result.entity.updatedAt).toBe(UPDATED_AT);
  });
});

/* =========================================================
   Career direction status preparation
========================================================= */

describe("Career direction status preparation", () => {
  function statusInput() {
    const stored = createStoredDirection();

    return {
      documentId: stored.id,
      stored,
      expectedVersion: stored.version,
      status: "pursuing" as const,
    };
  }

  it("prepares a meaningful status transition", () => {
    const input = statusInput();

    const result =
      prepareGrowthCareerDirectionStatus(
        CONTEXT,
        input,
      );

    expect(result).toStrictEqual({
      entity: {
        ...input.stored,
        status: "pursuing",
        version: VERSION + 1,
        updatedAt: TIMESTAMP,
      },
      changed: true,
      document: {
        ...input.stored,
        status: "pursuing",
        version: VERSION + 1,
        updatedAt: TIMESTAMP,
      },
    });
  });

  it("supports reversing a status transition", () => {
    const input = statusInput();

    const result =
      prepareGrowthCareerDirectionStatus(
        CONTEXT,
        {
          ...input,
          stored: {
            ...input.stored,
            status: "pursuing",
          },
          status: GROWTH_INITIAL_STATUSES.careerDirection,
        },
      );

    expect(result.changed).toBe(true);
    expect(result.entity.status)
      .toBe(GROWTH_INITIAL_STATUSES.careerDirection);
    expect(result.entity.version).toBe(VERSION + 1);
  });

  it("returns no document for an unchanged status", () => {
    const input = statusInput();

    const result =
      prepareGrowthCareerDirectionStatus(
        CONTEXT,
        {
          ...input,
          status: input.stored.status,
        },
      );

    expect(result).toStrictEqual({
      entity: input.stored,
      changed: false,
      document: null,
    });

    expect(result.entity).not.toBe(input.stored);
  });

  it.each([true, false])(
    "rejects stale versions when changed is %s",
    (changed) => {
      const input = statusInput();

      expectError(
        () =>
          prepareGrowthCareerDirectionStatus(
            CONTEXT,
            {
              ...input,
              status: changed
                ? input.status
                : input.stored.status,
              expectedVersion: VERSION - 1,
            },
          ),
        "VERSION_CONFLICT",
      );
    },
  );

  it.each([true, false])(
    "rejects archived directions when changed is %s",
    (changed) => {
      const input = statusInput();

      expectError(
        () =>
          prepareGrowthCareerDirectionStatus(
            CONTEXT,
            {
              ...input,
              stored: {
                ...input.stored,
                archivedAt: UPDATED_AT,
              },
              status: changed
                ? input.status
                : input.stored.status,
            },
          ),
        "INVALID_TRANSITION",
      );
    },
  );

  it("rejects unexpected document identity", () => {
    expectError(
      () =>
        prepareGrowthCareerDirectionStatus(
          CONTEXT,
          {
            ...statusInput(),
            documentId: "unexpected-direction",
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects unexpected ownership", () => {
    expectError(
      () =>
        prepareGrowthCareerDirectionStatus(
          {
            ...CONTEXT,
            userId: "unexpected-user",
          },
          statusInput(),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects invalid status values", () => {
    const input = statusInput();

    expectError(
      () =>
        prepareGrowthCareerDirectionStatus(
          CONTEXT,
          {
            ...input,
            status: "invalid-status" as typeof input.status,
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects corrupt authoritative documents", () => {
    const input = statusInput();

    expectError(
      () =>
        prepareGrowthCareerDirectionStatus(
          CONTEXT,
          {
            ...input,
            stored: {
              ...input.stored,
              normalizedTitle: "incorrect",
            },
          },
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects backward timestamps", () => {
    expectError(
      () =>
        prepareGrowthCareerDirectionStatus(
          {
            ...CONTEXT,
            timestamp: CREATED_AT,
          },
          statusInput(),
        ),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects status changes at maximum version", () => {
    const input = statusInput();

    const maximumVersion =
      GROWTH_VALIDATION_LIMITS.maximumVersion;

    expectError(
      () =>
        prepareGrowthCareerDirectionStatus(
          CONTEXT,
          {
            ...input,
            stored: {
              ...input.stored,
              version: maximumVersion,
            },
            expectedVersion: maximumVersion,
          },
        ),
      "LIMIT_EXCEEDED",
    );
  });

  it("allows unchanged status at maximum version", () => {
    const input = statusInput();

    const maximumVersion =
      GROWTH_VALIDATION_LIMITS.maximumVersion;

    const stored = {
      ...input.stored,
      version: maximumVersion,
    };

    const result =
      prepareGrowthCareerDirectionStatus(
        CONTEXT,
        {
          ...input,
          stored,
          expectedVersion: maximumVersion,
          status: stored.status,
        },
      );

    expect(result).toStrictEqual({
      entity: stored,
      changed: false,
      document: null,
    });
  });

  it("does not mutate authoritative state", () => {
    const input = statusInput();
    const original = structuredClone(input);

    prepareGrowthCareerDirectionStatus(
      CONTEXT,
      input,
    );

    expect(input).toStrictEqual(original);
  });
});

/* =========================================================
   Career planning lifecycle test adapters
========================================================= */

const lifecycleAdapters = [
  {
    name: "direction",

    createStored: createStoredDirection,

    prepare: (
      stored: ReturnType<typeof createStoredDirection>,
      transition: "archive" | "restore",
      expectedVersion = stored.version,
      context = CONTEXT,
      documentId = stored.id,
    ) =>
      prepareGrowthCareerDirectionLifecycle(
        context,
        {
          stored,
          transition,
          expectedVersion,
          documentId,
        },
      ),
  },
  {
    name: "role",

    createStored: createStoredRole,

    prepare: (
      stored: ReturnType<typeof createStoredRole>,
      transition: "archive" | "restore",
      expectedVersion = stored.version,
      context = CONTEXT,
      documentId = stored.id,
    ) =>
      prepareGrowthCareerRoleLifecycle(
        context,
        {
          stored,
          transition,
          expectedVersion,
          documentId,
        },
      ),
  },
] as const;

/* =========================================================
   Shared lifecycle integrity coverage
========================================================= */

function registerLifecycleTests<
  Entity extends ReturnType<typeof createStoredDirection>
    | ReturnType<typeof createStoredRole>,
>(
  name: string,
  createStored: () => Entity,
  prepare: (
    stored: Entity,
    transition: "archive" | "restore",
    expectedVersion?: number,
    context?: typeof CONTEXT,
    documentId?: string,
  ) => {
    entity: Entity;
    changed: true;
    document: unknown;
  },
): void {
  describe(`Career ${name} lifecycle preparation`, () => {
    it("archives without changing unrelated fields", () => {
      const stored = createStored();

      const expected = {
        ...stored,
        archivedAt: TIMESTAMP,
        version: VERSION + 1,
        updatedAt: TIMESTAMP,
      };

      expect(
        prepare(stored, "archive"),
      ).toStrictEqual({
        entity: expected,
        changed: true,
        document: expected,
      });
    });

    it("restores without changing unrelated fields", () => {
      const stored = {
        ...createStored(),
        archivedAt: UPDATED_AT,
      };

      const expected = {
        ...createStored(),
        version: VERSION + 1,
        updatedAt: TIMESTAMP,
      };

      expect(
        prepare(stored, "restore"),
      ).toStrictEqual({
        entity: expected,
        changed: true,
        document: expected,
      });
    });

    it("rejects repeated archive operations", () => {
      expectError(
        () =>
          prepare(
            {
              ...createStored(),
              archivedAt: UPDATED_AT,
            },
            "archive",
          ),
        "INVALID_TRANSITION",
      );
    });

    it("rejects restoration of active entities", () => {
      expectError(
        () => prepare(createStored(), "restore"),
        "INVALID_TRANSITION",
      );
    });

    it.each(["archive", "restore"] as const)(
      "rejects stale versions during %s",
      (transition) => {
        const stored = createStored();

        const entity =
          transition === "restore"
            ? {
                ...stored,
                archivedAt: UPDATED_AT,
              }
            : stored;

        expectError(
          () =>
            prepare(
              entity,
              transition,
              VERSION - 1,
            ),
          "VERSION_CONFLICT",
        );
      },
    );

    it.each(["archive", "restore"] as const)(
      "rejects version exhaustion during %s",
      (transition) => {
        const stored = {
          ...createStored(),
          version: GROWTH_VALIDATION_LIMITS.maximumVersion,
        };

        const entity =
          transition === "restore"
            ? {
                ...stored,
                archivedAt: UPDATED_AT,
              }
            : stored;

        expectError(
          () => prepare(entity, transition),
          "LIMIT_EXCEEDED",
        );
      },
    );

    it("rejects unexpected ownership", () => {
      expectError(
        () =>
          prepare(
            createStored(),
            "archive",
            VERSION,
            {
              ...CONTEXT,
              userId: "unexpected-user",
            },
          ),
        "INTEGRITY_ERROR",
      );
    });

    it("rejects unexpected document identity", () => {
      expectError(
        () =>
          prepare(
            createStored(),
            "archive",
            VERSION,
            CONTEXT,
            "unexpected-document",
          ),
        "INTEGRITY_ERROR",
      );
    });

    it("rejects backward timestamps", () => {
      expectError(
        () =>
          prepare(
            createStored(),
            "archive",
            VERSION,
            {
              ...CONTEXT,
              timestamp: CREATED_AT,
            },
          ),
        "INTEGRITY_ERROR",
      );
    });

    it("rejects corrupt authoritative state", () => {
      expectError(
        () =>
          prepare(
            {
              ...createStored(),
              normalizedTitle: "incorrect",
            },
            "archive",
          ),
        "INTEGRITY_ERROR",
      );
    });

    it("rejects unsupported transitions", () => {
      expectError(
        () =>
          prepare(
            createStored(),
            "invalid" as "archive",
          ),
        "INTEGRITY_ERROR",
      );
    });

    it("does not mutate stored state", () => {
      const stored = createStored();
      const original = structuredClone(stored);

      prepare(stored, "archive");

      expect(stored).toStrictEqual(original);
    });

    it("supports a complete archive and restore cycle", () => {
      const stored = createStored();

      const archived =
        prepare(stored, "archive");

      const restored =
        prepare(
          archived.entity,
          "restore",
          archived.entity.version,
        );

      expect(restored.entity).toStrictEqual({
        ...stored,
        version: VERSION + 2,
        updatedAt: TIMESTAMP,
      });

      expect(restored.document)
        .toStrictEqual(restored.entity);

      expect(restored.entity)
        .not.toHaveProperty("archivedAt");
    });
  });
}

registerLifecycleTests(
  lifecycleAdapters[0].name,
  lifecycleAdapters[0].createStored,
  lifecycleAdapters[0].prepare,
);

registerLifecycleTests(
  lifecycleAdapters[1].name,
  lifecycleAdapters[1].createStored,
  lifecycleAdapters[1].prepare,
);

/* =========================================================
   Exhaustive career direction status transitions
========================================================= */

describe("Career direction status transition matrix", () => {
  const statuses =
    growthCareerDirectionSchema.shape.status.options;

  const transitions = statuses.flatMap(
    (previous) =>
      statuses.map((next) => ({
        previous,
        next,
      })),
  );

  it.each(transitions)(
    "prepares $previous -> $next",
    ({ previous, next }) => {
      const stored = {
        ...createStoredDirection(),
        status: previous,
      };

      const original = structuredClone(stored);

      const result =
        prepareGrowthCareerDirectionStatus(
          CONTEXT,
          {
            documentId: stored.id,
            stored,
            expectedVersion: stored.version,
            status: next,
          },
        );

      const changed = previous !== next;

      const expected = {
        ...stored,
        status: next,
        version: VERSION + (changed ? 1 : 0),
        updatedAt: changed
          ? TIMESTAMP
          : UPDATED_AT,
      };

      expect(result).toStrictEqual({
        entity: expected,
        changed,
        document: changed ? expected : null,
      });

      expect(stored).toStrictEqual(original);

      if (result.changed) {
        expect(
          parseCanonicalGrowthDocument(
            result.document,
            growthCareerDirectionSchema,
          ),
        ).toStrictEqual(expected);
      }
    },
  );

  it.each(transitions)(
    "rejects archived transition $previous -> $next",
    ({ previous, next }) => {
      const stored = {
        ...createStoredDirection(),
        status: previous,
        archivedAt: UPDATED_AT,
      };

      expectError(
        () =>
          prepareGrowthCareerDirectionStatus(
            CONTEXT,
            {
              documentId: stored.id,
              stored,
              expectedVersion: stored.version,
              status: next,
            },
          ),
        "INVALID_TRANSITION",
      );
    },
  );

  it.each(statuses)(
    "preserves %s across archive and restore",
    (status) => {
      const stored = {
        ...createStoredDirection(),
        status,
      };

      const archived =
        prepareGrowthCareerDirectionLifecycle(
          CONTEXT,
          {
            documentId: stored.id,
            stored,
            expectedVersion: stored.version,
            transition: "archive",
          },
        );

      expect(archived.entity.status).toBe(status);
      expect(archived.entity.archivedAt)
        .toBe(TIMESTAMP);

      const restored =
        prepareGrowthCareerDirectionLifecycle(
          CONTEXT,
          {
            documentId: stored.id,
            stored: archived.entity,
            expectedVersion: archived.entity.version,
            transition: "restore",
          },
        );

      expect(restored.entity).toStrictEqual({
        ...stored,
        version: VERSION + 2,
        updatedAt: TIMESTAMP,
      });

      expect(restored.entity)
        .not.toHaveProperty("archivedAt");
    },
  );
});
