import { describe, expect, it } from "vitest";

import {
  HABIT_DELETION_GENERATION_INITIAL,
  HABIT_DELETION_GENERATION_MAX,
  habitDeletionGenerationSchema,
  habitConsistencyMetadataSchema,
} from "@/lib/validation/habitConsistency";

import {
  createInitialHabitConsistencyMetadata,
  parseHabitConsistencyMetadata,
  resolveHabitConsistencyMetadata,
  incrementHabitDeletionGeneration,
  advanceHabitConsistencyMetadata,
  hasHabitDeletionGenerationChanged,
} from "./habitConsistency";

const MAX_GENERATION = Number.MAX_SAFE_INTEGER;

/* =========================================================
   Shared Test Inputs
========================================================= */

const invalidGenerations: unknown[] = [
  -1,
  -100,
  0.5,
  1.5,
  -0.5,
  MAX_GENERATION + 1,
  Number.MAX_VALUE,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  "0",
  "42",
  null,
  undefined,
  true,
  false,
  {},
];

/* =========================================================
   T-001 — Generation Schema Validation
========================================================= */

describe("Habit deletion generation schema", () => {
  it.each([
    0,
    1,
    42,
    MAX_GENERATION - 1,
    MAX_GENERATION,
  ])("accepts valid generation %s", (generation) => {
    expect(
      habitDeletionGenerationSchema.parse(generation),
    ).toBe(generation);
  });

  it.each(
    invalidGenerations.map((value) => [value]),
  )("rejects invalid generation %s", (generation) => {
    expect(
      habitDeletionGenerationSchema.safeParse(generation)
        .success,
    ).toBe(false);
  });
});

/* =========================================================
   T-002 — Metadata Document Schema
========================================================= */

describe("Habit consistency metadata schema", () => {
  it.each([
    0,
    1,
    42,
    MAX_GENERATION,
  ])("accepts metadata with generation %s", (generation) => {
    const metadata = {
      deletionGeneration: generation,
    };

    expect(
      habitConsistencyMetadataSchema.parse(metadata),
    ).toEqual(metadata);
  });

  it.each([
    undefined,
    null,
    {},
    [],
    42,
    "metadata",
    { deletionGeneration: undefined },
    { deletionGeneration: null },
    { deletionGeneration: -1 },
    { deletionGeneration: 1.5 },
    { deletionGeneration: "42" },
    { deletionGeneration: MAX_GENERATION + 1 },
    {
      deletionGeneration: 42,
      unexpectedField: true,
    },
  ].map((value) => [value]))(
    "rejects malformed metadata %j",
    (metadata) => {
      expect(
        habitConsistencyMetadataSchema.safeParse(metadata)
          .success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   T-003 — Initial Metadata Creation
========================================================= */

describe("createInitialHabitConsistencyMetadata", () => {
  it("defines the expected generation boundaries", () => {
    expect(HABIT_DELETION_GENERATION_INITIAL).toBe(0);

    expect(HABIT_DELETION_GENERATION_MAX).toBe(
      Number.MAX_SAFE_INTEGER,
    );
  });

  it("creates valid initial metadata", () => {
    const metadata =
      createInitialHabitConsistencyMetadata();

    expect(metadata).toEqual({
      deletionGeneration: 0,
    });

    expect(
      habitConsistencyMetadataSchema.safeParse(metadata)
        .success,
    ).toBe(true);
  });

  it("creates independent metadata objects", () => {
    const first =
      createInitialHabitConsistencyMetadata();

    const second =
      createInitialHabitConsistencyMetadata();

    expect(first).not.toBe(second);

    first.deletionGeneration = 10;

    expect(second.deletionGeneration).toBe(0);
  });
});

/* =========================================================
   T-004 — Persisted Metadata Parsing
========================================================= */

describe("parseHabitConsistencyMetadata", () => {
  it("parses valid persisted metadata", () => {
    expect(
      parseHabitConsistencyMetadata({
        deletionGeneration: 42,
      }),
    ).toEqual({
      deletionGeneration: 42,
    });
  });

  it("accepts the maximum safe generation", () => {
    expect(
      parseHabitConsistencyMetadata({
        deletionGeneration: MAX_GENERATION,
      }),
    ).toEqual({
      deletionGeneration: MAX_GENERATION,
    });
  });

  it("does not mutate the supplied metadata", () => {
    const original = Object.freeze({
      deletionGeneration: 42,
    });

    expect(
      parseHabitConsistencyMetadata(original),
    ).toEqual(original);

    expect(original.deletionGeneration).toBe(42);
  });

  it("rejects missing metadata", () => {
    expect(() =>
      parseHabitConsistencyMetadata(undefined),
    ).toThrow();
  });

  it("rejects unexpected persisted fields", () => {
    expect(() =>
      parseHabitConsistencyMetadata({
        deletionGeneration: 42,
        unexpectedField: true,
      }),
    ).toThrow();
  });
});

/* =========================================================
   T-005 — Document Existence Resolution
========================================================= */

describe("resolveHabitConsistencyMetadata", () => {
  it("initializes a nonexistent document", () => {
    expect(
      resolveHabitConsistencyMetadata(false, undefined),
    ).toEqual({
      deletionGeneration: 0,
    });
  });

  it("resolves an existing initial document", () => {
    expect(
      resolveHabitConsistencyMetadata(true, {
        deletionGeneration: 0,
      }),
    ).toEqual({
      deletionGeneration: 0,
    });
  });

  it("preserves an existing generation", () => {
    expect(
      resolveHabitConsistencyMetadata(true, {
        deletionGeneration: 42,
      }),
    ).toEqual({
      deletionGeneration: 42,
    });
  });

  it("preserves the maximum generation", () => {
    expect(
      resolveHabitConsistencyMetadata(true, {
        deletionGeneration: MAX_GENERATION,
      }),
    ).toEqual({
      deletionGeneration: MAX_GENERATION,
    });
  });

  it.each([
    undefined,
    null,
    {},
    { deletionGeneration: -1 },
    { deletionGeneration: "42" },
    { deletionGeneration: MAX_GENERATION + 1 },
  ].map((value) => [value]))(
    "rejects malformed existing metadata %j",
    (metadata) => {
      expect(() =>
        resolveHabitConsistencyMetadata(true, metadata),
      ).toThrow();
    },
  );

  it.each([
    null,
    {},
    { deletionGeneration: 42 },
  ].map((value) => [value]))(
    "rejects contradictory nonexistent document data %j",
    (metadata) => {
      expect(() =>
        resolveHabitConsistencyMetadata(false, metadata),
      ).toThrow(
        "A nonexistent habit consistency document cannot contain data.",
      );
    },
  );
});

/* =========================================================
   T-006 — Safe Generation Increment
========================================================= */

describe("incrementHabitDeletionGeneration", () => {
  it.each([
    [0, 1],
    [1, 2],
    [42, 43],
    [MAX_GENERATION - 1, MAX_GENERATION],
  ])(
    "increments generation %s to %s",
    (previous, expected) => {
      expect(
        incrementHabitDeletionGeneration(previous),
      ).toBe(expected);
    },
  );

  it("rejects incrementing beyond the maximum", () => {
    expect(() =>
      incrementHabitDeletionGeneration(MAX_GENERATION),
    ).toThrow(
      "The habit deletion generation cannot be incremented beyond the maximum safe integer.",
    );
  });

  it.each([
    -1,
    -100,
    0.5,
    1.5,
    MAX_GENERATION + 1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    "42",
    null,
    undefined,
    true,
    {},
  ].map((value) => [value]))(
    "rejects incrementing invalid generation %s",
    (generation) => {
      expect(() =>
        incrementHabitDeletionGeneration(generation),
      ).toThrow();
    },
  );
});

/* =========================================================
   T-007 — Immutable Metadata Advancement
========================================================= */

describe("advanceHabitConsistencyMetadata", () => {
  it("advances initial metadata", () => {
    expect(
      advanceHabitConsistencyMetadata({
        deletionGeneration: 0,
      }),
    ).toEqual({
      deletionGeneration: 1,
    });
  });

  it("advances existing metadata", () => {
    expect(
      advanceHabitConsistencyMetadata({
        deletionGeneration: 42,
      }),
    ).toEqual({
      deletionGeneration: 43,
    });
  });

  it("returns a new object without modifying the original", () => {
    const original = {
      deletionGeneration: 42,
    };

    const updated =
      advanceHabitConsistencyMetadata(original);

    expect(updated).not.toBe(original);

    expect(original).toEqual({
      deletionGeneration: 42,
    });

    expect(updated).toEqual({
      deletionGeneration: 43,
    });
  });

  it("supports frozen metadata objects", () => {
    const original = Object.freeze({
      deletionGeneration: 42,
    });

    expect(
      advanceHabitConsistencyMetadata(original),
    ).toEqual({
      deletionGeneration: 43,
    });
  });

  it("advances to the maximum generation safely", () => {
    expect(
      advanceHabitConsistencyMetadata({
        deletionGeneration: MAX_GENERATION - 1,
      }),
    ).toEqual({
      deletionGeneration: MAX_GENERATION,
    });
  });

  it("rejects advancement beyond the maximum", () => {
    const original = {
      deletionGeneration: MAX_GENERATION,
    };

    expect(() =>
      advanceHabitConsistencyMetadata(original),
    ).toThrow();

    expect(original.deletionGeneration).toBe(
      MAX_GENERATION,
    );
  });

  it("rejects missing metadata", () => {
    expect(() =>
      advanceHabitConsistencyMetadata(undefined),
    ).toThrow();
  });

  it("rejects malformed metadata without resetting it", () => {
    expect(() =>
      advanceHabitConsistencyMetadata({
        deletionGeneration: -1,
      }),
    ).toThrow();
  });
});

/* =========================================================
   T-008 — Generation Comparison
========================================================= */

describe("hasHabitDeletionGenerationChanged", () => {
  it.each([
    [0, 0],
    [1, 1],
    [42, 42],
    [MAX_GENERATION, MAX_GENERATION],
  ])(
    "reports no change between %s and %s",
    (previous, current) => {
      expect(
        hasHabitDeletionGenerationChanged(
          previous,
          current,
        ),
      ).toBe(false);
    },
  );

  it.each([
    [0, 1],
    [1, 2],
    [42, 43],
    [42, 100],
    [MAX_GENERATION - 1, MAX_GENERATION],
  ])(
    "detects increasing generations %s to %s",
    (previous, current) => {
      expect(
        hasHabitDeletionGenerationChanged(
          previous,
          current,
        ),
      ).toBe(true);
    },
  );

  it.each([
    [1, 0],
    [42, 41],
    [MAX_GENERATION, 0],
  ])(
    "detects decreasing generations %s to %s",
    (previous, current) => {
      expect(
        hasHabitDeletionGenerationChanged(
          previous,
          current,
        ),
      ).toBe(true);
    },
  );

  it.each([
    [-1, 0],
    [0, -1],
    [undefined, 0],
    [0, undefined],
    ["42", 42],
    [42, Number.NaN],
  ])(
    "rejects invalid comparison inputs %s and %s",
    (previous, current) => {
      expect(() =>
        hasHabitDeletionGenerationChanged(
          previous,
          current,
        ),
      ).toThrow();
    },
  );
});

/* =========================================================
   T-009 — Sequential Lifecycle Simulation

   These tests model generation transitions only.

   Actual deletion transaction behavior will be verified
   separately through integration testing.
========================================================= */

describe("Habit deletion generation lifecycle", () => {
  it("preserves sequential generation advancement", () => {
    let metadata =
      createInitialHabitConsistencyMetadata();

    for (
      let expectedGeneration = 1;
      expectedGeneration <= 1000;
      expectedGeneration++
    ) {
      metadata =
        advanceHabitConsistencyMetadata(metadata);

      expect(metadata.deletionGeneration).toBe(
        expectedGeneration,
      );
    }
  });

  it("detects a simulated completed deletion lifecycle", () => {
    const beforeDeletion =
      createInitialHabitConsistencyMetadata();

    const afterInitiation =
      advanceHabitConsistencyMetadata(beforeDeletion);

    const afterFinalization =
      advanceHabitConsistencyMetadata(afterInitiation);

    expect(beforeDeletion.deletionGeneration).toBe(0);

    expect(afterInitiation.deletionGeneration).toBe(1);

    expect(afterFinalization.deletionGeneration).toBe(2);

    expect(
      hasHabitDeletionGenerationChanged(
        beforeDeletion.deletionGeneration,
        afterFinalization.deletionGeneration,
      ),
    ).toBe(true);
  });

  it("detects multiple simulated deletion lifecycles", () => {
    const initial =
      createInitialHabitConsistencyMetadata();

    let current = initial;

    for (let operation = 0; operation < 10; operation++) {
      // Simulated deletion initiation.
      current =
        advanceHabitConsistencyMetadata(current);

      // Simulated deletion finalization.
      current =
        advanceHabitConsistencyMetadata(current);
    }

    expect(initial.deletionGeneration).toBe(0);

    expect(current.deletionGeneration).toBe(20);

    expect(
      hasHabitDeletionGenerationChanged(
        initial.deletionGeneration,
        current.deletionGeneration,
      ),
    ).toBe(true);
  });
});