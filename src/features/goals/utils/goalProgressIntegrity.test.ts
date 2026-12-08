import { GOAL_VALIDATION_LIMITS } from "@/lib/validation/goalPrimitives";

import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalProgressOperation,
  GoalProgressRecord,
  GoalProgressRecordRevision,
} from "@/types/goalProgress";

import {
  goalProgressRecordSchema,
} from "@/lib/validation/goalProgressRecord";

import {
  goalProgressRecordRevisionSchema,
} from "@/lib/validation/goalProgressRevision";

import {
  validateGoalProgressRecordRevisionIdentity,
  validateGoalProgressRecordRevisionPayload,
  validateGoalProgressRecordRevisionTimestamps,
  validateGoalProgressRecordRevisionConsistency,
} from "./goalProgressIntegrity";

import type {
  GoalProgressIntegrityContext,
} from "./goalProgressIntegrity";

/* =========================================================
   Shared test constants
   ========================================================= */

const USER_ID = "user-1";
const GOAL_ID = "goal-1";
const RECORD_ID = "record-1";

const CREATED_AT =
  "2026-12-01T10:00:00.000Z";

const CORRECTED_AT =
  "2026-12-02T10:00:00.000Z";

const VOIDED_AT =
  "2026-12-03T10:00:00.000Z";

const RESTORED_AT =
  "2026-12-04T10:00:00.000Z";

const UPDATED_AT =
  "2026-12-05T10:00:00.000Z";

const EFFECTIVE_DATE =
  "2026-12-01";

/* =========================================================
   Shared fixture builders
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

function createOperation():
  GoalProgressOperation {
  return {
    type: "set_value",

    value: 500,
  };
}

function createRecord(
  overrides: Partial<GoalProgressRecord> = {},
): GoalProgressRecord {
  return {
    id: RECORD_ID,

    userId: USER_ID,

    goalId: GOAL_ID,

    operationId: "operation-1",

    sequence: 1,

    version: 1,

    measurementRevision: 1,

    effectiveDateKey: EFFECTIVE_DATE,

    recordedAt: CREATED_AT,

    createdAt: CREATED_AT,

    updatedAt: CREATED_AT,

    operation: createOperation(),

    status: "effective",

    currentRevision: 1,

    ...overrides,
  };
}

function createRevision(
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
   Valid record and revision pairs
   ========================================================= */

interface ProgressIntegrityFixture {
  record: GoalProgressRecord;

  revision: GoalProgressRecordRevision;

  context: GoalProgressIntegrityContext;
}

function createOriginalFixture():
  ProgressIntegrityFixture {
  return {
    record: createRecord(),

    revision: createRevision(),

    context: createContext(),
  };
}

function createCorrectedFixture():
  ProgressIntegrityFixture {
  return {
    record: createRecord({
      version: 2,

      currentRevision: 2,

      updatedAt: CORRECTED_AT,

      effectiveDateKey: "2026-11-30",

      operation: {
        type: "set_value",

        value: 750,
      },

      notesId: "notes-2",
    }),

    revision: createRevision({
      id: "revision-2",

      operationId: "operation-2",

      revision: 2,

      revisionType: "correction",

      createdAt: CORRECTED_AT,

      effectiveDateKey: "2026-11-30",

      operation: {
        type: "set_value",

        value: 750,
      },

      notesId: "notes-2",

      reasonId: "reason-2",
    }),

    context: createContext(),
  };
}

function createVoidedFixture():
  ProgressIntegrityFixture {
  return {
    record: createRecord({
      version: 2,

      currentRevision: 2,

      status: "voided",

      updatedAt: VOIDED_AT,

      voidedAt: VOIDED_AT,
    }),

    revision: createRevision({
      id: "revision-2",

      operationId: "operation-2",

      revision: 2,

      revisionType: "void",

      status: "voided",

      createdAt: VOIDED_AT,

      reasonId: "reason-2",
    }),

    context: createContext(),
  };
}

function createRestoredFixture():
  ProgressIntegrityFixture {
  return {
    record: createRecord({
      version: 3,

      currentRevision: 3,

      updatedAt: RESTORED_AT,

      status: "effective",
    }),

    revision: createRevision({
      id: "revision-3",

      operationId: "operation-3",

      revision: 3,

      revisionType: "restore",

      createdAt: RESTORED_AT,

      status: "effective",

      reasonId: "reason-3",
    }),

    context: createContext(),
  };
}

/* =========================================================
   Shared fixture cases
   ========================================================= */

const validFixtureCases = [
  {
    name: "original record",

    create: createOriginalFixture,
  },
  {
    name: "corrected record",

    create: createCorrectedFixture,
  },
  {
    name: "voided record",

    create: createVoidedFixture,
  },
  {
    name: "restored record",

    create: createRestoredFixture,
  },
];

/* =========================================================
   Fixture runtime validity
   ========================================================= */

describe(
  "progress integrity fixture validity",
  () => {
    it.each(validFixtureCases)(
      "accepts the authoritative $name",
      ({ create }) => {
        const { record } = create();

        expect(
          goalProgressRecordSchema.safeParse(
            record,
          ).success,
        ).toBe(true);
      },
    );

    it.each(validFixtureCases)(
      "accepts the historical revision of a $name",
      ({ create }) => {
        const { revision } = create();

        expect(
          goalProgressRecordRevisionSchema.safeParse(
            revision,
          ).success,
        ).toBe(true);
      },
    );
  },
);

/* =========================================================
   Successful identity validation
   ========================================================= */

describe(
  "validateGoalProgressRecordRevisionIdentity",
  () => {
    it.each(validFixtureCases)(
      "accepts the identity of a $name",
      ({ create }) => {
        const {
          record,
          revision,
          context,
        } = create();

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );
  },
);

/* =========================================================
   Successful payload validation
   ========================================================= */

describe(
  "validateGoalProgressRecordRevisionPayload",
  () => {
    it.each(validFixtureCases)(
      "accepts the payload of a $name",
      ({ create }) => {
        const {
          record,
          revision,
        } = create();

        expect(
          validateGoalProgressRecordRevisionPayload(
            record,
            revision,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );
  },
);

/* =========================================================
   Successful timestamp validation
   ========================================================= */

describe(
  "validateGoalProgressRecordRevisionTimestamps",
  () => {
    it.each(validFixtureCases)(
      "accepts the timestamps of a $name",
      ({ create }) => {
        const {
          record,
          revision,
        } = create();

        expect(
          validateGoalProgressRecordRevisionTimestamps(
            record,
            revision,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );
  },
);

/* =========================================================
   Successful combined consistency validation
   ========================================================= */

describe(
  "validateGoalProgressRecordRevisionConsistency",
  () => {
    it.each(validFixtureCases)(
      "accepts a consistent $name",
      ({ create }) => {
        const {
          record,
          revision,
          context,
        } = create();

        expect(
          validateGoalProgressRecordRevisionConsistency(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );

    it(
      "allows the record update to follow the current revision",
      () => {
        const {
          record,
          revision,
          context,
        } = createCorrectedFixture();

        record.updatedAt = UPDATED_AT;

        expect(
          goalProgressRecordSchema.safeParse(
            record,
          ).success,
        ).toBe(true);

        expect(
          validateGoalProgressRecordRevisionConsistency(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );

    it(
      "allows the record version to exceed the current revision",
      () => {
        const {
          record,
          revision,
          context,
        } = createCorrectedFixture();

        record.version = 5;

        expect(
          goalProgressRecordSchema.safeParse(
            record,
          ).success,
        ).toBe(true);

        expect(
          validateGoalProgressRecordRevisionConsistency(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );
  },
);

/* =========================================================
   Fixture independence
   ========================================================= */

describe(
  "progress integrity fixture independence",
  () => {
    it(
      "creates independent authoritative records",
      () => {
        const first = createRecord();

        const second = createRecord();

        expect(first).toEqual(second);

        expect(first).not.toBe(second);

        expect(first.operation).not.toBe(
          second.operation,
        );
      },
    );

    it(
      "creates independent historical revisions",
      () => {
        const first = createRevision();

        const second = createRevision();

        expect(first).toEqual(second);

        expect(first).not.toBe(second);

        expect(first.operation).not.toBe(
          second.operation,
        );
      },
    );

    it(
      "creates independent identity contexts",
      () => {
        const first = createContext();

        const second = createContext();

        expect(first).toEqual(second);

        expect(first).not.toBe(second);
      },
    );

    it.each(validFixtureCases)(
      "creates independent operation payloads for a $name",
      ({ create }) => {
        const {
          record,
          revision,
        } = create();

        expect(record.operation).toEqual(
          revision.operation,
        );

        expect(record.operation).not.toBe(
          revision.operation,
        );
      },
    );
  },
);

/* =========================================================
   Authoritative record identity rejection
   ========================================================= */

describe(
  "authoritative progress record identity rejection",
  () => {
    const cases = [
      {
        field: "id",

        value: "record-other",

        code: "record_identity_mismatch",

        expectedRecordId: "record-other",
      },
      {
        field: "userId",

        value: "user-other",

        code: "record_ownership_mismatch",

        expectedRecordId: RECORD_ID,
      },
      {
        field: "goalId",

        value: "goal-other",

        code: "record_goal_mismatch",

        expectedRecordId: RECORD_ID,
      },
    ] as const;

    it.each(cases)(
      "rejects an incorrect record $field",
      ({
        field,
        value,
        code,
        expectedRecordId,
      }) => {
        const {
          record,
          revision,
          context,
        } = createOriginalFixture();

        record[field] = value;

        expect(
          goalProgressRecordSchema.safeParse(
            record,
          ).success,
        ).toBe(true);

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: false,

          issues: [
            {
              code,

              recordId: expectedRecordId,
            },
          ],
        });
      },
    );

    it(
      "reports every authoritative record identity violation",
      () => {
        const {
          record,
          revision,
          context,
        } = createOriginalFixture();

        record.id = "record-other";

        record.userId = "user-other";

        record.goalId = "goal-other";

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: false,

          issues: [
            {
              code: "record_identity_mismatch",

              recordId: "record-other",
            },
            {
              code: "record_ownership_mismatch",

              recordId: "record-other",
            },
            {
              code: "record_goal_mismatch",

              recordId: "record-other",
            },
          ],
        });
      },
    );
  },
);

/* =========================================================
   Historical revision identity rejection
   ========================================================= */

describe(
  "historical progress revision identity rejection",
  () => {
    const cases = [
      {
        field: "recordId",

        value: "record-other",

        code: "revision_record_mismatch",

        expectedRecordId: "record-other",
      },
      {
        field: "userId",

        value: "user-other",

        code: "revision_ownership_mismatch",

        expectedRecordId: RECORD_ID,
      },
      {
        field: "goalId",

        value: "goal-other",

        code: "revision_goal_mismatch",

        expectedRecordId: RECORD_ID,
      },
    ] as const;

    it.each(cases)(
      "rejects an incorrect revision $field",
      ({
        field,
        value,
        code,
        expectedRecordId,
      }) => {
        const {
          record,
          revision,
          context,
        } = createOriginalFixture();

        revision[field] = value;

        expect(
          goalProgressRecordRevisionSchema.safeParse(
            revision,
          ).success,
        ).toBe(true);

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: false,

          issues: [
            {
              code,

              recordId: expectedRecordId,

              revisionId: revision.id,

              revision: revision.revision,
            },
          ],
        });
      },
    );

    it(
      "reports every historical revision identity violation",
      () => {
        const {
          record,
          revision,
          context,
        } = createOriginalFixture();

        revision.recordId = "record-other";

        revision.userId = "user-other";

        revision.goalId = "goal-other";

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: false,

          issues: [
            {
              code: "revision_record_mismatch",

              recordId: "record-other",

              revisionId: revision.id,

              revision: revision.revision,
            },
            {
              code: "revision_ownership_mismatch",

              recordId: "record-other",

              revisionId: revision.id,

              revision: revision.revision,
            },
            {
              code: "revision_goal_mismatch",

              recordId: "record-other",

              revisionId: revision.id,

              revision: revision.revision,
            },
          ],
        });
      },
    );
  },
);

/* =========================================================
   Current revision reference consistency
   ========================================================= */

describe(
  "current progress revision references",
  () => {
    it(
      "rejects a historical revision preceding the current revision",
      () => {
        const {
          record,
          context,
        } = createCorrectedFixture();

        const revision = createRevision();

        expect(
          goalProgressRecordSchema.safeParse(
            record,
          ).success,
        ).toBe(true);

        expect(
          goalProgressRecordRevisionSchema.safeParse(
            revision,
          ).success,
        ).toBe(true);

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: false,

          issues: [
            {
              code: "current_revision_mismatch",

              recordId: record.id,

              revisionId: revision.id,

              revision: 1,
            },
          ],
        });
      },
    );

    it(
      "rejects a historical revision exceeding the current revision",
      () => {
        const {
          record,
          context,
        } = createOriginalFixture();

        const {
          revision,
        } = createCorrectedFixture();

        expect(
          goalProgressRecordSchema.safeParse(
            record,
          ).success,
        ).toBe(true);

        expect(
          goalProgressRecordRevisionSchema.safeParse(
            revision,
          ).success,
        ).toBe(true);

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: false,

          issues: [
            {
              code: "current_revision_mismatch",

              recordId: record.id,

              revisionId: revision.id,

              revision: 2,
            },
          ],
        });
      },
    );

    it(
      "accepts matching revision references independently of record version",
      () => {
        const {
          record,
          revision,
          context,
        } = createCorrectedFixture();

        record.version = 10;

        expect(
          goalProgressRecordSchema.safeParse(
            record,
          ).success,
        ).toBe(true);

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );

    it(
      "does not require revision document IDs to match record IDs",
      () => {
        const {
          record,
          revision,
          context,
        } = createOriginalFixture();

        revision.id = "independent-revision-id";

        expect(
          goalProgressRecordRevisionSchema.safeParse(
            revision,
          ).success,
        ).toBe(true);

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );
  },
);

/* =========================================================
   Independent trusted identity context
   ========================================================= */

describe(
  "trusted progress integrity context",
  () => {
    it(
      "rejects mutually consistent documents belonging to another user",
      () => {
        const {
          record,
          revision,
          context,
        } = createOriginalFixture();

        record.userId = "user-other";

        revision.userId = "user-other";

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: false,

          issues: [
            {
              code: "record_ownership_mismatch",

              recordId: record.id,
            },
            {
              code: "revision_ownership_mismatch",

              recordId: revision.recordId,

              revisionId: revision.id,

              revision: revision.revision,
            },
          ],
        });
      },
    );

    it(
      "rejects mutually consistent documents belonging to another goal",
      () => {
        const {
          record,
          revision,
          context,
        } = createOriginalFixture();

        record.goalId = "goal-other";

        revision.goalId = "goal-other";

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: false,

          issues: [
            {
              code: "record_goal_mismatch",

              recordId: record.id,
            },
            {
              code: "revision_goal_mismatch",

              recordId: revision.recordId,

              revisionId: revision.id,

              revision: revision.revision,
            },
          ],
        });
      },
    );

    it(
      "rejects mutually consistent documents belonging to another record",
      () => {
        const {
          record,
          revision,
          context,
        } = createOriginalFixture();

        record.id = "record-other";

        revision.recordId = "record-other";

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: false,

          issues: [
            {
              code: "record_identity_mismatch",

              recordId: "record-other",
            },
            {
              code: "revision_record_mismatch",

              recordId: "record-other",

              revisionId: revision.id,

              revision: revision.revision,
            },
          ],
        });
      },
    );

    it(
      "accepts an independently supplied alternative valid context",
      () => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        const context = createContext({
          userId: "user-alternative",

          goalId: "goal-alternative",

          recordId: "record-alternative",
        });

        record.userId = context.userId;

        record.goalId = context.goalId;

        record.id = context.recordId;

        revision.userId = context.userId;

        revision.goalId = context.goalId;

        revision.recordId = context.recordId;

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );

    it(
      "reports all seven identity violations in deterministic order",
      () => {
        const {
          record,
          context,
        } = createOriginalFixture();

        const {
          revision,
        } = createCorrectedFixture();

        record.id = "record-other";

        record.userId = "user-other";

        record.goalId = "goal-other";

        revision.recordId = "record-unrelated";

        revision.userId = "user-unrelated";

        revision.goalId = "goal-unrelated";

        expect(
          goalProgressRecordSchema.safeParse(
            record,
          ).success,
        ).toBe(true);

        expect(
          goalProgressRecordRevisionSchema.safeParse(
            revision,
          ).success,
        ).toBe(true);

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: false,

          issues: [
            {
              code: "record_identity_mismatch",

              recordId: "record-other",
            },
            {
              code: "record_ownership_mismatch",

              recordId: "record-other",
            },
            {
              code: "record_goal_mismatch",

              recordId: "record-other",
            },
            {
              code: "revision_record_mismatch",

              recordId: "record-unrelated",

              revisionId: revision.id,

              revision: 2,
            },
            {
              code: "revision_ownership_mismatch",

              recordId: "record-unrelated",

              revisionId: revision.id,

              revision: 2,
            },
            {
              code: "revision_goal_mismatch",

              recordId: "record-unrelated",

              revisionId: revision.id,

              revision: 2,
            },
            {
              code: "current_revision_mismatch",

              recordId: "record-other",

              revisionId: revision.id,

              revision: 2,
            },
          ],
        });
      },
    );
  },
);

/* =========================================================
   Identity validation responsibility isolation
   ========================================================= */

describe(
  "progress identity validation responsibility isolation",
  () => {
    it(
      "does not evaluate operation payload consistency",
      () => {
        const {
          record,
          revision,
          context,
        } = createOriginalFixture();

        revision.operation = {
          type: "set_value",

          value: 900,
        };

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );

    it(
      "does not evaluate measurement revision consistency",
      () => {
        const {
          record,
          revision,
          context,
        } = createOriginalFixture();

        revision.measurementRevision = 2;

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );

    it(
      "does not evaluate effective date consistency",
      () => {
        const {
          record,
          revision,
          context,
        } = createOriginalFixture();

        revision.effectiveDateKey =
          "2026-11-25";

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );

    it(
      "does not evaluate notes reference consistency",
      () => {
        const {
          record,
          revision,
          context,
        } = createOriginalFixture();

        revision.notesId = "notes-other";

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );

    it(
      "does not evaluate revision timestamp consistency",
      () => {
        const {
          record,
          revision,
          context,
        } = createOriginalFixture();

        revision.createdAt = UPDATED_AT;

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );

    it(
      "does not impose equality between record and revision operation IDs",
      () => {
        const {
          record,
          revision,
          context,
        } = createCorrectedFixture();

        expect(record.operationId).not.toBe(
          revision.operationId,
        );

        expect(
          validateGoalProgressRecordRevisionIdentity(
            record,
            revision,
            context,
          ),
        ).toEqual({
          valid: true,

          issues: [],
        });
      },
    );
  },
);

/* =========================================================
   Progress operation comparison fixtures
   ========================================================= */

interface ProgressOperationComparisonCase {
  name: string;

  operation: GoalProgressOperation;

  differentOperation: GoalProgressOperation;

  reorderedOperation: GoalProgressOperation;
}

const operationComparisonCases:
  readonly ProgressOperationComparisonCase[] = [
    {
      name: "set_value",

      operation: {
        type: "set_value",
        value: 500,
      },

      differentOperation: {
        type: "set_value",
        value: 501,
      },

      reorderedOperation: {
        value: 500,
        type: "set_value",
      },
    },
    {
      name: "add_contribution",

      operation: {
        type: "add_contribution",
        amount: 500,
      },

      differentOperation: {
        type: "add_contribution",
        amount: 501,
      },

      reorderedOperation: {
        amount: 500,
        type: "add_contribution",
      },
    },
    {
      name: "subtract_contribution",

      operation: {
        type: "subtract_contribution",
        amount: 500,
      },

      differentOperation: {
        type: "subtract_contribution",
        amount: 501,
      },

      reorderedOperation: {
        amount: 500,
        type: "subtract_contribution",
      },
    },
    {
      name: "set_percentage",

      operation: {
        type: "set_percentage",
        percentage: 500,
      },

      differentOperation: {
        type: "set_percentage",
        percentage: 501,
      },

      reorderedOperation: {
        percentage: 500,
        type: "set_percentage",
      },
    },
    {
      name: "record_assessment",

      operation: {
        type: "record_assessment",
        assessment: 3,
      },

      differentOperation: {
        type: "record_assessment",
        assessment: 4,
      },

      reorderedOperation: {
        assessment: 3,
        type: "record_assessment",
      },
    },
    {
      name: "record_observation",

      operation: {
        type: "record_observation",
        value: 500,
        assessmentSlotKey: EFFECTIVE_DATE,
      },

      differentOperation: {
        type: "record_observation",
        value: 501,
        assessmentSlotKey: EFFECTIVE_DATE,
      },

      reorderedOperation: {
        assessmentSlotKey: EFFECTIVE_DATE,
        value: 500,
        type: "record_observation",
      },
    },
  ];

/* =========================================================
   Shared operation comparison assertions
   ========================================================= */

function expectOperationComparison(
  recordOperation: GoalProgressOperation,
  revisionOperation: GoalProgressOperation,
  expectedEqual: boolean,
): void {
  const {
    record,
    revision,
  } = createOriginalFixture();

  record.operation = recordOperation;

  revision.operation = revisionOperation;

  expect(
    goalProgressRecordSchema.safeParse(
      record,
    ).success,
  ).toBe(true);

  expect(
    goalProgressRecordRevisionSchema.safeParse(
      revision,
    ).success,
  ).toBe(true);

  const result =
    validateGoalProgressRecordRevisionPayload(
      record,
      revision,
    );

  if (expectedEqual) {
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
        code: "operation_mismatch",

        recordId: record.id,

        revisionId: revision.id,

        revision: revision.revision,
      },
    ],
  });
}

/* =========================================================
   Equivalent operation payloads
   ========================================================= */

describe(
  "equivalent progress operation payloads",
  () => {
    it.each(operationComparisonCases)(
      "accepts independently constructed $name operations",
      ({ operation }) => {
        const first = {
          ...operation,
        };

        const second = {
          ...operation,
        };

        expect(first).not.toBe(second);

        expectOperationComparison(
          first,
          second,
          true,
        );
      },
    );

    it.each(operationComparisonCases)(
      "accepts reordered properties for $name",
      ({
        operation,
        reorderedOperation,
      }) => {
        expect(
          Object.keys(operation),
        ).not.toEqual(
          Object.keys(reorderedOperation),
        );

        expectOperationComparison(
          { ...operation },
          { ...reorderedOperation },
          true,
        );
      },
    );

    it.each(operationComparisonCases)(
      "accepts a shared $name operation reference",
      ({ operation }) => {
        const sharedOperation = {
          ...operation,
        };

        expectOperationComparison(
          sharedOperation,
          sharedOperation,
          true,
        );
      },
    );
  },
);

/* =========================================================
   Different operation payloads
   ========================================================= */

describe(
  "different progress operation payloads",
  () => {
    it.each(operationComparisonCases)(
      "rejects a different $name payload",
      ({
        operation,
        differentOperation,
      }) => {
        expectOperationComparison(
          { ...operation },
          { ...differentOperation },
          false,
        );
      },
    );

    it.each(operationComparisonCases)(
      "rejects a reversed $name payload mismatch",
      ({
        operation,
        differentOperation,
      }) => {
        expectOperationComparison(
          { ...differentOperation },
          { ...operation },
          false,
        );
      },
    );
  },
);

/* =========================================================
   Complete operation discriminator matrix
   ========================================================= */

const operationDiscriminatorMatrix =
  operationComparisonCases.flatMap(
    (recordCase) =>
      operationComparisonCases.map(
        (revisionCase) => ({
          recordType: recordCase.name,

          revisionType: revisionCase.name,

          recordOperation:
            recordCase.operation,

          revisionOperation:
            revisionCase.operation,

          expectedEqual:
            recordCase.operation.type ===
            revisionCase.operation.type,
        }),
      ),
  );

describe(
  "progress operation discriminator matrix",
  () => {
    it.each(operationDiscriminatorMatrix)(
      "compares $recordType against $revisionType",
      ({
        recordOperation,
        revisionOperation,
        expectedEqual,
      }) => {
        expectOperationComparison(
          { ...recordOperation },
          { ...revisionOperation },
          expectedEqual,
        );
      },
    );
  },
);

/* =========================================================
   Observation assessment slot consistency
   ========================================================= */

describe(
  "observation assessment slot consistency",
  () => {
    it(
      "rejects different assessment slots with equal observation values",
      () => {
        expectOperationComparison(
          {
            type: "record_observation",

            value: 500,

            assessmentSlotKey:
              "2026-12-01",
          },
          {
            type: "record_observation",

            value: 500,

            assessmentSlotKey:
              "2026-12-02",
          },
          false,
        );
      },
    );

    it(
      "rejects different observation values with equal assessment slots",
      () => {
        expectOperationComparison(
          {
            type: "record_observation",

            value: 500,

            assessmentSlotKey:
              "2026-12-01",
          },
          {
            type: "record_observation",

            value: 600,

            assessmentSlotKey:
              "2026-12-01",
          },
          false,
        );
      },
    );

    it(
      "rejects differences in both observation fields",
      () => {
        expectOperationComparison(
          {
            type: "record_observation",

            value: 500,

            assessmentSlotKey:
              "2026-12-01",
          },
          {
            type: "record_observation",

            value: 600,

            assessmentSlotKey:
              "2026-12-02",
          },
          false,
        );
      },
    );

    it(
      "accepts equivalent historical assessment slots",
      () => {
        expectOperationComparison(
          {
            type: "record_observation",

            value: 500,

            assessmentSlotKey:
              "2026-11-25",
          },
          {
            type: "record_observation",

            value: 500,

            assessmentSlotKey:
              "2026-11-25",
          },
          true,
        );
      },
    );
  },
);

/* =========================================================
   Operation numerical boundaries
   ========================================================= */

const boundaryOperationCases: readonly {
  name: string;

  operation: GoalProgressOperation;
}[] = [
  {
    name: "zero numerical value",

    operation: {
      type: "set_value",
      value: 0,
    },
  },
  {
    name: "negative numerical value",

    operation: {
      type: "set_value",
      value: -500,
    },
  },
  {
    name: "maximum supported numerical value",

    operation: {
      type: "set_value",
      value: GOAL_VALIDATION_LIMITS.maximumScaledValue,
    },
  },
  {
    name: "minimum supported numerical value",

    operation: {
      type: "set_value",
      value: (-GOAL_VALIDATION_LIMITS.maximumScaledValue),
    },
  },
  {
    name: "minimum positive contribution",

    operation: {
      type: "add_contribution",
      amount: 1,
    },
  },
  {
    name: "maximum supported contribution",

    operation: {
      type: "add_contribution",
      amount: GOAL_VALIDATION_LIMITS.maximumScaledValue,
    },
  },
  {
    name: "minimum positive subtraction",

    operation: {
      type: "subtract_contribution",
      amount: 1,
    },
  },
  {
    name: "maximum supported subtraction",

    operation: {
      type: "subtract_contribution",
      amount: GOAL_VALIDATION_LIMITS.maximumScaledValue,
    },
  },
  {
    name: "zero percentage",

    operation: {
      type: "set_percentage",
      percentage: 0,
    },
  },
  {
    name: "maximum percentage",

    operation: {
      type: "set_percentage",
      percentage: 10_000,
    },
  },
  {
    name: "minimum assessment",

    operation: {
      type: "record_assessment",
      assessment: 1,
    },
  },
  {
    name: "maximum assessment",

    operation: {
      type: "record_assessment",
      assessment: 5,
    },
  },
  {
    name: "zero observation",

    operation: {
      type: "record_observation",
      value: 0,
      assessmentSlotKey: EFFECTIVE_DATE,
    },
  },
  {
    name: "negative observation",

    operation: {
      type: "record_observation",
      value: -500,
      assessmentSlotKey: EFFECTIVE_DATE,
    },
  },
  {
    name: "maximum supported observation",

    operation: {
      type: "record_observation",
      value: GOAL_VALIDATION_LIMITS.maximumScaledValue,
      assessmentSlotKey: EFFECTIVE_DATE,
    },
  },
  {
    name: "minimum supported observation",

    operation: {
      type: "record_observation",
      value: (-GOAL_VALIDATION_LIMITS.maximumScaledValue),
      assessmentSlotKey: EFFECTIVE_DATE,
    },
  },
];

describe(
  "progress operation boundary equality",
  () => {
    it.each(boundaryOperationCases)(
      "accepts equivalent $name operations",
      ({ operation }) => {
        expectOperationComparison(
          { ...operation },
          { ...operation },
          true,
        );
      },
    );

    it(
      "distinguishes adjacent maximum supported numerical values",
      () => {
        expectOperationComparison(
          {
            type: "set_value",

            value: GOAL_VALIDATION_LIMITS.maximumScaledValue,
          },
          {
            type: "set_value",

            value:
              GOAL_VALIDATION_LIMITS.maximumScaledValue - 1,
          },
          false,
        );
      },
    );

    it(
      "distinguishes adjacent minimum supported numerical values",
      () => {
        expectOperationComparison(
          {
            type: "set_value",

            value: (-GOAL_VALIDATION_LIMITS.maximumScaledValue),
          },
          {
            type: "set_value",

            value:
              (-GOAL_VALIDATION_LIMITS.maximumScaledValue) + 1,
          },
          false,
        );
      },
    );

    it(
      "distinguishes positive and negative numerical values",
      () => {
        expectOperationComparison(
          {
            type: "set_value",
            value: 500,
          },
          {
            type: "set_value",
            value: -500,
          },
          false,
        );
      },
    );

    it(
      "distinguishes percentage boundaries",
      () => {
        expectOperationComparison(
          {
            type: "set_percentage",
            percentage: 0,
          },
          {
            type: "set_percentage",
            percentage: 10_000,
          },
          false,
        );
      },
    );

    it(
      "distinguishes assessment boundaries",
      () => {
        expectOperationComparison(
          {
            type: "record_assessment",
            assessment: 1,
          },
          {
            type: "record_assessment",
            assessment: 5,
          },
          false,
        );
      },
    );

    it(
      "treats positive and negative zero as numerically equivalent",
      () => {
        expectOperationComparison(
          {
            type: "set_value",
            value: 0,
          },
          {
            type: "set_value",
            value: -0,
          },
          true,
        );
      },
    );
  },
);

/* =========================================================
   Shared payload consistency assertions
   ========================================================= */

function expectPayloadIssues(
  record: GoalProgressRecord,
  revision: GoalProgressRecordRevision,
  codes: readonly string[],
): void {
  expect(
    goalProgressRecordSchema.safeParse(record).success,
  ).toBe(true);

  expect(
    goalProgressRecordRevisionSchema.safeParse(
      revision,
    ).success,
  ).toBe(true);

  expect(
    validateGoalProgressRecordRevisionPayload(
      record,
      revision,
    ),
  ).toEqual({
    valid: codes.length === 0,

    issues: codes.map((code) => ({
      code,

      recordId: record.id,

      revisionId: revision.id,

      revision: revision.revision,
    })),
  });
}

/* =========================================================
   Measurement revision consistency
   ========================================================= */

describe(
  "progress measurement revision consistency",
  () => {
    it.each([
      [1, 1],
      [2, 2],
      [10, 10],
      [100, 100],
    ])(
      "accepts matching measurement revisions %i and %i",
      (recordRevision, historicalRevision) => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        record.measurementRevision =
          recordRevision;

        revision.measurementRevision =
          historicalRevision;

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );

    it.each([
      [1, 2],
      [2, 1],
      [5, 10],
      [10, 5],
    ])(
      "rejects different measurement revisions %i and %i",
      (recordRevision, historicalRevision) => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        record.measurementRevision =
          recordRevision;

        revision.measurementRevision =
          historicalRevision;

        expectPayloadIssues(
          record,
          revision,
          ["measurement_revision_mismatch"],
        );
      },
    );

    it(
      "keeps measurement revisions independent of record version",
      () => {
        const {
          record,
          revision,
        } = createCorrectedFixture();

        record.version = 10;

        record.measurementRevision = 5;

        revision.measurementRevision = 5;

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "keeps measurement revisions independent of historical revision numbers",
      () => {
        const {
          record,
          revision,
        } = createCorrectedFixture();

        record.measurementRevision = 7;

        revision.measurementRevision = 7;

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );
  },
);

/* =========================================================
   Effective calendar date consistency
   ========================================================= */

describe(
  "progress effective date consistency",
  () => {
    it.each([
      "2026-12-01",
      "2026-11-30",
      "2026-01-01",
      "2024-02-29",
      "2027-01-01",
    ])(
      "accepts matching effective dates of %s",
      (date) => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        record.effectiveDateKey = date;

        revision.effectiveDateKey = date;

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );

    it.each([
      ["2026-12-01", "2026-12-02"],
      ["2026-12-02", "2026-12-01"],
      ["2026-11-30", "2026-12-01"],
      ["2026-12-31", "2027-01-01"],
      ["2024-02-28", "2024-02-29"],
    ])(
      "rejects different effective dates %s and %s",
      (recordDate, revisionDate) => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        record.effectiveDateKey =
          recordDate;

        revision.effectiveDateKey =
          revisionDate;

        expectPayloadIssues(
          record,
          revision,
          ["effective_date_mismatch"],
        );
      },
    );

    it(
      "accepts a matching corrected historical date",
      () => {
        const {
          record,
          revision,
        } = createCorrectedFixture();

        expect(
          record.effectiveDateKey,
        ).not.toBe(EFFECTIVE_DATE);

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "rejects a record retaining its previous effective date after correction",
      () => {
        const {
          record,
          revision,
        } = createCorrectedFixture();

        record.effectiveDateKey =
          EFFECTIVE_DATE;

        expectPayloadIssues(
          record,
          revision,
          ["effective_date_mismatch"],
        );
      },
    );
  },
);

/* =========================================================
   Progress record status consistency
   ========================================================= */

describe(
  "progress record status consistency",
  () => {
    it.each(validFixtureCases)(
      "accepts the matching status of a $name",
      ({ create }) => {
        const {
          record,
          revision,
        } = create();

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "rejects an effective record paired with a void revision",
      () => {
        const {
          record,
        } = createCorrectedFixture();

        const {
          revision,
        } = createVoidedFixture();

        revision.operation = {
          ...record.operation,
        };

        revision.effectiveDateKey =
          record.effectiveDateKey;

        revision.notesId =
          record.notesId;

        expectPayloadIssues(
          record,
          revision,
          ["status_mismatch"],
        );
      },
    );

    it(
      "rejects a voided record paired with an effective correction revision",
      () => {
        const {
          record,
        } = createVoidedFixture();

        const {
          revision,
        } = createCorrectedFixture();

        revision.operation = {
          ...record.operation,
        };

        revision.effectiveDateKey =
          record.effectiveDateKey;

        delete revision.notesId;

        expectPayloadIssues(
          record,
          revision,
          ["status_mismatch"],
        );
      },
    );

    it(
      "rejects a voided record paired with an effective restore revision",
      () => {
        const {
          record,
        } = createVoidedFixture();

        const {
          revision,
        } = createRestoredFixture();

        expectPayloadIssues(
          record,
          revision,
          ["status_mismatch"],
        );
      },
    );

    it(
      "rejects a restored record paired with a void revision",
      () => {
        const {
          record,
        } = createRestoredFixture();

        const {
          revision,
        } = createVoidedFixture();

        expectPayloadIssues(
          record,
          revision,
          ["status_mismatch"],
        );
      },
    );
  },
);

/* =========================================================
   Optional notes reference consistency
   ========================================================= */

interface ProgressNotesComparisonCase {
  name: string;

  recordNotes: string | undefined;

  revisionNotes: string | undefined;

  expectedEqual: boolean;
}

const notesComparisonCases:
  readonly ProgressNotesComparisonCase[] = [
    {
      name: "both absent",

      recordNotes: undefined,

      revisionNotes: undefined,

      expectedEqual: true,
    },
    {
      name: "matching identifiers",

      recordNotes: "notes-1",

      revisionNotes: "notes-1",

      expectedEqual: true,
    },
    {
      name: "different identifiers",

      recordNotes: "notes-1",

      revisionNotes: "notes-2",

      expectedEqual: false,
    },
    {
      name: "reversed different identifiers",

      recordNotes: "notes-2",

      revisionNotes: "notes-1",

      expectedEqual: false,
    },
    {
      name: "record notes only",

      recordNotes: "notes-1",

      revisionNotes: undefined,

      expectedEqual: false,
    },
    {
      name: "revision notes only",

      recordNotes: undefined,

      revisionNotes: "notes-1",

      expectedEqual: false,
    },
  ];

describe(
  "progress notes reference consistency",
  () => {
    it.each(notesComparisonCases)(
      "evaluates notes references when $name",
      ({
        recordNotes,
        revisionNotes,
        expectedEqual,
      }) => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        if (recordNotes === undefined) {
          delete record.notesId;
        } else {
          record.notesId = recordNotes;
        }

        if (revisionNotes === undefined) {
          delete revision.notesId;
        } else {
          revision.notesId = revisionNotes;
        }

        expectPayloadIssues(
          record,
          revision,
          expectedEqual
            ? []
            : ["notes_mismatch"],
        );
      },
    );

    it(
      "accepts matching notes after correction",
      () => {
        const {
          record,
          revision,
        } = createCorrectedFixture();

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "accepts notes removed by a correction",
      () => {
        const {
          record,
          revision,
        } = createCorrectedFixture();

        delete record.notesId;

        delete revision.notesId;

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "rejects stale notes retained by the authoritative record",
      () => {
        const {
          record,
          revision,
        } = createCorrectedFixture();

        record.notesId = "notes-1";

        expectPayloadIssues(
          record,
          revision,
          ["notes_mismatch"],
        );
      },
    );

    it(
      "rejects stale notes retained by the current revision",
      () => {
        const {
          record,
          revision,
        } = createCorrectedFixture();

        revision.notesId = "notes-1";

        expectPayloadIssues(
          record,
          revision,
          ["notes_mismatch"],
        );
      },
    );

    it(
      "does not confuse revision reasons with notes references",
      () => {
        const {
          record,
          revision,
        } = createCorrectedFixture();

        revision.reasonId =
          "independent-reason";

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );
  },
);

/* =========================================================
   Combined payload consistency violations
   ========================================================= */

describe(
  "combined progress payload consistency violations",
  () => {
    it(
      "reports measurement and effective date mismatches together",
      () => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        revision.measurementRevision = 2;

        revision.effectiveDateKey =
          "2026-11-30";

        expectPayloadIssues(
          record,
          revision,
          [
            "measurement_revision_mismatch",
            "effective_date_mismatch",
          ],
        );
      },
    );

    it(
      "reports operation and notes mismatches together",
      () => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        revision.operation = {
          type: "set_value",

          value: 900,
        };

        revision.notesId = "notes-other";

        expectPayloadIssues(
          record,
          revision,
          [
            "operation_mismatch",
            "notes_mismatch",
          ],
        );
      },
    );

    it(
      "reports all five payload violations in deterministic order",
      () => {
        const {
          record,
        } = createCorrectedFixture();

        const {
          revision,
        } = createVoidedFixture();

        revision.measurementRevision = 2;

        revision.effectiveDateKey =
          "2026-12-02";

        revision.operation = {
          type: "set_percentage",

          percentage: 8_000,
        };

        revision.notesId = "notes-other";

        expectPayloadIssues(
          record,
          revision,
          [
            "measurement_revision_mismatch",
            "effective_date_mismatch",
            "operation_mismatch",
            "status_mismatch",
            "notes_mismatch",
          ],
        );
      },
    );

    it(
      "reports one operation issue for multiple observation field differences",
      () => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        record.operation = {
          type: "record_observation",

          value: 500,

          assessmentSlotKey:
            "2026-12-01",
        };

        revision.operation = {
          type: "record_observation",

          value: 900,

          assessmentSlotKey:
            "2026-12-02",
        };

        expectPayloadIssues(
          record,
          revision,
          ["operation_mismatch"],
        );
      },
    );
  },
);

/* =========================================================
   Payload validation responsibility isolation
   ========================================================= */

describe(
  "progress payload validation responsibility isolation",
  () => {
    it(
      "does not evaluate record identity",
      () => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        record.id = "record-other";

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "does not evaluate ownership",
      () => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        revision.userId = "user-other";

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "does not evaluate goal association",
      () => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        revision.goalId = "goal-other";

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "does not evaluate historical record references",
      () => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        revision.recordId = "record-other";

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "does not evaluate current revision references",
      () => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        record.version = 2;

        record.currentRevision = 2;

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "does not evaluate timestamp chronology",
      () => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        revision.createdAt = UPDATED_AT;

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "does not impose equality between operation identifiers",
      () => {
        const {
          record,
          revision,
        } = createCorrectedFixture();

        expect(record.operationId).not.toBe(
          revision.operationId,
        );

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "does not evaluate record sequence numbers",
      () => {
        const {
          record,
          revision,
        } = createOriginalFixture();

        record.sequence = 100;

        expectPayloadIssues(
          record,
          revision,
          [],
        );
      },
    );
  },
);

/* =========================================================
   Shared timestamp consistency assertions
   ========================================================= */

function expectTimestampIssues(
  record: GoalProgressRecord,
  revision: GoalProgressRecordRevision,
  codes: readonly string[],
): void {
  expect(
    goalProgressRecordSchema.safeParse(record).success,
  ).toBe(true);

  expect(
    goalProgressRecordRevisionSchema.safeParse(
      revision,
    ).success,
  ).toBe(true);

  expect(
    validateGoalProgressRecordRevisionTimestamps(
      record,
      revision,
    ),
  ).toEqual({
    valid: codes.length === 0,

    issues: codes.map((code) => ({
      code,

      recordId: record.id,

      revisionId: revision.id,

      revision: revision.revision,
    })),
  });
}

/* =========================================================
   Shared timestamp boundaries
   ========================================================= */

const BEFORE_CREATION =
  "2026-12-01T09:59:59.999Z";

const AFTER_CREATION =
  "2026-12-01T10:00:00.001Z";

const BEFORE_UPDATE =
  "2026-12-05T09:59:59.999Z";

const AFTER_UPDATE =
  "2026-12-05T10:00:00.001Z";

/* =========================================================
   Original revision timestamp consistency
   ========================================================= */

describe(
  "original progress revision timestamp consistency",
  () => {
    it(
      "accepts identical original creation timestamps",
      () => {
        const { record, revision } =
          createOriginalFixture();

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "accepts original creation when the record was updated later",
      () => {
        const { record, revision } =
          createOriginalFixture();

        record.updatedAt = UPDATED_AT;

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "rejects an original revision created one millisecond later",
      () => {
        const { record, revision } =
          createOriginalFixture();

        record.updatedAt = UPDATED_AT;

        revision.createdAt = AFTER_CREATION;

        expectTimestampIssues(
          record,
          revision,
          [
            "original_revision_timestamp_mismatch",
          ],
        );
      },
    );

    it(
      "rejects an original revision created before the record",
      () => {
        const { record, revision } =
          createOriginalFixture();

        revision.createdAt = BEFORE_CREATION;

        expectTimestampIssues(
          record,
          revision,
          [
            "original_revision_timestamp_mismatch",
            "revision_before_record_creation",
          ],
        );
      },
    );

    it(
      "rejects an original revision created after the record update",
      () => {
        const { record, revision } =
          createOriginalFixture();

        record.updatedAt = UPDATED_AT;

        revision.createdAt = AFTER_UPDATE;

        expectTimestampIssues(
          record,
          revision,
          [
            "original_revision_timestamp_mismatch",
            "revision_after_record_update",
          ],
        );
      },
    );

    it(
      "compares equivalent timestamp representations",
      () => {
        const { record, revision } =
          createOriginalFixture();

        revision.createdAt =
          "2026-12-01T10:00:00Z";

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );
  },
);

/* =========================================================
   Revision lifetime boundaries
   ========================================================= */

const revisionLifetimeCases = [
  {
    name: "exactly at record creation",

    timestamp: CREATED_AT,

    codes: [],
  },
  {
    name: "one millisecond after creation",

    timestamp: AFTER_CREATION,

    codes: [],
  },
  {
    name: "within the record lifetime",

    timestamp: CORRECTED_AT,

    codes: [],
  },
  {
    name: "one millisecond before update",

    timestamp: BEFORE_UPDATE,

    codes: [],
  },
  {
    name: "exactly at record update",

    timestamp: UPDATED_AT,

    codes: [],
  },
  {
    name: "one millisecond before creation",

    timestamp: BEFORE_CREATION,

    codes: [
      "revision_before_record_creation",
    ],
  },
  {
    name: "one millisecond after update",

    timestamp: AFTER_UPDATE,

    codes: [
      "revision_after_record_update",
    ],
  },
];

describe(
  "progress revision lifetime boundaries",
  () => {
    it.each(revisionLifetimeCases)(
      "evaluates a correction created $name",
      ({ timestamp, codes }) => {
        const { record, revision } =
          createCorrectedFixture();

        record.updatedAt = UPDATED_AT;

        revision.createdAt = timestamp;

        expectTimestampIssues(
          record,
          revision,
          codes,
        );
      },
    );

    it.each(revisionLifetimeCases)(
      "evaluates a restoration created $name",
      ({ timestamp, codes }) => {
        const { record, revision } =
          createRestoredFixture();

        record.updatedAt = UPDATED_AT;

        revision.createdAt = timestamp;

        expectTimestampIssues(
          record,
          revision,
          codes,
        );
      },
    );

    it(
      "accepts a correction sharing the original creation timestamp",
      () => {
        const { record, revision } =
          createCorrectedFixture();

        record.updatedAt = CREATED_AT;

        revision.createdAt = CREATED_AT;

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "accepts a restoration sharing the original creation timestamp",
      () => {
        const { record, revision } =
          createRestoredFixture();

        record.updatedAt = CREATED_AT;

        revision.createdAt = CREATED_AT;

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );
  },
);

/* =========================================================
   Effective calendar date independence
   ========================================================= */

describe(
  "progress timestamp and effective date independence",
  () => {
    it.each([
      "2024-02-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-05",
      "2027-01-01",
    ])(
      "accepts an independent effective date of %s",
      (date) => {
        const { record, revision } =
          createOriginalFixture();

        record.effectiveDateKey = date;

        revision.effectiveDateKey = date;

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "does not evaluate differing effective dates",
      () => {
        const { record, revision } =
          createOriginalFixture();

        revision.effectiveDateKey =
          "2026-11-25";

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );
  },
);

/* =========================================================
   Void timestamp consistency
   ========================================================= */

describe(
  "progress void timestamp consistency",
  () => {
    it(
      "accepts matching void timestamps",
      () => {
        const { record, revision } =
          createVoidedFixture();

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "accepts a record update occurring after the void",
      () => {
        const { record, revision } =
          createVoidedFixture();

        record.updatedAt = UPDATED_AT;

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "accepts a void at the record creation boundary",
      () => {
        const { record, revision } =
          createVoidedFixture();

        record.voidedAt = CREATED_AT;

        revision.createdAt = CREATED_AT;

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "accepts a void at the record update boundary",
      () => {
        const { record, revision } =
          createVoidedFixture();

        record.updatedAt = UPDATED_AT;

        record.voidedAt = UPDATED_AT;

        revision.createdAt = UPDATED_AT;

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "accepts equivalent serialized void timestamps",
      () => {
        const { record, revision } =
          createVoidedFixture();

        revision.createdAt =
          "2026-12-03T10:00:00Z";

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it.each([
      "2026-12-03T09:59:59.999Z",
      "2026-12-03T10:00:00.001Z",
      CORRECTED_AT,
      RESTORED_AT,
    ])(
      "rejects a mismatched void revision timestamp of %s",
      (timestamp) => {
        const { record, revision } =
          createVoidedFixture();

        record.updatedAt = UPDATED_AT;

        revision.createdAt = timestamp;

        expectTimestampIssues(
          record,
          revision,
          ["void_timestamp_mismatch"],
        );
      },
    );

    it(
      "reports a void revision preceding record creation",
      () => {
        const { record, revision } =
          createVoidedFixture();

        revision.createdAt = BEFORE_CREATION;

        expectTimestampIssues(
          record,
          revision,
          [
            "revision_before_record_creation",
            "void_timestamp_mismatch",
          ],
        );
      },
    );

    it(
      "reports a void revision exceeding record update",
      () => {
        const { record, revision } =
          createVoidedFixture();

        record.updatedAt = UPDATED_AT;

        revision.createdAt = AFTER_UPDATE;

        expectTimestampIssues(
          record,
          revision,
          [
            "revision_after_record_update",
            "void_timestamp_mismatch",
          ],
        );
      },
    );

    it(
      "defensively rejects a missing authoritative void timestamp",
      () => {
        const { record, revision } =
          createVoidedFixture();

        delete record.voidedAt;

        // Deliberately violates the individual schema
        // prerequisite to exercise defensive handling.
        expect(
          goalProgressRecordSchema.safeParse(
            record,
          ).success,
        ).toBe(false);

        expect(
          validateGoalProgressRecordRevisionTimestamps(
            record,
            revision,
          ),
        ).toEqual({
          valid: false,

          issues: [
            {
              code: "void_timestamp_mismatch",

              recordId: record.id,

              revisionId: revision.id,

              revision: revision.revision,
            },
          ],
        });
      },
    );
  },
);

/* =========================================================
   Restoration timestamp consistency
   ========================================================= */

describe(
  "progress restoration timestamp consistency",
  () => {
    it(
      "accepts an effective restored record without a void timestamp",
      () => {
        const { record, revision } =
          createRestoredFixture();

        expect(record.voidedAt).toBeUndefined();

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "accepts a restoration followed by a later record update",
      () => {
        const { record, revision } =
          createRestoredFixture();

        record.updatedAt = UPDATED_AT;

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "rejects a restoration exceeding the record update",
      () => {
        const { record, revision } =
          createRestoredFixture();

        revision.createdAt = UPDATED_AT;

        expectTimestampIssues(
          record,
          revision,
          ["revision_after_record_update"],
        );
      },
    );

    it(
      "does not impose a void timestamp on a restored record",
      () => {
        const { record, revision } =
          createRestoredFixture();

        expect(
          goalProgressRecordSchema.safeParse(
            record,
          ).success,
        ).toBe(true);

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );
  },
);

/* =========================================================
   Timestamp validation responsibility isolation
   ========================================================= */

describe(
  "progress timestamp validation responsibility isolation",
  () => {
    it(
      "does not evaluate record identity",
      () => {
        const { record, revision } =
          createOriginalFixture();

        record.id = "record-other";

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "does not evaluate revision ownership",
      () => {
        const { record, revision } =
          createOriginalFixture();

        revision.userId = "user-other";

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "does not evaluate goal association",
      () => {
        const { record, revision } =
          createOriginalFixture();

        revision.goalId = "goal-other";

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "does not evaluate measurement revision references",
      () => {
        const { record, revision } =
          createOriginalFixture();

        revision.measurementRevision = 2;

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "does not evaluate operation payload differences",
      () => {
        const { record, revision } =
          createOriginalFixture();

        revision.operation = {
          type: "set_value",

          value: 900,
        };

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "does not evaluate notes reference differences",
      () => {
        const { record, revision } =
          createOriginalFixture();

        revision.notesId = "notes-other";

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "does not evaluate current revision references",
      () => {
        const { record, revision } =
          createCorrectedFixture();

        record.version = 3;

        record.currentRevision = 3;

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "leaves an effective record and void revision status mismatch to payload validation",
      () => {
        const { record } =
          createCorrectedFixture();

        const { revision } =
          createVoidedFixture();

        record.updatedAt = UPDATED_AT;

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );

    it(
      "leaves a voided record and effective revision status mismatch to payload validation",
      () => {
        const { record } =
          createVoidedFixture();

        const { revision } =
          createCorrectedFixture();

        expectTimestampIssues(
          record,
          revision,
          [],
        );
      },
    );
  },
);

/* =========================================================
   Combined validation assertion helper
   ========================================================= */

function expectCombinedIssues(
  fixture: ProgressIntegrityFixture,
  codes: readonly string[],
): void {
  const {
    record,
    revision,
    context,
  } = fixture;

  expect(
    goalProgressRecordSchema.safeParse(record).success,
  ).toBe(true);

  expect(
    goalProgressRecordRevisionSchema.safeParse(
      revision,
    ).success,
  ).toBe(true);

  const result =
    validateGoalProgressRecordRevisionConsistency(
      record,
      revision,
      context,
    );

  expect(result.valid).toBe(
    codes.length === 0,
  );

  expect(
    result.issues.map((issue) => issue.code),
  ).toEqual(codes);

  expect(result.issues).toEqual([
    ...validateGoalProgressRecordRevisionIdentity(
      record,
      revision,
      context,
    ).issues,

    ...validateGoalProgressRecordRevisionPayload(
      record,
      revision,
    ).issues,

    ...validateGoalProgressRecordRevisionTimestamps(
      record,
      revision,
    ).issues,
  ]);
}

/* =========================================================
   Combined validation failure isolation
   ========================================================= */

describe(
  "combined progress integrity failure isolation",
  () => {
    it(
      "rejects an isolated record identity mismatch",
      () => {
        const fixture = createOriginalFixture();

        fixture.record.id = "record-other";

        expectCombinedIssues(
          fixture,
          ["record_identity_mismatch"],
        );
      },
    );

    it(
      "rejects an isolated revision ownership mismatch",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.userId = "user-other";

        expectCombinedIssues(
          fixture,
          ["revision_ownership_mismatch"],
        );
      },
    );

    it(
      "rejects an isolated measurement revision mismatch",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.measurementRevision = 2;

        expectCombinedIssues(
          fixture,
          ["measurement_revision_mismatch"],
        );
      },
    );

    it(
      "rejects an isolated effective date mismatch",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.effectiveDateKey =
          "2026-11-25";

        expectCombinedIssues(
          fixture,
          ["effective_date_mismatch"],
        );
      },
    );

    it(
      "rejects an isolated operation mismatch",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.operation = {
          type: "set_value",
          value: 900,
        };

        expectCombinedIssues(
          fixture,
          ["operation_mismatch"],
        );
      },
    );

    it(
      "rejects an isolated notes mismatch",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.notesId = "notes-other";

        expectCombinedIssues(
          fixture,
          ["notes_mismatch"],
        );
      },
    );

    it(
      "rejects an isolated original timestamp mismatch",
      () => {
        const fixture = createOriginalFixture();

        fixture.record.updatedAt = UPDATED_AT;

        fixture.revision.createdAt =
          AFTER_CREATION;

        expectCombinedIssues(
          fixture,
          ["original_revision_timestamp_mismatch"],
        );
      },
    );

    it(
      "rejects an isolated revision chronology mismatch",
      () => {
        const fixture = createCorrectedFixture();

        fixture.revision.createdAt =
          BEFORE_CREATION;

        expectCombinedIssues(
          fixture,
          ["revision_before_record_creation"],
        );
      },
    );

    it(
      "rejects an isolated void timestamp mismatch",
      () => {
        const fixture = createVoidedFixture();

        fixture.revision.createdAt =
          CORRECTED_AT;

        expectCombinedIssues(
          fixture,
          ["void_timestamp_mismatch"],
        );
      },
    );
  },
);

/* =========================================================
   Cross-component failure aggregation
   ========================================================= */

describe(
  "combined progress integrity failure aggregation",
  () => {
    it(
      "aggregates identity and payload failures",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.userId = "user-other";

        fixture.revision.notesId = "notes-other";

        expectCombinedIssues(
          fixture,
          [
            "revision_ownership_mismatch",
            "notes_mismatch",
          ],
        );
      },
    );

    it(
      "aggregates identity and timestamp failures",
      () => {
        const fixture = createCorrectedFixture();

        fixture.revision.goalId = "goal-other";

        fixture.revision.createdAt =
          BEFORE_CREATION;

        expectCombinedIssues(
          fixture,
          [
            "revision_goal_mismatch",
            "revision_before_record_creation",
          ],
        );
      },
    );

    it(
      "aggregates payload and timestamp failures",
      () => {
        const fixture = createCorrectedFixture();

        fixture.revision.measurementRevision = 2;

        fixture.revision.createdAt =
          AFTER_UPDATE;

        expectCombinedIssues(
          fixture,
          [
            "measurement_revision_mismatch",
            "revision_after_record_update",
          ],
        );
      },
    );

    it(
      "aggregates failures across all three components",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.userId = "user-other";

        fixture.revision.operation = {
          type: "set_value",
          value: 900,
        };

        fixture.revision.createdAt =
          BEFORE_CREATION;

        expectCombinedIssues(
          fixture,
          [
            "revision_ownership_mismatch",
            "operation_mismatch",
            "original_revision_timestamp_mismatch",
            "revision_before_record_creation",
          ],
        );
      },
    );

    it(
      "reports extensive simultaneous violations in deterministic order",
      () => {
        const fixture = createCorrectedFixture();

        fixture.record.id = "record-other";

        fixture.record.userId = "user-other";

        fixture.record.goalId = "goal-other";

        fixture.revision = createRevision({
          id: "revision-3",

          recordId: "record-unrelated",

          userId: "user-unrelated",

          goalId: "goal-unrelated",

          revision: 3,

          revisionType: "void",

          status: "voided",

          measurementRevision: 2,

          effectiveDateKey: "2026-12-05",

          operation: {
            type: "set_percentage",
            percentage: 8_000,
          },

          notesId: "notes-unrelated",

          createdAt: AFTER_UPDATE,
        });

        expectCombinedIssues(
          fixture,
          [
            "record_identity_mismatch",
            "record_ownership_mismatch",
            "record_goal_mismatch",
            "revision_record_mismatch",
            "revision_ownership_mismatch",
            "revision_goal_mismatch",
            "current_revision_mismatch",
            "measurement_revision_mismatch",
            "effective_date_mismatch",
            "operation_mismatch",
            "status_mismatch",
            "notes_mismatch",
            "revision_after_record_update",
          ],
        );
      },
    );

    it(
      "preserves diagnostic identifiers across validation components",
      () => {
        const fixture = createCorrectedFixture();

        fixture.record.id = "record-other";

        fixture.revision.recordId =
          "record-unrelated";

        fixture.revision.notesId =
          "notes-other";

        fixture.revision.createdAt =
          BEFORE_CREATION;

        const result =
          validateGoalProgressRecordRevisionConsistency(
            fixture.record,
            fixture.revision,
            fixture.context,
          );

        expect(result).toEqual({
          valid: false,

          issues: [
            {
              code: "record_identity_mismatch",
              recordId: "record-other",
            },
            {
              code: "revision_record_mismatch",
              recordId: "record-unrelated",
              revisionId: "revision-2",
              revision: 2,
            },
            {
              code: "notes_mismatch",
              recordId: "record-other",
              revisionId: "revision-2",
              revision: 2,
            },
            {
              code: "revision_before_record_creation",
              recordId: "record-other",
              revisionId: "revision-2",
              revision: 2,
            },
          ],
        });
      },
    );
  },
);

/* =========================================================
   Shared immutable fixture helper
   ========================================================= */

function freezeIntegrityFixture(
  fixture: ProgressIntegrityFixture,
): ProgressIntegrityFixture {
  Object.freeze(fixture.record.operation);

  Object.freeze(fixture.revision.operation);

  Object.freeze(fixture.record);

  Object.freeze(fixture.revision);

  Object.freeze(fixture.context);

  return Object.freeze(fixture);
}

/* =========================================================
   Successful validation immutability
   ========================================================= */

describe(
  "successful progress integrity validation immutability",
  () => {
    it.each(validFixtureCases)(
      "does not mutate a valid $name",
      ({ create }) => {
        const fixture = create();

        const snapshot =
          structuredClone(fixture);

        freezeIntegrityFixture(fixture);

        expect(
          validateGoalProgressRecordRevisionIdentity(
            fixture.record,
            fixture.revision,
            fixture.context,
          ).valid,
        ).toBe(true);

        expect(
          validateGoalProgressRecordRevisionPayload(
            fixture.record,
            fixture.revision,
          ).valid,
        ).toBe(true);

        expect(
          validateGoalProgressRecordRevisionTimestamps(
            fixture.record,
            fixture.revision,
          ).valid,
        ).toBe(true);

        expect(
          validateGoalProgressRecordRevisionConsistency(
            fixture.record,
            fixture.revision,
            fixture.context,
          ).valid,
        ).toBe(true);

        expect(fixture).toEqual(snapshot);
      },
    );

    it.each(operationComparisonCases)(
      "does not mutate frozen $name operation payloads",
      ({ operation }) => {
        const fixture = createOriginalFixture();

        fixture.record.operation = {
          ...operation,
        };

        fixture.revision.operation = {
          ...operation,
        };

        const snapshot =
          structuredClone(fixture);

        freezeIntegrityFixture(fixture);

        expect(
          validateGoalProgressRecordRevisionConsistency(
            fixture.record,
            fixture.revision,
            fixture.context,
          ).valid,
        ).toBe(true);

        expect(fixture).toEqual(snapshot);
      },
    );
  },
);

/* =========================================================
   Failed validation immutability
   ========================================================= */

describe(
  "failed progress integrity validation immutability",
  () => {
    it(
      "does not mutate documents during identity rejection",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.userId = "user-other";

        const snapshot =
          structuredClone(fixture);

        freezeIntegrityFixture(fixture);

        expect(
          validateGoalProgressRecordRevisionIdentity(
            fixture.record,
            fixture.revision,
            fixture.context,
          ).valid,
        ).toBe(false);

        expect(fixture).toEqual(snapshot);
      },
    );

    it(
      "does not mutate documents during payload rejection",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.operation = {
          type: "set_value",
          value: 900,
        };

        const snapshot =
          structuredClone(fixture);

        freezeIntegrityFixture(fixture);

        expect(
          validateGoalProgressRecordRevisionPayload(
            fixture.record,
            fixture.revision,
          ).valid,
        ).toBe(false);

        expect(fixture).toEqual(snapshot);
      },
    );

    it(
      "does not mutate documents during timestamp rejection",
      () => {
        const fixture = createVoidedFixture();

        fixture.revision.createdAt =
          BEFORE_CREATION;

        const snapshot =
          structuredClone(fixture);

        freezeIntegrityFixture(fixture);

        expect(
          validateGoalProgressRecordRevisionTimestamps(
            fixture.record,
            fixture.revision,
          ).valid,
        ).toBe(false);

        expect(fixture).toEqual(snapshot);
      },
    );

    it(
      "does not mutate documents during combined rejection",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.userId = "user-other";

        fixture.revision.notesId = "notes-other";

        fixture.revision.createdAt =
          BEFORE_CREATION;

        const snapshot =
          structuredClone(fixture);

        freezeIntegrityFixture(fixture);

        expect(
          validateGoalProgressRecordRevisionConsistency(
            fixture.record,
            fixture.revision,
            fixture.context,
          ).valid,
        ).toBe(false);

        expect(fixture).toEqual(snapshot);
      },
    );
  },
);

/* =========================================================
   Deterministic validation results
   ========================================================= */

describe(
  "deterministic progress integrity validation",
  () => {
    it.each(validFixtureCases)(
      "returns consistent results for repeated validation of a $name",
      ({ create }) => {
        const fixture = create();

        const first =
          validateGoalProgressRecordRevisionConsistency(
            fixture.record,
            fixture.revision,
            fixture.context,
          );

        for (let index = 0; index < 10; index++) {
          expect(
            validateGoalProgressRecordRevisionConsistency(
              fixture.record,
              fixture.revision,
              fixture.context,
            ),
          ).toEqual(first);
        }
      },
    );

    it(
      "returns consistent diagnostics for repeated invalid validation",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.userId = "user-other";

        fixture.revision.notesId = "notes-other";

        fixture.revision.createdAt =
          BEFORE_CREATION;

        const first =
          validateGoalProgressRecordRevisionConsistency(
            fixture.record,
            fixture.revision,
            fixture.context,
          );

        expect(first.valid).toBe(false);

        for (let index = 0; index < 10; index++) {
          expect(
            validateGoalProgressRecordRevisionConsistency(
              fixture.record,
              fixture.revision,
              fixture.context,
            ),
          ).toEqual(first);
        }
      },
    );

    it(
      "does not retain failures from previous validation calls",
      () => {
        const invalid = createOriginalFixture();

        invalid.revision.userId = "user-other";

        expect(
          validateGoalProgressRecordRevisionConsistency(
            invalid.record,
            invalid.revision,
            invalid.context,
          ).valid,
        ).toBe(false);

        const valid = createOriginalFixture();

        expect(
          validateGoalProgressRecordRevisionConsistency(
            valid.record,
            valid.revision,
            valid.context,
          ),
        ).toEqual({
          valid: true,
          issues: [],
        });
      },
    );

    it(
      "reevaluates documents after an inconsistency is repaired",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.userId = "user-other";

        expect(
          validateGoalProgressRecordRevisionConsistency(
            fixture.record,
            fixture.revision,
            fixture.context,
          ).valid,
        ).toBe(false);

        fixture.revision.userId =
          fixture.context.userId;

        expect(
          validateGoalProgressRecordRevisionConsistency(
            fixture.record,
            fixture.revision,
            fixture.context,
          ).valid,
        ).toBe(true);
      },
    );

    it(
      "returns independent successful result objects",
      () => {
        const fixture = createOriginalFixture();

        const first =
          validateGoalProgressRecordRevisionConsistency(
            fixture.record,
            fixture.revision,
            fixture.context,
          );

        const second =
          validateGoalProgressRecordRevisionConsistency(
            fixture.record,
            fixture.revision,
            fixture.context,
          );

        expect(first).toEqual(second);

        expect(first).not.toBe(second);

        expect(first.issues).not.toBe(
          second.issues,
        );
      },
    );

    it(
      "returns independent failure diagnostics",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.userId = "user-other";

        const first =
          validateGoalProgressRecordRevisionConsistency(
            fixture.record,
            fixture.revision,
            fixture.context,
          );

        const second =
          validateGoalProgressRecordRevisionConsistency(
            fixture.record,
            fixture.revision,
            fixture.context,
          );

        expect(first.valid).toBe(false);

        expect(second.valid).toBe(false);

        expect(first).toEqual(second);

        expect(first).not.toBe(second);

        expect(first.issues).not.toBe(
          second.issues,
        );

        expect(first.issues[0]).not.toBe(
          second.issues[0],
        );
      },
    );
  },
);

/* =========================================================
   Runtime schema integration
   ========================================================= */

describe(
  "progress integrity runtime schema integration",
  () => {
    it.each(validFixtureCases)(
      "accepts parsed runtime documents for a $name",
      ({ create }) => {
        const fixture = create();

        const record =
          goalProgressRecordSchema.parse(
            fixture.record,
          );

        const revision =
          goalProgressRecordRevisionSchema.parse(
            fixture.revision,
          );

        expect(
          validateGoalProgressRecordRevisionConsistency(
            record,
            revision,
            fixture.context,
          ),
        ).toEqual({
          valid: true,
          issues: [],
        });
      },
    );

    it.each(operationComparisonCases)(
      "accepts parsed $name operation payloads",
      ({ operation }) => {
        const fixture = createOriginalFixture();

        fixture.record.operation = {
          ...operation,
        };

        fixture.revision.operation = {
          ...operation,
        };

        const record =
          goalProgressRecordSchema.parse(
            fixture.record,
          );

        const revision =
          goalProgressRecordRevisionSchema.parse(
            fixture.revision,
          );

        expect(
          validateGoalProgressRecordRevisionConsistency(
            record,
            revision,
            fixture.context,
          ).valid,
        ).toBe(true);
      },
    );

    it(
      "rejects individually valid documents belonging to the wrong user",
      () => {
        const fixture = createOriginalFixture();

        fixture.record.userId = "user-other";

        fixture.revision.userId = "user-other";

        const record =
          goalProgressRecordSchema.parse(
            fixture.record,
          );

        const revision =
          goalProgressRecordRevisionSchema.parse(
            fixture.revision,
          );

        const result =
          validateGoalProgressRecordRevisionConsistency(
            record,
            revision,
            fixture.context,
          );

        expect(result.valid).toBe(false);

        expect(
          result.issues.map((issue) => issue.code),
        ).toEqual([
          "record_ownership_mismatch",
          "revision_ownership_mismatch",
        ]);
      },
    );

    it(
      "rejects individually valid documents with inconsistent payloads",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.operation = {
          type: "set_value",
          value: 900,
        };

        const record =
          goalProgressRecordSchema.parse(
            fixture.record,
          );

        const revision =
          goalProgressRecordRevisionSchema.parse(
            fixture.revision,
          );

        const result =
          validateGoalProgressRecordRevisionConsistency(
            record,
            revision,
            fixture.context,
          );

        expect(result.valid).toBe(false);

        expect(
          result.issues.map((issue) => issue.code),
        ).toEqual([
          "operation_mismatch",
        ]);
      },
    );

    it(
      "rejects individually valid documents with inconsistent timestamps",
      () => {
        const fixture = createOriginalFixture();

        fixture.revision.createdAt =
          BEFORE_CREATION;

        const record =
          goalProgressRecordSchema.parse(
            fixture.record,
          );

        const revision =
          goalProgressRecordRevisionSchema.parse(
            fixture.revision,
          );

        const result =
          validateGoalProgressRecordRevisionConsistency(
            record,
            revision,
            fixture.context,
          );

        expect(result.valid).toBe(false);

        expect(
          result.issues.map((issue) => issue.code),
        ).toEqual([
          "original_revision_timestamp_mismatch",
          "revision_before_record_creation",
        ]);
      },
    );

    it.each(validFixtureCases)(
      "accepts serialized and restored documents for a $name",
      ({ create }) => {
        const fixture = create();

        const record =
          goalProgressRecordSchema.parse(
            JSON.parse(
              JSON.stringify(fixture.record),
            ),
          );

        const revision =
          goalProgressRecordRevisionSchema.parse(
            JSON.parse(
              JSON.stringify(fixture.revision),
            ),
          );

        expect(
          validateGoalProgressRecordRevisionConsistency(
            record,
            revision,
            fixture.context,
          ).valid,
        ).toBe(true);
      },
    );
  },
);

/* =========================================================
   Compile-time integrity contracts
   ========================================================= */

describe("progress integrity TypeScript contracts", () => {
  it("requires all trusted identity context fields", () => {
    type Context = GoalProgressIntegrityContext;

    const context: Context = {
      userId: USER_ID,
      goalId: GOAL_ID,
      recordId: RECORD_ID,
    };

    // @ts-expect-error User identity is required.
    const missingUser: Context = { goalId: GOAL_ID, recordId: RECORD_ID };

    // @ts-expect-error Goal identity is required.
    const missingGoal: Context = { userId: USER_ID, recordId: RECORD_ID };

    // @ts-expect-error Record identity is required.
    const missingRecord: Context = { userId: USER_ID, goalId: GOAL_ID };

    void missingUser;
    void missingGoal;
    void missingRecord;

    expect(context).toEqual(createContext());
  });

  it("requires string-based identity fields", () => {
    type Context = GoalProgressIntegrityContext;

    // @ts-expect-error User identifiers cannot be numbers.
    const invalidUser: Context = { userId: 123, goalId: GOAL_ID, recordId: RECORD_ID };

    // @ts-expect-error Goal identifiers cannot be numbers.
    const invalidGoal: Context = { userId: USER_ID, goalId: 123, recordId: RECORD_ID };

    // @ts-expect-error Record identifiers cannot be numbers.
    const invalidRecord: Context = { userId: USER_ID, goalId: GOAL_ID, recordId: 123 };

    void invalidUser;
    void invalidGoal;
    void invalidRecord;
  });

  it("requires successful results to contain no issues", () => {
    type Result = ReturnType<
      typeof validateGoalProgressRecordRevisionConsistency
    >;

    const successful: Result = {
      valid: true,
      issues: [],
    };

    // @ts-expect-error Successful results cannot contain integrity issues.
    const invalidSuccess: Result = { valid: true, issues: [{ code: "record_identity_mismatch", recordId: RECORD_ID }] };

    void invalidSuccess;

    expect(successful.valid).toBe(true);
    expect(successful.issues).toEqual([]);
  });

  it("requires failed results to contain at least one issue", () => {
    type Result = ReturnType<
      typeof validateGoalProgressRecordRevisionConsistency
    >;

    const failed: Result = {
      valid: false,
      issues: [
        {
          code: "record_identity_mismatch",
          recordId: RECORD_ID,
        },
      ],
    };

    // @ts-expect-error Failed results cannot have an empty issue tuple.
    const invalidFailure: Result = { valid: false, issues: [] };

    void invalidFailure;

    expect(failed.valid).toBe(false);
    expect(failed.issues).toHaveLength(1);
  });

  it("narrows successful results to an empty issue tuple", () => {
    const fixture = createOriginalFixture();

    const result =
      validateGoalProgressRecordRevisionConsistency(
        fixture.record,
        fixture.revision,
        fixture.context,
      );

    if (result.valid) {
      const issues: [] = result.issues;

      expect(issues).toEqual([]);
    } else {
      throw new Error(
        "Expected successful integrity validation.",
      );
    }
  });

  it("narrows failed results to a nonempty issue tuple", () => {
    const fixture = createOriginalFixture();

    fixture.record.id = "record-other";

    const result =
      validateGoalProgressRecordRevisionConsistency(
        fixture.record,
        fixture.revision,
        fixture.context,
      );

    if (!result.valid) {
      const firstIssue = result.issues[0];

      const code: string = firstIssue.code;

      const recordId: string =
        firstIssue.recordId;

      expect(code).toBe(
        "record_identity_mismatch",
      );

      expect(recordId).toBe(
        "record-other",
      );
    } else {
      throw new Error(
        "Expected failed integrity validation.",
      );
    }
  });

  it("rejects unrecognized integrity issue codes", () => {
    type Result = ReturnType<
      typeof validateGoalProgressRecordRevisionConsistency
    >;

    type Issue = Extract<
      Result,
      { valid: false }
    >["issues"][number];

    const issue: Issue = {
      code: "operation_mismatch",
      recordId: RECORD_ID,
    };

    // @ts-expect-error Unknown issue codes are prohibited.
    const invalidIssue: Issue = { code: "unknown_integrity_failure", recordId: RECORD_ID };

    void invalidIssue;

    expect(issue.code).toBe(
      "operation_mismatch",
    );
  });

  it("requires record identifiers in integrity diagnostics", () => {
    type Result = ReturnType<
      typeof validateGoalProgressRecordRevisionConsistency
    >;

    type Issue = Extract<
      Result,
      { valid: false }
    >["issues"][number];

    // @ts-expect-error Every integrity issue requires a record identifier.
    const missingRecord: Issue = { code: "record_identity_mismatch" };

    void missingRecord;

    const issue: Issue = {
      code: "record_identity_mismatch",
      recordId: RECORD_ID,
    };

    expect(issue.recordId).toBe(RECORD_ID);
  });

  it("supports optional historical revision diagnostics", () => {
    type Result = ReturnType<
      typeof validateGoalProgressRecordRevisionConsistency
    >;

    type Issue = Extract<
      Result,
      { valid: false }
    >["issues"][number];

    const recordIssue: Issue = {
      code: "record_identity_mismatch",
      recordId: RECORD_ID,
    };

    const revisionIssue: Issue = {
      code: "revision_record_mismatch",
      recordId: RECORD_ID,
      revisionId: "revision-2",
      revision: 2,
    };

    expect(recordIssue.revisionId).toBeUndefined();

    expect(recordIssue.revision).toBeUndefined();

    expect(revisionIssue.revisionId).toBe(
      "revision-2",
    );

    expect(revisionIssue.revision).toBe(2);
  });

  it("accepts readonly inputs across all public validators", () => {
    const fixture = createOriginalFixture();

    const record: Readonly<GoalProgressRecord> =
      Object.freeze(fixture.record);

    const revision: Readonly<GoalProgressRecordRevision> =
      Object.freeze(fixture.revision);

    const context: Readonly<GoalProgressIntegrityContext> =
      Object.freeze(fixture.context);

    expect(
      validateGoalProgressRecordRevisionIdentity(
        record,
        revision,
        context,
      ).valid,
    ).toBe(true);

    expect(
      validateGoalProgressRecordRevisionPayload(
        record,
        revision,
      ).valid,
    ).toBe(true);

    expect(
      validateGoalProgressRecordRevisionTimestamps(
        record,
        revision,
      ).valid,
    ).toBe(true);

    expect(
      validateGoalProgressRecordRevisionConsistency(
        record,
        revision,
        context,
      ).valid,
    ).toBe(true);
  });

  it("accepts runtime schema outputs without type assertions", () => {
    const fixture = createOriginalFixture();

    const record =
      goalProgressRecordSchema.parse(
        fixture.record,
      );

    const revision =
      goalProgressRecordRevisionSchema.parse(
        fixture.revision,
      );

    const typedRecord: GoalProgressRecord =
      record;

    const typedRevision: GoalProgressRecordRevision =
      revision;

    expect(
      validateGoalProgressRecordRevisionConsistency(
        typedRecord,
        typedRevision,
        fixture.context,
      ).valid,
    ).toBe(true);
  });

  it("provides a consistent result contract across all validators", () => {
    type Result = ReturnType<
      typeof validateGoalProgressRecordRevisionConsistency
    >;

    const fixture = createOriginalFixture();

    const results: Result[] = [
      validateGoalProgressRecordRevisionIdentity(
        fixture.record,
        fixture.revision,
        fixture.context,
      ),

      validateGoalProgressRecordRevisionPayload(
        fixture.record,
        fixture.revision,
      ),

      validateGoalProgressRecordRevisionTimestamps(
        fixture.record,
        fixture.revision,
      ),

      validateGoalProgressRecordRevisionConsistency(
        fixture.record,
        fixture.revision,
        fixture.context,
      ),
    ];

    expect(results).toHaveLength(4);

    for (const result of results) {
      expect(result).toEqual({
        valid: true,
        issues: [],
      });
    }
  });
});