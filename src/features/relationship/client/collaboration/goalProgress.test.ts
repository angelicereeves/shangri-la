import { describe, expect, it } from "vitest";

import {
  getGoalProgressEligibility,
  getGoalProgressRecordEligibility,
  type GoalProgressContext,
  type GoalCollaborationPermissions,
} from "./goalProgressEligibility";

import {
  buildSharedGoalProgressOperation,
  createInitialGoalProgressForm,
  validateSharedGoalProgressForm,
} from "./goalProgressForm";

import {
  createGoalProgressExpectation,
  createGoalProgressRecordExpectation,
  getGoalProgressResourceFingerprint,
} from "./goalProgressExpectations";

import {
  createGoalProgressDraft,
  createGoalProgressCorrectionDraft,
  createGoalProgressVoidDraft,
  createGoalProgressRestoreDraft,
} from "./goalProgressPayload";

import type {
  SharedGoalProgressRecord,
} from "@/lib/validation/relationship/projections/goalChildren";

const date = "2026-12-30";

const permissions: GoalCollaborationPermissions = {
  canCollaborate: true,
  capabilities: ["progress.add", "history.edit"],
};

const context: GoalProgressContext = {
  status: "active",
  measurement: {
    type: "percentage",
    startingPercentage: 0,
  },
  concurrency: {
    version: 5,
    measurementRevision: 2,
    historyVersion: 4,
  },
};

const record: SharedGoalProgressRecord = {
  id: "record-1",
  sequence: 1,
  version: 1,
  currentRevision: 1,
  measurementRevision: 2,
  effectiveDateKey: date,
  recordedAt: "2026-12-30T10:00:00.000Z",
  status: "effective",
  operation: {
    type: "set_percentage",
    percentage: 2500,
  },
  formattedValue: "25%",
};

describe("Goal collaboration eligibility", () => {
  it("allows progress recording and history editing", () => {
    expect(
      getGoalProgressEligibility(permissions, context),
    ).toEqual({
      canRecordProgress: true,
      canEditHistory: true,
    });
  });

  it("rejects view-only access", () => {
    expect(
      getGoalProgressEligibility(
        { ...permissions, canCollaborate: false },
        context,
      ),
    ).toEqual({
      canRecordProgress: false,
      canEditHistory: false,
    });
  });

  it.each([
    [],
    ["configuration.edit"],
    ["history.edit"],
  ])("requires progress.add for recording: %j", (...args) => {
    const capabilities = args.filter(
      (value): value is string => typeof value === "string",
    );

    expect(
      getGoalProgressEligibility(
        { canCollaborate: true, capabilities },
        context,
      ).canRecordProgress,
    ).toBe(false);
  });

  it("requires history.edit for historical changes", () => {
    expect(
      getGoalProgressEligibility(
        {
          canCollaborate: true,
          capabilities: ["progress.add"],
        },
        context,
      ).canEditHistory,
    ).toBe(false);
  });

  it.each(["archived", "completed", "abandoned"])(
    "blocks changes to %s goals",
    (status) => {
      expect(
        getGoalProgressEligibility(
          permissions,
          { ...context, status },
        ),
      ).toEqual({
        canRecordProgress: false,
        canEditHistory: false,
      });
    },
  );

  it("blocks version overflow", () => {
    expect(
      getGoalProgressEligibility(
        permissions,
        {
          ...context,
          concurrency: {
            ...context.concurrency,
            version: Number.MAX_SAFE_INTEGER,
          },
        },
      ).canRecordProgress,
    ).toBe(false);
  });

  it("does not offer manual progress for completion goals", () => {
    expect(
      getGoalProgressEligibility(
        permissions,
        {
          ...context,
          measurement: { type: "completion" },
        },
      ).canRecordProgress,
    ).toBe(false);
  });

  it("allows correction and voiding of effective records", () => {
    expect(
      getGoalProgressRecordEligibility(
        permissions,
        context,
        record,
      ),
    ).toEqual({
      canCorrect: true,
      canVoid: true,
      canRestore: false,
      requiresHistoricalMeasurement: false,
    });
  });

  it("allows restoration of voided records", () => {
    expect(
      getGoalProgressRecordEligibility(
        permissions,
        context,
        { ...record, status: "voided" },
      ),
    ).toEqual({
      canCorrect: false,
      canVoid: false,
      canRestore: true,
      requiresHistoricalMeasurement: false,
    });
  });

  it("blocks actions when a historical record disappears", () => {
    expect(
      getGoalProgressRecordEligibility(
        permissions,
        context,
        null,
      ),
    ).toEqual({
      canCorrect: false,
      canVoid: false,
      canRestore: false,
      requiresHistoricalMeasurement: false,
    });
  });

  it("does not reinterpret older measurement revisions", () => {
    expect(
      getGoalProgressRecordEligibility(
        permissions,
        context,
        { ...record, measurementRevision: 1 },
      ),
    ).toEqual({
      canCorrect: false,
      canVoid: true,
      canRestore: false,
      requiresHistoricalMeasurement: true,
    });
  });

  it("rejects impossible future measurement revisions", () => {
    expect(
      getGoalProgressRecordEligibility(
        permissions,
        context,
        { ...record, measurementRevision: 3 },
      ).canVoid,
    ).toBe(false);
  });
});

describe("Goal collaboration progress forms", () => {
  it.each([
    ["0", 0],
    ["25", 2500],
    ["25.75", 2575],
    ["100", 10000],
  ])("converts %s percent to basis points", (value, percentage) => {
    expect(
      buildSharedGoalProgressOperation(
        context.measurement,
        {
          value,
          direction: "add",
          effectiveDateKey: date,
        },
      ),
    ).toEqual({
      type: "set_percentage",
      percentage,
    });
  });

  it.each([
    "",
    "-1",
    "101",
    "25.123",
    "NaN",
    "Infinity",
  ])("rejects invalid percentage %s", (value) => {
    expect(
      validateSharedGoalProgressForm(
        context.measurement,
        {
          value,
          direction: "add",
          effectiveDateKey: date,
        },
      ).valid,
    ).toBe(false);
  });

  it.each([
    "",
    "2026-02-30",
    "invalid",
  ])("rejects invalid effective date %s", (effectiveDateKey) => {
    expect(
      validateSharedGoalProgressForm(
        context.measurement,
        {
          value: "25",
          direction: "add",
          effectiveDateKey,
        },
      ).valid,
    ).toBe(false);
  });

  it("initializes a blank recording form", () => {
    expect(
      createInitialGoalProgressForm(context.measurement),
    ).toEqual({
      value: "",
      direction: "add",
      effectiveDateKey: "",
    });
  });

  it("restores the original historical value and date", () => {
    expect(
      createInitialGoalProgressForm(
        context.measurement,
        record,
      ),
    ).toEqual({
      value: "25",
      direction: "add",
      effectiveDateKey: date,
    });
  });

  it("converts numerical measurements using configured precision", () => {
    expect(
      buildSharedGoalProgressOperation(
        {
          type: "numerical",
          mode: "increase",
          unit: "kg",
          decimalPlaces: 2,
          baseline: 0,
          target: 10000,
        },
        {
          value: "12.34",
          direction: "add",
          effectiveDateKey: date,
        },
      ),
    ).toEqual({
      type: "set_value",
      value: 1234,
    });
  });

  it.each(["add", "subtract"] as const)(
    "supports %s accumulation",
    (direction) => {
      expect(
        buildSharedGoalProgressOperation(
          {
            type: "numerical",
            mode: "accumulate",
            unit: "hours",
            decimalPlaces: 1,
            startingValue: 0,
            target: 1000,
          },
          {
            value: "2.5",
            direction,
            effectiveDateKey: date,
          },
        ),
      ).toEqual({
        type: direction === "add"
          ? "add_contribution"
          : "subtract_contribution",
        amount: 25,
      });
    },
  );

  it("supports qualitative assessment without private prompts", () => {
    expect(
      buildSharedGoalProgressOperation(
        {
          type: "qualitative",
          initialAssessment: null,
          targetAssessment: null,
        },
        {
          value: "3",
          direction: "add",
          effectiveDateKey: date,
        },
      ),
    ).toEqual({
      type: "record_assessment",
      assessment: 3,
    });
  });
});

describe("Goal collaboration concurrency", () => {
  it("captures current measurement and history versions", () => {
    expect(
      createGoalProgressExpectation(context),
    ).toEqual({
      measurementRevision: 2,
      historyVersion: 4,
    });
  });

  it("captures the historical record version", () => {
    expect(
      createGoalProgressRecordExpectation(context, record),
    ).toEqual({
      measurementRevision: 2,
      historyVersion: 4,
      recordVersion: 1,
    });
  });

  it.each([
    "version",
    "measurementRevision",
    "historyVersion",
  ] as const)("detects changes to %s", (field) => {
    expect(
      getGoalProgressResourceFingerprint(
        {
          ...context,
          concurrency: {
            ...context.concurrency,
            [field]: context.concurrency[field] + 1,
          },
        },
        record,
      ),
    ).not.toBe(
      getGoalProgressResourceFingerprint(context, record),
    );
  });

  it("detects record disappearance", () => {
    expect(
      getGoalProgressResourceFingerprint(context, null),
    ).not.toBe(
      getGoalProgressResourceFingerprint(context, record),
    );
  });

  it("detects historical record updates", () => {
    expect(
      getGoalProgressResourceFingerprint(
        context,
        { ...record, version: 2 },
      ),
    ).not.toBe(
      getGoalProgressResourceFingerprint(context, record),
    );
  });
});

describe("Goal collaboration mutation drafts", () => {
  const expectedGoalVersion = context.concurrency.version;

  const base = {
    expectedGoalVersion,
    recordId: record.id,
    expectation:
      createGoalProgressRecordExpectation(context, record),
  };

  it("builds a progress recording request", () => {
    const payload = {
      expectedGoalVersion,
      expectation: createGoalProgressExpectation(context),
      operation: record.operation,
      effectiveDateKey: date,
    };

    expect(createGoalProgressDraft(payload)).toEqual({
      operation: "progress.add",
      payload,
    });
  });

  it("builds a progress correction request", () => {
    const payload = {
      ...base,
      correctedOperation: record.operation,
      correctedEffectiveDateKey: date,
    };

    expect(
      createGoalProgressCorrectionDraft(payload),
    ).toEqual({
      operation: "progress.correct",
      payload,
    });
  });

  it("builds a void request", () => {
    expect(createGoalProgressVoidDraft(base)).toEqual({
      operation: "progress.void",
      payload: base,
    });
  });

  it("builds a restore request", () => {
    expect(createGoalProgressRestoreDraft(base)).toEqual({
      operation: "progress.restore",
      payload: base,
    });
  });

  it("rejects private fields in collaborative payloads", () => {
    const payload = {
      ...base,
      reason: "Private correction reason",
    };

    expect(() =>
      createGoalProgressVoidDraft(payload),
    ).toThrow();
  });
});
