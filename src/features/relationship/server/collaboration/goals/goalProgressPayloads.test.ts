import {
  describe,
  expect,
  it,
} from "vitest";

import {
  collaborativeGoalProgressSchemas,
} from "./goalProgressPayloads";

const expectation = {
  measurementRevision: 1,
  historyVersion: 1,
};

const createPayload = {
  expectedGoalVersion: 1,
  expectation,
  effectiveDateKey: "2026-12-28",
  operation: {
    type: "set_value",
    value: 25,
  },
};

const existingPayload = {
  expectedGoalVersion: 2,
  recordId: "record-a",
  expectation: {
    ...expectation,
    recordVersion: 1,
  },
};

const correctPayload = {
  ...existingPayload,
  correctedOperation: {
    type: "set_value",
    value: 50,
  },
};

describe("collaborative Goal progress payloads", () => {
  it("accepts valid progress creation", () => {
    expect(
      collaborativeGoalProgressSchemas.create.safeParse(
        createPayload,
      ).success,
    ).toBe(true);
  });

  it("accepts valid progress correction", () => {
    expect(
      collaborativeGoalProgressSchemas.correct.safeParse(
        correctPayload,
      ).success,
    ).toBe(true);
  });

  it("accepts valid void requests", () => {
    expect(
      collaborativeGoalProgressSchemas.void.safeParse(
        existingPayload,
      ).success,
    ).toBe(true);
  });

  it("accepts valid restore requests", () => {
    expect(
      collaborativeGoalProgressSchemas.restore.safeParse(
        existingPayload,
      ).success,
    ).toBe(true);
  });

  it.each([
    "ownerUserId",
    "actorUserId",
    "goalId",
    "operationId",
    "asOfDateKey",
    "notes",
    "reason",
    "measurement",
    "status",
    "archivedAt",
  ])("rejects injected creation field %s", (field) => {
    expect(
      collaborativeGoalProgressSchemas.create.safeParse({
        ...createPayload,
        [field]: "injected",
      }).success,
    ).toBe(false);
  });

  it.each([
    "notes",
    "reason",
    "ownerUserId",
    "goalId",
    "operationId",
    "asOfDateKey",
  ])("rejects injected correction field %s", (field) => {
    expect(
      collaborativeGoalProgressSchemas.correct.safeParse({
        ...correctPayload,
        [field]: "injected",
      }).success,
    ).toBe(false);
  });

  it.each(["void", "restore"] as const)(
    "rejects private writing for %s",
    (type) => {
      expect(
        collaborativeGoalProgressSchemas[type].safeParse({
          ...existingPayload,
          reason: "Private reason",
        }).success,
      ).toBe(false);
    },
  );

  it("requires an existing record version for corrections", () => {
    expect(
      collaborativeGoalProgressSchemas.correct.safeParse({
        ...correctPayload,
        expectation,
      }).success,
    ).toBe(false);
  });

  it("rejects invalid Goal versions", () => {
    expect(
      collaborativeGoalProgressSchemas.create.safeParse({
        ...createPayload,
        expectedGoalVersion: 0,
      }).success,
    ).toBe(false);
  });

  it("rejects injected nested operation fields", () => {
    expect(
      collaborativeGoalProgressSchemas.create.safeParse({
        ...createPayload,
        operation: {
          ...createPayload.operation,
          notes: "Private notes",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects unsupported progress operations", () => {
    expect(
      collaborativeGoalProgressSchemas.create.safeParse({
        ...createPayload,
        operation: {
          type: "delete_goal",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects injected concurrency fields", () => {
    expect(
      collaborativeGoalProgressSchemas.create.safeParse({
        ...createPayload,
        expectation: {
          ...expectation,
          bypassVersionCheck: true,
        },
      }).success,
    ).toBe(false);
  });
});
