import { describe, expect, it } from "vitest";

import {
  createEffectiveProgressRecord,
  createVoidedProgressRecord,
} from "../testing/measurementCompatibilityFixtures";

import {
  validateGoalProgressMutationEligibility,
} from "./goalProgressMutationEligibility";

import type {
  GoalProgressMutationType,
  GoalProgressMutationEligibilityErrorCode,
} from "./goalProgressMutationEligibility";

import type {
  GoalProgressRecord,
} from "@/types/goalProgress";

/* =========================================================
   Test fixtures
   ========================================================= */

const mutationTypes = [
  "correct",
  "void",
  "restore",
] as const;

function createFixture(
  type: GoalProgressMutationType = "correct",
  recordOverrides: Partial<GoalProgressRecord> = {},
) {
  const record =
    type === "restore"
      ? createVoidedProgressRecord(recordOverrides)
      : createEffectiveProgressRecord(recordOverrides);

  const context = {
    userId: record.userId,
    goalId: record.goalId,
    measurementRevision: record.measurementRevision,
    historyVersion: 10,
  };

  const expectation = {
    measurementRevision: context.measurementRevision,
    historyVersion: context.historyVersion,
    recordVersion: record.version,
  };

  const input = {
    goalId: record.goalId,
    recordId: record.id,
    operationId: "mutation-operation-1",
    expectation,

    ...(type === "correct"
      ? {
          correctedOperation:
            structuredClone(record.operation),
        }
      : {}),
  };

  return {
    type,
    input,
    context,
    record,
  };
}

function evaluate(
  fixture: ReturnType<typeof createFixture>,
) {
  return validateGoalProgressMutationEligibility(
    fixture.type,
    fixture.input,
    fixture.context,
    fixture.record,
  );
}

function expectError(
  result: ReturnType<
    typeof validateGoalProgressMutationEligibility
  >,
  errorCode: GoalProgressMutationEligibilityErrorCode,
) {
  expect(result).toEqual({
    status: "error",
    errorCode,
  });
}

/* =========================================================
   Successful eligibility
   ========================================================= */

describe("successful progress mutation eligibility", () => {
  it.each(mutationTypes)(
    "accepts a valid %s request",
    (type) => {
      const fixture = createFixture(type);

      expect(evaluate(fixture)).toEqual({
        status: "success",
        request: {
          type,
          input: fixture.input,
        },
        record: fixture.record,
        context: fixture.context,
      });
    },
  );

  it.each(mutationTypes)(
    "accepts historical records for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.context.measurementRevision += 5;

      fixture.input.expectation.measurementRevision =
        fixture.context.measurementRevision;

      expect(evaluate(fixture).status).toBe("success");
    },
  );

  it.each(mutationTypes)(
    "accepts the final incrementable versions for %s",
    (type) => {
      const fixture = createFixture(type, {
        version: Number.MAX_SAFE_INTEGER - 1,
        currentRevision: Number.MAX_SAFE_INTEGER - 1,
      });

      fixture.context.historyVersion =
        Number.MAX_SAFE_INTEGER - 1;

      fixture.input.expectation.historyVersion =
        fixture.context.historyVersion;

      expect(evaluate(fixture).status).toBe("success");
    },
  );
});

/* =========================================================
   Runtime input validation
   ========================================================= */

describe("mutation runtime validation", () => {
  it.each([
    null,
    undefined,
    [],
    "",
    42,
    {},
  ])("rejects malformed context %#", (context) => {
    const fixture = createFixture();

    expectError(
      validateGoalProgressMutationEligibility(
        fixture.type,
        fixture.input,
        context,
        fixture.record,
      ),
      "invalid_context",
    );
  });

  it.each([
    "delete",
    "create",
    "",
    null,
    undefined,
    42,
  ])("rejects unsupported mutation type %#", (type) => {
    const fixture = createFixture();

    expectError(
      validateGoalProgressMutationEligibility(
        type,
        fixture.input,
        fixture.context,
        fixture.record,
      ),
      "invalid_mutation_type",
    );
  });

  it.each(mutationTypes)(
    "rejects malformed %s input",
    (type) => {
      const fixture = createFixture(type);

      expectError(
        validateGoalProgressMutationEligibility(
          type,
          {},
          fixture.context,
          fixture.record,
        ),
        "invalid_mutation_input",
      );
    },
  );

  it.each(mutationTypes)(
    "rejects malformed records for %s",
    (type) => {
      const fixture = createFixture(type);

      expectError(
        validateGoalProgressMutationEligibility(
          type,
          fixture.input,
          fixture.context,
          {},
        ),
        "invalid_progress_record",
      );
    },
  );

  it.each([
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ])("rejects invalid context versions %#", (version) => {
    const fixture = createFixture();

    expectError(
      validateGoalProgressMutationEligibility(
        fixture.type,
        fixture.input,
        {
          ...fixture.context,
          measurementRevision: version,
        },
        fixture.record,
      ),
      "invalid_context",
    );
  });
});

/* =========================================================
   Identity and ownership isolation
   ========================================================= */

describe("mutation identity isolation", () => {
  it.each(mutationTypes)(
    "rejects cross-user records for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.context.userId = "different-user";

      expectError(
        evaluate(fixture),
        "record_ownership_mismatch",
      );
    },
  );

  it.each(mutationTypes)(
    "rejects cross-goal records for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.record.goalId = "different-goal";

      expectError(
        evaluate(fixture),
        "goal_identity_mismatch",
      );
    },
  );

  it.each(mutationTypes)(
    "rejects cross-goal requests for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.input.goalId = "different-goal";

      expectError(
        evaluate(fixture),
        "goal_identity_mismatch",
      );
    },
  );

  it.each(mutationTypes)(
    "rejects mismatched record IDs for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.input.recordId = "different-record";

      expectError(
        evaluate(fixture),
        "record_identity_mismatch",
      );
    },
  );
});

/* =========================================================
   Optimistic concurrency
   ========================================================= */

describe("mutation concurrency expectations", () => {
  it.each(mutationTypes)(
    "rejects measurement revision conflicts for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.input.expectation.measurementRevision += 1;

      expectError(
        evaluate(fixture),
        "measurement_revision_conflict",
      );
    },
  );

  it.each(mutationTypes)(
    "rejects history version conflicts for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.input.expectation.historyVersion += 1;

      expectError(
        evaluate(fixture),
        "history_version_conflict",
      );
    },
  );

  it.each(mutationTypes)(
    "rejects record version conflicts for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.input.expectation.recordVersion += 1;

      expectError(
        evaluate(fixture),
        "record_version_conflict",
      );
    },
  );

  it.each(mutationTypes)(
    "rejects future historical revisions for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.record.measurementRevision =
        fixture.context.measurementRevision + 1;

      expectError(
        evaluate(fixture),
        "invalid_historical_measurement_revision",
      );
    },
  );
});

/* =========================================================
   Lifecycle eligibility
   ========================================================= */

describe("progress mutation lifecycle", () => {
  it.each(["correct", "void"] as const)(
    "rejects %s for a voided record",
    (type) => {
      const fixture = createFixture(type);

      fixture.record = createVoidedProgressRecord();

      fixture.input.expectation.recordVersion =
        fixture.record.version;

      expectError(
        evaluate(fixture),
        "record_not_effective",
      );
    },
  );

  it("rejects restoration of an effective record", () => {
    const fixture = createFixture("restore");

    fixture.record = createEffectiveProgressRecord();

    fixture.input.expectation.recordVersion =
      fixture.record.version;

    expectError(
      evaluate(fixture),
      "record_not_voided",
    );
  });
});

/* =========================================================
   Version capacity
   ========================================================= */

describe("mutation version capacity", () => {
  it.each(mutationTypes)(
    "rejects record version overflow for %s",
    (type) => {
      const fixture = createFixture(type, {
        version: Number.MAX_SAFE_INTEGER,
      });

      expectError(
        evaluate(fixture),
        "record_version_overflow",
      );
    },
  );

  it.each(mutationTypes)(
    "rejects history version overflow for %s",
    (type) => {
      const fixture = createFixture(type);

      fixture.context.historyVersion =
        Number.MAX_SAFE_INTEGER;

      fixture.input.expectation.historyVersion =
        Number.MAX_SAFE_INTEGER;

      expectError(
        evaluate(fixture),
        "history_version_overflow",
      );
    },
  );

  it("rejects revision counters exceeding record versions", () => {
    const fixture = createFixture("correct", {
      version: 1,
      currentRevision: 2,
    });

    expectError(
      evaluate(fixture),
      "invalid_progress_record",
    );
  });
});

/* =========================================================
   Immutability and result independence
   ========================================================= */

describe("mutation eligibility immutability", () => {
  it.each(mutationTypes)(
    "does not modify supplied %s data",
    (type) => {
      const fixture = createFixture(type);

      const original = structuredClone(fixture);

      Object.freeze(fixture.input.expectation);
      Object.freeze(fixture.input);
      Object.freeze(fixture.record.operation);
      Object.freeze(fixture.record);
      Object.freeze(fixture.context);

      expect(evaluate(fixture).status).toBe("success");

      expect(fixture).toEqual(original);
    },
  );

  it.each(mutationTypes)(
    "returns independent objects for %s",
    (type) => {
      const fixture = createFixture(type);

      const result = evaluate(fixture);

      expect(result.status).toBe("success");

      if (result.status !== "success") {
        throw new Error("Expected successful eligibility");
      }

      expect(result.record).not.toBe(fixture.record);

      expect(result.record.operation).not.toBe(
        fixture.record.operation,
      );

      expect(result.context).not.toBe(fixture.context);

      expect(result.request.input).not.toBe(
        fixture.input,
      );

      expect(result.request.input.expectation).not.toBe(
        fixture.input.expectation,
      );
    },
  );
});
