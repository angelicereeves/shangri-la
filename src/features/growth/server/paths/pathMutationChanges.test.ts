import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  GROWTH_INITIAL_PATH_PROGRESS,
} from "@/config/growthPaths";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import {
  hasGrowthPathMutationChanges,
  hasGrowthPathStepMutationChanges,
} from "./pathMutationChanges";

/* =========================================================
   Fixtures
========================================================= */

const USER_ID = "user-1";
const PATH_ID = "path-1";
const STEP_ID = "step-1";

const CREATED_AT = "2026-12-16T08:00:00.000Z";
const UPDATED_AT = "2026-12-16T12:00:00.000Z";
const TIMESTAMP = "2026-12-16T13:00:00.000Z";
const EARLIER_AT = "2026-12-16T11:00:00.000Z";
const FUTURE_AT = "2026-12-16T14:00:00.000Z";

const MAX_VERSION = Number.MAX_SAFE_INTEGER;

function createPath(
  overrides: Partial<GrowthPath> = {},
): GrowthPath {
  return {
    id: PATH_ID,
    userId: USER_ID,
    schemaVersion: 1,
    version: 7,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    title: "Learn TypeScript",
    normalizedTitle: "learn typescript",
    favorite: false,
    tagIds: [],
    skillIds: [],
    status: "planned",
    ...GROWTH_INITIAL_PATH_PROGRESS,
    eventSequence: 1,
    ...overrides,
  };
}

function createStep(
  overrides: Partial<GrowthPathStep> = {},
): GrowthPathStep {
  return {
    id: STEP_ID,
    userId: USER_ID,
    schemaVersion: 1,
    version: 3,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    pathId: PATH_ID,
    title: "Study TypeScript",
    order: 0,
    status: "not-started",
    dependencyIds: [],
    skillIds: [],
    learningItemIds: [],
    practiceSessionIds: [],
    ...overrides,
  };
}

type TestEntity = GrowthPath | GrowthPathStep;

interface ComparisonHarness {
  readonly name: string;
  readonly fixture: () => TestEntity;

  readonly compare: (
    stored: TestEntity,
    candidate: TestEntity,
    timestamp: string,
  ) => boolean;
}

const harnesses: readonly ComparisonHarness[] = [
  {
    name: "path",
    fixture: createPath,

    compare: (stored, candidate, timestamp) =>
      hasGrowthPathMutationChanges(
        stored as GrowthPath,
        candidate as GrowthPath,
        timestamp,
      ),
  },
  {
    name: "step",
    fixture: createStep,

    compare: (stored, candidate, timestamp) =>
      hasGrowthPathStepMutationChanges(
        stored as GrowthPathStep,
        candidate as GrowthPathStep,
        timestamp,
      ),
  },
];

function expectError(
  operation: () => unknown,
  code: string,
): void {
  expect(operation).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Canonical equality
========================================================= */

describe.each(harnesses)(
  "$name canonical equality",
  ({ fixture, compare }) => {
    it("recognizes an identical cloned entity", () => {
      const stored = fixture();

      expect(
        compare(
          stored,
          structuredClone(stored),
          TIMESTAMP,
        ),
      ).toBe(false);
    });

    it("recognizes identical object references", () => {
      const stored = fixture();

      expect(
        compare(stored, stored, TIMESTAMP),
      ).toBe(false);
    });

    it("ignores object property insertion order", () => {
      const stored = fixture();

      const candidate = Object.fromEntries(
        Object.entries(stored).reverse(),
      ) as unknown as TestEntity;

      expect(
        compare(stored, candidate, TIMESTAMP),
      ).toBe(false);
    });

    it.each([
      "description",
      "notes",
      "targetCompletionDate",
      "archivedAt",
    ] as const)(
      "treats omitted and undefined %s equally",
      (field) => {
        const stored = fixture();

        const candidate = {
          ...stored,
          [field]: undefined,
        };

        expect(
          compare(stored, candidate, TIMESTAMP),
        ).toBe(false);
      },
    );

    it.each([
      "",
      " ",
      "   ",
      "\t",
      "\n",
      "\r\n",
    ])(
      "recognizes equivalent title whitespace %j",
      (whitespace) => {
        const stored = fixture();

        const candidate = {
          ...stored,
          title:
            whitespace +
            stored.title +
            whitespace,
        };

        expect(
          compare(stored, candidate, TIMESTAMP),
        ).toBe(false);
      },
    );

    describe.each([
      "description",
      "notes",
    ] as const)(
      "%s normalization",
      (field) => {
        it.each([
          "",
          " ",
          "   ",
          "\t",
          "\n",
          "\r\n",
        ])(
          "recognizes equivalent whitespace %j",
          (whitespace) => {
            const stored = {
              ...fixture(),
              [field]: "Existing text",
            };

            const candidate = {
              ...stored,
              [field]:
                whitespace +
                "Existing text" +
                whitespace,
            };

            expect(
              compare(stored, candidate, TIMESTAMP),
            ).toBe(false);
          },
        );

        it("recognizes normalized empty text", () => {
          const stored = {
            ...fixture(),
            [field]: "",
          };

          const candidate = {
            ...stored,
            [field]: " \t\n ",
          };

          expect(
            compare(stored, candidate, TIMESTAMP),
          ).toBe(false);
        });

        it("distinguishes empty text from an absent field", () => {
          const stored = fixture();

          const candidate = {
            ...stored,
            [field]: "",
          };

          expect(
            compare(stored, candidate, TIMESTAMP),
          ).toBe(true);
        });

        it("recognizes removal of existing text", () => {
          const stored = {
            ...fixture(),
            [field]: "Existing text",
          };

          const candidate = {
            ...stored,
            [field]: undefined,
          };

          expect(
            compare(stored, candidate, TIMESTAMP),
          ).toBe(true);
        });
      },
    );

    it.each([
      1,
      7,
      MAX_VERSION - 1,
      MAX_VERSION,
    ])(
      "recognizes normalized no-ops at version %s",
      (version) => {
        const stored = {
          ...fixture(),
          version,
          description: "Existing text",
        };

        const candidate = {
          ...stored,
          description: "  Existing text  ",
        };

        expect(
          compare(stored, candidate, TIMESTAMP),
        ).toBe(false);
      },
    );
  },
);

/* =========================================================
   Meaningful domain changes
========================================================= */

describe.each(harnesses)(
  "$name meaningful changes",
  ({ fixture, compare }) => {
    it.each([
      "New description",
      "",
      "Existing text",
      "Text with internal  spacing",
    ])(
      "recognizes added description %j",
      (description) => {
        const stored = fixture();

        expect(
          compare(
            stored,
            {
              ...stored,
              description,
            },
            TIMESTAMP,
          ),
        ).toBe(true);
      },
    );

    it.each([
      "New notes",
      "",
      "Additional details",
    ])(
      "recognizes added notes %j",
      (notes) => {
        const stored = fixture();

        expect(
          compare(
            stored,
            {
              ...stored,
              notes,
            },
            TIMESTAMP,
          ),
        ).toBe(true);
      },
    );

    it("recognizes internal whitespace changes", () => {
      const stored = {
        ...fixture(),
        description: "Existing text",
      };

      expect(
        compare(
          stored,
          {
            ...stored,
            description: "Existing  text",
          },
          TIMESTAMP,
        ),
      ).toBe(true);
    });

    it("recognizes display text case changes", () => {
      const stored = {
        ...fixture(),
        description: "Existing text",
      };

      expect(
        compare(
          stored,
          {
            ...stored,
            description: "EXISTING TEXT",
          },
          TIMESTAMP,
        ),
      ).toBe(true);
    });

    it("recognizes a new target date", () => {
      const stored = fixture();

      expect(
        compare(
          stored,
          {
            ...stored,
            targetCompletionDate: "2027-01-15",
          },
          TIMESTAMP,
        ),
      ).toBe(true);
    });

    it("recognizes target date removal", () => {
      const stored = {
        ...fixture(),
        targetCompletionDate: "2027-01-15",
      };

      expect(
        compare(
          stored,
          {
            ...stored,
            targetCompletionDate: undefined,
          },
          TIMESTAMP,
        ),
      ).toBe(true);
    });

    it("recognizes pending archival", () => {
      const stored = fixture();

      expect(
        compare(
          stored,
          {
            ...stored,
            archivedAt: TIMESTAMP,
          },
          TIMESTAMP,
        ),
      ).toBe(true);
    });

    it("recognizes restoration", () => {
      const stored = {
        ...fixture(),
        archivedAt: UPDATED_AT,
      };

      expect(
        compare(
          stored,
          {
            ...stored,
            archivedAt: undefined,
          },
          TIMESTAMP,
        ),
      ).toBe(true);
    });
  },
);

/* =========================================================
   Association array semantics
========================================================= */

describe("Development path association comparison", () => {
  describe.each([
    "tagIds",
    "skillIds",
  ] as const)(
    "%s",
    (field) => {
      it.each([
        {
          name: "identical membership and order",
          values: ["first", "second"],
          changed: false,
        },
        {
          name: "reordered membership",
          values: ["second", "first"],
          changed: true,
        },
        {
          name: "removed membership",
          values: ["first"],
          changed: true,
        },
        {
          name: "added membership",
          values: ["first", "second", "third"],
          changed: true,
        },
        {
          name: "replaced membership",
          values: ["first", "third"],
          changed: true,
        },
        {
          name: "cleared membership",
          values: [],
          changed: true,
        },
      ])(
        "$name",
        ({ values, changed }) => {
          const stored = createPath({
            [field]: ["first", "second"],
          });

          expect(
            hasGrowthPathMutationChanges(
              stored,
              {
                ...stored,
                [field]: values,
              },
              TIMESTAMP,
            ),
          ).toBe(changed);
        },
      );
    },
  );
});

describe("Development path step association comparison", () => {
  describe.each([
    "dependencyIds",
    "skillIds",
    "learningItemIds",
    "practiceSessionIds",
  ] as const)(
    "%s",
    (field) => {
      it.each([
        {
          name: "identical membership and order",
          values: ["first", "second"],
          changed: false,
        },
        {
          name: "reordered membership",
          values: ["second", "first"],
          changed: true,
        },
        {
          name: "removed membership",
          values: ["first"],
          changed: true,
        },
        {
          name: "added membership",
          values: ["first", "second", "third"],
          changed: true,
        },
        {
          name: "replaced membership",
          values: ["first", "third"],
          changed: true,
        },
        {
          name: "cleared membership",
          values: [],
          changed: true,
        },
      ])(
        "$name",
        ({ values, changed }) => {
          const stored = createStep({
            [field]: ["first", "second"],
          });

          expect(
            hasGrowthPathStepMutationChanges(
              stored,
              {
                ...stored,
                [field]: values,
              },
              TIMESTAMP,
            ),
          ).toBe(changed);
        },
      );
    },
  );
});

/* =========================================================
   Timestamp-aware comparison
========================================================= */

describe.each(harnesses)(
  "$name comparison timestamps",
  ({ fixture, compare }) => {
    it.each([
      CREATED_AT,
      EARLIER_AT,
      UPDATED_AT,
      TIMESTAMP,
      FUTURE_AT,
    ])(
      "preserves equality at comparison time %s",
      (timestamp) => {
        const stored = fixture();

        expect(
          compare(
            stored,
            structuredClone(stored),
            timestamp,
          ),
        ).toBe(false);
      },
    );

    it.each([
      "",
      "invalid",
      "2026-12-16",
      "2026-12-16T13:00:00",
    ])(
      "rejects invalid comparison timestamp %j",
      (timestamp) => {
        const stored = fixture();

        expectError(
          () =>
            compare(
              stored,
              structuredClone(stored),
              timestamp,
            ),
          "INTEGRITY_ERROR",
        );
      },
    );

    it("rejects archival before creation", () => {
      const stored = fixture();

      expectError(
        () =>
          compare(
            stored,
            {
              ...stored,
              archivedAt:
                "2026-12-16T07:00:00.000Z",
            },
            TIMESTAMP,
          ),
        "INTEGRITY_ERROR",
      );
    });

    it("rejects archival after comparison time", () => {
      const stored = fixture();

      expectError(
        () =>
          compare(
            stored,
            {
              ...stored,
              archivedAt: FUTURE_AT,
            },
            TIMESTAMP,
          ),
        "INTEGRITY_ERROR",
      );
    });
  },
);

/* =========================================================
   Invalid authoritative documents
========================================================= */

describe.each(harnesses)(
  "$name authoritative document validation",
  ({ fixture, compare }) => {
    it.each([
      {
        name: "noncanonical title",
        overrides: {
          title: "  Noncanonical title  ",
        },
      },
      {
        name: "noncanonical description",
        overrides: {
          description: "  Existing text  ",
        },
      },
      {
        name: "undefined stored property",
        overrides: {
          description: undefined,
        },
      },
      {
        name: "invalid stored version",
        overrides: {
          version: 0,
        },
      },
      {
        name: "invalid stored update timestamp",
        overrides: {
          updatedAt: "invalid",
        },
      },
      {
        name: "invalid stored archive timestamp",
        overrides: {
          archivedAt: FUTURE_AT,
        },
      },
      {
        name: "unknown stored property",
        overrides: {
          unsupportedField: true,
        },
      },
    ])(
      "rejects $name even when candidate matches",
      ({ overrides }) => {
        const stored = {
          ...fixture(),
          ...overrides,
        };

        expectError(
          () =>
            compare(
              stored,
              structuredClone(stored),
              TIMESTAMP,
            ),
          "INTEGRITY_ERROR",
        );
      },
    );
  },
);

/* =========================================================
   Invalid candidate values
========================================================= */

describe.each(harnesses)(
  "$name candidate validation",
  ({ fixture, compare }) => {
    it.each([
      {
        name: "empty title",
        overrides: { title: "" },
      },
      {
        name: "whitespace-only title",
        overrides: { title: "   " },
      },
      {
        name: "invalid target date",
        overrides: {
          targetCompletionDate: "2027-02-30",
        },
      },
      {
        name: "duplicate skill identifiers",
        overrides: {
          skillIds: ["skill-1", "skill-1"],
        },
      },
      {
        name: "invalid skill identifier",
        overrides: {
          skillIds: ["invalid/id"],
        },
      },
      {
        name: "unknown candidate property",
        overrides: {
          unsupportedField: true,
        },
      },
    ])(
      "rejects $name",
      ({ overrides }) => {
        const stored = fixture();

        expectError(
          () =>
            compare(
              stored,
              {
                ...stored,
                ...overrides,
              },
              TIMESTAMP,
            ),
          "INTEGRITY_ERROR",
        );
      },
    );
  },
);

/* =========================================================
   Unsupported persistence structures
========================================================= */

describe.each(harnesses)(
  "$name structural candidate validation",
  ({ fixture, compare }) => {
    const cases = [
      {
        name: "nonfinite number",
        value: NaN,
      },
      {
        name: "positive infinity",
        value: Infinity,
      },
      {
        name: "negative infinity",
        value: -Infinity,
      },
      {
        name: "Date instance",
        value: new Date(TIMESTAMP),
      },
      {
        name: "Map instance",
        value: new Map(),
      },
      {
        name: "Set instance",
        value: new Set(),
      },
      {
        name: "function",
        value: () => "unsupported",
      },
      {
        name: "symbol",
        value: Symbol("unsupported"),
      },
      {
        name: "bigint",
        value: BigInt(1),
      },
      {
        name: "undefined array element",
        value: [undefined],
      },
      {
        name: "nested array",
        value: [["nested"]],
      },
      {
        name: "sparse array",
        value: new Array(1),
      },
    ];

    it.each(cases)(
      "rejects $name",
      ({ value }) => {
        const stored = fixture();

        const candidate = {
          ...stored,
          description: value,
        } as unknown as TestEntity;

        expectError(
          () =>
            compare(
              stored,
              candidate,
              TIMESTAMP,
            ),
          "VALIDATION_FAILED",
        );
      },
    );

    it("rejects circular references", () => {
      const stored = fixture();

      const circular: Record<string, unknown> = {};
      circular.self = circular;

      const candidate = {
        ...stored,
        description: circular,
      } as unknown as TestEntity;

      expectError(
        () =>
          compare(stored, candidate, TIMESTAMP),
        "VALIDATION_FAILED",
      );
    });

    it("rejects accessor properties without invoking them", () => {
      const stored = fixture();
      const candidate = { ...stored };

      const getter = vi.fn(
        () => "Unexpected accessor",
      );

      Object.defineProperty(
        candidate,
        "description",
        {
          enumerable: true,
          get: getter,
        },
      );

      expectError(
        () =>
          compare(stored, candidate, TIMESTAMP),
        "VALIDATION_FAILED",
      );

      expect(getter).not.toHaveBeenCalled();
    });

    it("rejects symbol properties", () => {
      const stored = fixture();

      const candidate = {
        ...stored,
        [Symbol("unsupported")]: true,
      };

      expectError(
        () =>
          compare(stored, candidate, TIMESTAMP),
        "VALIDATION_FAILED",
      );
    });
  },
);

/* =========================================================
   Input isolation and determinism
========================================================= */

describe.each(harnesses)(
  "$name comparison isolation",
  ({ fixture, compare }) => {
    it("does not mutate normalized candidates", () => {
      const stored = Object.freeze({
        ...fixture(),
        description: "Existing text",
      });

      const candidate = Object.freeze({
        ...stored,
        description: "  Existing text  ",
      });

      const originalStored =
        structuredClone(stored);

      const originalCandidate =
        structuredClone(candidate);

      expect(
        compare(stored, candidate, TIMESTAMP),
      ).toBe(false);

      expect(stored)
        .toStrictEqual(originalStored);

      expect(candidate)
        .toStrictEqual(originalCandidate);
    });

    it("does not mutate meaningful candidates", () => {
      const stored = Object.freeze(fixture());

      const candidate = Object.freeze({
        ...stored,
        notes: "  New notes  ",
      });

      const originalCandidate =
        structuredClone(candidate);

      expect(
        compare(stored, candidate, TIMESTAMP),
      ).toBe(true);

      expect(candidate)
        .toStrictEqual(originalCandidate);
    });

    it("does not mutate association arrays", () => {
      const stored = {
        ...fixture(),
        skillIds: ["first", "second"],
      };

      const candidate = {
        ...stored,
        skillIds: ["second", "first"],
      };

      Object.freeze(stored.skillIds);
      Object.freeze(candidate.skillIds);

      expect(
        compare(stored, candidate, TIMESTAMP),
      ).toBe(true);

      expect(stored.skillIds)
        .toStrictEqual(["first", "second"]);

      expect(candidate.skillIds)
        .toStrictEqual(["second", "first"]);
    });

    it("produces deterministic repeated comparisons", () => {
      const stored = fixture();

      const candidate = {
        ...stored,
        description: "New description",
      };

      for (let index = 0; index < 25; index++) {
        expect(
          compare(stored, candidate, TIMESTAMP),
        ).toBe(true);
      }
    });
  },
);

/* =========================================================
   Path-specific domain comparison
========================================================= */

describe("Development path domain comparison", () => {
  it.each([
    {
      name: "favorite enabled",
      overrides: { favorite: true },
    },
    {
      name: "display title changed",
      overrides: {
        title: "Learn JavaScript",
        normalizedTitle: "learn javascript",
      },
    },
    {
      name: "display title case changed",
      overrides: {
        title: "Learn TYPESCRIPT",
      },
    },
    {
      name: "event sequence advanced",
      overrides: {
        eventSequence: 2,
      },
    },
    {
      name: "total steps increased",
      overrides: {
        totalSteps: 1,
      },
    },
    {
      name: "path activated",
      overrides: {
        status: "active",
        startedAt: TIMESTAMP,
      },
    },
  ] satisfies {
    name: string;
    overrides: Partial<GrowthPath>;
  }[])(
    "recognizes $name",
    ({ overrides }) => {
      const stored = createPath();

      expect(
        hasGrowthPathMutationChanges(
          stored,
          {
            ...stored,
            ...overrides,
          },
          TIMESTAMP,
        ),
      ).toBe(true);
    },
  );

  describe.each([
    "domain",
    "category",
    "subcategory",
  ] as const)(
    "%s organization reference",
    (kind) => {
      it("recognizes organization assignment", () => {
        const stored = createPath();

        expect(
          hasGrowthPathMutationChanges(
            stored,
            {
              ...stored,
              organization: {
                kind,
                id: "organization-1",
              },
            },
            TIMESTAMP,
          ),
        ).toBe(true);
      });

      it("recognizes organization removal", () => {
        const stored = createPath({
          organization: {
            kind,
            id: "organization-1",
          },
        });

        expect(
          hasGrowthPathMutationChanges(
            stored,
            {
              ...stored,
              organization: undefined,
            },
            TIMESTAMP,
          ),
        ).toBe(true);
      });

      it("recognizes organization reassignment", () => {
        const stored = createPath({
          organization: {
            kind,
            id: "organization-1",
          },
        });

        expect(
          hasGrowthPathMutationChanges(
            stored,
            {
              ...stored,
              organization: {
                kind,
                id: "organization-2",
              },
            },
            TIMESTAMP,
          ),
        ).toBe(true);
      });

      it("recognizes equivalent organization references", () => {
        const stored = createPath({
          organization: {
            kind,
            id: "organization-1",
          },
        });

        expect(
          hasGrowthPathMutationChanges(
            stored,
            {
              ...stored,
              organization: {
                id: "organization-1",
                kind,
              },
            },
            TIMESTAMP,
          ),
        ).toBe(false);
      });
    },
  );

  it("recognizes an organization kind change", () => {
    const stored = createPath({
      organization: {
        kind: "domain",
        id: "organization-1",
      },
    });

    expect(
      hasGrowthPathMutationChanges(
        stored,
        {
          ...stored,
          organization: {
            kind: "category",
            id: "organization-1",
          },
        },
        TIMESTAMP,
      ),
    ).toBe(true);
  });

  it.each([
    [0, 0],
    [1, 2500],
    [2, 5000],
    [3, 7500],
    [4, 10000],
  ])(
    "recognizes progress of %s completed steps",
    (completedSteps, progressBasisPoints) => {
      const stored = createPath({
        status: "active",
        startedAt: CREATED_AT,
        totalSteps: 4,
      });

      expect(
        hasGrowthPathMutationChanges(
          stored,
          {
            ...stored,
            completedSteps,
            progressBasisPoints,
          },
          TIMESTAMP,
        ),
      ).toBe(completedSteps !== 0);
    },
  );

  it.each([
    "paused",
    "abandoned",
  ] as const)(
    "recognizes transition to %s",
    (status) => {
      const stored = createPath({
        status: "active",
        startedAt: CREATED_AT,
      });

      expect(
        hasGrowthPathMutationChanges(
          stored,
          {
            ...stored,
            status,
          },
          TIMESTAMP,
        ),
      ).toBe(true);
    },
  );

  it("recognizes explicit path completion", () => {
    const stored = createPath({
      status: "active",
      startedAt: CREATED_AT,
      totalSteps: 1,
      completedSteps: 1,
      progressBasisPoints: 10000,
    });

    expect(
      hasGrowthPathMutationChanges(
        stored,
        {
          ...stored,
          status: "completed",
          completedAt: TIMESTAMP,
        },
        TIMESTAMP,
      ),
    ).toBe(true);
  });

  it.each([
    {
      name: "inconsistent normalized title",
      overrides: {
        normalizedTitle: "unrelated title",
      },
    },
    {
      name: "invalid event sequence",
      overrides: {
        eventSequence: 0,
      },
    },
    {
      name: "negative total steps",
      overrides: {
        totalSteps: -1,
      },
    },
    {
      name: "completed steps exceed total",
      overrides: {
        completedSteps: 1,
      },
    },
    {
      name: "inconsistent progress",
      overrides: {
        totalSteps: 4,
        progressBasisPoints: 2500,
      },
    },
    {
      name: "activation without start timestamp",
      overrides: {
        status: "active",
      },
    },
    {
      name: "planned path with start timestamp",
      overrides: {
        startedAt: TIMESTAMP,
      },
    },
    {
      name: "completed path without steps",
      overrides: {
        status: "completed",
        startedAt: CREATED_AT,
        completedAt: TIMESTAMP,
      },
    },
  ] satisfies {
    name: string;
    overrides: Partial<GrowthPath>;
  }[])(
    "rejects $name",
    ({ overrides }) => {
      const stored = createPath();

      expectError(
        () =>
          hasGrowthPathMutationChanges(
            stored,
            {
              ...stored,
              ...overrides,
            },
            TIMESTAMP,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );
});

/* =========================================================
   Step-specific domain comparison
========================================================= */

describe("Development path step domain comparison", () => {
  it.each([
    0,
    1,
    2,
    100,
    Number.MAX_SAFE_INTEGER,
  ])(
    "recognizes step order %s",
    (order) => {
      const stored = createStep();

      expect(
        hasGrowthPathStepMutationChanges(
          stored,
          {
            ...stored,
            order,
          },
          TIMESTAMP,
        ),
      ).toBe(order !== 0);
    },
  );

  it.each([
    "Study JavaScript",
    "Study TYPESCRIPT",
    "Study advanced TypeScript",
  ])(
    "recognizes title change to %s",
    (title) => {
      const stored = createStep();

      expect(
        hasGrowthPathStepMutationChanges(
          stored,
          {
            ...stored,
            title,
          },
          TIMESTAMP,
        ),
      ).toBe(true);
    },
  );

  it("recognizes step activation", () => {
    const stored = createStep();

    expect(
      hasGrowthPathStepMutationChanges(
        stored,
        {
          ...stored,
          status: "in-progress",
        },
        TIMESTAMP,
      ),
    ).toBe(true);
  });

  it.each([
    "not-started",
    "in-progress",
  ] as const)(
    "recognizes completion from %s",
    (status) => {
      const stored = createStep({ status });

      expect(
        hasGrowthPathStepMutationChanges(
          stored,
          {
            ...stored,
            status: "completed",
            completedAt: TIMESTAMP,
          },
          TIMESTAMP,
        ),
      ).toBe(true);
    },
  );

  it.each([
    "not-started",
    "in-progress",
  ] as const)(
    "recognizes reopening to %s",
    (status) => {
      const stored = createStep({
        status: "completed",
        completedAt: UPDATED_AT,
      });

      expect(
        hasGrowthPathStepMutationChanges(
          stored,
          {
            ...stored,
            status,
            completedAt: undefined,
          },
          TIMESTAMP,
        ),
      ).toBe(true);
    },
  );

  it("recognizes an unchanged completed step", () => {
    const stored = createStep({
      status: "completed",
      completedAt: UPDATED_AT,
    });

    expect(
      hasGrowthPathStepMutationChanges(
        stored,
        structuredClone(stored),
        TIMESTAMP,
      ),
    ).toBe(false);
  });

  it.each([
    -1,
    0.5,
    Number.MAX_SAFE_INTEGER + 1,
  ])(
    "rejects invalid order %s",
    (order) => {
      const stored = createStep();

      expectError(
        () =>
          hasGrowthPathStepMutationChanges(
            stored,
            {
              ...stored,
              order,
            },
            TIMESTAMP,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );

  it.each([
    {
      name: "self dependency",
      overrides: {
        dependencyIds: [STEP_ID],
      },
    },
    {
      name: "duplicate dependencies",
      overrides: {
        dependencyIds: ["step-2", "step-2"],
      },
    },
    {
      name: "completion without timestamp",
      overrides: {
        status: "completed",
      },
    },
    {
      name: "completion timestamp without completed status",
      overrides: {
        completedAt: TIMESTAMP,
      },
    },
    {
      name: "completion before creation",
      overrides: {
        status: "completed",
        completedAt: "2026-12-16T07:00:00.000Z",
      },
    },
    {
      name: "completion after mutation timestamp",
      overrides: {
        status: "completed",
        completedAt: FUTURE_AT,
      },
    },
    {
      name: "archival before completion",
      overrides: {
        status: "completed",
        completedAt: TIMESTAMP,
        archivedAt: UPDATED_AT,
      },
    },
  ] satisfies {
    name: string;
    overrides: Partial<GrowthPathStep>;
  }[])(
    "rejects $name",
    ({ overrides }) => {
      const stored = createStep();

      expectError(
        () =>
          hasGrowthPathStepMutationChanges(
            stored,
            {
              ...stored,
              ...overrides,
            },
            TIMESTAMP,
          ),
        "INTEGRITY_ERROR",
      );
    },
  );
});
