import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalRevisionType,
} from "./goalRevisionIntegrity";

import {
  getGoalRevisionReferenceNumber,
  validateGoalRevisionIdentity,
  resolveGoalRevision,
} from "./goalRevisionIntegrity";

import {
  createGoalRevisionIntegrityFixture,
  createConfigurationRevision,
  createMeasurementRevision,
  createPlanningRevision,
  createStructuralRevision,
} from "../testing/revisionIntegrityFixtures";

const revisionTypes = [
  "configuration",
  "measurement",
  "planning",
  "structure",
] as const satisfies readonly GoalRevisionType[];

/* =========================================================
   Revision reference numbers
   ========================================================= */

describe("getGoalRevisionReferenceNumber", () => {
  it.each([
    createConfigurationRevision({
      revision: 7,
      previousRevision: 6,
    }),

    createMeasurementRevision({
      revision: 7,
      previousRevision: 6,
      transition: {
        type: "inherited",
        sourceRevision: 6,
      },
    }),

    createPlanningRevision({
      revision: 7,
      previousRevision: 6,
    }),
  ])(
    "uses the historical revision number for $type",
    (revision) => {
      expect(
        getGoalRevisionReferenceNumber(revision),
      ).toBe(7);
    },
  );

  it("uses structuralVersion for structural revisions", () => {
    const revision = createStructuralRevision({
      revision: 3,
      previousRevision: 2,
      structuralVersion: 12,
    });

    expect(
      getGoalRevisionReferenceNumber(revision),
    ).toBe(12);
  });

  it("preserves maximum safe integer reference numbers", () => {
    const revision = createStructuralRevision({
      structuralVersion: Number.MAX_SAFE_INTEGER,
    });

    expect(
      getGoalRevisionReferenceNumber(revision),
    ).toBe(Number.MAX_SAFE_INTEGER);
  });
});

/* =========================================================
   Revision identity validation
   ========================================================= */

describe("validateGoalRevisionIdentity", () => {
  it.each(revisionTypes)(
    "accepts matching %s identity",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      expect(
        validateGoalRevisionIdentity(
          { type, revision: 1 },
          fixture[type],
          fixture.context,
        ),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it.each(revisionTypes)(
    "rejects incorrect ownership for %s",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revision = {
        ...fixture[type],
        userId: "another-user",
      };

      expect(
        validateGoalRevisionIdentity(
          { type, revision: 1 },
          revision,
          fixture.context,
        ),
      ).toEqual({
        valid: false,
        issues: [
          {
            code: "revision_ownership_mismatch",
            revisionType: type,
            expectedRevision: 1,
            revisionId: revision.id,
          },
        ],
      });
    },
  );

  it.each(revisionTypes)(
    "rejects incorrect goal identity for %s",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revision = {
        ...fixture[type],
        goalId: "another-goal",
      };

      expect(
        validateGoalRevisionIdentity(
          { type, revision: 1 },
          revision,
          fixture.context,
        ),
      ).toEqual({
        valid: false,
        issues: [
          {
            code: "revision_goal_mismatch",
            revisionType: type,
            expectedRevision: 1,
            revisionId: revision.id,
          },
        ],
      });
    },
  );

  it.each(revisionTypes)(
    "rejects incorrect reference numbers for %s",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      expect(
        validateGoalRevisionIdentity(
          { type, revision: 2 },
          fixture[type],
          fixture.context,
        ),
      ).toEqual({
        valid: false,
        issues: [
          {
            code: "revision_number_mismatch",
            revisionType: type,
            expectedRevision: 2,
            revisionId: fixture[type].id,
            actualRevision: 1,
          },
        ],
      });
    },
  );

  const mismatchedTypePairs = revisionTypes.flatMap(
    (expectedType) =>
      revisionTypes
        .filter(
          (actualType) =>
            actualType !== expectedType,
        )
        .map((actualType) => ({
          expectedType,
          actualType,
        })),
  );

  it.each(mismatchedTypePairs)(
    "rejects $actualType when expecting $expectedType",
    ({ expectedType, actualType }) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      expect(
        validateGoalRevisionIdentity(
          {
            type: expectedType,
            revision: 1,
          },
          fixture[actualType],
          fixture.context,
        ),
      ).toEqual({
        valid: false,
        issues: [
          {
            code: "revision_type_mismatch",
            revisionType: expectedType,
            expectedRevision: 1,
            revisionId: fixture[actualType].id,
            actualRevisionType: actualType,
          },
        ],
      });
    },
  );

  it("reports independent identity failures together", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revision = createConfigurationRevision({
      userId: "another-user",
      goalId: "another-goal",
      revision: 3,
      previousRevision: 2,
    });

    const result = validateGoalRevisionIdentity(
      {
        type: "configuration",
        revision: 5,
      },
      revision,
      fixture.context,
    );

    expect(result.valid).toBe(false);

    expect(
      result.issues.map((issue) => issue.code),
    ).toEqual([
      "revision_ownership_mismatch",
      "revision_goal_mismatch",
      "revision_number_mismatch",
    ]);
  });

  it("does not compare reference numbers across incompatible types", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const result = validateGoalRevisionIdentity(
      {
        type: "configuration",
        revision: 99,
      },
      fixture.measurement,
      fixture.context,
    );

    expect(
      result.issues.map((issue) => issue.code),
    ).toEqual([
      "revision_type_mismatch",
    ]);
  });

  it("validates structural references independently of historical numbering", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revision = createStructuralRevision({
      revision: 3,
      previousRevision: 2,
      structuralVersion: 10,
    });

    expect(
      validateGoalRevisionIdentity(
        {
          type: "structure",
          revision: 10,
        },
        revision,
        fixture.context,
      ).valid,
    ).toBe(true);

    expect(
      validateGoalRevisionIdentity(
        {
          type: "structure",
          revision: 3,
        },
        revision,
        fixture.context,
      ).issues,
    ).toEqual([
      {
        code: "revision_number_mismatch",
        revisionType: "structure",
        expectedRevision: 3,
        revisionId: revision.id,
        actualRevision: 10,
      },
    ]);
  });
});

/* =========================================================
   Exact revision resolution
   ========================================================= */

describe("resolveGoalRevision", () => {
  it.each(revisionTypes)(
    "resolves the exact %s revision",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const result = resolveGoalRevision(
        { type, revision: 1 },
        fixture.revisions,
        fixture.context,
      );

      expect(result.resolved).toBe(true);

      if (!result.resolved) {
        throw new Error(
          "Expected successful resolution",
        );
      }

      expect(result.revision).toBe(
        fixture[type],
      );

      expect(result.issues).toEqual([]);
    },
  );

  it.each(revisionTypes)(
    "reports missing %s revisions",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      expect(
        resolveGoalRevision(
          { type, revision: 2 },
          fixture.revisions,
          fixture.context,
        ),
      ).toEqual({
        resolved: false,
        issues: [
          {
            code: "missing_revision",
            revisionType: type,
            expectedRevision: 2,
          },
        ],
      });
    },
  );

  it.each(revisionTypes)(
    "rejects ambiguous %s revisions",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const duplicate = {
        ...fixture[type],
        id: "duplicate-revision",
      };

      expect(
        resolveGoalRevision(
          { type, revision: 1 },
          [...fixture.revisions, duplicate],
          fixture.context,
        ),
      ).toEqual({
        resolved: false,
        issues: [
          {
            code: "ambiguous_revision",
            revisionType: type,
            expectedRevision: 1,
          },
        ],
      });
    },
  );

  it.each(revisionTypes)(
    "rejects repeated instances of the same %s document",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const result = resolveGoalRevision(
        { type, revision: 1 },
        [
          fixture[type],
          fixture[type],
        ],
        fixture.context,
      );

      expect(result.resolved).toBe(false);

      expect(result.issues[0]?.code).toBe(
        "ambiguous_revision",
      );
    },
  );

  it.each(revisionTypes)(
    "ignores unrelated %s documents when resolving",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revision = fixture[type];

      const result = resolveGoalRevision(
        { type, revision: 1 },
        [
          {
            ...revision,
            userId: "another-user",
          },
          {
            ...revision,
            goalId: "another-goal",
          },
          ...fixture.revisions,
        ],
        fixture.context,
      );

      expect(result).toEqual({
        resolved: true,
        revision,
        issues: [],
      });
    },
  );

  it.each(revisionTypes)(
    "does not resolve foreign %s documents",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revision = fixture[type];

      const result = resolveGoalRevision(
        { type, revision: 1 },
        [
          {
            ...revision,
            userId: "another-user",
          },
          {
            ...revision,
            goalId: "another-goal",
          },
        ],
        fixture.context,
      );

      expect(result.resolved).toBe(false);

      expect(result.issues[0]?.code).toBe(
        "missing_revision",
      );
    },
  );

  it("reports missing references in empty collections", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    expect(
      resolveGoalRevision(
        {
          type: "measurement",
          revision: 1,
        },
        [],
        fixture.context,
      ),
    ).toEqual({
      resolved: false,
      issues: [
        {
          code: "missing_revision",
          revisionType: "measurement",
          expectedRevision: 1,
        },
      ],
    });
  });

  it("never substitutes a newer or older revision", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions = [
      createConfigurationRevision({
        id: "configuration-1",
      }),
      createConfigurationRevision({
        id: "configuration-3",
        revision: 3,
        previousRevision: 2,
      }),
    ];

    const result = resolveGoalRevision(
      {
        type: "configuration",
        revision: 2,
      },
      revisions,
      fixture.context,
    );

    expect(result.resolved).toBe(false);

    expect(result.issues[0]?.code).toBe(
      "missing_revision",
    );
  });

  it("resolves historical revisions without preferring the latest", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const original =
      createConfigurationRevision();

    const latest = createConfigurationRevision({
      id: "configuration-2",
      revision: 2,
      previousRevision: 1,
      title: "Updated goal title",
    });

    expect(
      resolveGoalRevision(
        {
          type: "configuration",
          revision: 1,
        },
        [latest, original],
        fixture.context,
      ),
    ).toEqual({
      resolved: true,
      revision: original,
      issues: [],
    });
  });

  it("resolves structural versions rather than revision numbers", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const structure = createStructuralRevision({
      revision: 2,
      previousRevision: 1,
      structuralVersion: 10,
    });

    expect(
      resolveGoalRevision(
        {
          type: "structure",
          revision: 10,
        },
        [structure],
        fixture.context,
      ),
    ).toEqual({
      resolved: true,
      revision: structure,
      issues: [],
    });

    expect(
      resolveGoalRevision(
        {
          type: "structure",
          revision: 2,
        },
        [structure],
        fixture.context,
      ).resolved,
    ).toBe(false);
  });

  it("rejects duplicate structural versions with different revision numbers", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const first = createStructuralRevision({
      id: "structure-2",
      revision: 2,
      previousRevision: 1,
      structuralVersion: 10,
    });

    const second = createStructuralRevision({
      id: "structure-3",
      revision: 3,
      previousRevision: 2,
      structuralVersion: 10,
    });

    expect(
      resolveGoalRevision(
        {
          type: "structure",
          revision: 10,
        },
        [first, second],
        fixture.context,
      ),
    ).toEqual({
      resolved: false,
      issues: [
        {
          code: "ambiguous_revision",
          revisionType: "structure",
          expectedRevision: 10,
        },
      ],
    });
  });

  it("does not confuse historical numbers with structural versions", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const first = createStructuralRevision({
      id: "structure-1",
      revision: 1,
      structuralVersion: 2,
    });

    const second = createStructuralRevision({
      id: "structure-2",
      revision: 2,
      previousRevision: 1,
      structuralVersion: 3,
    });

    expect(
      resolveGoalRevision(
        {
          type: "structure",
          revision: 2,
        },
        [second, first],
        fixture.context,
      ),
    ).toEqual({
      resolved: true,
      revision: first,
      issues: [],
    });
  });

  it("produces equivalent results regardless of collection order", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const reference = {
      type: "measurement",
      revision: 1,
    } as const;

    const forward = resolveGoalRevision(
      reference,
      fixture.revisions,
      fixture.context,
    );

    const reversed = resolveGoalRevision(
      reference,
      [...fixture.revisions].reverse(),
      fixture.context,
    );

    expect(forward).toEqual(reversed);
  });

  it("does not mutate supplied revisions or collection order", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const before = structuredClone(
      fixture.revisions,
    );

    const revisions = Object.freeze(
      fixture.revisions.map(
        (revision) => Object.freeze(revision),
      ),
    );

    const context = Object.freeze(
      fixture.context,
    );

    const reference = Object.freeze({
      type: "planning" as const,
      revision: 1,
    });

    expect(
      resolveGoalRevision(
        reference,
        revisions,
        context,
      ).resolved,
    ).toBe(true);

    expect(revisions).toEqual(before);
  });
});
/* =========================================================
   Large-scale exact revision resolution
   ========================================================= */

describe("Large-scale exact revision resolution", () => {
  const collectionSize = 20_000;

  function createLargeConfigurationCollection() {
    return Array.from(
      { length: collectionSize },
      (_, index) => {
        const revision = index + 1;

        return createConfigurationRevision({
          id: `configuration-${revision}`,
          revision,
          previousRevision:
            revision === 1 ? null : revision - 1,
        });
      },
    );
  }

  it("P-005: resolves an exact revision at the end of a large collection", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions =
      createLargeConfigurationCollection();

    const target = revisions[collectionSize - 1];

    const result = resolveGoalRevision(
      {
        type: "configuration",
        revision: collectionSize,
      },
      revisions,
      fixture.context,
    );

    expect(result.resolved).toBe(true);

    if (!result.resolved) {
      throw new Error(
        "Expected successful large-collection resolution",
      );
    }

    expect(result.revision).toBe(target);
    expect(result.issues).toEqual([]);
  });

  it("P-006: reports a missing revision in a large collection", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions =
      createLargeConfigurationCollection();

    expect(
      resolveGoalRevision(
        {
          type: "configuration",
          revision: collectionSize + 1,
        },
        revisions,
        fixture.context,
      ),
    ).toEqual({
      resolved: false,
      issues: [
        {
          code: "missing_revision",
          revisionType: "configuration",
          expectedRevision: collectionSize + 1,
        },
      ],
    });
  });

  it("P-007: terminates immediately after detecting ambiguity", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revisions =
      createLargeConfigurationCollection();

    const duplicate = createConfigurationRevision({
      id: "duplicate-configuration-1",
      revision: 1,
    });

    revisions.splice(1, 0, duplicate);

    let accessedAfterAmbiguity = 0;

    const guardedRevisions = new Proxy(revisions, {
      get(target, property, receiver) {
        if (
          typeof property === "string" &&
          /^\d+$/.test(property) &&
          Number(property) >= 2
        ) {
          accessedAfterAmbiguity += 1;
        }

        return Reflect.get(
          target,
          property,
          receiver,
        );
      },
    });

    expect(
      resolveGoalRevision(
        {
          type: "configuration",
          revision: 1,
        },
        guardedRevisions,
        fixture.context,
      ),
    ).toEqual({
      resolved: false,
      issues: [
        {
          code: "ambiguous_revision",
          revisionType: "configuration",
          expectedRevision: 1,
        },
      ],
    });

    expect(accessedAfterAmbiguity).toBe(0);
  });
});