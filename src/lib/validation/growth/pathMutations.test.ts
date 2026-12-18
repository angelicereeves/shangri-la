import { describe, expect, it } from "vitest";

import {
  GROWTH_PATH_ENTITY_OPERATION_TYPES,
  GROWTH_PATH_STEP_OPERATION_TYPES,
  GROWTH_PATH_OPERATION_TYPES,
} from "@/types/growth/pathOperations";

import {
  GROWTH_PATH_REQUEST_SCHEMAS,
  isGrowthPathOperation,
  type GrowthPathOperation,
} from "./pathMutations";

/* =========================================================
   Request fixtures
========================================================= */

const operationId = "operation-123";

const pathIdentity = {
  entityId: "path-123",
  expectedVersion: 3,
};

const parentIdentity = {
  pathId: "path-123",
  expectedPathVersion: 5,
};

const stepIdentity = {
  entityId: "step-123",
  expectedVersion: 2,
  ...parentIdentity,
};

const fixtures = {
  "path.createPath": {
    title: "Full-stack development",
  },

  "path.updatePath": {
    ...pathIdentity,
    changes: {
      title: "Advanced development",
    },
  },

  "path.setStatus": {
    ...pathIdentity,
    status: "active",
  },

  "path.archivePath": {
    ...pathIdentity,
  },

  "path.restorePath": {
    ...pathIdentity,
  },

  "path.createStep": {
    ...parentIdentity,
    title: "Learn TypeScript",
  },

  "path.updateStep": {
    ...stepIdentity,
    changes: {
      title: "Advanced TypeScript",
    },
  },

  "path.setStepStatus": {
    ...stepIdentity,
    status: "completed",
  },

  "path.archiveStep": {
    ...stepIdentity,
  },

  "path.restoreStep": {
    ...stepIdentity,
  },

  "path.reorderStep": {
    ...stepIdentity,
    order: 10,
  },

  "path.setStepDependencies": {
    ...stepIdentity,
    dependencyIds: ["step-456"],
  },
} satisfies Record<GrowthPathOperation, object>;

const operations = GROWTH_PATH_OPERATION_TYPES;

const existingEntityOperations = operations.filter(
  (operation) =>
    operation !== "path.createPath" &&
    operation !== "path.createStep",
);

function request(
  operationType: GrowthPathOperation,
  ...args: [] | [payload: unknown]
) {
  return {
    operationId,
    operationType,
    payload:
      args.length === 0
        ? fixtures[operationType]
        : args[0],
  };
}

function accepts(
  operationType: GrowthPathOperation,
  ...args: [] | [payload: unknown]
) {
  return GROWTH_PATH_REQUEST_SCHEMAS[
    operationType
  ].safeParse(
    request(operationType, ...args),
  ).success;
}

function omitField(
  value: object,
  field: string,
) {
  const copy: Record<string, unknown> = {
    ...value,
  };

  delete copy[field];

  return copy;
}

/* =========================================================
   Registry completeness
========================================================= */

describe("Development path operation registry", () => {
  it("registers exactly twelve operations", () => {
    expect(
      Object.keys(GROWTH_PATH_REQUEST_SCHEMAS),
    ).toHaveLength(12);
  });

  it("matches the complete operation classification", () => {
    expect(
      Object.keys(GROWTH_PATH_REQUEST_SCHEMAS).sort(),
    ).toEqual([...operations].sort());
  });

  it("classifies exactly five path entity operations", () => {
    expect(
      GROWTH_PATH_ENTITY_OPERATION_TYPES,
    ).toHaveLength(5);
  });

  it("classifies exactly seven path step operations", () => {
    expect(
      GROWTH_PATH_STEP_OPERATION_TYPES,
    ).toHaveLength(7);
  });

  it("does not duplicate operations", () => {
    expect(new Set(operations).size).toBe(12);
  });

  it("keeps the operation classifications disjoint", () => {
    const entityOperations = new Set<string>(
      GROWTH_PATH_ENTITY_OPERATION_TYPES,
    );

    for (const operation of GROWTH_PATH_STEP_OPERATION_TYPES) {
      expect(
        entityOperations.has(operation),
      ).toBe(false);
    }
  });

  it("freezes the request registry", () => {
    expect(
      Object.isFrozen(GROWTH_PATH_REQUEST_SCHEMAS),
    ).toBe(true);
  });

  it("freezes all operation classifications", () => {
    expect(
      Object.isFrozen(GROWTH_PATH_ENTITY_OPERATION_TYPES),
    ).toBe(true);

    expect(
      Object.isFrozen(GROWTH_PATH_STEP_OPERATION_TYPES),
    ).toBe(true);

    expect(
      Object.isFrozen(GROWTH_PATH_OPERATION_TYPES),
    ).toBe(true);
  });

  it.each(operations)(
    "recognizes %s",
    (operation) => {
      expect(
        isGrowthPathOperation(operation),
      ).toBe(true);
    },
  );

  it.each([
    "",
    "path",
    "path.unknown",
    "path.create",
    "PATH.createPath",
    "path.createPath ",
    " path.createPath",
    "skill.createSkill",
    "learning.createItem",
    "practice.recordSession",
    "organization.createDomain",
    "constructor",
    "prototype",
    "__proto__",
    "toString",
    "hasOwnProperty",
    null,
    undefined,
    0,
    1,
    true,
    false,
    {},
    [],
    ["path.createPath"],
  ])("rejects unsupported operation %j", (value) => {
    expect(
      isGrowthPathOperation(value),
    ).toBe(false);
  });
});

/* =========================================================
   Valid operation-specific requests
========================================================= */

describe.each(operations)(
  "Development path request: %s",
  (operation) => {
    const schema =
      GROWTH_PATH_REQUEST_SCHEMAS[operation];

    it("accepts a valid request", () => {
      expect(accepts(operation)).toBe(true);
    });

    it("preserves the operation identity", () => {
      const parsed = schema.parse(
        request(operation),
      );

      expect(parsed.operationId).toBe(operationId);
      expect(parsed.operationType).toBe(operation);
    });

    it("preserves the supplied payload fields", () => {
      const parsed = schema.parse(
        request(operation),
      );

      expect(parsed.payload).toMatchObject(
        fixtures[operation],
      );
    });

    it("accepts a serialized request", () => {
      const serialized = JSON.parse(
        JSON.stringify(request(operation)),
      );

      expect(
        schema.safeParse(serialized).success,
      ).toBe(true);
    });
  },
);

/* =========================================================
   Strict request envelope validation
========================================================= */

describe.each(operations)(
  "Request envelope integrity: %s",
  (operation) => {
    const schema =
      GROWTH_PATH_REQUEST_SCHEMAS[operation];

    it.each([
      "operationId",
      "operationType",
      "payload",
    ])("requires %s", (field) => {
      expect(
        schema.safeParse(
          omitField(request(operation), field),
        ).success,
      ).toBe(false);
    });

    it.each([
      "userId",
      "entityId",
      "pathId",
      "version",
      "expectedVersion",
      "expectedPathVersion",
      "schemaVersion",
      "requestFingerprint",
      "createdAt",
      "updatedAt",
      "result",
      "unexpected",
    ])("rejects unexpected envelope field %s", (field) => {
      expect(
        schema.safeParse({
          ...request(operation),
          [field]: "unexpected-value",
        }).success,
      ).toBe(false);
    });

    it.each([
      null,
      undefined,
      "",
      0,
      true,
      [],
      {},
    ])("rejects malformed envelope %j", (value) => {
      expect(
        schema.safeParse(value).success,
      ).toBe(false);
    });

    it.each([
      null,
      undefined,
      "",
      0,
      true,
      [],
    ])("rejects malformed payload %j", (payload) => {
      expect(
        accepts(operation, payload),
      ).toBe(false);
    });

    it.each([
      "",
      null,
      undefined,
      0,
      true,
      {},
      [],
    ])("rejects invalid operation identifier %j", (value) => {
      expect(
        schema.safeParse({
          ...request(operation),
          operationId: value,
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Operation discriminator isolation
========================================================= */

describe.each(operations)(
  "Request discriminator isolation: %s",
  (operation) => {
    it.each(
      operations.filter(
        (other) => other !== operation,
      ),
    )("rejects the discriminator %s", (other) => {
      expect(
        GROWTH_PATH_REQUEST_SCHEMAS[
          operation
        ].safeParse({
          ...request(operation),
          operationType: other,
        }).success,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Required payload fields
========================================================= */

describe.each(operations)(
  "Required payload fields: %s",
  (operation) => {
    it.each(
      Object.keys(fixtures[operation]),
    )("requires %s", (field) => {
      expect(
        accepts(
          operation,
          omitField(fixtures[operation], field),
        ),
      ).toBe(false);
    });
  },
);

/* =========================================================
   Entity concurrency validation
========================================================= */

const invalidVersions = [
  0,
  -1,
  -100,
  0.5,
  1.5,
  Number.MAX_SAFE_INTEGER + 1,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  Number.NaN,
  "1",
  "",
  null,
  undefined,
  true,
  false,
  {},
  [],
];

const invalidIdentifiers = [
  "",
  null,
  undefined,
  0,
  123,
  true,
  false,
  {},
  [],
];

describe.each(existingEntityOperations)(
  "Entity concurrency validation: %s",
  (operation) => {
    it.each(invalidVersions)(
      "rejects invalid expectedVersion %j",
      (expectedVersion) => {
        expect(
          accepts(operation, {
            ...fixtures[operation],
            expectedVersion,
          }),
        ).toBe(false);
      },
    );

    it.each(invalidIdentifiers)(
      "rejects invalid entityId %j",
      (entityId) => {
        expect(
          accepts(operation, {
            ...fixtures[operation],
            entityId,
          }),
        ).toBe(false);
      },
    );

    it.each([
      1,
      2,
      100,
    ])("accepts expectedVersion %s", (expectedVersion) => {
      expect(
        accepts(operation, {
          ...fixtures[operation],
          expectedVersion,
        }),
      ).toBe(true);
    });
  },
);

/* =========================================================
   Parent concurrency validation
========================================================= */

describe.each(GROWTH_PATH_STEP_OPERATION_TYPES)(
  "Parent concurrency validation: %s",
  (operation) => {
    it.each(invalidVersions)(
      "rejects invalid expectedPathVersion %j",
      (expectedPathVersion) => {
        expect(
          accepts(operation, {
            ...fixtures[operation],
            expectedPathVersion,
          }),
        ).toBe(false);
      },
    );

    it.each(invalidIdentifiers)(
      "rejects invalid pathId %j",
      (pathId) => {
        expect(
          accepts(operation, {
            ...fixtures[operation],
            pathId,
          }),
        ).toBe(false);
      },
    );

    it.each([
      1,
      2,
      100,
    ])("accepts expectedPathVersion %s", (expectedPathVersion) => {
      expect(
        accepts(operation, {
          ...fixtures[operation],
          expectedPathVersion,
        }),
      ).toBe(true);
    });
  },
);

/* =========================================================
   Independent entity and parent concurrency
========================================================= */

describe.each(
  GROWTH_PATH_STEP_OPERATION_TYPES.filter(
    (operation) => operation !== "path.createStep",
  ),
)(
  "Independent step concurrency: %s",
  (operation) => {
    it.each([
      [1, 1],
      [1, 100],
      [100, 1],
      [5, 5],
      [2, 9],
      [9, 2],
    ])(
      "accepts entity version %s and parent version %s",
      (expectedVersion, expectedPathVersion) => {
        expect(
          accepts(operation, {
            ...fixtures[operation],
            expectedVersion,
            expectedPathVersion,
          }),
        ).toBe(true);
      },
    );
  },
);

/* =========================================================
   Creation concurrency isolation
========================================================= */

describe("Path creation concurrency isolation", () => {
  it.each([
    "entityId",
    "expectedVersion",
    "pathId",
    "expectedPathVersion",
  ])("rejects %s during path creation", (field) => {
    expect(
      accepts("path.createPath", {
        ...fixtures["path.createPath"],
        [field]: 1,
      }),
    ).toBe(false);
  });

  it.each([
    "entityId",
    "expectedVersion",
  ])("rejects %s during step creation", (field) => {
    expect(
      accepts("path.createStep", {
        ...fixtures["path.createStep"],
        [field]: 1,
      }),
    ).toBe(false);
  });
});

/* =========================================================
   Path entity and parent metadata isolation
========================================================= */

describe.each(GROWTH_PATH_ENTITY_OPERATION_TYPES)(
  "Path entity metadata isolation: %s",
  (operation) => {
    it("rejects a parent path identifier", () => {
      expect(
        accepts(operation, {
          ...fixtures[operation],
          pathId: "another-path",
        }),
      ).toBe(false);
    });

    it("rejects a parent concurrency version", () => {
      expect(
        accepts(operation, {
          ...fixtures[operation],
          expectedPathVersion: 3,
        }),
      ).toBe(false);
    });
  },
);

/* =========================================================
   Creation defaults
========================================================= */

describe("Development path creation defaults", () => {
  it("applies safe path creation defaults", () => {
    const parsed =
      GROWTH_PATH_REQUEST_SCHEMAS["path.createPath"].parse(
        request("path.createPath"),
      );

    expect(parsed.payload).toEqual({
      title: "Full-stack development",
      tagIds: [],
      skillIds: [],
      favorite: false,
    });
  });

  it("applies safe step creation defaults", () => {
    const parsed =
      GROWTH_PATH_REQUEST_SCHEMAS["path.createStep"].parse(
        request("path.createStep"),
      );

    expect(parsed.payload).toEqual({
      ...parentIdentity,
      title: "Learn TypeScript",
      dependencyIds: [],
      skillIds: [],
      learningItemIds: [],
      practiceSessionIds: [],
    });
  });

  it("does not share default path arrays between requests", () => {
    const schema =
      GROWTH_PATH_REQUEST_SCHEMAS["path.createPath"];

    const first = schema.parse(request("path.createPath"));

    first.payload.tagIds.push("tag-123");
    first.payload.skillIds.push("skill-123");

    const second = schema.parse(request("path.createPath"));

    expect(second.payload.tagIds).toEqual([]);
    expect(second.payload.skillIds).toEqual([]);
  });

  it("does not share default step arrays between requests", () => {
    const schema =
      GROWTH_PATH_REQUEST_SCHEMAS["path.createStep"];

    const first = schema.parse(request("path.createStep"));

    first.payload.dependencyIds.push("step-456");
    first.payload.skillIds.push("skill-123");
    first.payload.learningItemIds.push("learning-123");
    first.payload.practiceSessionIds.push("session-123");

    const second = schema.parse(request("path.createStep"));

    expect(second.payload.dependencyIds).toEqual([]);
    expect(second.payload.skillIds).toEqual([]);
    expect(second.payload.learningItemIds).toEqual([]);
    expect(second.payload.practiceSessionIds).toEqual([]);
  });
});

/* =========================================================
   Optional creation fields
========================================================= */

const pathOptionalFields = {
  description: "A structured development plan.",
  notes: "Review progress weekly.",
  tagIds: ["tag-123", "tag-456"],
  skillIds: ["skill-123", "skill-456"],
  favorite: true,
  targetCompletionDate: "2027-06-30",
};

const stepOptionalFields = {
  description: "Complete the TypeScript fundamentals.",
  notes: "Practice every morning.",
  dependencyIds: ["step-456", "step-789"],
  skillIds: ["skill-123", "skill-456"],
  learningItemIds: ["learning-123", "learning-456"],
  practiceSessionIds: ["session-123", "session-456"],
  targetCompletionDate: "2027-03-31",
};

describe("Optional path creation fields", () => {
  it.each(Object.entries(pathOptionalFields))(
    "accepts and preserves %s",
    (field, value) => {
      const parsed =
        GROWTH_PATH_REQUEST_SCHEMAS["path.createPath"].parse(
          request("path.createPath", {
            ...fixtures["path.createPath"],
            [field]: value,
          }),
        );

      expect(parsed.payload).toMatchObject({
        [field]: value,
      });
    },
  );

  it("accepts all optional fields together", () => {
    const payload = {
      ...fixtures["path.createPath"],
      ...pathOptionalFields,
    };

    const parsed =
      GROWTH_PATH_REQUEST_SCHEMAS["path.createPath"].parse(
        request("path.createPath", payload),
      );

    expect(parsed.payload).toEqual(payload);
  });
});

describe("Optional step creation fields", () => {
  it.each(Object.entries(stepOptionalFields))(
    "accepts and preserves %s",
    (field, value) => {
      const parsed =
        GROWTH_PATH_REQUEST_SCHEMAS["path.createStep"].parse(
          request("path.createStep", {
            ...fixtures["path.createStep"],
            [field]: value,
          }),
        );

      expect(parsed.payload).toMatchObject({
        [field]: value,
      });
    },
  );

  it("accepts all optional fields together", () => {
    const payload = {
      ...fixtures["path.createStep"],
      ...stepOptionalFields,
    };

    const parsed =
      GROWTH_PATH_REQUEST_SCHEMAS["path.createStep"].parse(
        request("path.createStep", payload),
      );

    expect(parsed.payload).toEqual(payload);
  });
});

/* =========================================================
   Creation nullability
========================================================= */

describe("Creation field nullability", () => {
  it.each([
    "title",
    "description",
    "notes",
    "organization",
    "tagIds",
    "skillIds",
    "favorite",
    "targetCompletionDate",
  ])("rejects null path creation field %s", (field) => {
    expect(
      accepts("path.createPath", {
        ...fixtures["path.createPath"],
        [field]: null,
      }),
    ).toBe(false);
  });

  it.each([
    "title",
    "description",
    "notes",
    "dependencyIds",
    "skillIds",
    "learningItemIds",
    "practiceSessionIds",
    "targetCompletionDate",
  ])("rejects null step creation field %s", (field) => {
    expect(
      accepts("path.createStep", {
        ...fixtures["path.createStep"],
        [field]: null,
      }),
    ).toBe(false);
  });
});

/* =========================================================
   Editable path fields
========================================================= */

const editablePathFields = {
  title: "Updated development path",
  ...pathOptionalFields,
};

const editableStepFields = {
  title: "Updated development step",
  description: stepOptionalFields.description,
  notes: stepOptionalFields.notes,
  skillIds: stepOptionalFields.skillIds,
  learningItemIds: stepOptionalFields.learningItemIds,
  practiceSessionIds: stepOptionalFields.practiceSessionIds,
  targetCompletionDate:
    stepOptionalFields.targetCompletionDate,
};

function acceptsPathChanges(changes: unknown) {
  return accepts("path.updatePath", {
    ...pathIdentity,
    changes,
  });
}

function acceptsStepChanges(changes: unknown) {
  return accepts("path.updateStep", {
    ...stepIdentity,
    changes,
  });
}

describe("Editable development path fields", () => {
  it.each(Object.entries(editablePathFields))(
    "accepts individual change to %s",
    (field, value) => {
      expect(
        acceptsPathChanges({
          [field]: value,
        }),
      ).toBe(true);
    },
  );

  it("accepts multiple editable changes together", () => {
    expect(
      acceptsPathChanges(editablePathFields),
    ).toBe(true);
  });

  it("accepts false as a meaningful favorite change", () => {
    expect(
      acceptsPathChanges({
        favorite: false,
      }),
    ).toBe(true);
  });

  it.each([
    "tagIds",
    "skillIds",
  ])("accepts clearing %s", (field) => {
    expect(
      acceptsPathChanges({
        [field]: [],
      }),
    ).toBe(true);
  });

  it("does not insert creation defaults into updates", () => {
    const parsed =
      GROWTH_PATH_REQUEST_SCHEMAS["path.updatePath"].parse(
        request("path.updatePath", {
          ...pathIdentity,
          changes: {
            title: "Updated title",
          },
        }),
      );

    expect(parsed.payload.changes).toEqual({
      title: "Updated title",
    });
  });
});

describe("Editable development step fields", () => {
  it.each(Object.entries(editableStepFields))(
    "accepts individual change to %s",
    (field, value) => {
      expect(
        acceptsStepChanges({
          [field]: value,
        }),
      ).toBe(true);
    },
  );

  it("accepts multiple editable changes together", () => {
    expect(
      acceptsStepChanges(editableStepFields),
    ).toBe(true);
  });

  it.each([
    "skillIds",
    "learningItemIds",
    "practiceSessionIds",
  ])("accepts clearing %s", (field) => {
    expect(
      acceptsStepChanges({
        [field]: [],
      }),
    ).toBe(true);
  });

  it("does not insert creation defaults into updates", () => {
    const parsed =
      GROWTH_PATH_REQUEST_SCHEMAS["path.updateStep"].parse(
        request("path.updateStep", {
          ...stepIdentity,
          changes: {
            title: "Updated step",
          },
        }),
      );

    expect(parsed.payload.changes).toEqual({
      title: "Updated step",
    });
  });
});

/* =========================================================
   Explicit optional field removal
========================================================= */

describe("Explicit path field removal", () => {
  it.each([
    "description",
    "notes",
    "organization",
    "targetCompletionDate",
  ])("accepts null to remove %s", (field) => {
    const parsed =
      GROWTH_PATH_REQUEST_SCHEMAS["path.updatePath"].parse(
        request("path.updatePath", {
          ...pathIdentity,
          changes: {
            [field]: null,
          },
        }),
      );

    expect(parsed.payload.changes).toEqual({
      [field]: null,
    });
  });

  it("accepts clearing every nullable field together", () => {
    expect(
      acceptsPathChanges({
        description: null,
        notes: null,
        organization: null,
        targetCompletionDate: null,
      }),
    ).toBe(true);
  });

  it.each([
    "title",
    "tagIds",
    "skillIds",
    "favorite",
  ])("rejects null for non-nullable field %s", (field) => {
    expect(
      acceptsPathChanges({
        [field]: null,
      }),
    ).toBe(false);
  });
});

describe("Explicit step field removal", () => {
  it.each([
    "description",
    "notes",
    "targetCompletionDate",
  ])("accepts null to remove %s", (field) => {
    const parsed =
      GROWTH_PATH_REQUEST_SCHEMAS["path.updateStep"].parse(
        request("path.updateStep", {
          ...stepIdentity,
          changes: {
            [field]: null,
          },
        }),
      );

    expect(parsed.payload.changes).toEqual({
      [field]: null,
    });
  });

  it("accepts clearing every nullable field together", () => {
    expect(
      acceptsStepChanges({
        description: null,
        notes: null,
        targetCompletionDate: null,
      }),
    ).toBe(true);
  });

  it.each([
    "title",
    "skillIds",
    "learningItemIds",
    "practiceSessionIds",
  ])("rejects null for non-nullable field %s", (field) => {
    expect(
      acceptsStepChanges({
        [field]: null,
      }),
    ).toBe(false);
  });
});

/* =========================================================
   Empty and malformed changes
========================================================= */

describe.each([
  "path.updatePath",
  "path.updateStep",
] as const)(
  "Change object integrity: %s",
  (operation) => {
    it.each([
      {},
      null,
      undefined,
      "",
      "updated",
      0,
      1,
      true,
      false,
      [],
      ["title"],
      {
        title: undefined,
      },
      {
        description: undefined,
        notes: undefined,
      },
      {
        title: undefined,
        description: undefined,
        targetCompletionDate: undefined,
      },
    ])("rejects empty or malformed changes %j", (changes) => {
      expect(
        accepts(operation, {
          ...fixtures[operation],
          changes,
        }),
      ).toBe(false);
    });

    it("accepts a meaningful change alongside undefined", () => {
      expect(
        accepts(operation, {
          ...fixtures[operation],
          changes: {
            title: "Meaningful change",
            description: undefined,
          },
        }),
      ).toBe(true);
    });
  },
);

/* =========================================================
   Server-controlled metadata protection
========================================================= */

const controlledFields = {
  id: "injected-id",
  userId: "another-user",
  schemaVersion: 1,
  version: 99,
  createdAt: "2026-12-16T12:00:00.000Z",
  updatedAt: "2026-12-16T12:00:00.000Z",
  archivedAt: "2026-12-16T12:00:00.000Z",
  completedAt: "2026-12-16T12:00:00.000Z",
  startedAt: "2026-12-16T12:00:00.000Z",
  normalizedTitle: "injected title",
  progressBasisPoints: 10000,
  progressSequence: 99,
  totalSteps: 10,
  completedSteps: 10,
  eventSequence: 99,
  pathVersion: 99,
  changed: true,
};

describe.each(operations)(
  "Controlled payload metadata: %s",
  (operation) => {
    it.each(Object.entries(controlledFields))(
      "rejects client-controlled %s",
      (field, value) => {
        expect(
          accepts(operation, {
            ...fixtures[operation],
            [field]: value,
          }),
        ).toBe(false);
      },
    );
  },
);

describe.each([
  "path.updatePath",
  "path.updateStep",
] as const)(
  "Controlled editable metadata: %s",
  (operation) => {
    it.each(Object.entries(controlledFields))(
      "rejects client-controlled change to %s",
      (field, value) => {
        expect(
          accepts(operation, {
            ...fixtures[operation],
            changes: {
              title: "Valid change",
              [field]: value,
            },
          }),
        ).toBe(false);
      },
    );
  },
);

/* =========================================================
   Dedicated mutation boundary isolation
========================================================= */

describe("Dedicated path mutation boundaries", () => {
  it.each([
    "status",
    "order",
    "dependencyIds",
    "pathId",
    "expectedPathVersion",
    "entityId",
    "expectedVersion",
    "learningItemIds",
    "practiceSessionIds",
  ])("rejects %s through ordinary path updates", (field) => {
    expect(
      acceptsPathChanges({
        title: "Valid change",
        [field]: "injected-value",
      }),
    ).toBe(false);
  });

  it.each([
    "status",
    "order",
    "dependencyIds",
    "pathId",
    "expectedPathVersion",
    "entityId",
    "expectedVersion",
    "organization",
    "tagIds",
    "favorite",
  ])("rejects %s through ordinary step updates", (field) => {
    expect(
      acceptsStepChanges({
        title: "Valid change",
        [field]: "injected-value",
      }),
    ).toBe(false);
  });
});

describe("Dedicated step mutation field isolation", () => {
  it("requires dependency changes through their dedicated operation", () => {
    expect(
      acceptsStepChanges({
        dependencyIds: ["step-456"],
      }),
    ).toBe(false);

    expect(
      accepts("path.setStepDependencies", {
        ...stepIdentity,
        dependencyIds: ["step-456"],
      }),
    ).toBe(true);
  });

  it("requires ordering changes through their dedicated operation", () => {
    expect(
      acceptsStepChanges({
        order: 10,
      }),
    ).toBe(false);

    expect(
      accepts("path.reorderStep", {
        ...stepIdentity,
        order: 10,
      }),
    ).toBe(true);
  });

  it("requires status changes through their dedicated operation", () => {
    expect(
      acceptsStepChanges({
        status: "completed",
      }),
    ).toBe(false);

    expect(
      accepts("path.setStepStatus", {
        ...stepIdentity,
        status: "completed",
      }),
    ).toBe(true);
  });

  it("requires path status changes through their dedicated operation", () => {
    expect(
      acceptsPathChanges({
        status: "active",
      }),
    ).toBe(false);

    expect(
      accepts("path.setStatus", {
        ...pathIdentity,
        status: "active",
      }),
    ).toBe(true);
  });
});

/* =========================================================
   Shared validation configuration
========================================================= */

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_PATH_LIMITS,
} from "@/config/growthPaths";

const validationLimits = GROWTH_VALIDATION_LIMITS;
const pathLimits = GROWTH_PATH_LIMITS;

/* =========================================================
   Identifier boundary fixtures
========================================================= */

const validBoundaryIdentifiers = [
  "a",
  "abc_123",
  "éducation",
  "development-path-123",
  "a".repeat(validationLimits.entityIdLength),
];

const invalidBoundaryIdentifiers = [
  " ",
  " leading",
  "trailing ",
  "a/b",
  ".",
  "..",
  "__reserved__",
  "a\u0000b",
  "a\u0001b",
  "a\u001fb",
  "a\u007fb",
  "a".repeat(validationLimits.entityIdLength + 1),
];

/* =========================================================
   Operation identifier boundaries
========================================================= */

describe.each(operations)(
  "Operation identifier boundaries: %s",
  (operation) => {
    const schema =
      GROWTH_PATH_REQUEST_SCHEMAS[operation];

    it.each(validBoundaryIdentifiers)(
      "accepts valid identifier %j",
      (value) => {
        const parsed = schema.parse({
          ...request(operation),
          operationId: value,
        });

        expect(parsed.operationId).toBe(value);
      },
    );

    it.each(invalidBoundaryIdentifiers)(
      "rejects invalid identifier %j",
      (value) => {
        expect(
          schema.safeParse({
            ...request(operation),
            operationId: value,
          }).success,
        ).toBe(false);
      },
    );
  },
);

/* =========================================================
   Entity identifier boundaries
========================================================= */

describe.each(existingEntityOperations)(
  "Entity identifier boundaries: %s",
  (operation) => {
    it.each(validBoundaryIdentifiers)(
      "accepts valid entity identifier %j",
      (entityId) => {
        expect(
          accepts(operation, {
            ...fixtures[operation],
            entityId,
          }),
        ).toBe(true);
      },
    );

    it.each(invalidBoundaryIdentifiers)(
      "rejects invalid entity identifier %j",
      (entityId) => {
        expect(
          accepts(operation, {
            ...fixtures[operation],
            entityId,
          }),
        ).toBe(false);
      },
    );
  },
);

/* =========================================================
   Parent identifier boundaries
========================================================= */

describe.each(GROWTH_PATH_STEP_OPERATION_TYPES)(
  "Parent identifier boundaries: %s",
  (operation) => {
    it.each(validBoundaryIdentifiers)(
      "accepts valid parent identifier %j",
      (pathId) => {
        expect(
          accepts(operation, {
            ...fixtures[operation],
            pathId,
          }),
        ).toBe(true);
      },
    );

    it.each(invalidBoundaryIdentifiers)(
      "rejects invalid parent identifier %j",
      (pathId) => {
        expect(
          accepts(operation, {
            ...fixtures[operation],
            pathId,
          }),
        ).toBe(false);
      },
    );
  },
);

/* =========================================================
   Configured concurrency boundaries
========================================================= */

describe.each(existingEntityOperations)(
  "Configured entity version boundaries: %s",
  (operation) => {
    it("accepts the maximum configured version", () => {
      expect(
        accepts(operation, {
          ...fixtures[operation],
          expectedVersion:
            validationLimits.maximumVersion,
        }),
      ).toBe(true);
    });

    it("rejects versions above the configured maximum", () => {
      expect(
        accepts(operation, {
          ...fixtures[operation],
          expectedVersion:
            validationLimits.maximumVersion + 1,
        }),
      ).toBe(false);
    });
  },
);

describe.each(GROWTH_PATH_STEP_OPERATION_TYPES)(
  "Configured parent version boundaries: %s",
  (operation) => {
    it("accepts the maximum configured parent version", () => {
      expect(
        accepts(operation, {
          ...fixtures[operation],
          expectedPathVersion:
            validationLimits.maximumVersion,
        }),
      ).toBe(true);
    });

    it("rejects parent versions above the configured maximum", () => {
      expect(
        accepts(operation, {
          ...fixtures[operation],
          expectedPathVersion:
            validationLimits.maximumVersion + 1,
        }),
      ).toBe(false);
    });
  },
);

/* =========================================================
   Editable field request construction
========================================================= */

const fieldOperations = [
  "path.createPath",
  "path.updatePath",
  "path.createStep",
  "path.updateStep",
] as const;

type FieldOperation =
  typeof fieldOperations[number];

function payloadWithField(
  operation: FieldOperation,
  field: string,
  value: unknown,
) {
  if (
    operation === "path.updatePath" ||
    operation === "path.updateStep"
  ) {
    return {
      ...fixtures[operation],
      changes: {
        [field]: value,
      },
    };
  }

  return {
    ...fixtures[operation],
    [field]: value,
  };
}

function parseField(
  operation: FieldOperation,
  field: string,
  value: unknown,
) {
  const parsed =
    GROWTH_PATH_REQUEST_SCHEMAS[operation].parse(
      request(
        operation,
        payloadWithField(operation, field, value),
      ),
    );

  const fields =
    "changes" in parsed.payload
      ? parsed.payload.changes
      : parsed.payload;

  return (
    fields as Record<string, unknown>
  )[field];
}

/* =========================================================
   Text field boundaries
========================================================= */

const textFieldLimits = [
  {
    field: "title",
    maximum: validationLimits.titleLength,
  },
  {
    field: "description",
    maximum: validationLimits.descriptionLength,
  },
  {
    field: "notes",
    maximum: validationLimits.notesLength,
  },
] as const;

describe.each(fieldOperations)(
  "Text field boundaries: %s",
  (operation) => {
    describe.each(textFieldLimits)(
      "$field",
      ({ field, maximum }) => {
        it("accepts the maximum configured length", () => {
          const value = "a".repeat(maximum);

          expect(
            parseField(operation, field, value),
          ).toBe(value);
        });

        it("rejects text above the configured maximum", () => {
          expect(
            accepts(
              operation,
              payloadWithField(
                operation,
                field,
                "a".repeat(maximum + 1),
              ),
            ),
          ).toBe(false);
        });

        it("trims surrounding whitespace", () => {
          expect(
            parseField(
              operation,
              field,
              "  Development text  ",
            ),
          ).toBe("Development text");
        });

        it("applies length validation after trimming", () => {
          const value = "a".repeat(maximum);

          expect(
            parseField(
              operation,
              field,
              "  " + value + "  ",
            ),
          ).toBe(value);
        });

        it("preserves internal whitespace", () => {
          expect(
            parseField(
              operation,
              field,
              "Development  text",
            ),
          ).toBe("Development  text");
        });

        it.each([
          0,
          123,
          true,
          false,
          {},
          [],
        ])("rejects non-string value %j", (value) => {
          expect(
            accepts(
              operation,
              payloadWithField(
                operation,
                field,
                value,
              ),
            ),
          ).toBe(false);
        });
      },
    );

    it.each([
      "",
      " ",
      "\t",
      "\n",
      " \t\n ",
    ])("rejects empty title %j", (value) => {
      expect(
        accepts(
          operation,
          payloadWithField(
            operation,
            "title",
            value,
          ),
        ),
      ).toBe(false);
    });

    it.each([
      "description",
      "notes",
    ])("accepts empty optional text for %s", (field) => {
      expect(
        parseField(operation, field, ""),
      ).toBe("");

      expect(
        parseField(operation, field, " \t "),
      ).toBe("");
    });
  },
);

/* =========================================================
   Calendar date boundaries
========================================================= */

const validPathDates = [
  "0001-01-01",
  "2000-02-29",
  "2024-02-29",
  "2026-12-31",
  "2027-01-01",
  "9999-12-31",
];

const invalidPathDates = [
  "",
  "0000-01-01",
  "1900-02-29",
  "2026-02-29",
  "2026-02-30",
  "2026-04-31",
  "2026-06-31",
  "2026-13-01",
  "2026-00-01",
  "2026-01-00",
  "2026-01-32",
  "2026-1-01",
  "2026-01-1",
  "26-01-01",
  " 2026-12-31",
  "2026-12-31 ",
  "2026-12-31T00:00:00.000Z",
  "31/12/2026",
  "invalid",
  20261231,
  true,
  false,
  {},
  [],
];

describe.each(fieldOperations)(
  "Target completion date boundaries: %s",
  (operation) => {
    it.each(validPathDates)(
      "accepts and preserves calendar date %s",
      (value) => {
        expect(
          parseField(
            operation,
            "targetCompletionDate",
            value,
          ),
        ).toBe(value);
      },
    );

    it.each(invalidPathDates)(
      "rejects invalid calendar date %j",
      (value) => {
        expect(
          accepts(
            operation,
            payloadWithField(
              operation,
              "targetCompletionDate",
              value,
            ),
          ),
        ).toBe(false);
      },
    );
  },
);

/* =========================================================
   Collection limit configuration
========================================================= */

const effectiveSkillLimit = Math.min(
  validationLimits.associationCount,
  pathLimits.maximumSkillAssociations,
);

const effectiveLearningLimit = Math.min(
  validationLimits.associationCount,
  pathLimits.maximumLearningAssociations,
);

const effectivePracticeLimit = Math.min(
  validationLimits.associationCount,
  pathLimits.maximumPracticeAssociations,
);

const effectiveDependencyLimit = Math.min(
  validationLimits.associationCount,
  pathLimits.maximumDependenciesPerStep,
);

type CollectionOperation =
  | FieldOperation
  | "path.setStepDependencies";

interface CollectionFixture {
  readonly operation: CollectionOperation;
  readonly field: string;
  readonly maximum: number;
}

const collectionFixtures: readonly CollectionFixture[] = [
  {
    operation: "path.createPath",
    field: "tagIds",
    maximum: validationLimits.tagCount,
  },
  {
    operation: "path.updatePath",
    field: "tagIds",
    maximum: validationLimits.tagCount,
  },
  ...fieldOperations.map((operation) => ({
    operation,
    field: "skillIds",
    maximum: effectiveSkillLimit,
  })),
  {
    operation: "path.createStep",
    field: "learningItemIds",
    maximum: effectiveLearningLimit,
  },
  {
    operation: "path.updateStep",
    field: "learningItemIds",
    maximum: effectiveLearningLimit,
  },
  {
    operation: "path.createStep",
    field: "practiceSessionIds",
    maximum: effectivePracticeLimit,
  },
  {
    operation: "path.updateStep",
    field: "practiceSessionIds",
    maximum: effectivePracticeLimit,
  },
  {
    operation: "path.createStep",
    field: "dependencyIds",
    maximum: effectiveDependencyLimit,
  },
  {
    operation: "path.setStepDependencies",
    field: "dependencyIds",
    maximum: effectiveDependencyLimit,
  },
];

function collectionPayload(
  operation: CollectionOperation,
  field: string,
  value: unknown,
) {
  if (operation === "path.setStepDependencies") {
    return {
      ...fixtures[operation],
      [field]: value,
    };
  }

  return payloadWithField(
    operation,
    field,
    value,
  );
}

function acceptsCollection(
  operation: CollectionOperation,
  field: string,
  value: unknown,
) {
  return accepts(
    operation,
    collectionPayload(operation, field, value),
  );
}

function parseCollection(
  operation: CollectionOperation,
  field: string,
  value: unknown,
) {
  if (operation === "path.setStepDependencies") {
    const parsed =
      GROWTH_PATH_REQUEST_SCHEMAS[operation].parse(
        request(
          operation,
          collectionPayload(operation, field, value),
        ),
      );

    return parsed.payload.dependencyIds;
  }

  return parseField(operation, field, value);
}

function collectionIdentifiers(count: number) {
  return Array.from(
    { length: count },
    (_, index) => "reference-" + index,
  );
}

/* =========================================================
   Collection size and uniqueness boundaries
========================================================= */

describe.each(collectionFixtures)(
  "Collection boundaries: $operation / $field",
  ({ operation, field, maximum }) => {
    it("accepts an empty collection", () => {
      expect(
        parseCollection(operation, field, []),
      ).toEqual([]);
    });

    it("accepts one identifier", () => {
      expect(
        parseCollection(
          operation,
          field,
          ["reference-123"],
        ),
      ).toEqual(["reference-123"]);
    });

    it("accepts the effective configured maximum", () => {
      const ids = collectionIdentifiers(maximum);

      expect(
        parseCollection(operation, field, ids),
      ).toEqual(ids);
    });

    it("rejects collections above the effective maximum", () => {
      expect(
        acceptsCollection(
          operation,
          field,
          collectionIdentifiers(maximum + 1),
        ),
      ).toBe(false);
    });

    it("rejects adjacent duplicate identifiers", () => {
      expect(
        acceptsCollection(operation, field, [
          "reference-123",
          "reference-123",
        ]),
      ).toBe(false);
    });

    it("rejects nonadjacent duplicate identifiers", () => {
      expect(
        acceptsCollection(operation, field, [
          "reference-123",
          "reference-456",
          "reference-123",
        ]),
      ).toBe(false);
    });

    it("preserves supplied identifier ordering", () => {
      const ids = [
        "reference-789",
        "reference-123",
        "reference-456",
      ];

      expect(
        parseCollection(operation, field, ids),
      ).toEqual(ids);
    });

    it("does not mutate the supplied collection", () => {
      const ids = Object.freeze([
        "reference-789",
        "reference-123",
        "reference-456",
      ]);

      expect(
        parseCollection(operation, field, ids),
      ).toEqual(ids);

      expect(ids).toEqual([
        "reference-789",
        "reference-123",
        "reference-456",
      ]);
    });

    it.each([
      null,
      "",
      "reference-123",
      123,
      true,
      false,
      {},
      { id: "reference-123" },
    ])("rejects malformed collection %j", (value) => {
      expect(
        acceptsCollection(operation, field, value),
      ).toBe(false);
    });

    it.each([
      ...invalidBoundaryIdentifiers,
      null,
      undefined,
      123,
      true,
      false,
      {},
      [],
    ])("rejects malformed collection member %j", (value) => {
      expect(
        acceptsCollection(operation, field, [
          "reference-123",
          value,
        ]),
      ).toBe(false);
    });

    it.each(validBoundaryIdentifiers)(
      "accepts valid collection member %j",
      (value) => {
        expect(
          acceptsCollection(operation, field, [
            value,
          ]),
        ).toBe(true);
      },
    );
  },
);

/* =========================================================
   Lifecycle status configuration
========================================================= */

import {
  GROWTH_PATH_STEP_STATUSES,
} from "@/types/growth/paths";

import {
  GROWTH_PATH_STATUSES,
} from "@/types/growth/lifecycle";

const mutablePathStatuses = [
  "active",
  "paused",
  "completed",
  "abandoned",
] as const;

/* =========================================================
   Path lifecycle status requests
========================================================= */

describe("Path lifecycle status validation", () => {
  it.each(mutablePathStatuses)(
    "accepts explicit status %s",
    (status) => {
      const parsed =
        GROWTH_PATH_REQUEST_SCHEMAS["path.setStatus"].parse(
          request("path.setStatus", {
            ...pathIdentity,
            status,
          }),
        );

      expect(parsed.payload.status).toBe(status);
    },
  );

  it("recognizes all mutable statuses as document statuses", () => {
    for (const status of mutablePathStatuses) {
      expect(GROWTH_PATH_STATUSES).toContain(status);
    }
  });

  it.each([
    "planned",
    "archived",
    "deleted",
    "not-started",
    "in-progress",
    "ACTIVE",
    "Completed",
    " active",
    "active ",
    "",
    null,
    undefined,
    0,
    1,
    true,
    false,
    {},
    [],
  ])("rejects unsupported path status %j", (status) => {
    expect(
      accepts("path.setStatus", {
        ...pathIdentity,
        status,
      }),
    ).toBe(false);
  });
});

/* =========================================================
   Step lifecycle status requests
========================================================= */

describe("Step lifecycle status validation", () => {
  it.each(GROWTH_PATH_STEP_STATUSES)(
    "accepts explicit step status %s",
    (status) => {
      const parsed =
        GROWTH_PATH_REQUEST_SCHEMAS["path.setStepStatus"].parse(
          request("path.setStepStatus", {
            ...stepIdentity,
            status,
          }),
        );

      expect(parsed.payload.status).toBe(status);
    },
  );

  it.each([
    "",
    "archived",
    "deleted",
    "COMPLETED",
    "Completed",
    " completed",
    "completed ",
    "unknown",
    null,
    undefined,
    0,
    1,
    true,
    false,
    {},
    [],
  ])("rejects unsupported step status %j", (status) => {
    expect(
      accepts("path.setStepStatus", {
        ...stepIdentity,
        status,
      }),
    ).toBe(false);
  });
});

/* =========================================================
   Creation status ownership
========================================================= */

describe.each([
  "path.createPath",
  "path.createStep",
] as const)(
  "Creation lifecycle ownership: %s",
  (operation) => {
    const statuses = [
      ...new Set([
        ...GROWTH_PATH_STATUSES,
        ...GROWTH_PATH_STEP_STATUSES,
        "archived",
      ]),
    ];

    it.each(statuses)(
      "rejects client-controlled initial status %s",
      (status) => {
        expect(
          accepts(operation, {
            ...fixtures[operation],
            status,
          }),
        ).toBe(false);
      },
    );

    it("rejects client-controlled initial ordering", () => {
      expect(
        accepts(operation, {
          ...fixtures[operation],
          order: 0,
        }),
      ).toBe(false);
    });
  },
);

/* =========================================================
   Step ordering boundaries
========================================================= */

describe("Step ordering validation", () => {
  it.each([
    0,
    1,
    2,
    10,
    100,
    Number.MAX_SAFE_INTEGER - 1,
    Number.MAX_SAFE_INTEGER,
  ])("accepts nonnegative safe integer %s", (order) => {
    const parsed =
      GROWTH_PATH_REQUEST_SCHEMAS["path.reorderStep"].parse(
        request("path.reorderStep", {
          ...stepIdentity,
          order,
        }),
      );

    expect(parsed.payload.order).toBe(order);
  });

  it.each([
    -1,
    -100,
    -0.5,
    0.5,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.NaN,
    "0",
    "10",
    "",
    null,
    undefined,
    true,
    false,
    {},
    [],
  ])("rejects invalid ordering value %j", (order) => {
    expect(
      accepts("path.reorderStep", {
        ...stepIdentity,
        order,
      }),
    ).toBe(false);
  });
});

/* =========================================================
   Direct self-dependency validation
========================================================= */

describe("Step dependency identity validation", () => {
  it.each([
    ["step-123"],
    ["step-123", "step-456"],
    ["step-456", "step-123"],
    ["step-456", "step-123", "step-789"],
  ].map((dependencyIds) => ({ dependencyIds })))(
    "rejects direct self-dependency $dependencyIds",
    ({ dependencyIds }) => {
      const parsed =
        GROWTH_PATH_REQUEST_SCHEMAS[
          "path.setStepDependencies"
        ].safeParse(
          request("path.setStepDependencies", {
            ...stepIdentity,
            dependencyIds,
          }),
        );

      expect(parsed.success).toBe(false);

      if (!parsed.success) {
        expect(parsed.error.issues).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              path: ["payload", "dependencyIds"],
              message:
                "A development path step cannot depend on itself.",
            }),
          ]),
        );
      }
    },
  );

  it.each([
    "step-456",
    "step-789",
    "another-step",
    "STEP-123",
    "step-123-extra",
    "prefix-step-123",
  ])("accepts a distinct dependency identifier %s", (id) => {
    expect(
      accepts("path.setStepDependencies", {
        ...stepIdentity,
        dependencyIds: [id],
      }),
    ).toBe(true);
  });

  it("checks self-dependency against the supplied entity identity", () => {
    expect(
      accepts("path.setStepDependencies", {
        ...stepIdentity,
        entityId: "another-step",
        dependencyIds: ["another-step"],
      }),
    ).toBe(false);
  });

  it("does not hardcode the fixture entity identity", () => {
    expect(
      accepts("path.setStepDependencies", {
        ...stepIdentity,
        entityId: "another-step",
        dependencyIds: ["step-123"],
      }),
    ).toBe(true);
  });

  it("accepts explicitly clearing all dependencies", () => {
    const parsed =
      GROWTH_PATH_REQUEST_SCHEMAS[
        "path.setStepDependencies"
      ].parse(
        request("path.setStepDependencies", {
          ...stepIdentity,
          dependencyIds: [],
        }),
      );

    expect(parsed.payload.dependencyIds).toEqual([]);
  });

  it("requires an explicit dependency collection", () => {
    expect(
      accepts("path.setStepDependencies", {
        ...stepIdentity,
      }),
    ).toBe(false);
  });
});

/* =========================================================
   Organization reference fixtures
========================================================= */

const organizationKinds = [
  "domain",
  "category",
  "subcategory",
] as const;

const organizationFieldOperations = [
  "path.createPath",
  "path.updatePath",
] as const;

/* =========================================================
   Valid organization references
========================================================= */

describe.each(organizationFieldOperations)(
  "Organization reference validation: %s",
  (operation) => {
    it.each(organizationKinds)(
      "accepts organization kind %s",
      (kind) => {
        const organization = {
          kind,
          id: "organization-123",
        };

        expect(
          parseField(
            operation,
            "organization",
            organization,
          ),
        ).toEqual(organization);
      },
    );

    describe.each(organizationKinds)(
      "Organization identifier boundaries: %s",
      (kind) => {
        it.each(validBoundaryIdentifiers)(
          "accepts identifier %j",
          (id) => {
            expect(
              parseField(
                operation,
                "organization",
                { kind, id },
              ),
            ).toEqual({ kind, id });
          },
        );

        it.each([
          ...invalidBoundaryIdentifiers,
          ...invalidIdentifiers,
        ])("rejects invalid identifier %j", (id) => {
          expect(
            accepts(
              operation,
              payloadWithField(
                operation,
                "organization",
                { kind, id },
              ),
            ),
          ).toBe(false);
        });
      },
    );

    it.each([
      "",
      "tag",
      "skill",
      "path",
      "learning",
      "practice",
      "DOMAIN",
      "Domain",
      " domain",
      "domain ",
      null,
      undefined,
      1,
      true,
      {},
      [],
    ])("rejects invalid organization kind %j", (kind) => {
      expect(
        accepts(
          operation,
          payloadWithField(
            operation,
            "organization",
            {
              kind,
              id: "organization-123",
            },
          ),
        ),
      ).toBe(false);
    });

    it.each([
      {},
      { kind: "domain" },
      { id: "organization-123" },
      "organization-123",
      123,
      true,
      false,
      [],
    ])("rejects malformed reference %j", (value) => {
      expect(
        accepts(
          operation,
          payloadWithField(
            operation,
            "organization",
            value,
          ),
        ),
      ).toBe(false);
    });

    describe.each(organizationKinds)(
      "Strict organization reference: %s",
      (kind) => {
        it.each([
          "userId",
          "name",
          "domainId",
          "categoryId",
          "subcategoryId",
          "parentId",
          "version",
          "archivedAt",
          "unexpected",
        ])("rejects unexpected reference field %s", (field) => {
          expect(
            accepts(
              operation,
              payloadWithField(
                operation,
                "organization",
                {
                  kind,
                  id: "organization-123",
                  [field]: "injected-value",
                },
              ),
            ),
          ).toBe(false);
        });
      },
    );
  },
);

/* =========================================================
   Organization reference isolation
========================================================= */

describe("Step organization reference isolation", () => {
  it.each(organizationKinds)(
    "rejects direct %s references during step creation",
    (kind) => {
      expect(
        accepts("path.createStep", {
          ...fixtures["path.createStep"],
          organization: {
            kind,
            id: "organization-123",
          },
        }),
      ).toBe(false);
    },
  );

  it.each(organizationKinds)(
    "rejects direct %s references during step updates",
    (kind) => {
      expect(
        acceptsStepChanges({
          organization: {
            kind,
            id: "organization-123",
          },
        }),
      ).toBe(false);
    },
  );
});

/* =========================================================
   Favorite field validation
========================================================= */

describe.each(organizationFieldOperations)(
  "Favorite field validation: %s",
  (operation) => {
    it.each([true, false])(
      "accepts boolean %s",
      (value) => {
        expect(
          parseField(operation, "favorite", value),
        ).toBe(value);
      },
    );

    it.each([
      "true",
      "false",
      "",
      0,
      1,
      null,
      {},
      [],
    ])("rejects nonboolean favorite %j", (value) => {
      expect(
        accepts(
          operation,
          payloadWithField(
            operation,
            "favorite",
            value,
          ),
        ),
      ).toBe(false);
    });
  },
);

/* =========================================================
   Cross-operation payload compatibility
========================================================= */

const equivalentPayloadGroups:
  readonly (readonly GrowthPathOperation[])[] = [
    [
      "path.archivePath",
      "path.restorePath",
    ],
    [
      "path.archiveStep",
      "path.restoreStep",
    ],
  ];

function hasEquivalentPayload(
  first: GrowthPathOperation,
  second: GrowthPathOperation,
) {
  return equivalentPayloadGroups.some(
    (group) =>
      group.includes(first) &&
      group.includes(second),
  );
}

describe.each(operations)(
  "Cross-operation payload compatibility: %s",
  (operation) => {
    it.each(
      operations.filter(
        (other) => other !== operation,
      ),
    )("validates payload from %s", (other) => {
      const expected =
        hasEquivalentPayload(operation, other);

      expect(
        accepts(
          operation,
          fixtures[other],
        ),
      ).toBe(expected);
    });
  },
);
