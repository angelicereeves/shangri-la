import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalRevision,
} from "@/types/goalRevision";

import type {
  GoalRevisionType,
} from "./goalRevisionIntegrity";

import {
  getGoalRevisionReferenceNumber,
  validateGoalRevisionIdentity,
  resolveGoalRevision,
  validateGoalRevisionHistory,
  validateGoalDocumentRevisionConsistency,
  validateGoalHistoricalRevisionReferences,
  validateGoalHistoricalRevisionCollectionReferences,
} from "./goalRevisionIntegrity";

import {
  createGoalRevisionIntegrityFixture,
  createConfigurationRevision,
  createMeasurementRevision,
  createPlanningRevision,
  createStructuralRevision,
} from "../testing/revisionIntegrityFixtures";

/* =========================================================
   Immutability test utilities
   ========================================================= */

const revisionTypes = [
  "configuration",
  "measurement",
  "planning",
  "structure",
] as const satisfies readonly GoalRevisionType[];

/**
 * Recursively freezes caller-owned fixture data.
 *
 * Shared object references are visited only once.
 *
 * This helper is intended for plain document objects
 * and arrays used by the revision integrity fixtures.
 */
function deepFreeze<T>(
  value: T,
  visited = new WeakSet<object>(),
): T {
  if (
    value === null ||
    typeof value !== "object"
  ) {
    return value;
  }

  if (visited.has(value)) {
    return value;
  }

  visited.add(value);

  for (const key of Reflect.ownKeys(value)) {
    const descriptor =
      Object.getOwnPropertyDescriptor(value, key);

    if (
      descriptor !== undefined &&
      "value" in descriptor
    ) {
      deepFreeze(descriptor.value, visited);
    }
  }

  Object.freeze(value);

  return value;
}

/**
 * Captures an independent snapshot before recursively
 * freezing the supplied input.
 */
function freezeWithSnapshot<T>(value: T) {
  const before = structuredClone(value);

  return {
    input: deepFreeze(value),

    expectUnchanged() {
      expect(value).toEqual(before);
    },
  };
}

/**
 * Creates two complete generations of revision documents.
 *
 * Each revision type advances independently while
 * maintaining valid historical references.
 */
function createTwoGenerationFixture() {
  const fixture =
    createGoalRevisionIntegrityFixture();

  const configuration2 =
    createConfigurationRevision({
      id: "configuration-2",
      revision: 2,
      previousRevision: 1,

      measurementRevision: 2,
      planningRevision: 2,
      structuralVersion: 2,
    });

  const measurement2 =
    createMeasurementRevision({
      id: "measurement-2",
      revision: 2,
      previousRevision: 1,
      structuralVersion: 2,

      transition: {
        type: "inherited",
        sourceRevision: 1,
      },
    });

  const planning2 =
    createPlanningRevision({
      id: "planning-2",
      revision: 2,
      previousRevision: 1,
    });

  const structure2 =
    createStructuralRevision({
      id: "structure-2",
      revision: 2,
      previousRevision: 1,
      structuralVersion: 2,
    });

  const revisions: GoalRevision[] = [
    ...fixture.revisions,
    configuration2,
    measurement2,
    planning2,
    structure2,
  ];

  return {
    ...fixture,
    configuration2,
    measurement2,
    planning2,
    structure2,
    revisions,
  };
}

/* =========================================================
   Reference number extraction
   ========================================================= */

describe("Revision reference number immutability", () => {
  it.each(revisionTypes)(
    "preserves deeply frozen %s revision documents",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const revision = fixture[type];

      const frozen =
        freezeWithSnapshot(revision);

      expect(
        getGoalRevisionReferenceNumber(
          frozen.input,
        ),
      ).toBe(1);

      frozen.expectUnchanged();
    },
  );

  it("preserves structural revisions with independent counters", () => {
    const revision =
      createStructuralRevision({
        revision: 3,
        previousRevision: 2,
        structuralVersion: 7,
      });

    const frozen =
      freezeWithSnapshot(revision);

    expect(
      getGoalRevisionReferenceNumber(
        frozen.input,
      ),
    ).toBe(7);

    frozen.expectUnchanged();
  });
});

/* =========================================================
   Revision identity validation
   ========================================================= */

describe("Revision identity immutability", () => {
  it.each(revisionTypes)(
    "preserves inputs during successful %s identity validation",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const frozen = freezeWithSnapshot({
        reference: {
          type,
          revision: 1,
        },

        revision: fixture[type],
        context: fixture.context,
      });

      const {
        reference,
        revision,
        context,
      } = frozen.input;

      expect(
        validateGoalRevisionIdentity(
          reference,
          revision,
          context,
        ).valid,
      ).toBe(true);

      frozen.expectUnchanged();
    },
  );

  it.each(revisionTypes)(
    "preserves inputs during failed %s identity validation",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const frozen = freezeWithSnapshot({
        reference: {
          type,
          revision: 2,
        },

        revision: fixture[type],

        context: {
          userId: "another-user",
          goalId: "another-goal",
        },
      });

      const {
        reference,
        revision,
        context,
      } = frozen.input;

      const result =
        validateGoalRevisionIdentity(
          reference,
          revision,
          context,
        );

      expect(result.valid).toBe(false);
      expect(result.issues.length)
        .toBeGreaterThan(0);

      frozen.expectUnchanged();
    },
  );
});

/* =========================================================
   Exact revision resolution
   ========================================================= */

describe("Exact revision resolution immutability", () => {
  it.each(revisionTypes)(
    "preserves deeply frozen inputs when resolving %s revisions",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const frozen = freezeWithSnapshot({
        reference: {
          type,
          revision: 1,
        },

        revisions: [
          ...fixture.revisions,
        ].reverse(),

        context: fixture.context,
      });

      const {
        reference,
        revisions,
        context,
      } = frozen.input;

      const result = resolveGoalRevision(
        reference,
        revisions,
        context,
      );

      expect(result.resolved).toBe(true);

      if (result.resolved) {
        expect(result.revision)
          .toBe(fixture[type]);
      }

      frozen.expectUnchanged();
    },
  );

  it("preserves inputs when a reference cannot be resolved", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const frozen = freezeWithSnapshot({
      reference: {
        type: "configuration" as const,
        revision: 999,
      },

      revisions: fixture.revisions,
      context: fixture.context,
    });

    const {
      reference,
      revisions,
      context,
    } = frozen.input;

    const result = resolveGoalRevision(
      reference,
      revisions,
      context,
    );

    expect(result.resolved).toBe(false);
    expect(result.issues.length)
      .toBeGreaterThan(0);

    frozen.expectUnchanged();
  });

  it("preserves inputs when a reference is ambiguous", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const duplicate =
      createConfigurationRevision({
        id: "duplicate-configuration",
      });

    const frozen = freezeWithSnapshot({
      reference: {
        type: "configuration" as const,
        revision: 1,
      },

      revisions: [
        duplicate,
        ...fixture.revisions,
      ],

      context: fixture.context,
    });

    const {
      reference,
      revisions,
      context,
    } = frozen.input;

    const result = resolveGoalRevision(
      reference,
      revisions,
      context,
    );

    expect(result.resolved).toBe(false);
    expect(result.issues.length)
      .toBeGreaterThan(0);

    frozen.expectUnchanged();
  });
});

/* =========================================================
   Historical continuity validation
   ========================================================= */

describe("Historical continuity immutability", () => {
  it.each(revisionTypes)(
    "preserves deeply frozen valid %s histories",
    (type) => {
      const fixture =
        createTwoGenerationFixture();

      const frozen = freezeWithSnapshot({
        revisions: fixture.revisions
          .filter(
            (revision) =>
              revision.type === type,
          )
          .reverse(),

        context: fixture.context,
      });

      const {
        revisions,
        context,
      } = frozen.input;

      expect(
        validateGoalRevisionHistory(
          type,
          revisions,
          context,
        ).valid,
      ).toBe(true);

      frozen.expectUnchanged();
    },
  );

  it.each(revisionTypes)(
    "preserves deeply frozen invalid %s histories",
    (type) => {
      const fixture =
        createTwoGenerationFixture();

      const history = fixture.revisions
        .filter(
          (revision) =>
            revision.type === type,
        )
        .filter(
          (revision) =>
            revision.revision === 2,
        );

      const frozen = freezeWithSnapshot({
        revisions: history,
        context: fixture.context,
      });

      const {
        revisions,
        context,
      } = frozen.input;

      const result =
        validateGoalRevisionHistory(
          type,
          revisions,
          context,
        );

      expect(result.valid).toBe(false);
      expect(result.issues.length)
        .toBeGreaterThan(0);

      frozen.expectUnchanged();
    },
  );
});

/* =========================================================
   Authoritative document validation
   ========================================================= */

describe("Authoritative document deep immutability", () => {
  it("preserves deeply frozen consistent documents", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const frozen = freezeWithSnapshot({
      goal: fixture.goal,

      revisions: [
        ...fixture.revisions,
      ].reverse(),

      context: fixture.context,
    });

    const {
      goal,
      revisions,
      context,
    } = frozen.input;

    expect(
      validateGoalDocumentRevisionConsistency(
        goal,
        revisions,
        context,
      ).valid,
    ).toBe(true);

    frozen.expectUnchanged();
  });

  it("preserves deeply frozen inconsistent documents", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const frozen = freezeWithSnapshot({
      goal: {
        ...fixture.goal,
        title: "Inconsistent title",
      },

      revisions: fixture.revisions,
      context: fixture.context,
    });

    const {
      goal,
      revisions,
      context,
    } = frozen.input;

    const result =
      validateGoalDocumentRevisionConsistency(
        goal,
        revisions,
        context,
      );

    expect(result.valid).toBe(false);
    expect(result.issues.length)
      .toBeGreaterThan(0);

    frozen.expectUnchanged();
  });

  it("preserves differently ordered nested association arrays", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const goal = {
      ...fixture.goal,

      associations: {
        visionIds: [
          "vision-3",
          "vision-1",
          "vision-2",
        ],

        valueIds: [
          "value-2",
          "value-1",
        ],

        aspirationIds: [
          "aspiration-2",
          "aspiration-1",
        ],

        tags: [
          "language",
          "education",
          "growth",
        ],
      },
    };

    const configuration =
      createConfigurationRevision({
        associations: {
          visionIds: [
            "vision-1",
            "vision-2",
            "vision-3",
          ],

          valueIds: [
            "value-1",
            "value-2",
          ],

          aspirationIds: [
            "aspiration-1",
            "aspiration-2",
          ],

          tags: [
            "growth",
            "language",
            "education",
          ],
        },
      });

    const frozen = freezeWithSnapshot({
      goal,

      revisions: [
        fixture.structure,
        fixture.measurement,
        configuration,
        fixture.planning,
      ],

      context: fixture.context,
    });

    expect(
      validateGoalDocumentRevisionConsistency(
        frozen.input.goal,
        frozen.input.revisions,
        frozen.input.context,
      ).valid,
    ).toBe(true);

    frozen.expectUnchanged();
  });

  it("preserves nested association arrays when comparison fails", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const goal = {
      ...fixture.goal,

      associations: {
        ...fixture.goal.associations,

        tags: [
          "language",
          "growth",
        ],
      },
    };

    const configuration =
      createConfigurationRevision({
        associations: {
          ...fixture.configuration.associations,

          tags: [
            "growth",
            "education",
          ],
        },
      });

    const frozen = freezeWithSnapshot({
      goal,

      revisions: [
        configuration,
        fixture.measurement,
        fixture.planning,
        fixture.structure,
      ],

      context: fixture.context,
    });

    const result =
      validateGoalDocumentRevisionConsistency(
        frozen.input.goal,
        frozen.input.revisions,
        frozen.input.context,
      );

    expect(result.valid).toBe(false);
    expect(result.issues.length)
      .toBeGreaterThan(0);

    frozen.expectUnchanged();
  });
});

/* =========================================================
   Individual historical reference validation
   ========================================================= */

describe("Individual historical reference immutability", () => {
  it.each(revisionTypes)(
    "preserves deeply frozen valid %s references",
    (type) => {
      const fixture =
        createGoalRevisionIntegrityFixture();

      const frozen = freezeWithSnapshot({
        revision: fixture[type],

        revisions: [
          ...fixture.revisions,
        ].reverse(),

        context: fixture.context,
      });

      expect(
        validateGoalHistoricalRevisionReferences(
          frozen.input.revision,
          frozen.input.revisions,
          frozen.input.context,
        ).valid,
      ).toBe(true);

      frozen.expectUnchanged();
    },
  );

  it("preserves configuration revisions with missing historical targets", () => {
    const fixture =
      createGoalRevisionIntegrityFixture();

    const revision =
      createConfigurationRevision({
        measurementRevision: 999,
        planningRevision: 999,
        structuralVersion: 999,
      });

    const frozen = freezeWithSnapshot({
      revision,
      revisions: fixture.revisions,
      context: fixture.context,
    });

    const result =
      validateGoalHistoricalRevisionReferences(
        frozen.input.revision,
        frozen.input.revisions,
        frozen.input.context,
      );

    expect(result.valid).toBe(false);
    expect(result.issues.length)
      .toBeGreaterThan(0);

    frozen.expectUnchanged();
  });

  it("preserves measurement transitions with missing source revisions", () => {
    const fixture =
      createTwoGenerationFixture();

    const frozen = freezeWithSnapshot({
      revision: fixture.measurement2,

      revisions: fixture.revisions.filter(
        (revision) =>
          revision.id !==
          fixture.measurement.id,
      ),

      context: fixture.context,
    });

    const result =
      validateGoalHistoricalRevisionReferences(
        frozen.input.revision,
        frozen.input.revisions,
        frozen.input.context,
      );

    expect(result.valid).toBe(false);
    expect(result.issues.length)
      .toBeGreaterThan(0);

    frozen.expectUnchanged();
  });
});

/* =========================================================
   Historical reference collection validation
   ========================================================= */

describe("Historical reference collection deep immutability", () => {
  it("preserves deeply frozen valid multi-generation collections", () => {
    const fixture =
      createTwoGenerationFixture();

    const frozen = freezeWithSnapshot({
      revisions: [
        ...fixture.revisions,
      ].reverse(),

      context: fixture.context,
    });

    expect(
      validateGoalHistoricalRevisionCollectionReferences(
        frozen.input.revisions,
        frozen.input.context,
      ).valid,
    ).toBe(true);

    frozen.expectUnchanged();
  });

  it("preserves collections containing missing historical targets", () => {
    const fixture =
      createTwoGenerationFixture();

    const frozen = freezeWithSnapshot({
      revisions: fixture.revisions.filter(
        (revision) =>
          revision.id !==
          fixture.structure2.id,
      ),

      context: fixture.context,
    });

    const result =
      validateGoalHistoricalRevisionCollectionReferences(
        frozen.input.revisions,
        frozen.input.context,
      );

    expect(result.valid).toBe(false);
    expect(result.issues.length)
      .toBeGreaterThan(0);

    frozen.expectUnchanged();
  });

  it("preserves collections containing ambiguous historical targets", () => {
    const fixture =
      createTwoGenerationFixture();

    const duplicate =
      createStructuralRevision({
        id: "duplicate-structure-2",
        revision: 2,
        previousRevision: 1,
        structuralVersion: 2,
      });

    const frozen = freezeWithSnapshot({
      revisions: [
        duplicate,
        ...fixture.revisions,
      ],

      context: fixture.context,
    });

    const result =
      validateGoalHistoricalRevisionCollectionReferences(
        frozen.input.revisions,
        frozen.input.context,
      );

    expect(result.valid).toBe(false);
    expect(result.issues.length)
      .toBeGreaterThan(0);

    frozen.expectUnchanged();
  });
});

/* =========================================================
   Repeated validation consistency
   ========================================================= */

describe("Repeated revision integrity validation", () => {
  it("produces equivalent results without modifying shared inputs", () => {
    const fixture =
      createTwoGenerationFixture();

    const frozen = freezeWithSnapshot({
      goal: fixture.goal,
      revisions: fixture.revisions,
      context: fixture.context,
    });

    const {
      goal,
      revisions,
      context,
    } = frozen.input;

    const validate = () => ({
      document:
        validateGoalDocumentRevisionConsistency(
          goal,
          revisions,
          context,
        ),

      historical:
        validateGoalHistoricalRevisionCollectionReferences(
          revisions,
          context,
        ),

      histories: revisionTypes.map(
        (type) =>
          validateGoalRevisionHistory(
            type,

            revisions.filter(
              (revision) =>
                revision.type === type,
            ),

            context,
          ),
      ),
    });

    const first = validate();

    expect(first.document.valid)
      .toBe(true);

    expect(first.historical.valid)
      .toBe(true);

    for (const history of first.histories) {
      expect(history.valid).toBe(true);
    }

    expect(validate()).toEqual(first);
    expect(validate()).toEqual(first);

    frozen.expectUnchanged();
  });
});