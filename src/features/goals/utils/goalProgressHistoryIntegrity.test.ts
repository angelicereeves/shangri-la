import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalProgressOperation,
  GoalProgressRecord,
  GoalProgressRecordRevision,
  GoalProgressRevisionType,
} from "@/types/goalProgress";

import { expectTypeOf } from "vitest";

import type {
  GoalProgressHistoryIntegrityIssue,
  GoalProgressHistoryIntegrityResult,
} from "./goalProgressHistoryIntegrity";

import type {
  GoalProgressIntegrityIssueCode,
} from "./goalProgressIntegrity";

import {
  goalProgressRecordSchema,
} from "@/lib/validation/goalProgressRecord";

import {
  goalProgressRecordRevisionSchema,
} from "@/lib/validation/goalProgressRevision";

import type {
  GoalProgressIntegrityContext,
} from "./goalProgressIntegrity";

import {
  validateGoalProgressHistoryIdentity,
  validateGoalProgressHistoryDuplicates,
  validateGoalProgressHistorySequence,
  validateGoalProgressHistoryOriginal,
  validateGoalProgressHistoryTimestamps,
  validateGoalProgressHistoryLifecycle,
  validateGoalProgressHistoryPayload,
  validateGoalProgressHistoryOperationIds,
  validateGoalProgressHistoryCurrentRevision,
  validateGoalProgressHistoryIntegrity,
} from "./goalProgressHistoryIntegrity";

import type {
  GoalProgressHistoryIntegrityIssueCode,
} from "./goalProgressHistoryIntegrity";


/* =========================================================
   Shared test constants
   ========================================================= */

const USER_ID = "user-1";

const GOAL_ID = "goal-1";

const RECORD_ID = "record-1";

const EFFECTIVE_DATE = "2026-12-01";

const CREATED_AT = "2026-12-01T10:00:00.000Z";

/* =========================================================
   Shared fixture contracts
   ========================================================= */

interface HistoricalProgressFixture {
  context: GoalProgressIntegrityContext;

  record: GoalProgressRecord;

  revisions: GoalProgressRecordRevision[];
}

type SubsequentRevisionType = Exclude<
  GoalProgressRevisionType,
  "original"
>;

/* =========================================================
   Shared identity context
   ========================================================= */

function createContext(
  overrides: Partial<GoalProgressIntegrityContext> = {},
): GoalProgressIntegrityContext {
  return {
    userId: USER_ID,

    goalId: GOAL_ID,

    recordId: RECORD_ID,

    ...overrides,
  };
}

/* =========================================================
   Shared progress operation
   ========================================================= */

function createOperation(
  value = 500,
): GoalProgressOperation {
  return {
    type: "set_value",

    value,
  };
}

/* =========================================================
   Historical timestamp generation
   ========================================================= */

function createRevisionTimestamp(
  revision: number,
): string {
  return new Date(
    Date.parse(CREATED_AT) +
      (revision - 1) * 1000,
  ).toISOString();
}

/* =========================================================
   Original revision fixture
   ========================================================= */

function createOriginalRevision(
  overrides: Partial<GoalProgressRecordRevision> = {},
): GoalProgressRecordRevision {
  return {
    id: "revision-1",

    userId: USER_ID,

    goalId: GOAL_ID,

    recordId: RECORD_ID,

    operationId: "operation-1",

    revision: 1,

    revisionType: "original",

    measurementRevision: 1,

    effectiveDateKey: EFFECTIVE_DATE,

    operation: createOperation(),

    status: "effective",

    createdAt: CREATED_AT,

    ...overrides,
  };
}

/* =========================================================
   Subsequent historical revision fixture
   ========================================================= */

function createSubsequentRevision(
  previous: Readonly<GoalProgressRecordRevision>,
  revisionType: SubsequentRevisionType,
  overrides: Partial<GoalProgressRecordRevision> = {},
): GoalProgressRecordRevision {
  const revision = previous.revision + 1;

  const {
    reasonId: previousReasonId,
    ...previousFields
  } = previous;

  void previousReasonId;

  return {
    ...previousFields,

    id: `revision-${revision}`,

    operationId: `operation-${revision}`,

    revision,

    revisionType,

    operation:
      revisionType === "correction"
        ? createOperation(500 + revision * 100)
        : { ...previous.operation },

    status:
      revisionType === "void"
        ? "voided"
        : "effective",

    createdAt: createRevisionTimestamp(revision),

    ...overrides,
  };
}

/* =========================================================
   Authoritative record fixture
   ========================================================= */

function createAuthoritativeRecord(
  original: Readonly<GoalProgressRecordRevision>,
  current: Readonly<GoalProgressRecordRevision>,
  overrides: Partial<GoalProgressRecord> = {},
): GoalProgressRecord {
  return {
    id: original.recordId,

    userId: original.userId,

    goalId: original.goalId,

    operationId: original.operationId,

    sequence: 1,

    version: current.revision,

    measurementRevision:
      current.measurementRevision,

    effectiveDateKey:
      current.effectiveDateKey,

    recordedAt: original.createdAt,

    createdAt: original.createdAt,

    updatedAt: current.createdAt,

    operation: {
      ...current.operation,
    },

    status: current.status,

    currentRevision: current.revision,

    ...(current.notesId !== undefined
      ? {
          notesId: current.notesId,
        }
      : {}),

    ...(current.status === "voided"
      ? {
          voidedAt: current.createdAt,
        }
      : {}),

    ...overrides,
  };
}

/* =========================================================
   Complete historical chain fixture
   ========================================================= */

function createHistoryFixture(
  revisionTypes: readonly SubsequentRevisionType[] = [],
): HistoricalProgressFixture {
  const original = createOriginalRevision();

  const revisions: GoalProgressRecordRevision[] = [
    original,
  ];

  let current = original;

  for (const revisionType of revisionTypes) {
    current = createSubsequentRevision(
      current,
      revisionType,
    );

    revisions.push(current);
  }

  return {
    context: createContext(),

    record: createAuthoritativeRecord(
      original,
      current,
    ),

    revisions,
  };
}

/* =========================================================
   Fixture runtime validation
   ========================================================= */

function expectValidFixture(
  fixture: HistoricalProgressFixture,
): void {
  expect(
    goalProgressRecordSchema.safeParse(
      fixture.record,
    ).success,
  ).toBe(true);

  for (const revision of fixture.revisions) {
    expect(
      goalProgressRecordRevisionSchema.safeParse(
        revision,
      ).success,
    ).toBe(true);
  }
}

/* =========================================================
   Combined validation fixture helper
   ========================================================= */

function validateFixture(
  fixture: HistoricalProgressFixture,
) {
  return validateGoalProgressHistoryIntegrity(
    fixture.record,
    fixture.revisions,
    fixture.context,
  );
}

/* =========================================================
   Valid historical lifecycle scenarios
   ========================================================= */

const validHistoricalChains: {
  name: string;

  revisionTypes: SubsequentRevisionType[];
}[] = [
  {
    name: "original revision only",

    revisionTypes: [],
  },
  {
    name: "single correction",

    revisionTypes: ["correction"],
  },
  {
    name: "multiple corrections",

    revisionTypes: [
      "correction",
      "correction",
      "correction",
    ],
  },
  {
    name: "single void",

    revisionTypes: ["void"],
  },
  {
    name: "void followed by restoration",

    revisionTypes: [
      "void",
      "restore",
    ],
  },
  {
    name: "correction followed by void",

    revisionTypes: [
      "correction",
      "void",
    ],
  },
  {
    name: "correction followed by void and restoration",

    revisionTypes: [
      "correction",
      "void",
      "restore",
    ],
  },
  {
    name: "correction after restoration",

    revisionTypes: [
      "void",
      "restore",
      "correction",
    ],
  },
  {
    name: "repeated void and restoration",

    revisionTypes: [
      "void",
      "restore",
      "void",
      "restore",
    ],
  },
  {
    name: "repeated void ending in voided status",

    revisionTypes: [
      "void",
      "restore",
      "void",
    ],
  },
  {
    name: "multiple mixed historical mutations",

    revisionTypes: [
      "correction",
      "correction",
      "void",
      "restore",
      "correction",
      "void",
      "restore",
      "correction",
    ],
  },
];

/* =========================================================
   Shared fixture correctness
   ========================================================= */

describe("historical progress fixture infrastructure", () => {
  it.each(validHistoricalChains)(
    "constructs individually valid documents: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      expectValidFixture(fixture);

      expect(
        fixture.revisions,
      ).toHaveLength(
        revisionTypes.length + 1,
      );

      expect(
        fixture.record.currentRevision,
      ).toBe(
        revisionTypes.length + 1,
      );
    },
  );

  it("creates independent fixture instances", () => {
    const first = createHistoryFixture([
      "correction",
      "void",
      "restore",
    ]);

    const second = createHistoryFixture([
      "correction",
      "void",
      "restore",
    ]);

    expect(first).toEqual(second);

    expect(first).not.toBe(second);

    expect(first.record).not.toBe(
      second.record,
    );

    expect(first.revisions).not.toBe(
      second.revisions,
    );

    first.revisions.forEach(
      (revision, index) => {
        expect(revision).not.toBe(
          second.revisions[index],
        );

        expect(revision.operation).not.toBe(
          second.revisions[index].operation,
        );
      },
    );
  });

  it("does not share the authoritative operation object with its revision", () => {
    const fixture = createHistoryFixture([
      "correction",
    ]);

    const current =
      fixture.revisions[
        fixture.revisions.length - 1
      ];

    expect(
      fixture.record.operation,
    ).toEqual(
      current.operation,
    );

    expect(
      fixture.record.operation,
    ).not.toBe(
      current.operation,
    );
  });

  it("does not inherit a previous mutation reason", () => {
    const original =
      createOriginalRevision();

    const corrected =
      createSubsequentRevision(
        original,
        "correction",
        {
          reasonId: "reason-2",
        },
      );

    const voided =
      createSubsequentRevision(
        corrected,
        "void",
      );

    expect(
      corrected.reasonId,
    ).toBe("reason-2");

    expect(
      voided.reasonId,
    ).toBeUndefined();
  });
});

/* =========================================================
   Valid complete historical chains
   ========================================================= */

describe("valid complete historical progress chains", () => {
  it.each(validHistoricalChains)(
    "accepts $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      expectValidFixture(fixture);

      expect(
        validateFixture(fixture),
      ).toEqual({
        valid: true,

        issues: [],
      });
    },
  );

  it.each(validHistoricalChains)(
    "accepts reversed input ordering: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      const reversedFixture = {
        ...fixture,

        revisions: [
          ...fixture.revisions,
        ].reverse(),
      };

      expect(
        validateFixture(reversedFixture),
      ).toEqual({
        valid: true,

        issues: [],
      });
    },
  );

  it("accepts a record version greater than its current revision", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.version = 10;

    expectValidFixture(fixture);

    expect(
      validateFixture(fixture),
    ).toEqual({
      valid: true,

      issues: [],
    });
  });

  it("accepts identical historical creation timestamps", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    for (const revision of fixture.revisions) {
      revision.createdAt = CREATED_AT;
    }

    fixture.record.updatedAt = CREATED_AT;

    expectValidFixture(fixture);

    expect(
      validateFixture(fixture),
    ).toEqual({
      valid: true,

      issues: [],
    });
  });

  it("accepts an authoritative update after the current revision creation", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.updatedAt =
      "2026-12-05T10:00:00.000Z";

    expectValidFixture(fixture);

    expect(
      validateFixture(fixture),
    ).toEqual({
      valid: true,

      issues: [],
    });
  });

  it("preserves historical values after subsequent corrections", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    expect(
      fixture.revisions.map(
        (revision) => revision.operation,
      ),
    ).toEqual([
      createOperation(500),
      createOperation(700),
      createOperation(800),
    ]);

    expect(
      fixture.record.operation,
    ).toEqual(
      createOperation(800),
    );

    expect(
      validateFixture(fixture),
    ).toEqual({
      valid: true,

      issues: [],
    });
  });

  it("accepts an independent authoritative operation identifier", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.operationId =
      "independent-record-operation";

    expectValidFixture(fixture);

    expect(
      validateFixture(fixture),
    ).toEqual({
      valid: true,

      issues: [],
    });
  });
});

/* =========================================================
   Shared historical diagnostic assertions
   ========================================================= */

function expectIssueCodes(
  result: ReturnType<
    typeof validateGoalProgressHistoryIntegrity
  >,
  expectedCodes: readonly GoalProgressHistoryIntegrityIssueCode[],
): void {
  expect(result.valid).toBe(
    expectedCodes.length === 0,
  );

  expect(
    result.issues.map(
      (issue) => issue.code,
    ).sort(),
  ).toEqual(
    [...expectedCodes].sort(),
  );
}

/* =========================================================
   Historical ownership and identity validation
   ========================================================= */

describe("historical progress ownership and identity", () => {
  const recordIdentityCases = [
    {
      field: "id",
      code: "record_identity_mismatch",
    },
    {
      field: "userId",
      code: "record_ownership_mismatch",
    },
    {
      field: "goalId",
      code: "record_goal_mismatch",
    },
  ] as const;

  const revisionIdentityCases = [
    {
      field: "recordId",
      code: "revision_record_mismatch",
    },
    {
      field: "userId",
      code: "revision_ownership_mismatch",
    },
    {
      field: "goalId",
      code: "revision_goal_mismatch",
    },
  ] as const;

  it.each(validHistoricalChains)(
    "accepts valid identity context: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      expect(
        validateGoalProgressHistoryIdentity(
          fixture.record,
          fixture.revisions,
          fixture.context,
        ),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it.each(recordIdentityCases)(
    "rejects authoritative record $field mismatch",
    ({ field, code }) => {
      const fixture =
        createHistoryFixture(["correction"]);

      fixture.record[field] = "incorrect-identity";

      expectValidFixture(fixture);

      const result =
        validateGoalProgressHistoryIdentity(
          fixture.record,
          fixture.revisions,
          fixture.context,
        );

      expect(result).toEqual({
        valid: false,

        issues: [
          {
            code,
            recordId: fixture.record.id,
          },
        ],
      });
    },
  );

  describe.each(revisionIdentityCases)(
    "historical revision $field mismatch",
    ({ field, code }) => {
      it.each([0, 1, 2, 3])(
        "rejects mismatched identity at index %i",
        (index) => {
          const fixture =
            createHistoryFixture([
              "correction",
              "void",
              "restore",
            ]);

          const revision =
            fixture.revisions[index];

          revision[field] = "incorrect-identity";

          expectValidFixture(fixture);

          const result =
            validateGoalProgressHistoryIdentity(
              fixture.record,
              fixture.revisions,
              fixture.context,
            );

          expect(result).toEqual({
            valid: false,

            issues: [
              {
                code,
                recordId: revision.recordId,
                revisionId: revision.id,
                revision: revision.revision,
              },
            ],
          });
        },
      );
    },
  );

  it("reports all authoritative identity mismatches", () => {
    const fixture = createHistoryFixture();

    fixture.record.id = "incorrect-record";

    fixture.record.userId = "incorrect-user";

    fixture.record.goalId = "incorrect-goal";

    expectValidFixture(fixture);

    expectIssueCodes(
      validateGoalProgressHistoryIdentity(
        fixture.record,
        fixture.revisions,
        fixture.context,
      ),
      [
        "record_identity_mismatch",
        "record_ownership_mismatch",
        "record_goal_mismatch",
      ],
    );
  });

  it("reports all identity mismatches within one historical revision", () => {
    const fixture =
      createHistoryFixture(["correction"]);

    const revision = fixture.revisions[0];

    revision.recordId = "incorrect-record";

    revision.userId = "incorrect-user";

    revision.goalId = "incorrect-goal";

    expectValidFixture(fixture);

    expectIssueCodes(
      validateGoalProgressHistoryIdentity(
        fixture.record,
        fixture.revisions,
        fixture.context,
      ),
      [
        "revision_record_mismatch",
        "revision_ownership_mismatch",
        "revision_goal_mismatch",
      ],
    );
  });

  it("reports ownership violations across multiple revisions", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    fixture.revisions[0].userId = "other-user";

    fixture.revisions[2].userId = "other-user";

    const result =
      validateGoalProgressHistoryIdentity(
        fixture.record,
        fixture.revisions,
        fixture.context,
      );

    expectIssueCodes(result, [
      "revision_ownership_mismatch",
      "revision_ownership_mismatch",
    ]);

    expect(
      result.issues.map(
        (issue) => issue.revision,
      ),
    ).toEqual([1, 3]);
  });

  it("does not trust matching document identities over the supplied context", () => {
    const fixture =
      createHistoryFixture(["correction"]);

    fixture.record.userId = "other-user";

    for (const revision of fixture.revisions) {
      revision.userId = "other-user";
    }

    expectValidFixture(fixture);

    expectIssueCodes(
      validateGoalProgressHistoryIdentity(
        fixture.record,
        fixture.revisions,
        fixture.context,
      ),
      [
        "record_ownership_mismatch",
        "revision_ownership_mismatch",
        "revision_ownership_mismatch",
      ],
    );
  });

  it.each([
    {
      field: "recordId",
      recordCode: "record_identity_mismatch",
      revisionCode: "revision_record_mismatch",
    },
    {
      field: "userId",
      recordCode: "record_ownership_mismatch",
      revisionCode: "revision_ownership_mismatch",
    },
    {
      field: "goalId",
      recordCode: "record_goal_mismatch",
      revisionCode: "revision_goal_mismatch",
    },
  ] as const)(
    "rejects incorrect trusted context $field",
    ({ field, recordCode, revisionCode }) => {
      const fixture =
        createHistoryFixture(["correction"]);

      fixture.context[field] = "incorrect-context";

      expectIssueCodes(
        validateGoalProgressHistoryIdentity(
          fixture.record,
          fixture.revisions,
          fixture.context,
        ),
        [
          recordCode,
          revisionCode,
          revisionCode,
        ],
      );
    },
  );

  it("does not require earlier revision numbers to match the current revision", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    expect(fixture.record.currentRevision).toBe(4);

    expect(
      validateGoalProgressHistoryIdentity(
        fixture.record,
        fixture.revisions,
        fixture.context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("accepts an empty revision array for isolated identity validation", () => {
    const fixture = createHistoryFixture();

    expect(
      validateGoalProgressHistoryIdentity(
        fixture.record,
        [],
        fixture.context,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("still validates authoritative identity when history is empty", () => {
    const fixture = createHistoryFixture();

    fixture.record.userId = "other-user";

    expectIssueCodes(
      validateGoalProgressHistoryIdentity(
        fixture.record,
        [],
        fixture.context,
      ),
      ["record_ownership_mismatch"],
    );
  });

  it.each(recordIdentityCases)(
    "deduplicates authoritative $field violations in combined validation",
    ({ field, code }) => {
      const fixture =
        createHistoryFixture(["correction"]);

      fixture.record[field] = "incorrect-identity";

      expectIssueCodes(
        validateFixture(fixture),
        [code],
      );
    },
  );

  it.each(revisionIdentityCases)(
    "deduplicates current revision $field violations in combined validation",
    ({ field, code }) => {
      const fixture =
        createHistoryFixture(["correction"]);

      fixture.revisions[1][field] =
        "incorrect-identity";

      expectIssueCodes(
        validateFixture(fixture),
        [code],
      );
    },
  );

  it("preserves separate ownership violations in combined validation", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    for (const revision of fixture.revisions) {
      revision.userId = "other-user";
    }

    const result = validateFixture(fixture);

    expectIssueCodes(result, [
      "revision_ownership_mismatch",
      "revision_ownership_mismatch",
      "revision_ownership_mismatch",
      "revision_ownership_mismatch",
    ]);

    expect(
      result.issues.map(
        (issue) => issue.revision,
      ),
    ).toEqual([1, 2, 3, 4]);
  });
});

/* =========================================================
   Duplicate historical revision detection
   ========================================================= */

describe("duplicate historical progress revisions", () => {
  it.each(validHistoricalChains)(
    "accepts unique revisions: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      expect(
        validateGoalProgressHistoryDuplicates(
          fixture.revisions,
        ),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it("accepts an empty history for isolated duplicate detection", () => {
    expect(
      validateGoalProgressHistoryDuplicates([]),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("accepts unique revisions in reversed order", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    expect(
      validateGoalProgressHistoryDuplicates(
        [...fixture.revisions].reverse(),
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("rejects duplicate document identifiers with distinct revision numbers", () => {
    const fixture =
      createHistoryFixture(["correction"]);

    const first = fixture.revisions[0];

    const second = fixture.revisions[1];

    second.id = first.id;

    expectValidFixture(fixture);

    expect(
      validateGoalProgressHistoryDuplicates(
        fixture.revisions,
      ),
    ).toEqual({
      valid: false,

      issues: [
        {
          code: "duplicate_revision_id",
          recordId: RECORD_ID,
          revisionId: first.id,
          revision: 2,
          previousRevisionId: first.id,
          previousRevision: 1,
        },
      ],
    });
  });

  it("rejects duplicate revision numbers with distinct document identifiers", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    const first = fixture.revisions[1];

    const second = fixture.revisions[2];

    second.revision = first.revision;

    expectValidFixture(fixture);

    expect(
      validateGoalProgressHistoryDuplicates(
        fixture.revisions,
      ),
    ).toEqual({
      valid: false,

      issues: [
        {
          code: "duplicate_revision_number",
          recordId: RECORD_ID,
          revisionId: second.id,
          revision: 2,
          previousRevisionId: first.id,
          previousRevision: 2,
        },
      ],
    });
  });

  it("reports duplicate identifiers and revision numbers independently", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    const first = fixture.revisions[1];

    const second = fixture.revisions[2];

    second.id = first.id;

    second.revision = first.revision;

    expectValidFixture(fixture);

    expectIssueCodes(
      validateGoalProgressHistoryDuplicates(
        fixture.revisions,
      ),
      [
        "duplicate_revision_id",
        "duplicate_revision_number",
      ],
    );
  });

  it("rejects repeated references to the same revision object", () => {
    const revision = createOriginalRevision();

    expectIssueCodes(
      validateGoalProgressHistoryDuplicates([
        revision,
        revision,
      ]),
      [
        "duplicate_revision_id",
        "duplicate_revision_number",
      ],
    );
  });

  it("rejects structurally identical revision copies", () => {
    const revision = createOriginalRevision();

    const duplicate = {
      ...revision,

      operation: {
        ...revision.operation,
      },
    };

    expect(duplicate).not.toBe(revision);

    expectIssueCodes(
      validateGoalProgressHistoryDuplicates([
        revision,
        duplicate,
      ]),
      [
        "duplicate_revision_id",
        "duplicate_revision_number",
      ],
    );
  });

  it.each([2, 3, 5, 10])(
    "reports every subsequent occurrence across %i identical revisions",
    (count) => {
      const revision = createOriginalRevision();

      const revisions = Array.from(
        { length: count },
        () => ({
          ...revision,

          operation: {
            ...revision.operation,
          },
        }),
      );

      const result =
        validateGoalProgressHistoryDuplicates(
          revisions,
        );

      expect(result.valid).toBe(false);

      expect(result.issues).toHaveLength(
        (count - 1) * 2,
      );

      expect(
        result.issues.filter(
          (issue) =>
            issue.code === "duplicate_revision_id",
        ),
      ).toHaveLength(count - 1);

      expect(
        result.issues.filter(
          (issue) =>
            issue.code === "duplicate_revision_number",
        ),
      ).toHaveLength(count - 1);
    },
  );

  it("retains the first identifier occurrence as the diagnostic reference", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
        "correction",
      ]);

    for (const revision of fixture.revisions) {
      revision.id = "shared-revision-id";
    }

    const result =
      validateGoalProgressHistoryDuplicates(
        fixture.revisions,
      );

    expectIssueCodes(result, [
      "duplicate_revision_id",
      "duplicate_revision_id",
      "duplicate_revision_id",
    ]);

    expect(
      result.issues.map(
        (issue) => issue.previousRevision,
      ),
    ).toEqual([1, 1, 1]);

    expect(
      result.issues.map(
        (issue) => issue.revision,
      ),
    ).toEqual([2, 3, 4]);
  });

  it("retains the first revision number occurrence as the diagnostic reference", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
        "correction",
      ]);

    for (const revision of fixture.revisions.slice(1)) {
      revision.revision = 2;
    }

    const result =
      validateGoalProgressHistoryDuplicates(
        fixture.revisions,
      );

    expectIssueCodes(result, [
      "duplicate_revision_number",
      "duplicate_revision_number",
    ]);

    expect(
      result.issues.map(
        (issue) => issue.previousRevisionId,
      ),
    ).toEqual([
      "revision-2",
      "revision-2",
    ]);
  });

  it("detects nonadjacent duplicate identifiers", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
        "correction",
      ]);

    fixture.revisions[3].id =
      fixture.revisions[0].id;

    expectIssueCodes(
      validateGoalProgressHistoryDuplicates(
        fixture.revisions,
      ),
      ["duplicate_revision_id"],
    );
  });

  it("detects nonadjacent duplicate revision numbers", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
        "correction",
      ]);

    fixture.revisions[3].revision = 2;

    expectIssueCodes(
      validateGoalProgressHistoryDuplicates(
        fixture.revisions,
      ),
      ["duplicate_revision_number"],
    );
  });

  it("reports independent duplicate identifier groups", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
        "correction",
      ]);

    fixture.revisions[2].id =
      fixture.revisions[0].id;

    fixture.revisions[3].id =
      fixture.revisions[1].id;

    const result =
      validateGoalProgressHistoryDuplicates(
        fixture.revisions,
      );

    expectIssueCodes(result, [
      "duplicate_revision_id",
      "duplicate_revision_id",
    ]);

    expect(
      result.issues.map(
        (issue) => issue.previousRevision,
      ),
    ).toEqual([1, 2]);
  });

  it("uses supplied input order for isolated duplicate diagnostics", () => {
    const fixture =
      createHistoryFixture(["correction"]);

    fixture.revisions[1].id =
      fixture.revisions[0].id;

    const result =
      validateGoalProgressHistoryDuplicates(
        [...fixture.revisions].reverse(),
      );

    expect(result).toEqual({
      valid: false,

      issues: [
        {
          code: "duplicate_revision_id",
          recordId: RECORD_ID,
          revisionId: "revision-1",
          revision: 1,
          previousRevisionId: "revision-1",
          previousRevision: 2,
        },
      ],
    });
  });

  it("does not treat duplicate mutation identifiers as duplicate revision identifiers", () => {
    const fixture =
      createHistoryFixture(["correction"]);

    fixture.revisions[1].operationId =
      fixture.revisions[0].operationId;

    expect(
      validateGoalProgressHistoryDuplicates(
        fixture.revisions,
      ),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not mutate the supplied historical array or documents", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[2].id =
      fixture.revisions[0].id;

    const before = structuredClone(
      fixture.revisions,
    );

    validateGoalProgressHistoryDuplicates(
      fixture.revisions,
    );

    expect(fixture.revisions).toEqual(before);
  });

  it("accepts frozen historical documents and arrays", () => {
    const fixture =
      createHistoryFixture(["correction"]);

    fixture.revisions[1].id =
      fixture.revisions[0].id;

    for (const revision of fixture.revisions) {
      Object.freeze(revision.operation);

      Object.freeze(revision);
    }

    Object.freeze(fixture.revisions);

    expectIssueCodes(
      validateGoalProgressHistoryDuplicates(
        fixture.revisions,
      ),
      ["duplicate_revision_id"],
    );
  });

  it("rejects duplicate revision identifiers through combined validation", () => {
    const fixture =
      createHistoryFixture(["correction"]);

    fixture.revisions[1].id =
      fixture.revisions[0].id;

    expectIssueCodes(
      validateFixture(fixture),
      ["duplicate_revision_id"],
    );
  });

  it("rejects duplicate historical numbers through combined validation", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions.push({
      ...fixture.revisions[1],

      id: "duplicate-historical-revision",

      operationId: "duplicate-historical-operation",

      operation: {
        ...fixture.revisions[1].operation,
      },
    });

    expectValidFixture(fixture);

    expectIssueCodes(
      validateFixture(fixture),
      ["duplicate_revision_number"],
    );
  });

  it("produces canonical duplicate diagnostics in combined validation", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[2].id =
      fixture.revisions[0].id;

    const forward = validateFixture(fixture);

    const reversed = validateFixture({
      ...fixture,

      revisions: [
        ...fixture.revisions,
      ].reverse(),
    });

    expectIssueCodes(forward, [
      "duplicate_revision_id",
    ]);

    expect(reversed).toEqual(forward);
  });
});

/* =========================================================
   Historical revision sequence continuity
   ========================================================= */

describe("historical progress sequence continuity", () => {
  function createSequenceFixture(
    revisionNumbers: readonly number[],
    currentRevision: number,
  ): HistoricalProgressFixture {
    const fixture = createHistoryFixture();

    fixture.record.currentRevision =
      currentRevision;

    fixture.record.version =
      currentRevision;

    fixture.revisions = revisionNumbers.map(
      (revision) =>
        createOriginalRevision({
          id: `revision-${revision}`,

          operationId: `operation-${revision}`,

          revision,

          revisionType:
            revision === 1
              ? "original"
              : "correction",
        }),
    );

    return fixture;
  }

  function validateSequence(
    fixture: HistoricalProgressFixture,
  ) {
    return validateGoalProgressHistorySequence(
      fixture.record,
      fixture.revisions,
    );
  }

  /* -------------------------------------------------------
     Complete historical sequences
     ------------------------------------------------------- */

  it.each(validHistoricalChains)(
    "accepts complete historical sequence: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      expect(
        validateSequence(fixture),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it.each([
    [1],
    [1, 2],
    [2, 1],
    [3, 1, 2],
    [5, 3, 1, 4, 2],
    [6, 2, 5, 1, 4, 3],
  ].map((revisionNumbers) => ({
    revisionNumbers,
  })))(
    "accepts complete sequence $revisionNumbers",
    ({ revisionNumbers }) => {
      const fixture = createSequenceFixture(
        revisionNumbers,
        revisionNumbers.length,
      );

      expectValidFixture(fixture);

      expect(
        validateSequence(fixture),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  /* -------------------------------------------------------
     Empty historical sequences
     ------------------------------------------------------- */

  it.each([1, 2, 10, 100])(
    "rejects empty history with current revision %i",
    (currentRevision) => {
      const fixture = createSequenceFixture(
        [],
        currentRevision,
      );

      expect(
        validateSequence(fixture),
      ).toEqual({
        valid: false,

        issues: [
          {
            code: "empty_revision_history",
            recordId: RECORD_ID,
          },
        ],
      });
    },
  );

  /* -------------------------------------------------------
     Missing historical revision ranges
     ------------------------------------------------------- */

  const missingRangeCases = [
    {
      name: "missing original revision",
      revisions: [2, 3],
      currentRevision: 3,
      ranges: [[1, 1]],
    },
    {
      name: "missing initial range",
      revisions: [4, 5],
      currentRevision: 5,
      ranges: [[1, 3]],
    },
    {
      name: "missing intermediate revision",
      revisions: [1, 3],
      currentRevision: 3,
      ranges: [[2, 2]],
    },
    {
      name: "missing intermediate range",
      revisions: [1, 5],
      currentRevision: 5,
      ranges: [[2, 4]],
    },
    {
      name: "missing final revision",
      revisions: [1, 2],
      currentRevision: 3,
      ranges: [[3, 3]],
    },
    {
      name: "missing trailing range",
      revisions: [1, 2],
      currentRevision: 6,
      ranges: [[3, 6]],
    },
    {
      name: "multiple independent gaps",
      revisions: [1, 3, 6, 9],
      currentRevision: 10,
      ranges: [
        [2, 2],
        [4, 5],
        [7, 8],
        [10, 10],
      ],
    },
    {
      name: "initial and trailing gaps",
      revisions: [3, 4],
      currentRevision: 6,
      ranges: [
        [1, 2],
        [5, 6],
      ],
    },
    {
      name: "unordered incomplete history",
      revisions: [7, 1, 4],
      currentRevision: 8,
      ranges: [
        [2, 3],
        [5, 6],
        [8, 8],
      ],
    },
  ];

  it.each(missingRangeCases)(
    "detects $name",
    ({
      revisions,
      currentRevision,
      ranges,
    }) => {
      const fixture = createSequenceFixture(
        revisions,
        currentRevision,
      );

      expectValidFixture(fixture);

      expect(
        validateSequence(fixture),
      ).toEqual({
        valid: false,

        issues: ranges.map(
          ([from, through]) => ({
            code: "missing_revision_range",

            recordId: RECORD_ID,

            expectedRevision: from,

            missingFromRevision: from,

            missingThroughRevision: through,
          }),
        ),
      });
    },
  );

  /* -------------------------------------------------------
     Revisions beyond the authoritative boundary
     ------------------------------------------------------- */

  it("rejects a revision beyond the current revision", () => {
    const fixture = createSequenceFixture(
      [1, 2, 3],
      2,
    );

    expectValidFixture(fixture);

    expect(
      validateSequence(fixture),
    ).toEqual({
      valid: false,

      issues: [
        {
          code: "revision_exceeds_current_revision",

          recordId: RECORD_ID,

          revisionId: "revision-3",

          revision: 3,

          expectedRevision: 2,
        },
      ],
    });
  });

  it("reports every revision beyond the current revision", () => {
    const fixture = createSequenceFixture(
      [1, 2, 5, 4, 3],
      2,
    );

    const result =
      validateSequence(fixture);

    expectIssueCodes(result, [
      "revision_exceeds_current_revision",
      "revision_exceeds_current_revision",
      "revision_exceeds_current_revision",
    ]);

    expect(
      result.issues.map(
        (issue) => issue.revision,
      ),
    ).toEqual([3, 4, 5]);
  });

  it("reports missing ranges and excessive revisions independently", () => {
    const fixture = createSequenceFixture(
      [1, 3, 5],
      4,
    );

    expectIssueCodes(
      validateSequence(fixture),
      [
        "missing_revision_range",
        "missing_revision_range",
        "revision_exceeds_current_revision",
      ],
    );
  });

  it("reports the complete missing range when every revision exceeds the boundary", () => {
    const fixture = createSequenceFixture(
      [4, 5, 6],
      3,
    );

    const result =
      validateSequence(fixture);

    expectIssueCodes(result, [
      "revision_exceeds_current_revision",
      "revision_exceeds_current_revision",
      "revision_exceeds_current_revision",
      "missing_revision_range",
    ]);

    expect(result.issues).toContainEqual({
      code: "missing_revision_range",

      recordId: RECORD_ID,

      expectedRevision: 1,

      missingFromRevision: 1,

      missingThroughRevision: 3,
    });
  });

  /* -------------------------------------------------------
     Duplicate revision independence
     ------------------------------------------------------- */

  it.each([
    [1, 1],
    [1, 2, 2],
    [1, 1, 2, 2, 3],
    [3, 2, 1, 2, 3],
  ].map((revisionNumbers) => ({
    revisionNumbers,
  })))(
    "evaluates sequence coverage independently of duplicates: $revisionNumbers",
    ({ revisionNumbers }) => {
      const fixture = createSequenceFixture(
        revisionNumbers,
        Math.max(...revisionNumbers),
      );

      expect(
        validateSequence(fixture),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it("does not allow duplicate revisions to conceal missing ranges", () => {
    const fixture = createSequenceFixture(
      [1, 1, 4, 4],
      4,
    );

    expect(
      validateSequence(fixture),
    ).toEqual({
      valid: false,

      issues: [
        {
          code: "missing_revision_range",

          recordId: RECORD_ID,

          expectedRevision: 2,

          missingFromRevision: 2,

          missingThroughRevision: 3,
        },
      ],
    });
  });

  /* -------------------------------------------------------
     Authoritative version independence
     ------------------------------------------------------- */

  it("uses current revision rather than record version as its boundary", () => {
    const fixture = createSequenceFixture(
      [1, 2, 3],
      3,
    );

    fixture.record.version = 100;

    expectValidFixture(fixture);

    expect(
      validateSequence(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("rejects revisions beyond current revision even when within record version", () => {
    const fixture = createSequenceFixture(
      [1, 2, 3],
      2,
    );

    fixture.record.version = 100;

    expectIssueCodes(
      validateSequence(fixture),
      ["revision_exceeds_current_revision"],
    );
  });

  /* -------------------------------------------------------
     Maximum safe integer boundaries
     ------------------------------------------------------- */

  it("represents an enormous missing range using a single diagnostic", () => {
    const maximum =
      Number.MAX_SAFE_INTEGER;

    const fixture = createSequenceFixture(
      [1, maximum],
      maximum,
    );

    expectValidFixture(fixture);

    expect(
      validateSequence(fixture),
    ).toEqual({
      valid: false,

      issues: [
        {
          code: "missing_revision_range",

          recordId: RECORD_ID,

          expectedRevision: 2,

          missingFromRevision: 2,

          missingThroughRevision:
            maximum - 1,
        },
      ],
    });
  });

  it("handles a missing trailing range ending at the maximum safe integer", () => {
    const maximum =
      Number.MAX_SAFE_INTEGER;

    const fixture = createSequenceFixture(
      [1],
      maximum,
    );

    expect(
      validateSequence(fixture),
    ).toEqual({
      valid: false,

      issues: [
        {
          code: "missing_revision_range",

          recordId: RECORD_ID,

          expectedRevision: 2,

          missingFromRevision: 2,

          missingThroughRevision:
            maximum,
        },
      ],
    });
  });

  it("handles consecutive revisions at the maximum safe integer boundary", () => {
    const maximum =
      Number.MAX_SAFE_INTEGER;

    const fixture = createSequenceFixture(
      [
        maximum,
        maximum - 1,
      ],
      maximum,
    );

    expect(
      validateSequence(fixture),
    ).toEqual({
      valid: false,

      issues: [
        {
          code: "missing_revision_range",

          recordId: RECORD_ID,

          expectedRevision: 1,

          missingFromRevision: 1,

          missingThroughRevision:
            maximum - 2,
        },
      ],
    });
  });

  it("handles duplicate maximum safe integer revisions without overflow", () => {
    const maximum =
      Number.MAX_SAFE_INTEGER;

    const fixture = createSequenceFixture(
      [1, maximum, maximum],
      maximum,
    );

    expect(
      validateSequence(fixture),
    ).toEqual({
      valid: false,

      issues: [
        {
          code: "missing_revision_range",

          recordId: RECORD_ID,

          expectedRevision: 2,

          missingFromRevision: 2,

          missingThroughRevision:
            maximum - 1,
        },
      ],
    });
  });

  it("detects an excessive revision at the maximum safe integer boundary", () => {
    const maximum =
      Number.MAX_SAFE_INTEGER;

    const fixture = createSequenceFixture(
      [1, maximum],
      maximum - 1,
    );

    const result =
      validateSequence(fixture);

    expectIssueCodes(result, [
      "missing_revision_range",
      "revision_exceeds_current_revision",
    ]);

    expect(result.issues).toContainEqual({
      code: "revision_exceeds_current_revision",

      recordId: RECORD_ID,

      revisionId: `revision-${maximum}`,

      revision: maximum,

      expectedRevision: maximum - 1,
    });
  });

  /* -------------------------------------------------------
     Input immutability
     ------------------------------------------------------- */

  it("does not mutate unordered historical revisions", () => {
    const fixture = createSequenceFixture(
      [4, 1, 3, 2],
      4,
    );

    const before =
      structuredClone(fixture);

    validateSequence(fixture);

    expect(fixture).toEqual(before);
  });

  it("accepts frozen sequence inputs", () => {
    const fixture = createSequenceFixture(
      [3, 1, 2],
      3,
    );

    Object.freeze(fixture.record);

    for (const revision of fixture.revisions) {
      Object.freeze(revision.operation);

      Object.freeze(revision);
    }

    Object.freeze(fixture.revisions);

    expect(
      validateSequence(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });
});

/* =========================================================
   Original historical revision requirements
   ========================================================= */

describe("original historical progress revision", () => {
  function validateOriginal(
    fixture: HistoricalProgressFixture,
  ) {
    return validateGoalProgressHistoryOriginal(
      fixture.record,
      fixture.revisions,
    );
  }

  /* -------------------------------------------------------
     Valid original historical revisions
     ------------------------------------------------------- */

  it.each(validHistoricalChains)(
    "accepts original revision in $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      expect(
        validateOriginal(fixture),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it("locates the original revision in unordered history", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    fixture.revisions.reverse();

    expect(
      validateOriginal(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Missing original revision
     ------------------------------------------------------- */

  it("rejects empty historical revision arrays", () => {
    const fixture =
      createHistoryFixture();

    fixture.revisions = [];

    expect(
      validateOriginal(fixture),
    ).toEqual({
      valid: false,

      issues: [
        {
          code: "missing_original_revision",

          recordId: RECORD_ID,

          expectedRevision: 1,
        },
      ],
    });
  });

  it.each([
    ["correction"],
    ["void"],
    ["void", "restore"],
    ["correction", "void", "restore"],
  ].map((revisionTypes) => ({
    revisionTypes:
      revisionTypes as SubsequentRevisionType[],
  })))(
    "rejects missing original revision in $revisionTypes",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      fixture.revisions =
        fixture.revisions.slice(1);

      expectValidFixture(fixture);

      expect(
        validateOriginal(fixture),
      ).toEqual({
        valid: false,

        issues: [
          {
            code: "missing_original_revision",

            recordId: RECORD_ID,

            expectedRevision: 1,
          },
        ],
      });
    },
  );

  /* -------------------------------------------------------
     Original revision timestamp equality
     ------------------------------------------------------- */

  it.each([
    "2026-12-01T09:59:59.999Z",
    "2026-12-01T10:00:00.001Z",
    "2026-11-30T10:00:00.000Z",
    "2026-12-02T10:00:00.000Z",
  ])(
    "rejects original creation timestamp %s",
    (createdAt) => {
      const fixture =
        createHistoryFixture([
          "correction",
        ]);

      fixture.revisions[0].createdAt =
        createdAt;

      expectValidFixture(fixture);

      expect(
        validateOriginal(fixture),
      ).toEqual({
        valid: false,

        issues: [
          {
            code: "original_revision_timestamp_mismatch",

            recordId: RECORD_ID,

            revisionId: "revision-1",

            revision: 1,
          },
        ],
      });
    },
  );

  it.each([
    "2026-12-01T10:00:00Z",
    "2026-12-01T11:00:00.000+01:00",
    "2026-12-01T05:00:00.000-05:00",
    "2026-12-01T15:30:00.000+05:30",
  ])(
    "accepts equivalent absolute creation timestamp %s",
    (createdAt) => {
      const fixture =
        createHistoryFixture();

      fixture.revisions[0].createdAt =
        createdAt;

      expectValidFixture(fixture);

      expect(
        validateOriginal(fixture),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  /* -------------------------------------------------------
     Historical payload independence
     ------------------------------------------------------- */

  it("does not require the original operation to match the current operation", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    expect(
      fixture.revisions[0].operation,
    ).not.toEqual(
      fixture.record.operation,
    );

    expect(
      validateOriginal(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not require the original effective date to match the current effective date", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].effectiveDateKey =
      "2026-11-20";

    fixture.record.effectiveDateKey =
      "2026-11-20";

    expectValidFixture(fixture);

    expect(
      validateOriginal(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not require original notes to match current notes", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[0].notesId =
      "original-notes";

    fixture.revisions[1].notesId =
      "corrected-notes";

    fixture.record.notesId =
      "corrected-notes";

    expectValidFixture(fixture);

    expect(
      validateOriginal(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not require the original status to match the current voided status", () => {
    const fixture =
      createHistoryFixture(["void"]);

    expect(
      fixture.revisions[0].status,
    ).toBe("effective");

    expect(
      fixture.record.status,
    ).toBe("voided");

    expect(
      validateOriginal(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Duplicate original revision independence
     ------------------------------------------------------- */

  it("leaves duplicate original revision detection to the duplicate validator", () => {
    const fixture =
      createHistoryFixture();

    fixture.revisions.push({
      ...fixture.revisions[0],

      id: "duplicate-original",

      operationId: "duplicate-operation",
    });

    expectValidFixture(fixture);

    expect(
      validateOriginal(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });

    expectIssueCodes(
      validateGoalProgressHistoryDuplicates(
        fixture.revisions,
      ),
      ["duplicate_revision_number"],
    );
  });

  it("evaluates timestamps of every duplicate original revision", () => {
    const fixture =
      createHistoryFixture();

    fixture.revisions.push({
      ...fixture.revisions[0],

      id: "duplicate-original",

      operationId: "duplicate-operation",

      createdAt:
        "2026-12-01T09:00:00.000Z",
    });

    expect(
      validateOriginal(fixture),
    ).toEqual({
      valid: false,

      issues: [
        {
          code: "original_revision_timestamp_mismatch",

          recordId: RECORD_ID,

          revisionId: "duplicate-original",

          revision: 1,
        },
      ],
    });
  });

  /* -------------------------------------------------------
     Combined validator integration
     ------------------------------------------------------- */

  it("reports missing original revision and missing sequence range independently", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions =
      fixture.revisions.slice(1);

    expectIssueCodes(
      validateFixture(fixture),
      [
        "missing_original_revision",
        "missing_revision_range",
      ],
    );
  });

  it("deduplicates original timestamp mismatch during current revision reconciliation", () => {
    const fixture =
      createHistoryFixture();

    fixture.revisions[0].createdAt =
      "2026-12-01T09:00:00.000Z";

    expectIssueCodes(
      validateFixture(fixture),
      [
        "original_revision_timestamp_mismatch",
        "revision_before_record_creation",
      ],
    );
  });

  it("reports an original timestamp mismatch even when the current revision is consistent", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[0].createdAt =
      "2026-12-01T10:00:00.001Z";

    expectIssueCodes(
      validateFixture(fixture),
      [
        "original_revision_timestamp_mismatch",
      ],
    );
  });

  /* -------------------------------------------------------
     Input immutability
     ------------------------------------------------------- */

  it("does not modify original historical documents", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    const before =
      structuredClone(fixture);

    validateOriginal(fixture);

    expect(fixture).toEqual(before);
  });

  it("accepts frozen original historical documents", () => {
    const fixture =
      createHistoryFixture();

    Object.freeze(fixture.record);

    Object.freeze(
      fixture.revisions[0].operation,
    );

    Object.freeze(
      fixture.revisions[0],
    );

    Object.freeze(fixture.revisions);

    expect(
      validateOriginal(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });
});

/* =========================================================
   Historical timestamp chronology
   ========================================================= */

describe("historical progress timestamp chronology", () => {
  function validateTimestamps(
    fixture: HistoricalProgressFixture,
  ) {
    return validateGoalProgressHistoryTimestamps(
      fixture.record,
      fixture.revisions,
    );
  }

  /* -------------------------------------------------------
     Valid historical chronology
     ------------------------------------------------------- */

  it.each(validHistoricalChains)(
    "accepts chronological timestamps: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      expect(
        validateTimestamps(fixture),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it.each(validHistoricalChains)(
    "accepts reversed chronological input: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      fixture.revisions.reverse();

      expect(
        validateTimestamps(fixture),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it("accepts an empty history for isolated timestamp validation", () => {
    const fixture = createHistoryFixture();

    fixture.revisions = [];

    expect(
      validateTimestamps(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("accepts identical timestamps throughout a historical chain", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    for (const revision of fixture.revisions) {
      revision.createdAt = CREATED_AT;
    }

    fixture.record.updatedAt = CREATED_AT;

    expectValidFixture(fixture);

    expect(
      validateTimestamps(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("accepts equivalent timestamps expressed using different timezone offsets", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[0].createdAt =
      "2026-12-01T10:00:00.000Z";

    fixture.revisions[1].createdAt =
      "2026-12-01T11:00:00.000+01:00";

    fixture.revisions[2].createdAt =
      "2026-12-01T05:00:00.000-05:00";

    fixture.record.updatedAt = CREATED_AT;

    expectValidFixture(fixture);

    expect(
      validateTimestamps(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("accepts a one-millisecond increase between revisions", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].createdAt =
      "2026-12-01T10:00:00.001Z";

    expectValidFixture(fixture);

    expect(
      validateTimestamps(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Authoritative record lifetime
     ------------------------------------------------------- */

  it.each([0, 1, 2, 3])(
    "rejects a revision before record creation at index %i",
    (index) => {
      const fixture =
        createHistoryFixture([
          "correction",
          "void",
          "restore",
        ]);

      const revision =
        fixture.revisions[index];

      revision.createdAt =
        "2026-12-01T09:59:59.999Z";

      expectValidFixture(fixture);

      const result =
        validateTimestamps(fixture);

      expect(result.valid).toBe(false);

      expect(result.issues).toContainEqual({
        code: "revision_before_record_creation",

        recordId: RECORD_ID,

        revisionId: revision.id,

        revision: revision.revision,
      });
    },
  );

  it.each([0, 1, 2, 3])(
    "rejects a revision after record update at index %i",
    (index) => {
      const fixture =
        createHistoryFixture([
          "correction",
          "void",
          "restore",
        ]);

      const revision =
        fixture.revisions[index];

      revision.createdAt =
        "2026-12-05T10:00:00.000Z";

      expectValidFixture(fixture);

      const result =
        validateTimestamps(fixture);

      expect(result.valid).toBe(false);

      expect(result.issues).toContainEqual({
        code: "revision_after_record_update",

        recordId: RECORD_ID,

        revisionId: revision.id,

        revision: revision.revision,
      });
    },
  );

  it("accepts timestamps exactly at both record lifetime boundaries", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    expect(
      fixture.revisions[0].createdAt,
    ).toBe(
      fixture.record.createdAt,
    );

    expect(
      fixture.revisions[1].createdAt,
    ).toBe(
      fixture.record.updatedAt,
    );

    expect(
      validateTimestamps(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Historical timestamp regression
     ------------------------------------------------------- */

  it("rejects a timestamp regression within the record lifetime", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[2].createdAt =
      "2026-12-01T10:00:00.999Z";

    expectValidFixture(fixture);

    expect(
      validateTimestamps(fixture),
    ).toEqual({
      valid: false,

      issues: [
        {
          code: "revision_timestamp_regression",

          recordId: RECORD_ID,

          revisionId: "revision-3",

          revision: 3,

          previousRevisionId: "revision-2",

          previousRevision: 2,
        },
      ],
    });
  });

  it("detects a one-millisecond timestamp regression", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[1].createdAt =
      "2026-12-01T10:00:01.001Z";

    fixture.revisions[2].createdAt =
      "2026-12-01T10:00:01.000Z";

    expectIssueCodes(
      validateTimestamps(fixture),
      ["revision_timestamp_regression"],
    );
  });

  it("compares absolute moments rather than timestamp strings", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[1].createdAt =
      "2026-12-01T05:00:01.000-05:00";

    fixture.revisions[2].createdAt =
      "2026-12-01T11:00:00.500+01:00";

    expectValidFixture(fixture);

    expectIssueCodes(
      validateTimestamps(fixture),
      ["revision_timestamp_regression"],
    );
  });

  it("reports multiple independent timestamp regressions", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
        "correction",
        "correction",
      ]);

    fixture.revisions[1].createdAt =
      "2026-12-01T10:00:02.000Z";

    fixture.revisions[2].createdAt =
      "2026-12-01T10:00:01.000Z";

    fixture.revisions[3].createdAt =
      "2026-12-01T10:00:04.000Z";

    fixture.revisions[4].createdAt =
      "2026-12-01T10:00:03.000Z";

    const result =
      validateTimestamps(fixture);

    expectIssueCodes(result, [
      "revision_timestamp_regression",
      "revision_timestamp_regression",
    ]);

    expect(
      result.issues.map(
        (issue) => issue.revision,
      ),
    ).toEqual([3, 5]);
  });

  /* -------------------------------------------------------
     Effective date independence
     ------------------------------------------------------- */

  it("accepts effective dates moving backward across corrections", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[0].effectiveDateKey =
      "2026-12-01";

    fixture.revisions[1].effectiveDateKey =
      "2026-11-20";

    fixture.revisions[2].effectiveDateKey =
      "2026-11-01";

    fixture.record.effectiveDateKey =
      "2026-11-01";

    expectValidFixture(fixture);

    expect(
      validateTimestamps(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });

    expect(
      validateFixture(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Missing and ambiguous predecessors
     ------------------------------------------------------- */

  it("does not compare chronology across missing revision numbers", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
        "correction",
      ]);

    fixture.revisions[1].createdAt =
      "2026-12-01T10:00:02.000Z";

    fixture.revisions[3].createdAt =
      "2026-12-01T10:00:01.000Z";

    fixture.revisions.splice(2, 1);

    expect(
      validateTimestamps(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not compare chronology against ambiguous predecessors", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[1].createdAt =
      "2026-12-01T10:00:02.000Z";

    fixture.revisions[2].createdAt =
      "2026-12-01T10:00:01.000Z";

    fixture.revisions.push({
      ...fixture.revisions[1],

      id: "duplicate-revision",

      operationId: "duplicate-operation",
    });

    expect(
      validateTimestamps(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("still checks lifetime boundaries for ambiguous revisions", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions.push({
      ...fixture.revisions[1],

      id: "duplicate-revision",

      operationId: "duplicate-operation",

      createdAt:
        "2026-12-05T10:00:00.000Z",
    });

    expectIssueCodes(
      validateTimestamps(fixture),
      ["revision_after_record_update"],
    );
  });

  it("resumes chronology comparisons after an ambiguous revision", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
        "correction",
      ]);

    fixture.revisions.push({
      ...fixture.revisions[1],

      id: "duplicate-revision",

      operationId: "duplicate-operation",
    });

    fixture.revisions[3].createdAt =
      "2026-12-01T10:00:01.500Z";

    expectIssueCodes(
      validateTimestamps(fixture),
      ["revision_timestamp_regression"],
    );
  });

  /* -------------------------------------------------------
     Combined validator integration
     ------------------------------------------------------- */

  it("deduplicates current revision lifetime violations", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].createdAt =
      "2026-12-05T10:00:00.000Z";

    expectIssueCodes(
      validateFixture(fixture),
      ["revision_after_record_update"],
    );
  });

  it("reports timestamp regression through combined validation", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[2].createdAt =
      "2026-12-01T10:00:00.500Z";

    expectIssueCodes(
      validateFixture(fixture),
      ["revision_timestamp_regression"],
    );
  });

  /* -------------------------------------------------------
     Immutability and ordering
     ------------------------------------------------------- */

  it("does not mutate unordered historical timestamps", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    fixture.revisions.reverse();

    const before =
      structuredClone(fixture);

    validateTimestamps(fixture);

    expect(fixture).toEqual(before);
  });

  it("accepts frozen timestamp validation inputs", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    Object.freeze(fixture.record);

    for (const revision of fixture.revisions) {
      Object.freeze(revision.operation);

      Object.freeze(revision);
    }

    Object.freeze(fixture.revisions);

    expect(
      validateTimestamps(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });
});

/* =========================================================
   Historical lifecycle transition validation
   ========================================================= */

describe("historical progress lifecycle transitions", () => {
  function validateLifecycle(
    fixture: HistoricalProgressFixture,
  ) {
    return validateGoalProgressHistoryLifecycle(
      fixture.revisions,
    );
  }

  /* -------------------------------------------------------
     Valid complete historical chains
     ------------------------------------------------------- */

  it.each(validHistoricalChains)(
    "accepts valid lifecycle chain: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      expectValidFixture(fixture);

      expect(
        validateLifecycle(fixture),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it.each(validHistoricalChains)(
    "accepts reversed lifecycle chain: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      fixture.revisions.reverse();

      expect(
        validateLifecycle(fixture),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it("accepts an empty history for isolated lifecycle validation", () => {
    expect(
      validateGoalProgressHistoryLifecycle([]),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Complete subsequent transition matrix
     ------------------------------------------------------- */

  const transitionCases: {
    name: string;

    prefix: SubsequentRevisionType[];

    next: SubsequentRevisionType;

    valid: boolean;
  }[] = [
    {
      name: "effective to correction",

      prefix: ["correction"],

      next: "correction",

      valid: true,
    },
    {
      name: "effective to void",

      prefix: ["correction"],

      next: "void",

      valid: true,
    },
    {
      name: "effective to restore",

      prefix: ["correction"],

      next: "restore",

      valid: false,
    },
    {
      name: "voided to correction",

      prefix: ["void"],

      next: "correction",

      valid: false,
    },
    {
      name: "voided to void",

      prefix: ["void"],

      next: "void",

      valid: false,
    },
    {
      name: "voided to restore",

      prefix: ["void"],

      next: "restore",

      valid: true,
    },
  ];

  it.each(transitionCases)(
    "evaluates $name",
    ({
      prefix,
      next,
      valid,
    }) => {
      const fixture =
        createHistoryFixture([
          ...prefix,
          next,
        ]);

      expectValidFixture(fixture);

      const result =
        validateLifecycle(fixture);

      if (valid) {
        expect(result).toEqual({
          valid: true,
          issues: [],
        });

        return;
      }

      expect(result).toEqual({
        valid: false,

        issues: [
          {
            code: "invalid_lifecycle_transition",

            recordId: RECORD_ID,

            revisionId: "revision-3",

            revision: 3,

            previousRevisionId: "revision-2",

            previousRevision: 2,
          },
        ],
      });
    },
  );

  /* -------------------------------------------------------
     Invalid longer historical chains
     ------------------------------------------------------- */

  const invalidLifecycleCases: {
    name: string;

    revisionTypes: SubsequentRevisionType[];

    invalidRevisions: number[];
  }[] = [
    {
      name: "correction while voided",

      revisionTypes: [
        "void",
        "correction",
      ],

      invalidRevisions: [3],
    },
    {
      name: "repeated void",

      revisionTypes: [
        "void",
        "void",
      ],

      invalidRevisions: [3],
    },
    {
      name: "restore without void",

      revisionTypes: [
        "correction",
        "restore",
      ],

      invalidRevisions: [3],
    },
    {
      name: "repeated restoration",

      revisionTypes: [
        "void",
        "restore",
        "restore",
      ],

      invalidRevisions: [4],
    },
    {
      name: "correction following a second void",

      revisionTypes: [
        "void",
        "restore",
        "void",
        "correction",
      ],

      invalidRevisions: [5],
    },
    {
      name: "multiple independent invalid transitions",

      revisionTypes: [
        "void",
        "void",
        "restore",
        "restore",
        "void",
        "correction",
      ],

      invalidRevisions: [3, 5, 7],
    },
  ];

  it.each(invalidLifecycleCases)(
    "rejects $name",
    ({
      revisionTypes,
      invalidRevisions,
    }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      expectValidFixture(fixture);

      const result =
        validateLifecycle(fixture);

      expect(result.valid).toBe(false);

      expect(
        result.issues.map(
          (issue) => issue.code,
        ),
      ).toEqual(
        invalidRevisions.map(
          () => "invalid_lifecycle_transition",
        ),
      );

      expect(
        result.issues.map(
          (issue) => issue.revision,
        ),
      ).toEqual(invalidRevisions);

      expect(
        result.issues.map(
          (issue) => issue.previousRevision,
        ),
      ).toEqual(
        invalidRevisions.map(
          (revision) => revision - 1,
        ),
      );
    },
  );

  /* -------------------------------------------------------
     Missing predecessor independence
     ------------------------------------------------------- */

  it("does not infer lifecycle transitions across missing revisions", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "restore",
      ]);

    fixture.revisions.splice(1, 1);

    expect(
      validateLifecycle(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not infer a predecessor for an isolated later revision", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "restore",
      ]);

    fixture.revisions =
      fixture.revisions.slice(2);

    expect(
      validateLifecycle(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("resumes lifecycle validation after a historical gap", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "void",
      ]);

    fixture.revisions.splice(1, 1);

    const result =
      validateLifecycle(fixture);

    expectIssueCodes(result, [
      "invalid_lifecycle_transition",
    ]);

    expect(
      result.issues[0]?.revision,
    ).toBe(4);

    expect(
      result.issues[0]?.previousRevision,
    ).toBe(3);
  });

  /* -------------------------------------------------------
     Ambiguous predecessor independence
     ------------------------------------------------------- */

  it("does not choose between ambiguous predecessor statuses", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "restore",
      ]);

    fixture.revisions.push({
      ...fixture.revisions[1],

      id: "duplicate-revision",

      operationId: "duplicate-operation",

      revisionType: "correction",

      status: "effective",
    });

    expectValidFixture(fixture);

    expect(
      validateLifecycle(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not compare transitions into ambiguous revisions", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "restore",
      ]);

    fixture.revisions.push({
      ...fixture.revisions[2],

      id: "duplicate-revision",

      operationId: "duplicate-operation",

      revisionType: "void",

      status: "voided",
    });

    expectValidFixture(fixture);

    expect(
      validateLifecycle(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("resumes lifecycle comparisons after ambiguous revisions", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "void",
      ]);

    fixture.revisions.push({
      ...fixture.revisions[1],

      id: "duplicate-revision",

      operationId: "duplicate-operation",
    });

    const result =
      validateLifecycle(fixture);

    expectIssueCodes(result, [
      "invalid_lifecycle_transition",
    ]);

    expect(
      result.issues[0]?.revision,
    ).toBe(4);
  });

  /* -------------------------------------------------------
     Independent validation responsibilities
     ------------------------------------------------------- */

  it("does not evaluate historical timestamp chronology", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[2].createdAt =
      "2026-12-01T10:00:00.500Z";

    expect(
      validateLifecycle(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });

    expectIssueCodes(
      validateGoalProgressHistoryTimestamps(fixture.record, fixture.revisions),
      ["revision_timestamp_regression"],
    );
  });

  it("does not evaluate lifecycle payload preservation", () => {
    const fixture =
      createHistoryFixture([
        "void",
      ]);

    fixture.revisions[1].operation =
      createOperation(999);

    expect(
      validateLifecycle(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not evaluate mutation identifier uniqueness", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].operationId =
      fixture.revisions[0].operationId;

    expect(
      validateLifecycle(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Combined validator integration
     ------------------------------------------------------- */

  it("rejects repeated voids through combined validation", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "void",
      ]);

    expectIssueCodes(
      validateFixture(fixture),
      ["invalid_lifecycle_transition"],
    );
  });

  it("rejects repeated restorations through combined validation", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "restore",
        "restore",
      ]);

    expectIssueCodes(
      validateFixture(fixture),
      ["invalid_lifecycle_transition"],
    );
  });

  it("reports lifecycle and timestamp violations independently", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "void",
      ]);

    fixture.revisions[2].createdAt =
      "2026-12-01T10:00:00.500Z";

    fixture.record.voidedAt =
      fixture.revisions[2].createdAt;

    expectValidFixture(fixture);

    expectIssueCodes(
      validateFixture(fixture),
      [
        "invalid_lifecycle_transition",
        "revision_timestamp_regression",
      ],
    );
  });

  /* -------------------------------------------------------
     Immutability and determinism
     ------------------------------------------------------- */

  it("does not mutate unordered lifecycle history", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "restore",
        "void",
      ]);

    fixture.revisions.reverse();

    const before =
      structuredClone(fixture);

    validateLifecycle(fixture);

    expect(fixture).toEqual(before);
  });

  it("accepts frozen lifecycle history", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "restore",
      ]);

    for (const revision of fixture.revisions) {
      Object.freeze(revision.operation);

      Object.freeze(revision);
    }

    Object.freeze(fixture.revisions);

    expect(
      validateLifecycle(fixture),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("produces equivalent lifecycle diagnostics for reversed input", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "void",
        "restore",
        "restore",
      ]);

    const forward =
      validateLifecycle(fixture);

    const reversed =
      validateGoalProgressHistoryLifecycle(
        [...fixture.revisions].reverse(),
      );

    expect(reversed).toEqual(forward);

    expectIssueCodes(forward, [
      "invalid_lifecycle_transition",
      "invalid_lifecycle_transition",
    ]);
  });
});

/* =========================================================
   Historical progress payload preservation
   ========================================================= */

describe("historical progress payload preservation", () => {
  function validatePayload(
    fixture: HistoricalProgressFixture,
  ) {
    return validateGoalProgressHistoryPayload(
      fixture.revisions,
    );
  }

  /* -------------------------------------------------------
     Valid historical payloads
     ------------------------------------------------------- */

  it.each(validHistoricalChains)(
    "accepts valid historical payloads: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      expectValidFixture(fixture);

      expect(validatePayload(fixture)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it.each(validHistoricalChains)(
    "accepts reversed historical payloads: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      fixture.revisions.reverse();

      expect(validatePayload(fixture)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it("accepts empty input for isolated payload validation", () => {
    expect(
      validateGoalProgressHistoryPayload([]),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Historical measurement revision preservation
     ------------------------------------------------------- */

  it.each([2, 3, 4])(
    "rejects a changed measurement revision at historical revision %i",
    (revisionNumber) => {
      const fixture =
        createHistoryFixture([
          "correction",
          "void",
          "restore",
        ]);

      const revision =
        fixture.revisions[revisionNumber - 1];

      revision.measurementRevision = 2;

      expectValidFixture(fixture);

      expect(validatePayload(fixture)).toEqual({
        valid: false,

        issues: [
          {
            code: "historical_measurement_revision_changed",

            recordId: RECORD_ID,

            revisionId: revision.id,

            revision: revisionNumber,
          },
        ],
      });
    },
  );

  it("accepts a historical measurement revision greater than one", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    for (const revision of fixture.revisions) {
      revision.measurementRevision = 25;
    }

    fixture.record.measurementRevision = 25;

    expectValidFixture(fixture);

    expect(validatePayload(fixture)).toEqual({
      valid: true,
      issues: [],
    });

    expect(validateFixture(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("rejects historical measurement changes even when subsequent revisions agree", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    for (const revision of fixture.revisions.slice(1)) {
      revision.measurementRevision = 2;
    }

    fixture.record.measurementRevision = 2;

    expectValidFixture(fixture);

    const result = validatePayload(fixture);

    expectIssueCodes(result, [
      "historical_measurement_revision_changed",
      "historical_measurement_revision_changed",
      "historical_measurement_revision_changed",
    ]);

    expect(
      result.issues.map(
        (issue) => issue.revision,
      ),
    ).toEqual([2, 3, 4]);
  });

  it("does not allow a later measurement change to conceal an earlier change", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[1].measurementRevision = 2;

    fixture.revisions[2].measurementRevision = 1;

    expectIssueCodes(
      validatePayload(fixture),
      ["historical_measurement_revision_changed"],
    );
  });

  it("checks measurement revision preservation across historical gaps", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[2].measurementRevision = 2;

    fixture.revisions.splice(1, 1);

    expectIssueCodes(
      validatePayload(fixture),
      ["historical_measurement_revision_changed"],
    );
  });

  it("checks measurement revision preservation in duplicate later revisions", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions.push({
      ...fixture.revisions[1],

      id: "duplicate-revision",

      operationId: "duplicate-operation",

      measurementRevision: 2,
    });

    expectIssueCodes(
      validatePayload(fixture),
      ["historical_measurement_revision_changed"],
    );
  });

  it("does not infer a measurement baseline without an original revision", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[2].measurementRevision = 2;

    fixture.revisions.shift();

    expect(validatePayload(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not choose between ambiguous original measurement revisions", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions.push({
      ...fixture.revisions[0],

      id: "duplicate-original",

      operationId: "duplicate-original-operation",

      measurementRevision: 2,
    });

    expect(validatePayload(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Correction payload independence
     ------------------------------------------------------- */

  it("allows corrections to change progress operation values", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].operation =
      createOperation(999);

    expectValidFixture(fixture);

    expect(validatePayload(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("allows corrections to change operation discriminators at the structural integrity layer", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].operation = {
      type: "set_percentage",

      percentage: 5000,
    };

    expectValidFixture(fixture);

    expect(validatePayload(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it.each([
    "2026-11-01",
    "2026-12-01",
    "2026-12-31",
  ])(
    "allows corrections to use effective date %s",
    (effectiveDateKey) => {
      const fixture =
        createHistoryFixture([
          "correction",
        ]);

      fixture.revisions[1].effectiveDateKey =
        effectiveDateKey;

      expectValidFixture(fixture);

      expect(validatePayload(fixture)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it("allows corrections to introduce notes", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].notesId =
      "new-notes";

    expect(validatePayload(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("allows corrections to remove notes", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[0].notesId =
      "original-notes";

    delete fixture.revisions[1].notesId;

    expect(validatePayload(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("allows corrections to replace notes", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[0].notesId =
      "original-notes";

    fixture.revisions[1].notesId =
      "corrected-notes";

    expect(validatePayload(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("allows corrections to change all mutable payload fields together", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[0].notesId =
      "original-notes";

    fixture.revisions[1].operation =
      createOperation(999);

    fixture.revisions[1].effectiveDateKey =
      "2026-11-01";

    fixture.revisions[1].notesId =
      "corrected-notes";

    fixture.revisions[1].reasonId =
      "correction-reason";

    expectValidFixture(fixture);

    expect(validatePayload(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Void and restore payload preservation
     ------------------------------------------------------- */

  const lifecyclePayloadCases = [
    {
      name: "void",

      revisionTypes: [
        "correction",
        "void",
      ] as SubsequentRevisionType[],
    },
    {
      name: "restore",

      revisionTypes: [
        "void",
        "restore",
      ] as SubsequentRevisionType[],
    },
  ];

  describe.each(lifecyclePayloadCases)(
    "$name payload preservation",
    ({ revisionTypes }) => {
      function createLifecycleFixture() {
        const fixture =
          createHistoryFixture(revisionTypes);

        const previous =
          fixture.revisions[
            fixture.revisions.length - 2
          ];

        const current =
          fixture.revisions[
            fixture.revisions.length - 1
          ];

        return {
          fixture,
          previous,
          current,
        };
      }

      it("accepts structurally equal operation copies", () => {
        const {
          fixture,
          previous,
          current,
        } = createLifecycleFixture();

        current.operation = {
          ...previous.operation,
        };

        expect(current.operation).not.toBe(
          previous.operation,
        );

        expect(validatePayload(fixture)).toEqual({
          valid: true,
          issues: [],
        });
      });

      it("rejects changed operation values", () => {
        const {
          fixture,
          previous,
          current,
        } = createLifecycleFixture();

        current.operation =
          createOperation(999);

        expectValidFixture(fixture);

        expect(validatePayload(fixture)).toEqual({
          valid: false,

          issues: [
            {
              code: "lifecycle_operation_changed",

              recordId: RECORD_ID,

              revisionId: current.id,

              revision: current.revision,

              previousRevisionId: previous.id,

              previousRevision: previous.revision,
            },
          ],
        });
      });

      it("rejects changed operation discriminators", () => {
        const {
          fixture,
          current,
        } = createLifecycleFixture();

        current.operation = {
          type: "set_percentage",

          percentage: 5000,
        };

        expectValidFixture(fixture);

        expectIssueCodes(
          validatePayload(fixture),
          ["lifecycle_operation_changed"],
        );
      });

      it("rejects changed effective dates", () => {
        const {
          fixture,
          current,
        } = createLifecycleFixture();

        current.effectiveDateKey =
          "2026-11-01";

        expectIssueCodes(
          validatePayload(fixture),
          ["lifecycle_effective_date_changed"],
        );
      });

      it("accepts preserved notes", () => {
        const {
          fixture,
          previous,
          current,
        } = createLifecycleFixture();

        previous.notesId = "preserved-notes";

        current.notesId = "preserved-notes";

        for (const revision of fixture.revisions) {
          revision.notesId = "preserved-notes";
        }

        expect(validatePayload(fixture)).toEqual({
          valid: true,
          issues: [],
        });
      });

      it("rejects introducing notes", () => {
        const {
          fixture,
          current,
        } = createLifecycleFixture();

        current.notesId = "new-notes";

        expectIssueCodes(
          validatePayload(fixture),
          ["lifecycle_notes_changed"],
        );
      });

      it("rejects removing notes", () => {
        const {
          fixture,
          current,
        } = createLifecycleFixture();

        for (const revision of fixture.revisions) {
          revision.notesId = "preserved-notes";
        }

        delete current.notesId;

        expectIssueCodes(
          validatePayload(fixture),
          ["lifecycle_notes_changed"],
        );
      });

      it("rejects replacing notes", () => {
        const {
          fixture,
          current,
        } = createLifecycleFixture();

        for (const revision of fixture.revisions) {
          revision.notesId = "original-notes";
        }

        current.notesId = "replacement-notes";

        expectIssueCodes(
          validatePayload(fixture),
          ["lifecycle_notes_changed"],
        );
      });

      it("allows an independent mutation reason", () => {
        const {
          fixture,
          previous,
          current,
        } = createLifecycleFixture();

        previous.reasonId =
          "previous-reason";

        current.reasonId =
          "current-reason";

        expectValidFixture(fixture);

        expect(validatePayload(fixture)).toEqual({
          valid: true,
          issues: [],
        });
      });

      it("reports all changed lifecycle payload fields independently", () => {
        const {
          fixture,
          current,
        } = createLifecycleFixture();

        current.measurementRevision = 2;

        current.operation =
          createOperation(999);

        current.effectiveDateKey =
          "2026-11-01";

        current.notesId =
          "unexpected-notes";

        expectIssueCodes(
          validatePayload(fixture),
          [
            "historical_measurement_revision_changed",
            "lifecycle_operation_changed",
            "lifecycle_effective_date_changed",
            "lifecycle_notes_changed",
          ],
        );
      });
    },
  );

  /* -------------------------------------------------------
     All supported progress operation variants
     ------------------------------------------------------- */

  const operationCases: {
    name: string;

    original: GoalProgressOperation;

    changed: GoalProgressOperation;
  }[] = [
    {
      name: "absolute numerical value",

      original: {
        type: "set_value",
        value: 500,
      },

      changed: {
        type: "set_value",
        value: 501,
      },
    },
    {
      name: "positive contribution",

      original: {
        type: "add_contribution",
        amount: 500,
      },

      changed: {
        type: "add_contribution",
        amount: 501,
      },
    },
    {
      name: "negative contribution",

      original: {
        type: "subtract_contribution",
        amount: 500,
      },

      changed: {
        type: "subtract_contribution",
        amount: 501,
      },
    },
    {
      name: "percentage",

      original: {
        type: "set_percentage",
        percentage: 5000,
      },

      changed: {
        type: "set_percentage",
        percentage: 5001,
      },
    },
    {
      name: "qualitative assessment",

      original: {
        type: "record_assessment",
        assessment: 3,
      },

      changed: {
        type: "record_assessment",
        assessment: 4,
      },
    },
    {
      name: "observation value",

      original: {
        type: "record_observation",
        value: 500,
        assessmentSlotKey: "2026-12-01",
      },

      changed: {
        type: "record_observation",
        value: 501,
        assessmentSlotKey: "2026-12-01",
      },
    },
    {
      name: "observation assessment slot",

      original: {
        type: "record_observation",
        value: 500,
        assessmentSlotKey: "2026-12-01",
      },

      changed: {
        type: "record_observation",
        value: 500,
        assessmentSlotKey: "2026-12-02",
      },
    },
  ];

  describe.each(operationCases)(
    "$name historical operation",
    ({
      original,
      changed,
    }) => {
      it("accepts preserved operation values during void and restore", () => {
        const fixture =
          createHistoryFixture([
            "void",
            "restore",
          ]);

        for (const revision of fixture.revisions) {
          revision.operation = {
            ...original,
          };
        }

        expectValidFixture(fixture);

        expect(validatePayload(fixture)).toEqual({
          valid: true,
          issues: [],
        });
      });

      it("rejects operation changes during void", () => {
        const fixture =
          createHistoryFixture([
            "void",
          ]);

        fixture.revisions[0].operation = {
          ...original,
        };

        fixture.revisions[1].operation = {
          ...changed,
        };

        expectValidFixture(fixture);

        expectIssueCodes(
          validatePayload(fixture),
          ["lifecycle_operation_changed"],
        );
      });

      it("rejects operation changes during restore", () => {
        const fixture =
          createHistoryFixture([
            "void",
            "restore",
          ]);

        fixture.revisions[0].operation = {
          ...original,
        };

        fixture.revisions[1].operation = {
          ...original,
        };

        fixture.revisions[2].operation = {
          ...changed,
        };

        expectValidFixture(fixture);

        expectIssueCodes(
          validatePayload(fixture),
          ["lifecycle_operation_changed"],
        );
      });
    },
  );

  /* -------------------------------------------------------
     Historical gaps and ambiguity
     ------------------------------------------------------- */

  it("does not compare lifecycle payloads across missing predecessors", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
      ]);

    fixture.revisions.splice(1, 1);

    expect(validatePayload(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not choose between ambiguous predecessor payloads", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
      ]);

    fixture.revisions.push({
      ...fixture.revisions[1],

      id: "duplicate-revision",

      operationId: "duplicate-operation",

      operation: createOperation(999),
    });

    expect(validatePayload(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("resumes lifecycle payload comparisons after a historical gap", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    fixture.revisions.splice(1, 1);

    fixture.revisions[2].operation =
      createOperation(999);

    expectIssueCodes(
      validatePayload(fixture),
      ["lifecycle_operation_changed"],
    );
  });

  /* -------------------------------------------------------
     Combined validator integration
     ------------------------------------------------------- */

  it("rejects measurement revision changes despite current record reconciliation", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].measurementRevision = 2;

    fixture.record.measurementRevision = 2;

    expectIssueCodes(
      validateFixture(fixture),
      ["historical_measurement_revision_changed"],
    );
  });

  it("rejects changed void payloads despite current record reconciliation", () => {
    const fixture =
      createHistoryFixture([
        "void",
      ]);

    fixture.revisions[1].operation =
      createOperation(999);

    fixture.record.operation =
      createOperation(999);

    expectIssueCodes(
      validateFixture(fixture),
      ["lifecycle_operation_changed"],
    );
  });

  it("accepts corrected payloads preserved through later void and restore operations", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    for (const revision of fixture.revisions.slice(1)) {
      revision.operation =
        createOperation(999);

      revision.effectiveDateKey =
        "2026-11-01";

      revision.notesId =
        "corrected-notes";
    }

    fixture.record.operation =
      createOperation(999);

    fixture.record.effectiveDateKey =
      "2026-11-01";

    fixture.record.notesId =
      "corrected-notes";

    expectValidFixture(fixture);

    expect(validateFixture(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Immutability and ordering
     ------------------------------------------------------- */

  it("does not mutate historical payloads", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    fixture.revisions[3].operation =
      createOperation(999);

    const before =
      structuredClone(fixture);

    validatePayload(fixture);

    expect(fixture).toEqual(before);
  });

  it("accepts frozen historical payloads", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    for (const revision of fixture.revisions) {
      Object.freeze(revision.operation);

      Object.freeze(revision);
    }

    Object.freeze(fixture.revisions);

    expect(validatePayload(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("produces equivalent payload diagnostics for reversed input", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    fixture.revisions[2].operation =
      createOperation(999);

    const forward =
      validatePayload(fixture);

    const reversed =
      validateGoalProgressHistoryPayload(
        [...fixture.revisions].reverse(),
      );

    expect(reversed).toEqual(forward);

    expectIssueCodes(forward, [
      "lifecycle_operation_changed",
      "lifecycle_operation_changed",
    ]);
  });
});

/* =========================================================
   Historical mutation operation identifier integrity
   ========================================================= */

describe("historical progress mutation identifiers", () => {
  function validateOperationIds(
    fixture: HistoricalProgressFixture,
  ) {
    return validateGoalProgressHistoryOperationIds(
      fixture.revisions,
    );
  }

  /* -------------------------------------------------------
     Valid historical mutation identifiers
     ------------------------------------------------------- */

  it.each(validHistoricalChains)(
    "accepts unique mutation identifiers: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      expect(validateOperationIds(fixture)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it.each(validHistoricalChains)(
    "accepts reversed unique mutation identifiers: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      fixture.revisions.reverse();

      expect(validateOperationIds(fixture)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it("accepts an empty history for isolated identifier validation", () => {
    expect(
      validateGoalProgressHistoryOperationIds([]),
    ).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Duplicate historical mutation identifiers
     ------------------------------------------------------- */

  it("rejects reuse of the original mutation identifier", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].operationId =
      fixture.revisions[0].operationId;

    expectValidFixture(fixture);

    expect(validateOperationIds(fixture)).toEqual({
      valid: false,

      issues: [
        {
          code: "duplicate_revision_operation_id",

          recordId: RECORD_ID,

          revisionId: "revision-2",

          revision: 2,

          previousRevisionId: "revision-1",

          previousRevision: 1,
        },
      ],
    });
  });

  it("rejects mutation identifier reuse between corrections", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[2].operationId =
      fixture.revisions[1].operationId;

    expectIssueCodes(
      validateOperationIds(fixture),
      ["duplicate_revision_operation_id"],
    );
  });

  it("rejects mutation identifier reuse between void and restore", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "restore",
      ]);

    fixture.revisions[2].operationId =
      fixture.revisions[1].operationId;

    expectIssueCodes(
      validateOperationIds(fixture),
      ["duplicate_revision_operation_id"],
    );
  });

  it("detects nonadjacent mutation identifier reuse", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
        "correction",
      ]);

    fixture.revisions[4].operationId =
      fixture.revisions[0].operationId;

    expect(validateOperationIds(fixture)).toEqual({
      valid: false,

      issues: [
        {
          code: "duplicate_revision_operation_id",

          recordId: RECORD_ID,

          revisionId: "revision-5",

          revision: 5,

          previousRevisionId: "revision-1",

          previousRevision: 1,
        },
      ],
    });
  });

  it.each([2, 3, 5, 10])(
    "reports every subsequent occurrence of %i repeated mutation identifiers",
    (count) => {
      const revisions = Array.from(
        { length: count },
        (_, index) =>
          createOriginalRevision({
            id: `revision-${index + 1}`,

            revision: index + 1,

            revisionType:
              index === 0
                ? "original"
                : "correction",

            operationId:
              "shared-operation",
          }),
      );

      const result =
        validateGoalProgressHistoryOperationIds(
          revisions,
        );

      expect(result.valid).toBe(false);

      expect(result.issues).toHaveLength(
        count - 1,
      );

      expect(
        result.issues.every(
          (issue) =>
            issue.code ===
            "duplicate_revision_operation_id",
        ),
      ).toBe(true);

      expect(
        result.issues.every(
          (issue) =>
            issue.previousRevision === 1,
        ),
      ).toBe(true);
    },
  );

  it("reports independent duplicate mutation identifier groups", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
        "correction",
      ]);

    fixture.revisions[2].operationId =
      fixture.revisions[0].operationId;

    fixture.revisions[3].operationId =
      fixture.revisions[1].operationId;

    const result =
      validateOperationIds(fixture);

    expectIssueCodes(result, [
      "duplicate_revision_operation_id",
      "duplicate_revision_operation_id",
    ]);

    expect(
      result.issues.map(
        (issue) => issue.previousRevision,
      ),
    ).toEqual([1, 2]);

    expect(
      result.issues.map(
        (issue) => issue.revision,
      ),
    ).toEqual([3, 4]);
  });

  it("retains the first supplied occurrence as the diagnostic reference", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    for (const revision of fixture.revisions) {
      revision.operationId =
        "shared-operation";
    }

    const result =
      validateGoalProgressHistoryOperationIds(
        [...fixture.revisions].reverse(),
      );

    expect(
      result.issues.map(
        (issue) => issue.previousRevision,
      ),
    ).toEqual([3, 3]);

    expect(
      result.issues.map(
        (issue) => issue.revision,
      ),
    ).toEqual([2, 1]);
  });

  it("rejects repeated references to the same revision", () => {
    const revision =
      createOriginalRevision();

    expectIssueCodes(
      validateGoalProgressHistoryOperationIds([
        revision,
        revision,
      ]),
      ["duplicate_revision_operation_id"],
    );
  });

  /* -------------------------------------------------------
     Independent validation responsibilities
     ------------------------------------------------------- */

  it("does not confuse revision document identifiers with mutation identifiers", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].id =
      fixture.revisions[0].id;

    expect(validateOperationIds(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not confuse revision numbers with mutation identifiers", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[2].revision =
      fixture.revisions[1].revision;

    expect(validateOperationIds(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not confuse equal progress payloads with duplicate mutations", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "restore",
      ]);

    expect(
      fixture.revisions[0].operation,
    ).toEqual(
      fixture.revisions[1].operation,
    );

    expect(
      fixture.revisions[1].operation,
    ).toEqual(
      fixture.revisions[2].operation,
    );

    expect(validateOperationIds(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not enforce an unspecified relationship with the authoritative operation identifier", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.operationId =
      "independent-record-operation";

    expectValidFixture(fixture);

    expect(validateFixture(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not confuse reason identifiers with mutation identifiers", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[1].reasonId =
      "shared-reason";

    fixture.revisions[2].reasonId =
      "shared-reason";

    expectValidFixture(fixture);

    expect(validateOperationIds(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Combined validator integration
     ------------------------------------------------------- */

  it("rejects duplicate mutation identifiers through combined validation", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].operationId =
      fixture.revisions[0].operationId;

    expectIssueCodes(
      validateFixture(fixture),
      ["duplicate_revision_operation_id"],
    );
  });

  it("reports duplicate document and mutation identifiers independently", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].id =
      fixture.revisions[0].id;

    fixture.revisions[1].operationId =
      fixture.revisions[0].operationId;

    expectIssueCodes(
      validateFixture(fixture),
      [
        "duplicate_revision_id",
        "duplicate_revision_operation_id",
      ],
    );
  });

  it("reports duplicate mutation identifiers and invalid lifecycle transitions independently", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "void",
      ]);

    fixture.revisions[2].operationId =
      fixture.revisions[1].operationId;

    expectIssueCodes(
      validateFixture(fixture),
      [
        "duplicate_revision_operation_id",
        "invalid_lifecycle_transition",
      ],
    );
  });

  it("produces canonical mutation identifier diagnostics through combined validation", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    for (const revision of fixture.revisions) {
      revision.operationId =
        "shared-operation";
    }

    const forward =
      validateFixture(fixture);

    const reversed =
      validateFixture({
        ...fixture,

        revisions: [
          ...fixture.revisions,
        ].reverse(),
      });

    expectIssueCodes(forward, [
      "duplicate_revision_operation_id",
      "duplicate_revision_operation_id",
    ]);

    expect(reversed).toEqual(forward);

    expect(
      forward.issues.map(
        (issue) => issue.previousRevision,
      ),
    ).toEqual([1, 1]);
  });

  /* -------------------------------------------------------
     Input immutability
     ------------------------------------------------------- */

  it("does not mutate historical mutation identifiers", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    fixture.revisions[3].operationId =
      fixture.revisions[0].operationId;

    const before =
      structuredClone(fixture);

    validateOperationIds(fixture);

    expect(fixture).toEqual(before);
  });

  it("accepts frozen historical mutation identifiers", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].operationId =
      fixture.revisions[0].operationId;

    for (const revision of fixture.revisions) {
      Object.freeze(revision.operation);

      Object.freeze(revision);
    }

    Object.freeze(fixture.revisions);

    expectIssueCodes(
      validateOperationIds(fixture),
      ["duplicate_revision_operation_id"],
    );
  });
});

/* =========================================================
   Current historical revision reconciliation
   ========================================================= */

describe("current historical progress revision reconciliation", () => {
  function reconcile(
    fixture: HistoricalProgressFixture,
  ) {
    return validateGoalProgressHistoryCurrentRevision(
      fixture.record,
      fixture.revisions,
      fixture.context,
    );
  }

  /* -------------------------------------------------------
     Valid current revision reconciliation
     ------------------------------------------------------- */

  it.each(validHistoricalChains)(
    "reconciles the current revision in $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      expectValidFixture(fixture);

      expect(reconcile(fixture)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it.each(validHistoricalChains)(
    "reconciles unordered current revision in $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      fixture.revisions.reverse();

      expect(reconcile(fixture)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it("uses current revision rather than record version", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.version = 100;

    expectValidFixture(fixture);

    expect(reconcile(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("allows an independent authoritative operation identifier", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.operationId =
      "independent-operation";

    expectValidFixture(fixture);

    expect(reconcile(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Missing current revision
     ------------------------------------------------------- */

  it("rejects an empty revision history", () => {
    const fixture =
      createHistoryFixture();

    fixture.revisions = [];

    expect(reconcile(fixture)).toEqual({
      valid: false,

      issues: [
        {
          code: "missing_current_revision",

          recordId: RECORD_ID,

          expectedRevision: 1,
        },
      ],
    });
  });

  it.each(validHistoricalChains)(
    "rejects a missing current revision in $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      fixture.revisions.pop();

      expect(reconcile(fixture)).toEqual({
        valid: false,

        issues: [
          {
            code: "missing_current_revision",

            recordId: RECORD_ID,

            expectedRevision:
              fixture.record.currentRevision,
          },
        ],
      });
    },
  );

  it("does not substitute a later revision for a missing current revision", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.record.currentRevision = 2;

    fixture.revisions.splice(1, 1);

    expect(reconcile(fixture)).toEqual({
      valid: false,

      issues: [
        {
          code: "missing_current_revision",

          recordId: RECORD_ID,

          expectedRevision: 2,
        },
      ],
    });
  });

  /* -------------------------------------------------------
     Ambiguous current revision
     ------------------------------------------------------- */

  it.each([2, 3, 5, 10])(
    "rejects %i matching current revisions",
    (count) => {
      const fixture =
        createHistoryFixture([
          "correction",
        ]);

      const current =
        fixture.revisions[1];

      for (let index = 1; index < count; index++) {
        fixture.revisions.push({
          ...current,

          id: `duplicate-current-${index}`,

          operationId:
            `duplicate-operation-${index}`,
        });
      }

      expectValidFixture(fixture);

      expect(reconcile(fixture)).toEqual({
        valid: false,

        issues: [
          {
            code: "ambiguous_current_revision",

            recordId: RECORD_ID,

            expectedRevision: 2,
          },
        ],
      });
    },
  );

  it("rejects ambiguity even when one matching revision has the correct payload", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions.push({
      ...fixture.revisions[1],

      id: "conflicting-current",

      operationId: "conflicting-operation",

      operation: createOperation(999),
    });

    expectIssueCodes(
      reconcile(fixture),
      ["ambiguous_current_revision"],
    );
  });

  it("does not reconcile an ambiguous current revision using input order", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions.push({
      ...fixture.revisions[1],

      id: "conflicting-current",

      operationId: "conflicting-operation",

      operation: createOperation(999),
    });

    const forward =
      reconcile(fixture);

    fixture.revisions.reverse();

    expect(
      reconcile(fixture),
    ).toEqual(forward);

    expectIssueCodes(forward, [
      "ambiguous_current_revision",
    ]);
  });

  /* -------------------------------------------------------
     Current payload consistency
     ------------------------------------------------------- */

  it("rejects a measurement revision mismatch", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.measurementRevision = 2;

    expectValidFixture(fixture);

    expectIssueCodes(
      reconcile(fixture),
      ["measurement_revision_mismatch"],
    );
  });

  it("rejects an effective date mismatch", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.effectiveDateKey =
      "2026-11-01";

    expectValidFixture(fixture);

    expectIssueCodes(
      reconcile(fixture),
      ["effective_date_mismatch"],
    );
  });

  it("rejects an operation value mismatch", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.operation =
      createOperation(999);

    expectValidFixture(fixture);

    expectIssueCodes(
      reconcile(fixture),
      ["operation_mismatch"],
    );
  });

  it("rejects an operation discriminator mismatch", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.operation = {
      type: "set_percentage",

      percentage: 5000,
    };

    expectValidFixture(fixture);

    expectIssueCodes(
      reconcile(fixture),
      ["operation_mismatch"],
    );
  });

  it("rejects an authoritative effective status conflicting with a void revision", () => {
    const fixture =
      createHistoryFixture([
        "void",
      ]);

    fixture.record.status = "effective";

    delete fixture.record.voidedAt;

    expectValidFixture(fixture);

    expectIssueCodes(
      reconcile(fixture),
      ["status_mismatch"],
    );
  });

  it("rejects an authoritative voided status conflicting with an effective revision", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.status = "voided";

    fixture.record.voidedAt =
      fixture.record.updatedAt;

    expectValidFixture(fixture);

    expectIssueCodes(
      reconcile(fixture),
      ["status_mismatch"],
    );
  });

  it("rejects unexpected authoritative notes", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.notesId =
      "unexpected-notes";

    expectValidFixture(fixture);

    expectIssueCodes(
      reconcile(fixture),
      ["notes_mismatch"],
    );
  });

  it("rejects missing authoritative notes", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].notesId =
      "historical-notes";

    expectValidFixture(fixture);

    expectIssueCodes(
      reconcile(fixture),
      ["notes_mismatch"],
    );
  });

  it("rejects conflicting authoritative notes", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].notesId =
      "historical-notes";

    fixture.record.notesId =
      "conflicting-notes";

    expectValidFixture(fixture);

    expectIssueCodes(
      reconcile(fixture),
      ["notes_mismatch"],
    );
  });

  it("accepts matching authoritative and historical notes", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].notesId =
      "shared-notes";

    fixture.record.notesId =
      "shared-notes";

    expectValidFixture(fixture);

    expect(reconcile(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("reports multiple current payload inconsistencies independently", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.measurementRevision = 2;

    fixture.record.effectiveDateKey =
      "2026-11-01";

    fixture.record.operation =
      createOperation(999);

    fixture.record.notesId =
      "unexpected-notes";

    expectValidFixture(fixture);

    expectIssueCodes(
      reconcile(fixture),
      [
        "measurement_revision_mismatch",
        "effective_date_mismatch",
        "operation_mismatch",
        "notes_mismatch",
      ],
    );
  });

  /* -------------------------------------------------------
     Current revision timestamps
     ------------------------------------------------------- */

  it("rejects a current revision before record creation", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].createdAt =
      "2026-12-01T09:00:00.000Z";

    expectValidFixture(fixture);

    expectIssueCodes(
      reconcile(fixture),
      ["revision_before_record_creation"],
    );
  });

  it("rejects a current revision after record update", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].createdAt =
      "2026-12-05T10:00:00.000Z";

    expectValidFixture(fixture);

    expectIssueCodes(
      reconcile(fixture),
      ["revision_after_record_update"],
    );
  });

  it("rejects a mismatched authoritative void timestamp", () => {
    const fixture =
      createHistoryFixture([
        "void",
      ]);

    fixture.record.voidedAt =
      "2026-12-01T10:00:00.500Z";

    expectValidFixture(fixture);

    expectIssueCodes(
      reconcile(fixture),
      ["void_timestamp_mismatch"],
    );
  });

  it("accepts equivalent absolute void timestamps", () => {
    const fixture =
      createHistoryFixture([
        "void",
      ]);

    fixture.record.voidedAt =
      "2026-12-01T11:00:01.000+01:00";

    expectValidFixture(fixture);

    expect(reconcile(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("accepts a record updated after its current historical revision", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.updatedAt =
      "2026-12-05T10:00:00.000Z";

    expectValidFixture(fixture);

    expect(reconcile(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     Historical responsibility independence
     ------------------------------------------------------- */

  it("reconciles a current revision despite missing earlier revisions", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions.splice(1, 1);

    expect(reconcile(fixture)).toEqual({
      valid: true,
      issues: [],
    });

    expectIssueCodes(
      validateFixture(fixture),
      ["missing_revision_range"],
    );
  });

  it("does not require earlier operations to match the current operation", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    expect(
      fixture.revisions[0].operation,
    ).not.toEqual(
      fixture.record.operation,
    );

    expect(reconcile(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("does not reconcile unrelated historical revisions", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[0].userId =
      "different-user";

    expect(reconcile(fixture)).toEqual({
      valid: true,
      issues: [],
    });

    expectIssueCodes(
      validateFixture(fixture),
      ["revision_ownership_mismatch"],
    );
  });

  /* -------------------------------------------------------
     Input immutability
     ------------------------------------------------------- */

  it("does not mutate current revision reconciliation inputs", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    fixture.record.operation =
      createOperation(999);

    const before =
      structuredClone(fixture);

    reconcile(fixture);

    expect(fixture).toEqual(before);
  });

  it("accepts frozen reconciliation inputs", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    Object.freeze(fixture.record.operation);

    Object.freeze(fixture.record);

    Object.freeze(fixture.context);

    for (const revision of fixture.revisions) {
      Object.freeze(revision.operation);

      Object.freeze(revision);
    }

    Object.freeze(fixture.revisions);

    expect(reconcile(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });
});

/* =========================================================
   Combined historical progress integrity validation
   ========================================================= */

describe("combined historical progress integrity validation", () => {
  /* -------------------------------------------------------
     Complete valid histories
     ------------------------------------------------------- */

  it.each(validHistoricalChains)(
    "accepts complete historical integrity in $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      expectValidFixture(fixture);

      expect(validateFixture(fixture)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  /* -------------------------------------------------------
     Empty and incomplete histories
     ------------------------------------------------------- */

  it("reports all applicable empty history violations", () => {
    const fixture =
      createHistoryFixture();

    fixture.revisions = [];

    expectIssueCodes(
      validateFixture(fixture),
      [
        "empty_revision_history",
        "missing_original_revision",
        "missing_current_revision",
      ],
    );
  });

  it("reports missing original and current revisions independently", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions = [
      fixture.revisions[1],
    ];

    expectIssueCodes(
      validateFixture(fixture),
      [
        "missing_revision_range",
        "missing_revision_range",
        "missing_original_revision",
        "missing_current_revision",
      ],
    );
  });

  it("rejects a complete current revision with missing historical predecessors", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions.splice(1, 1);

    expectIssueCodes(
      validateFixture(fixture),
      ["missing_revision_range"],
    );
  });

  /* -------------------------------------------------------
     Independent validation failures
     ------------------------------------------------------- */

  it("reports ownership and payload violations independently", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.userId =
      "different-user";

    fixture.record.operation =
      createOperation(999);

    expectValidFixture(fixture);

    expectIssueCodes(
      validateFixture(fixture),
      [
        "record_ownership_mismatch",
        "operation_mismatch",
      ],
    );
  });

  it("reports sequence and measurement violations independently", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions.splice(1, 1);

    fixture.revisions[1].measurementRevision = 2;

    fixture.record.measurementRevision = 2;

    expectIssueCodes(
      validateFixture(fixture),
      [
        "missing_revision_range",
        "historical_measurement_revision_changed",
      ],
    );
  });

  it("reports lifecycle and payload violations independently", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "void",
      ]);

    fixture.revisions[2].operation =
      createOperation(999);

    fixture.record.operation =
      createOperation(999);

    expectValidFixture(fixture);

    expectIssueCodes(
      validateFixture(fixture),
      [
        "invalid_lifecycle_transition",
        "lifecycle_operation_changed",
      ],
    );
  });

  it("reports duplicate mutation identifiers and current payload inconsistencies independently", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].operationId =
      fixture.revisions[0].operationId;

    fixture.record.operation =
      createOperation(999);

    expectIssueCodes(
      validateFixture(fixture),
      [
        "duplicate_revision_operation_id",
        "operation_mismatch",
      ],
    );
  });

  it("reports ownership, lifecycle, timestamp, payload and mutation identifier violations together", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "void",
      ]);

    fixture.record.userId =
      "different-user";

    fixture.revisions[2].createdAt =
      "2026-12-01T10:00:00.500Z";

    fixture.record.voidedAt =
      fixture.revisions[2].createdAt;

    fixture.revisions[2].operation =
      createOperation(999);

    fixture.record.operation =
      createOperation(999);

    fixture.revisions[2].operationId =
      fixture.revisions[1].operationId;

    expectValidFixture(fixture);

    expectIssueCodes(
      validateFixture(fixture),
      [
        "record_ownership_mismatch",
        "revision_timestamp_regression",
        "invalid_lifecycle_transition",
        "lifecycle_operation_changed",
        "duplicate_revision_operation_id",
      ],
    );
  });

  /* -------------------------------------------------------
     Diagnostic deduplication
     ------------------------------------------------------- */

  it("reports an authoritative ownership mismatch only once", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.userId =
      "different-user";

    expectIssueCodes(
      validateFixture(fixture),
      ["record_ownership_mismatch"],
    );
  });

  it("reports a current revision ownership mismatch only once", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].userId =
      "different-user";

    expectIssueCodes(
      validateFixture(fixture),
      ["revision_ownership_mismatch"],
    );
  });

  it("reports a current revision lifetime violation only once", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions[1].createdAt =
      "2026-12-05T10:00:00.000Z";

    expectIssueCodes(
      validateFixture(fixture),
      ["revision_after_record_update"],
    );
  });

  it("reports an original timestamp mismatch only once", () => {
    const fixture =
      createHistoryFixture();

    fixture.record.updatedAt =
      "2026-12-01T10:00:02.000Z";

    fixture.revisions[0].createdAt =
      "2026-12-01T10:00:01.000Z";

    expectValidFixture(fixture);

    expectIssueCodes(
      validateFixture(fixture),
      ["original_revision_timestamp_mismatch"],
    );
  });

  it("preserves separate ownership violations affecting different revisions", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    for (const revision of fixture.revisions) {
      revision.userId =
        "different-user";
    }

    const result =
      validateFixture(fixture);

    expectIssueCodes(result, [
      "revision_ownership_mismatch",
      "revision_ownership_mismatch",
      "revision_ownership_mismatch",
    ]);

    expect(
      result.issues.map(
        (issue) => issue.revision,
      ),
    ).toEqual([1, 2, 3]);
  });

  it("preserves separate timestamp violations affecting different revisions", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "correction",
      ]);

    fixture.revisions[1].createdAt =
      "2026-12-05T10:00:00.000Z";

    fixture.revisions[2].createdAt =
      "2026-12-05T10:00:00.000Z";

    const result =
      validateFixture(fixture);

    expectIssueCodes(result, [
      "revision_after_record_update",
      "revision_after_record_update",
    ]);

    expect(
      result.issues.map(
        (issue) => issue.revision,
      ),
    ).toEqual([2, 3]);
  });

  /* -------------------------------------------------------
     Ambiguous historical documents
     ------------------------------------------------------- */

  it("rejects repeated original documents", () => {
    const fixture =
      createHistoryFixture();

    fixture.revisions.push(
      fixture.revisions[0],
    );

    expectIssueCodes(
      validateFixture(fixture),
      [
        "duplicate_revision_id",
        "duplicate_revision_number",
        "duplicate_revision_operation_id",
        "ambiguous_current_revision",
      ],
    );
  });

  it("rejects duplicate current revision numbers without choosing a payload", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions.push({
      ...fixture.revisions[1],

      id: "duplicate-current",

      operationId: "duplicate-operation",

      operation: createOperation(999),
    });

    expectIssueCodes(
      validateFixture(fixture),
      [
        "duplicate_revision_number",
        "ambiguous_current_revision",
      ],
    );
  });

  it("rejects ambiguous intermediate revisions without inventing lifecycle violations", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "restore",
      ]);

    fixture.revisions.push({
      ...fixture.revisions[1],

      id: "duplicate-intermediate",

      operationId: "duplicate-operation",

      revisionType: "correction",

      status: "effective",
    });

    expectValidFixture(fixture);

    expectIssueCodes(
      validateFixture(fixture),
      ["duplicate_revision_number"],
    );
  });

  /* -------------------------------------------------------
     Trusted context isolation
     ------------------------------------------------------- */

  it("rejects internally consistent documents belonging to a different user", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.userId =
      "different-user";

    for (const revision of fixture.revisions) {
      revision.userId =
        "different-user";
    }

    expectValidFixture(fixture);

    expectIssueCodes(
      validateFixture(fixture),
      [
        "record_ownership_mismatch",
        "revision_ownership_mismatch",
        "revision_ownership_mismatch",
      ],
    );
  });

  it("rejects internally consistent documents belonging to a different goal", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.goalId =
      "different-goal";

    for (const revision of fixture.revisions) {
      revision.goalId =
        "different-goal";
    }

    expectValidFixture(fixture);

    expectIssueCodes(
      validateFixture(fixture),
      [
        "record_goal_mismatch",
        "revision_goal_mismatch",
        "revision_goal_mismatch",
      ],
    );
  });

  it("rejects internally consistent documents belonging to a different record", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.id =
      "different-record";

    for (const revision of fixture.revisions) {
      revision.recordId =
        "different-record";
    }

    expectValidFixture(fixture);

    expectIssueCodes(
      validateFixture(fixture),
      [
        "record_identity_mismatch",
        "revision_record_mismatch",
        "revision_record_mismatch",
      ],
    );
  });

  /* -------------------------------------------------------
     Deterministic combined diagnostics
     ------------------------------------------------------- */

  it("produces identical diagnostics for reversed corrupted histories", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "void",
        "restore",
      ]);

    fixture.revisions[1].userId =
      "different-user";

    fixture.revisions[2].operationId =
      fixture.revisions[1].operationId;

    fixture.record.notesId =
      "unexpected-notes";

    const forward =
      validateFixture(fixture);

    expect(forward.valid).toBe(false);

    fixture.revisions.reverse();

    expect(
      validateFixture(fixture),
    ).toEqual(forward);
  });

  it("produces identical diagnostics across all permutations of three revisions", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "void",
      ]);

    fixture.revisions[2].operationId =
      fixture.revisions[0].operationId;

    fixture.record.notesId =
      "unexpected-notes";

    const expected =
      validateFixture(fixture);

    const permutations = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ];

    expect(expected.valid).toBe(false);

    for (const permutation of permutations) {
      const revisions =
        permutation.map(
          (index) => fixture.revisions[index],
        );

      expect(
        validateFixture({
          ...fixture,
          revisions,
        }),
      ).toEqual(expected);
    }
  });

  it("produces canonical diagnostics for duplicate revision numbers", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.revisions.push({
      ...fixture.revisions[1],

      id: "aaa-duplicate",

      operationId: "duplicate-operation",
    });

    const forward =
      validateFixture(fixture);

    fixture.revisions.reverse();

    expect(
      validateFixture(fixture),
    ).toEqual(forward);

    expectIssueCodes(forward, [
      "duplicate_revision_number",
      "ambiguous_current_revision",
    ]);
  });

  /* -------------------------------------------------------
     Independent validation invocations
     ------------------------------------------------------- */

  it("does not retain diagnostics between independent validation calls", () => {
    const invalid =
      createHistoryFixture([
        "correction",
      ]);

    invalid.record.operation =
      createOperation(999);

    const valid =
      createHistoryFixture([
        "correction",
      ]);

    expectIssueCodes(
      validateFixture(invalid),
      ["operation_mismatch"],
    );

    expect(validateFixture(valid)).toEqual({
      valid: true,
      issues: [],
    });

    expectIssueCodes(
      validateFixture(invalid),
      ["operation_mismatch"],
    );
  });

  it("returns independent diagnostic collections", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.operation =
      createOperation(999);

    const first =
      validateFixture(fixture);

    const second =
      validateFixture(fixture);

    expect(first).toEqual(second);

    expect(first).not.toBe(second);

    expect(first.issues).not.toBe(
      second.issues,
    );
  });
});

/* =========================================================
   Complete historical integrity immutability
   ========================================================= */

describe("complete historical integrity immutability", () => {
  function freezeFixture(
    fixture: HistoricalProgressFixture,
  ): void {
    Object.freeze(fixture.context);
    Object.freeze(fixture.record.operation);
    Object.freeze(fixture.record);

    for (const revision of fixture.revisions) {
      Object.freeze(revision.operation);
      Object.freeze(revision);
    }

    Object.freeze(fixture.revisions);
    Object.freeze(fixture);
  }

  it.each(validHistoricalChains)(
    "preserves valid historical inputs: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      const before =
        structuredClone(fixture);

      validateFixture(fixture);

      expect(fixture).toEqual(before);
    },
  );

  it.each(validHistoricalChains)(
    "accepts completely frozen history: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      freezeFixture(fixture);

      expect(validateFixture(fixture)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it("preserves corrupted historical inputs", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "void",
        "restore",
      ]);

    fixture.record.operation =
      createOperation(999);

    fixture.revisions[2].operationId =
      fixture.revisions[1].operationId;

    fixture.revisions.reverse();

    const before =
      structuredClone(fixture);

    const result =
      validateFixture(fixture);

    expect(result.valid).toBe(false);

    expect(fixture).toEqual(before);
  });

  it("validates completely frozen corrupted histories", () => {
    const fixture =
      createHistoryFixture([
        "void",
        "void",
      ]);

    fixture.record.operation =
      createOperation(999);

    freezeFixture(fixture);

    expectIssueCodes(
      validateFixture(fixture),
      [
        "invalid_lifecycle_transition",
        "operation_mismatch",
      ],
    );
  });

  it("preserves the original revision array order", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
        "correction",
      ]);

    fixture.revisions.reverse();

    const originalOrder =
      fixture.revisions.map(
        (revision) => revision.id,
      );

    validateFixture(fixture);

    expect(
      fixture.revisions.map(
        (revision) => revision.id,
      ),
    ).toEqual(originalOrder);
  });

  it("preserves historical object references", () => {
    const fixture =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    const record = fixture.record;
    const context = fixture.context;
    const revisions = fixture.revisions;

    const revisionReferences = [
      ...fixture.revisions,
    ];

    const operationReferences =
      fixture.revisions.map(
        (revision) => revision.operation,
      );

    validateFixture(fixture);

    expect(fixture.record).toBe(record);
    expect(fixture.context).toBe(context);
    expect(fixture.revisions).toBe(revisions);

    fixture.revisions.forEach(
      (revision, index) => {
        expect(revision).toBe(
          revisionReferences[index],
        );

        expect(revision.operation).toBe(
          operationReferences[index],
        );
      },
    );
  });

  it("does not allow diagnostic mutation to affect subsequent validation", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.operation =
      createOperation(999);

    const first =
      validateFixture(fixture);

    expect(first.valid).toBe(false);

    first.issues.length = 0;

    expectIssueCodes(
      validateFixture(fixture),
      ["operation_mismatch"],
    );
  });

  it("does not reuse successful diagnostic arrays", () => {
    const fixture =
      createHistoryFixture();

    const first =
      validateFixture(fixture);

    const second =
      validateFixture(fixture);

    expect(first).toEqual(second);

    expect(first.issues).not.toBe(
      second.issues,
    );
  });

  it("does not reuse individual diagnostic objects", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    fixture.record.operation =
      createOperation(999);

    const first =
      validateFixture(fixture);

    const second =
      validateFixture(fixture);

    expect(first).toEqual(second);

    expect(first.issues[0]).not.toBe(
      second.issues[0],
    );
  });
});

/* =========================================================
   Large historical progress datasets
   ========================================================= */

describe("large historical progress datasets", () => {
  function createLargeHistory(
    revisionCount: number,
  ): HistoricalProgressFixture {
    const revisionTypes =
      Array.from<SubsequentRevisionType>({
        length: revisionCount - 1,
      }).fill("correction");

    return createHistoryFixture(
      revisionTypes,
    );
  }

  function createMixedHistory(
    cycleCount: number,
  ): HistoricalProgressFixture {
    const revisionTypes: SubsequentRevisionType[] =
      [];

    for (
      let index = 0;
      index < cycleCount;
      index++
    ) {
      revisionTypes.push(
        "correction",
        "void",
        "restore",
      );
    }

    return createHistoryFixture(
      revisionTypes,
    );
  }

  /* -------------------------------------------------------
     Complete large histories
     ------------------------------------------------------- */

  it.each([
    1,
    10,
    100,
    366,
    1000,
    5000,
    10000,
  ])(
    "validates a complete history containing %i revisions",
    (revisionCount) => {
      const fixture =
        createLargeHistory(revisionCount);

      expect(
        fixture.revisions,
      ).toHaveLength(revisionCount);

      expect(validateFixture(fixture)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it.each([
    100,
    1000,
    5000,
  ])(
    "validates %i revisions supplied in reverse order",
    (revisionCount) => {
      const fixture =
        createLargeHistory(revisionCount);

      fixture.revisions.reverse();

      expect(validateFixture(fixture)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  /* -------------------------------------------------------
     Mixed lifecycle histories
     ------------------------------------------------------- */

  it.each([
    10,
    100,
    500,
    1000,
  ])(
    "validates %i complete correction, void and restore cycles",
    (cycleCount) => {
      const fixture =
        createMixedHistory(cycleCount);

      expect(
        fixture.revisions,
      ).toHaveLength(
        cycleCount * 3 + 1,
      );

      expect(validateFixture(fixture)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  /* -------------------------------------------------------
     Missing historical ranges
     ------------------------------------------------------- */

  it("detects one missing revision in a large history", () => {
    const fixture =
      createLargeHistory(1000);

    fixture.revisions.splice(499, 1);

    const result =
      validateFixture(fixture);

    expectIssueCodes(result, [
      "missing_revision_range",
    ]);

    expect(result.issues).toContainEqual({
      code: "missing_revision_range",

      recordId: RECORD_ID,

      expectedRevision: 500,

      missingFromRevision: 500,

      missingThroughRevision: 500,
    });
  });

  it("represents a large missing range using one diagnostic", () => {
    const fixture =
      createLargeHistory(1000);

    fixture.revisions.splice(100, 800);

    const result =
      validateFixture(fixture);

    expectIssueCodes(result, [
      "missing_revision_range",
    ]);

    expect(result.issues).toContainEqual({
      code: "missing_revision_range",

      recordId: RECORD_ID,

      expectedRevision: 101,

      missingFromRevision: 101,

      missingThroughRevision: 900,
    });
  });

  it("detects multiple missing ranges in a large history", () => {
    const fixture =
      createLargeHistory(1000);

    fixture.revisions =
      fixture.revisions.filter(
        (revision) =>
          !(
            (
              revision.revision >= 100 &&
              revision.revision <= 199
            ) ||
            (
              revision.revision >= 500 &&
              revision.revision <= 599
            )
          ),
      );

    const result =
      validateFixture(fixture);

    expectIssueCodes(result, [
      "missing_revision_range",
      "missing_revision_range",
    ]);

    expect(
      result.issues.map(
        (issue) => [
          issue.missingFromRevision,
          issue.missingThroughRevision,
        ],
      ),
    ).toEqual([
      [100, 199],
      [500, 599],
    ]);
  });

  /* -------------------------------------------------------
     Duplicate detection in large histories
     ------------------------------------------------------- */

  it("detects duplicate document identifiers far apart in history", () => {
    const fixture =
      createLargeHistory(5000);

    fixture.revisions[4999].id =
      fixture.revisions[0].id;

    expectIssueCodes(
      validateFixture(fixture),
      ["duplicate_revision_id"],
    );
  });

  it("detects duplicate mutation identifiers far apart in history", () => {
    const fixture =
      createLargeHistory(5000);

    fixture.revisions[4999].operationId =
      fixture.revisions[0].operationId;

    expectIssueCodes(
      validateFixture(fixture),
      ["duplicate_revision_operation_id"],
    );
  });

  it("detects duplicate intermediate revision numbers in large histories", () => {
    const fixture =
      createLargeHistory(1000);

    fixture.revisions.push({
      ...fixture.revisions[499],

      id: "duplicate-intermediate",

      operationId: "duplicate-operation",
    });

    expectIssueCodes(
      validateFixture(fixture),
      ["duplicate_revision_number"],
    );
  });

  /* -------------------------------------------------------
     Historical integrity violations
     ------------------------------------------------------- */

  it("detects a measurement revision change near the end of a large history", () => {
    const fixture =
      createLargeHistory(5000);

    fixture.revisions[4998].measurementRevision =
      2;

    expectIssueCodes(
      validateFixture(fixture),
      ["historical_measurement_revision_changed"],
    );
  });

  it("detects timestamp regression near the end of a large history", () => {
    const fixture =
      createLargeHistory(5000);

    fixture.revisions[4999].createdAt =
      fixture.revisions[4997].createdAt;

    expectIssueCodes(
      validateFixture(fixture),
      ["revision_timestamp_regression"],
    );
  });

  it("detects an ownership violation in the middle of a large history", () => {
    const fixture =
      createLargeHistory(5000);

    fixture.revisions[2499].userId =
      "different-user";

    expectIssueCodes(
      validateFixture(fixture),
      ["revision_ownership_mismatch"],
    );
  });

  it("detects an invalid lifecycle transition near the end of a large history", () => {
    const fixture =
      createMixedHistory(1000);

    const current =
      fixture.revisions[
        fixture.revisions.length - 1
      ];

    const next =
      createSubsequentRevision(
        current,
        "restore",
      );

    fixture.revisions.push(next);

    fixture.record =
      createAuthoritativeRecord(
        fixture.revisions[0],
        next,
      );

    expectIssueCodes(
      validateFixture(fixture),
      ["invalid_lifecycle_transition"],
    );
  });

  it("detects current payload inconsistency in a large history", () => {
    const fixture =
      createLargeHistory(5000);

    fixture.record.operation =
      createOperation(999);

    expectIssueCodes(
      validateFixture(fixture),
      ["operation_mismatch"],
    );
  });

  /* -------------------------------------------------------
     Diagnostic accumulation
     ------------------------------------------------------- */

  it("preserves thousands of independent ownership violations", () => {
    const fixture =
      createLargeHistory(1000);

    for (const revision of fixture.revisions) {
      revision.userId =
        "different-user";
    }

    const result =
      validateFixture(fixture);

    expect(result.valid).toBe(false);

    expect(result.issues).toHaveLength(1000);

    expect(
      result.issues.every(
        (issue) =>
          issue.code ===
          "revision_ownership_mismatch",
      ),
    ).toBe(true);

    expect(
      new Set(
        result.issues.map(
          (issue) => issue.revision,
        ),
      ).size,
    ).toBe(1000);
  });

  /* -------------------------------------------------------
     Large history immutability
     ------------------------------------------------------- */

  it("does not mutate large unordered historical datasets", () => {
    const fixture =
      createLargeHistory(1000);

    fixture.revisions.reverse();

    const before =
      structuredClone(fixture);

    validateFixture(fixture);

    expect(fixture).toEqual(before);
  });

  it("validates large frozen historical datasets", () => {
    const fixture =
      createLargeHistory(1000);

    Object.freeze(fixture.record.operation);
    Object.freeze(fixture.record);
    Object.freeze(fixture.context);

    for (const revision of fixture.revisions) {
      Object.freeze(revision.operation);
      Object.freeze(revision);
    }

    Object.freeze(fixture.revisions);

    expect(validateFixture(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });
});

/* =========================================================
   Historical integrity validation determinism
   ========================================================= */

describe("historical progress validation determinism", () => {
  function createCorruptedHistory():
    HistoricalProgressFixture {
    const fixture =
      createHistoryFixture([
        "void",
        "void",
        "restore",
        "correction",
      ]);

    fixture.revisions[1].userId =
      "different-user";

    fixture.revisions[2].operationId =
      fixture.revisions[1].operationId;

    fixture.record.notesId =
      "unexpected-notes";

    return fixture;
  }

  it("produces identical results across repeated invocations", () => {
    const fixture =
      createCorruptedHistory();

    const expected =
      validateFixture(fixture);

    expect(expected.valid).toBe(false);

    for (
      let index = 0;
      index < 25;
      index++
    ) {
      expect(
        validateFixture(fixture),
      ).toEqual(expected);
    }
  });

  it("produces identical results for independently constructed histories", () => {
    const first =
      createCorruptedHistory();

    const second =
      createCorruptedHistory();

    expect(first).not.toBe(second);

    expect(
      validateFixture(first),
    ).toEqual(
      validateFixture(second),
    );
  });

  it("produces identical results for deeply cloned histories", () => {
    const fixture =
      createCorruptedHistory();

    const clone =
      structuredClone(fixture);

    expect(
      validateFixture(clone),
    ).toEqual(
      validateFixture(fixture),
    );
  });

  it("produces identical results after deterministic input rotation", () => {
    const fixture =
      createCorruptedHistory();

    const expected =
      validateFixture(fixture);

    for (
      let index = 0;
      index < fixture.revisions.length;
      index++
    ) {
      const revisions = [
        ...fixture.revisions.slice(index),
        ...fixture.revisions.slice(0, index),
      ];

      expect(
        validateFixture({
          ...fixture,
          revisions,
        }),
      ).toEqual(expected);
    }
  });

  it("produces identical results for interleaved historical input", () => {
    const fixture =
      createCorruptedHistory();

    const expected =
      validateFixture(fixture);

    const revisions = [
      ...fixture.revisions.filter(
        (_, index) => index % 2 === 0,
      ),

      ...fixture.revisions.filter(
        (_, index) => index % 2 !== 0,
      ),
    ];

    expect(
      validateFixture({
        ...fixture,
        revisions,
      }),
    ).toEqual(expected);
  });

  it("does not leak validation state between valid and invalid histories", () => {
    const valid =
      createHistoryFixture([
        "correction",
        "void",
        "restore",
      ]);

    const invalid =
      createCorruptedHistory();

    const expectedInvalid =
      validateFixture(invalid);

    for (
      let index = 0;
      index < 10;
      index++
    ) {
      expect(validateFixture(valid)).toEqual({
        valid: true,
        issues: [],
      });

      expect(
        validateFixture(invalid),
      ).toEqual(expectedInvalid);
    }
  });

  it("reevaluates corrected inputs rather than retaining stale diagnostics", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    const originalOperation = {
      ...fixture.record.operation,
    };

    fixture.record.operation =
      createOperation(999);

    expectIssueCodes(
      validateFixture(fixture),
      ["operation_mismatch"],
    );

    fixture.record.operation =
      originalOperation;

    expect(validateFixture(fixture)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("reevaluates newly corrupted inputs rather than retaining successful results", () => {
    const fixture =
      createHistoryFixture([
        "correction",
      ]);

    expect(validateFixture(fixture)).toEqual({
      valid: true,
      issues: [],
    });

    fixture.record.operation =
      createOperation(999);

    expectIssueCodes(
      validateFixture(fixture),
      ["operation_mismatch"],
    );
  });
});

/* =========================================================
   Historical integrity compile-time contracts
   ========================================================= */

describe("historical progress integrity TypeScript contracts", () => {
  /* -------------------------------------------------------
     Result discrimination
     ------------------------------------------------------- */

  it("exposes a discriminated validation result", () => {
    expectTypeOf<
      GoalProgressHistoryIntegrityResult["valid"]
    >().toEqualTypeOf<boolean>();
  });

  it("exposes an empty issue tuple for successful results", () => {
    type SuccessfulResult = Extract<
      GoalProgressHistoryIntegrityResult,
      { valid: true }
    >;

    expectTypeOf<
      SuccessfulResult["issues"]
    >().toEqualTypeOf<[]>();
  });

  it("requires at least one issue for unsuccessful results", () => {
    type FailedResult = Extract<
      GoalProgressHistoryIntegrityResult,
      { valid: false }
    >;

    expectTypeOf<
      FailedResult["issues"]
    >().toEqualTypeOf<
      [
        GoalProgressHistoryIntegrityIssue,
        ...GoalProgressHistoryIntegrityIssue[],
      ]
    >();
  });

  it("narrows successful validation results correctly", () => {
    const fixture = createHistoryFixture();

    const result = validateFixture(fixture);

    if (result.valid) {
      expectTypeOf(
        result.issues,
      ).toEqualTypeOf<[]>();
    }

    expect(result.valid).toBe(true);
  });

  it("narrows unsuccessful validation results correctly", () => {
    const fixture = createHistoryFixture();

    fixture.record.operation =
      createOperation(999);

    const result = validateFixture(fixture);

    if (!result.valid) {
      expectTypeOf(
        result.issues[0],
      ).toEqualTypeOf<
        GoalProgressHistoryIntegrityIssue
      >();
    }

    expect(result.valid).toBe(false);
  });

  /* -------------------------------------------------------
     Diagnostic field contracts
     ------------------------------------------------------- */

  it("requires a diagnostic code", () => {
    expectTypeOf<
      GoalProgressHistoryIntegrityIssue["code"]
    >().toEqualTypeOf<
      GoalProgressHistoryIntegrityIssueCode
    >();
  });

  it("requires a record identifier", () => {
    expectTypeOf<
      GoalProgressHistoryIntegrityIssue["recordId"]
    >().toEqualTypeOf<
      GoalProgressRecord["id"]
    >();
  });

  it("supports an optional revision identifier", () => {
    expectTypeOf<
      GoalProgressHistoryIntegrityIssue["revisionId"]
    >().toEqualTypeOf<
      GoalProgressRecordRevision["id"] | undefined
    >();
  });

  it("supports an optional revision number", () => {
    expectTypeOf<
      GoalProgressHistoryIntegrityIssue["revision"]
    >().toEqualTypeOf<number | undefined>();
  });

  it("supports an optional predecessor identifier", () => {
    expectTypeOf<
      GoalProgressHistoryIntegrityIssue["previousRevisionId"]
    >().toEqualTypeOf<
      GoalProgressRecordRevision["id"] | undefined
    >();
  });

  it("supports an optional predecessor revision number", () => {
    expectTypeOf<
      GoalProgressHistoryIntegrityIssue["previousRevision"]
    >().toEqualTypeOf<number | undefined>();
  });

  it("supports an optional expected revision number", () => {
    expectTypeOf<
      GoalProgressHistoryIntegrityIssue["expectedRevision"]
    >().toEqualTypeOf<number | undefined>();
  });

  it("supports an optional missing range start", () => {
    expectTypeOf<
      GoalProgressHistoryIntegrityIssue["missingFromRevision"]
    >().toEqualTypeOf<number | undefined>();
  });

  it("supports an optional missing range end", () => {
    expectTypeOf<
      GoalProgressHistoryIntegrityIssue["missingThroughRevision"]
    >().toEqualTypeOf<number | undefined>();
  });

  /* -------------------------------------------------------
     Diagnostic code compatibility
     ------------------------------------------------------- */

  it("preserves all existing record integrity issue codes", () => {
    expectTypeOf<
      GoalProgressIntegrityIssueCode
    >().toExtend<
      GoalProgressHistoryIntegrityIssueCode
    >();
  });

  it("includes every historical integrity-specific issue code", () => {
    type HistoricalIssueCodes =
      | "empty_revision_history"
      | "duplicate_revision_id"
      | "duplicate_revision_number"
      | "duplicate_revision_operation_id"
      | "missing_original_revision"
      | "missing_revision_range"
      | "revision_exceeds_current_revision"
      | "missing_current_revision"
      | "ambiguous_current_revision"
      | "revision_timestamp_regression"
      | "invalid_lifecycle_transition"
      | "historical_measurement_revision_changed"
      | "lifecycle_operation_changed"
      | "lifecycle_effective_date_changed"
      | "lifecycle_notes_changed";

    expectTypeOf<
      GoalProgressHistoryIntegrityIssueCode
    >().toEqualTypeOf<
      GoalProgressIntegrityIssueCode |
      HistoricalIssueCodes
    >();
  });

  it("does not permit arbitrary diagnostic strings", () => {
    expectTypeOf<
      string
    >().not.toExtend<
      GoalProgressHistoryIntegrityIssueCode
    >();
  });
});

/* =========================================================
   Historical integrity public validator contracts
   ========================================================= */

describe("historical integrity public validator contracts", () => {
  it("exposes the historical identity validator contract", () => {
    expectTypeOf(
      validateGoalProgressHistoryIdentity,
    ).returns.toEqualTypeOf<
      GoalProgressHistoryIntegrityResult
    >();
  });

  it("exposes the historical duplicate validator contract", () => {
    expectTypeOf(
      validateGoalProgressHistoryDuplicates,
    ).returns.toEqualTypeOf<
      GoalProgressHistoryIntegrityResult
    >();
  });

  it("exposes the historical sequence validator contract", () => {
    expectTypeOf(
      validateGoalProgressHistorySequence,
    ).returns.toEqualTypeOf<
      GoalProgressHistoryIntegrityResult
    >();
  });

  it("exposes the original revision validator contract", () => {
    expectTypeOf(
      validateGoalProgressHistoryOriginal,
    ).returns.toEqualTypeOf<
      GoalProgressHistoryIntegrityResult
    >();
  });

  it("exposes the historical timestamp validator contract", () => {
    expectTypeOf(
      validateGoalProgressHistoryTimestamps,
    ).returns.toEqualTypeOf<
      GoalProgressHistoryIntegrityResult
    >();
  });

  it("exposes the historical lifecycle validator contract", () => {
    expectTypeOf(
      validateGoalProgressHistoryLifecycle,
    ).returns.toEqualTypeOf<
      GoalProgressHistoryIntegrityResult
    >();
  });

  it("exposes the historical payload validator contract", () => {
    expectTypeOf(
      validateGoalProgressHistoryPayload,
    ).returns.toEqualTypeOf<
      GoalProgressHistoryIntegrityResult
    >();
  });

  it("exposes the historical mutation identifier validator contract", () => {
    expectTypeOf(
      validateGoalProgressHistoryOperationIds,
    ).returns.toEqualTypeOf<
      GoalProgressHistoryIntegrityResult
    >();
  });

  it("exposes the current revision reconciliation contract", () => {
    expectTypeOf(
      validateGoalProgressHistoryCurrentRevision,
    ).returns.toEqualTypeOf<
      GoalProgressHistoryIntegrityResult
    >();
  });

  it("exposes the combined historical integrity contract", () => {
    expectTypeOf(
      validateGoalProgressHistoryIntegrity,
    ).returns.toEqualTypeOf<
      GoalProgressHistoryIntegrityResult
    >();
  });

  /* -------------------------------------------------------
     Readonly input compatibility
     ------------------------------------------------------- */

  it("accepts readonly authoritative records", () => {
    expectTypeOf<
      Readonly<GoalProgressRecord>
    >().toExtend<
      Parameters<
        typeof validateGoalProgressHistoryIntegrity
      >[0]
    >();
  });

  it("accepts readonly historical revision arrays", () => {
    expectTypeOf<
      readonly GoalProgressRecordRevision[]
    >().toExtend<
      Parameters<
        typeof validateGoalProgressHistoryIntegrity
      >[1]
    >();
  });

  it("accepts readonly historical revision objects", () => {
    expectTypeOf<
      readonly Readonly<GoalProgressRecordRevision>[]
    >().toExtend<
      Parameters<
        typeof validateGoalProgressHistoryIntegrity
      >[1]
    >();
  });

  it("accepts readonly trusted validation contexts", () => {
    expectTypeOf<
      Readonly<GoalProgressIntegrityContext>
    >().toExtend<
      Parameters<
        typeof validateGoalProgressHistoryIntegrity
      >[2]
    >();
  });

  /* -------------------------------------------------------
     Required input contracts
     ------------------------------------------------------- */

  it("requires all three combined validation arguments", () => {
    expectTypeOf<
      Parameters<
        typeof validateGoalProgressHistoryIntegrity
      >["length"]
    >().toEqualTypeOf<3>();
  });

  it("does not accept an undefined authoritative record", () => {
    expectTypeOf<
      undefined
    >().not.toExtend<
      Parameters<
        typeof validateGoalProgressHistoryIntegrity
      >[0]
    >();
  });

  it("does not accept an undefined historical revision array", () => {
    expectTypeOf<
      undefined
    >().not.toExtend<
      Parameters<
        typeof validateGoalProgressHistoryIntegrity
      >[1]
    >();
  });

  it("does not accept an undefined trusted context", () => {
    expectTypeOf<
      undefined
    >().not.toExtend<
      Parameters<
        typeof validateGoalProgressHistoryIntegrity
      >[2]
    >();
  });

  it("does not accept an incomplete trusted context", () => {
    expectTypeOf<
      Pick<GoalProgressIntegrityContext, "userId">
    >().not.toExtend<
      Parameters<
        typeof validateGoalProgressHistoryIntegrity
      >[2]
    >();
  });
});

/* =========================================================
   Runtime schema and historical integrity integration
   ========================================================= */

describe("historical progress runtime schema integration", () => {
  function parseFixture(
    fixture: HistoricalProgressFixture,
  ): HistoricalProgressFixture {
    return {
      context: { ...fixture.context },
      record: goalProgressRecordSchema.parse(
        fixture.record,
      ),
      revisions: fixture.revisions.map(
        (revision) =>
          goalProgressRecordRevisionSchema.parse(
            revision,
          ),
      ),
    };
  }

  /* -------------------------------------------------------
     Validated historical documents
     ------------------------------------------------------- */

  it.each(validHistoricalChains)(
    "accepts runtime-validated historical documents: $name",
    ({ revisionTypes }) => {
      const fixture = parseFixture(
        createHistoryFixture(revisionTypes),
      );

      expect(validateFixture(fixture)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it.each(validHistoricalChains)(
    "accepts unordered runtime-validated documents: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      fixture.revisions.reverse();

      expect(
        validateFixture(parseFixture(fixture)),
      ).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  it.each(validHistoricalChains)(
    "preserves historical payloads through runtime parsing: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      const parsed = parseFixture(fixture);

      expect(parsed).toEqual(fixture);

      expect(parsed.record).not.toBe(
        fixture.record,
      );

      expect(parsed.revisions).not.toBe(
        fixture.revisions,
      );
    },
  );

  /* -------------------------------------------------------
     Persisted document round trips
     ------------------------------------------------------- */

  it.each(validHistoricalChains)(
    "accepts serialized historical documents: $name",
    ({ revisionTypes }) => {
      const fixture =
        createHistoryFixture(revisionTypes);

      const serialized = JSON.stringify({
        record: fixture.record,
        revisions: fixture.revisions,
      });

      const decoded = JSON.parse(serialized) as {
        record: unknown;
        revisions: unknown[];
      };

      const parsed: HistoricalProgressFixture = {
        context: fixture.context,
        record: goalProgressRecordSchema.parse(
          decoded.record,
        ),
        revisions: decoded.revisions.map(
          (revision) =>
            goalProgressRecordRevisionSchema.parse(
              revision,
            ),
        ),
      };

      expect(validateFixture(parsed)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  /* -------------------------------------------------------
     Optional historical payload fields
     ------------------------------------------------------- */

  it("preserves optional notes across runtime validation", () => {
    const fixture = createHistoryFixture([
      "correction",
      "void",
      "restore",
    ]);

    for (const revision of fixture.revisions.slice(1)) {
      revision.notesId = "historical-notes";
    }

    fixture.record.notesId = "historical-notes";

    const parsed = parseFixture(fixture);

    expect(parsed.record.notesId).toBe(
      "historical-notes",
    );

    expect(validateFixture(parsed)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("preserves independent historical mutation reasons", () => {
    const fixture = createHistoryFixture([
      "correction",
      "void",
      "restore",
    ]);

    fixture.revisions[1].reasonId =
      "correction-reason";

    fixture.revisions[2].reasonId =
      "void-reason";

    fixture.revisions[3].reasonId =
      "restore-reason";

    const parsed = parseFixture(fixture);

    expect(
      parsed.revisions.map(
        (revision) => revision.reasonId,
      ),
    ).toEqual([
      undefined,
      "correction-reason",
      "void-reason",
      "restore-reason",
    ]);

    expect(validateFixture(parsed)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("preserves equivalent absolute timestamp representations", () => {
    const fixture = createHistoryFixture([
      "void",
    ]);

    fixture.record.voidedAt =
      "2026-12-01T11:00:01.000+01:00";

    const parsed = parseFixture(fixture);

    expect(validateFixture(parsed)).toEqual({
      valid: true,
      issues: [],
    });
  });

  it("preserves independent record version semantics", () => {
    const fixture = createHistoryFixture([
      "correction",
    ]);

    fixture.record.version = 100;

    const parsed = parseFixture(fixture);

    expect(parsed.record.version).toBe(100);

    expect(parsed.record.currentRevision).toBe(2);

    expect(validateFixture(parsed)).toEqual({
      valid: true,
      issues: [],
    });
  });

  /* -------------------------------------------------------
     All supported progress operation variants
     ------------------------------------------------------- */

  const supportedOperations: GoalProgressOperation[] = [
    {
      type: "set_value",
      value: 500,
    },
    {
      type: "set_value",
      value: -500,
    },
    {
      type: "add_contribution",
      amount: 500,
    },
    {
      type: "subtract_contribution",
      amount: 500,
    },
    {
      type: "set_percentage",
      percentage: 5000,
    },
    {
      type: "record_assessment",
      assessment: 3,
    },
    {
      type: "record_observation",
      value: 500,
      assessmentSlotKey: "2026-12-01",
    },
  ];

  it.each(supportedOperations)(
    "integrates runtime-validated $type operations",
    (operation) => {
      const fixture = createHistoryFixture([
        "void",
        "restore",
      ]);

      for (const revision of fixture.revisions) {
        revision.operation = { ...operation };
      }

      fixture.record.operation = { ...operation };

      const parsed = parseFixture(fixture);

      expect(validateFixture(parsed)).toEqual({
        valid: true,
        issues: [],
      });
    },
  );

  /* -------------------------------------------------------
     Individually valid but historically invalid documents
     ------------------------------------------------------- */

  it("rejects runtime-valid documents with conflicting ownership", () => {
    const fixture = createHistoryFixture([
      "correction",
    ]);

    fixture.revisions[1].userId =
      "different-user";

    expectIssueCodes(
      validateFixture(parseFixture(fixture)),
      ["revision_ownership_mismatch"],
    );
  });

  it("rejects runtime-valid documents with conflicting goal identity", () => {
    const fixture = createHistoryFixture([
      "correction",
    ]);

    fixture.revisions[1].goalId =
      "different-goal";

    expectIssueCodes(
      validateFixture(parseFixture(fixture)),
      ["revision_goal_mismatch"],
    );
  });

  it("rejects runtime-valid documents with conflicting record identity", () => {
    const fixture = createHistoryFixture([
      "correction",
    ]);

    fixture.revisions[1].recordId =
      "different-record";

    expectIssueCodes(
      validateFixture(parseFixture(fixture)),
      ["revision_record_mismatch"],
    );
  });

  it("rejects runtime-valid documents with duplicate revision identifiers", () => {
    const fixture = createHistoryFixture([
      "correction",
    ]);

    fixture.revisions[1].id =
      fixture.revisions[0].id;

    expectIssueCodes(
      validateFixture(parseFixture(fixture)),
      ["duplicate_revision_id"],
    );
  });

  it("rejects runtime-valid documents with duplicate mutation identifiers", () => {
    const fixture = createHistoryFixture([
      "correction",
    ]);

    fixture.revisions[1].operationId =
      fixture.revisions[0].operationId;

    expectIssueCodes(
      validateFixture(parseFixture(fixture)),
      ["duplicate_revision_operation_id"],
    );
  });

  it("rejects runtime-valid documents with incomplete revision history", () => {
    const fixture = createHistoryFixture([
      "correction",
      "correction",
    ]);

    fixture.revisions.splice(1, 1);

    expectIssueCodes(
      validateFixture(parseFixture(fixture)),
      ["missing_revision_range"],
    );
  });

  it("rejects runtime-valid documents with ambiguous current revisions", () => {
    const fixture = createHistoryFixture([
      "correction",
    ]);

    fixture.revisions.push({
      ...fixture.revisions[1],
      id: "duplicate-current",
      operationId: "duplicate-operation",
    });

    expectIssueCodes(
      validateFixture(parseFixture(fixture)),
      [
        "duplicate_revision_number",
        "ambiguous_current_revision",
      ],
    );
  });

  it("rejects runtime-valid documents with invalid lifecycle transitions", () => {
    const fixture = createHistoryFixture([
      "void",
      "void",
    ]);

    expectIssueCodes(
      validateFixture(parseFixture(fixture)),
      ["invalid_lifecycle_transition"],
    );
  });

  it("rejects runtime-valid documents with historical measurement changes", () => {
    const fixture = createHistoryFixture([
      "correction",
    ]);

    fixture.revisions[1].measurementRevision = 2;

    fixture.record.measurementRevision = 2;

    expectIssueCodes(
      validateFixture(parseFixture(fixture)),
      ["historical_measurement_revision_changed"],
    );
  });

  it("rejects runtime-valid documents with altered void payloads", () => {
    const fixture = createHistoryFixture([
      "void",
    ]);

    fixture.revisions[1].operation =
      createOperation(999);

    fixture.record.operation =
      createOperation(999);

    expectIssueCodes(
      validateFixture(parseFixture(fixture)),
      ["lifecycle_operation_changed"],
    );
  });

  it("rejects runtime-valid documents with altered restore payloads", () => {
    const fixture = createHistoryFixture([
      "void",
      "restore",
    ]);

    fixture.revisions[2].effectiveDateKey =
      "2026-11-01";

    fixture.record.effectiveDateKey =
      "2026-11-01";

    expectIssueCodes(
      validateFixture(parseFixture(fixture)),
      ["lifecycle_effective_date_changed"],
    );
  });

  it("rejects runtime-valid documents with timestamp regression", () => {
    const fixture = createHistoryFixture([
      "correction",
      "correction",
    ]);

    fixture.revisions[2].createdAt =
      "2026-12-01T10:00:00.500Z";

    expectIssueCodes(
      validateFixture(parseFixture(fixture)),
      ["revision_timestamp_regression"],
    );
  });

  it("rejects runtime-valid documents with current payload inconsistency", () => {
    const fixture = createHistoryFixture([
      "correction",
    ]);

    fixture.record.operation =
      createOperation(999);

    expectIssueCodes(
      validateFixture(parseFixture(fixture)),
      ["operation_mismatch"],
    );
  });

  it("rejects runtime-valid documents with conflicting void timestamps", () => {
    const fixture = createHistoryFixture([
      "void",
    ]);

    fixture.record.voidedAt =
      "2026-12-01T10:00:00.500Z";

    expectIssueCodes(
      validateFixture(parseFixture(fixture)),
      ["void_timestamp_mismatch"],
    );
  });
});

/* =========================================================
   Historical runtime validation boundary protection
   ========================================================= */

describe("historical runtime validation boundaries", () => {
  /* -------------------------------------------------------
     Malformed authoritative records
     ------------------------------------------------------- */

  const invalidRecordCases: {
    name: string;
    overrides: Record<string, unknown>;
  }[] = [
    {
      name: "missing record identifier",
      overrides: { id: undefined },
    },
    {
      name: "missing owner",
      overrides: { userId: undefined },
    },
    {
      name: "missing goal identifier",
      overrides: { goalId: undefined },
    },
    {
      name: "invalid current revision",
      overrides: { currentRevision: 0 },
    },
    {
      name: "invalid record version",
      overrides: { version: 0 },
    },
    {
      name: "current revision exceeding version",
      overrides: {
        currentRevision: 10,
        version: 1,
      },
    },
    {
      name: "invalid measurement revision",
      overrides: { measurementRevision: 0 },
    },
    {
      name: "invalid effective date",
      overrides: {
        effectiveDateKey: "not-a-date",
      },
    },
    {
      name: "invalid creation timestamp",
      overrides: {
        createdAt: "not-a-timestamp",
      },
    },
    {
      name: "invalid operation discriminator",
      overrides: {
        operation: { type: "unknown" },
      },
    },
    {
      name: "invalid record status",
      overrides: { status: "unknown" },
    },
    {
      name: "unexpected persisted property",
      overrides: { unexpected: true },
    },
  ];

  it.each(invalidRecordCases)(
    "rejects malformed authoritative records: $name",
    ({ overrides }) => {
      const fixture = createHistoryFixture();

      const malformed = {
        ...fixture.record,
        ...overrides,
      };

      expect(
        goalProgressRecordSchema.safeParse(
          malformed,
        ).success,
      ).toBe(false);
    },
  );

  /* -------------------------------------------------------
     Malformed historical revisions
     ------------------------------------------------------- */

  const invalidRevisionCases: {
    name: string;
    overrides: Record<string, unknown>;
  }[] = [
    {
      name: "missing revision identifier",
      overrides: { id: undefined },
    },
    {
      name: "missing record identifier",
      overrides: { recordId: undefined },
    },
    {
      name: "missing owner",
      overrides: { userId: undefined },
    },
    {
      name: "missing goal identifier",
      overrides: { goalId: undefined },
    },
    {
      name: "missing mutation identifier",
      overrides: { operationId: undefined },
    },
    {
      name: "invalid revision number",
      overrides: { revision: 0 },
    },
    {
      name: "invalid revision discriminator",
      overrides: { revisionType: "unknown" },
    },
    {
      name: "invalid measurement revision",
      overrides: { measurementRevision: 0 },
    },
    {
      name: "invalid effective date",
      overrides: {
        effectiveDateKey: "not-a-date",
      },
    },
    {
      name: "invalid creation timestamp",
      overrides: {
        createdAt: "not-a-timestamp",
      },
    },
    {
      name: "invalid operation discriminator",
      overrides: {
        operation: { type: "unknown" },
      },
    },
    {
      name: "invalid historical status",
      overrides: { status: "unknown" },
    },
    {
      name: "unexpected historical property",
      overrides: { unexpected: true },
    },
  ];

  it.each(invalidRevisionCases)(
    "rejects malformed historical revisions: $name",
    ({ overrides }) => {
      const malformed = {
        ...createOriginalRevision(),
        ...overrides,
      };

      expect(
        goalProgressRecordRevisionSchema.safeParse(
          malformed,
        ).success,
      ).toBe(false);
    },
  );

  /* -------------------------------------------------------
     Individual lifecycle schema restrictions
     ------------------------------------------------------- */

  it("rejects an original revision with a noninitial revision number", () => {
    const malformed = createOriginalRevision({
      revision: 2,
    });

    expect(
      goalProgressRecordRevisionSchema.safeParse(
        malformed,
      ).success,
    ).toBe(false);
  });

  it("rejects an original revision containing a mutation reason", () => {
    const malformed = createOriginalRevision({
      reasonId: "unexpected-reason",
    });

    expect(
      goalProgressRecordRevisionSchema.safeParse(
        malformed,
      ).success,
    ).toBe(false);
  });

  it("rejects an original revision with voided status", () => {
    const malformed = createOriginalRevision({
      status: "voided",
    });

    expect(
      goalProgressRecordRevisionSchema.safeParse(
        malformed,
      ).success,
    ).toBe(false);
  });

  it("rejects a void revision with effective status", () => {
    const fixture = createHistoryFixture([
      "void",
    ]);

    fixture.revisions[1].status = "effective";

    expect(
      goalProgressRecordRevisionSchema.safeParse(
        fixture.revisions[1],
      ).success,
    ).toBe(false);
  });

  it("rejects a restore revision with voided status", () => {
    const fixture = createHistoryFixture([
      "void",
      "restore",
    ]);

    fixture.revisions[2].status = "voided";

    expect(
      goalProgressRecordRevisionSchema.safeParse(
        fixture.revisions[2],
      ).success,
    ).toBe(false);
  });

  it("rejects a voided authoritative record without a void timestamp", () => {
    const fixture = createHistoryFixture([
      "void",
    ]);

    delete fixture.record.voidedAt;

    expect(
      goalProgressRecordSchema.safeParse(
        fixture.record,
      ).success,
    ).toBe(false);
  });

  it("rejects an effective authoritative record containing a void timestamp", () => {
    const fixture = createHistoryFixture();

    fixture.record.voidedAt =
      fixture.record.createdAt;

    expect(
      goalProgressRecordSchema.safeParse(
        fixture.record,
      ).success,
    ).toBe(false);
  });

  /* -------------------------------------------------------
     Strict nested operation validation
     ------------------------------------------------------- */

  const malformedOperations: unknown[] = [
    { type: "set_value" },
    { type: "set_value", value: 1.5 },
    { type: "add_contribution", amount: 0 },
    { type: "subtract_contribution", amount: -1 },
    { type: "set_percentage", percentage: -1 },
    { type: "record_assessment" },
    { type: "record_observation", value: 500 },
    {
      type: "record_observation",
      value: 500,
      assessmentSlotKey: "invalid-date",
    },
    {
      type: "set_value",
      value: 500,
      unexpected: true,
    },
  ];

  it.each(malformedOperations.map(
    (operation, index) => ({
      operation,
      index,
    }),
  ))(
    "rejects malformed nested operation $index in both document schemas",
    ({ operation }) => {
      const fixture = createHistoryFixture();

      expect(
        goalProgressRecordSchema.safeParse({
          ...fixture.record,
          operation,
        }).success,
      ).toBe(false);

      expect(
        goalProgressRecordRevisionSchema.safeParse({
          ...fixture.revisions[0],
          operation,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Canonical ordering collision regression tests
   ========================================================= */

describe("historical integrity canonical ordering collisions", () => {
  it("produces deterministic diagnostics for identical identifiers with conflicting timestamps", () => {
    const fixture = createHistoryFixture([
      "correction",
      "correction",
    ]);

    const current = fixture.revisions[2];

    fixture.revisions.push({
      ...current,
      createdAt: "2026-12-01T09:00:00.000Z",
    });

    expectValidFixture(fixture);

    const forward = validateFixture(fixture);

    const reversed = validateFixture({
      ...fixture,
      revisions: [...fixture.revisions].reverse(),
    });

    expect(forward.valid).toBe(false);
    expect(reversed).toEqual(forward);
  });

  it("produces deterministic diagnostics for identical identifiers with conflicting measurement revisions", () => {
    const fixture = createHistoryFixture([
      "correction",
      "correction",
    ]);

    fixture.revisions.push({
      ...fixture.revisions[1],
      measurementRevision: 2,
    });

    expectValidFixture(fixture);

    const forward = validateFixture(fixture);

    const reversed = validateFixture({
      ...fixture,
      revisions: [...fixture.revisions].reverse(),
    });

    expect(forward.valid).toBe(false);
    expect(reversed).toEqual(forward);
  });

  it("produces deterministic diagnostics for identical identifiers with conflicting lifecycle states", () => {
    const fixture = createHistoryFixture([
      "void",
      "restore",
    ]);

    fixture.revisions.push({
      ...fixture.revisions[1],
      revisionType: "correction",
      status: "effective",
    });

    expectValidFixture(fixture);

    const forward = validateFixture(fixture);

    const reversed = validateFixture({
      ...fixture,
      revisions: [...fixture.revisions].reverse(),
    });

    expect(forward.valid).toBe(false);
    expect(reversed).toEqual(forward);
  });

  it("produces deterministic diagnostics for identical identifiers with conflicting operation payloads", () => {
    const fixture = createHistoryFixture([
      "correction",
      "void",
      "restore",
    ]);

    fixture.revisions.push({
      ...fixture.revisions[1],
      operation: createOperation(999),
      effectiveDateKey: "2026-11-01",
      notesId: "conflicting-notes",
    });

    expectValidFixture(fixture);

    const forward = validateFixture(fixture);

    const reversed = validateFixture({
      ...fixture,
      revisions: [...fixture.revisions].reverse(),
    });

    expect(forward.valid).toBe(false);
    expect(reversed).toEqual(forward);
  });

  it("produces deterministic diagnostics across multiple conflicting timestamp representations", () => {
    const fixture = createHistoryFixture([
      "correction",
      "correction",
    ]);

    const current = fixture.revisions[2];

    const beforeCreation = {
      ...current,
      createdAt: "2026-12-01T09:00:00.000Z",
    };

    const afterUpdate = {
      ...current,
      createdAt: "2026-12-05T10:00:00.000Z",
    };

    fixture.revisions.push(
      beforeCreation,
      afterUpdate,
    );

    expectValidFixture(fixture);

    const forward = validateFixture(fixture);

    const reversed = validateFixture({
      ...fixture,
      revisions: [...fixture.revisions].reverse(),
    });

    expectIssueCodes(forward, [
      "duplicate_revision_id",
      "duplicate_revision_number",
      "duplicate_revision_operation_id",
      "revision_before_record_creation",
      "revision_after_record_update",
      "ambiguous_current_revision",
    ]);

    expect(reversed).toEqual(forward);
  });
});