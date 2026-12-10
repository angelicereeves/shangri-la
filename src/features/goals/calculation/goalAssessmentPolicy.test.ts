import {
  describe,
  expect,
  it,
} from "vitest";

import {
  DEFAULT_GOAL_ASSESSMENT_POLICY,
  goalAssessmentPolicySchema,
} from "./goalAssessmentPolicy";

describe("goal assessment policy", () => {
  it("defines valid default assessment thresholds", () => {
    expect(
      DEFAULT_GOAL_ASSESSMENT_POLICY,
    ).toEqual({
      minimumObservations: 1,
      minimumCoverage: 8000,
      targetConsistency: 10000,
    });

    expect(
      goalAssessmentPolicySchema.safeParse(
        DEFAULT_GOAL_ASSESSMENT_POLICY,
      ).success,
    ).toBe(true);
  });

  it("protects the default policy from mutation", () => {
    expect(
      Object.isFrozen(
        DEFAULT_GOAL_ASSESSMENT_POLICY,
      ),
    ).toBe(true);
  });

  it("accepts custom assessment thresholds", () => {
    expect(
      goalAssessmentPolicySchema.safeParse({
        minimumObservations: 5,
        minimumCoverage: 7500,
        targetConsistency: 9000,
      }).success,
    ).toBe(true);
  });

  it.each([0, 10000])(
    "accepts basis-point boundary %s",
    (value) => {
      expect(
        goalAssessmentPolicySchema.safeParse({
          minimumObservations: 1,
          minimumCoverage: value,
          targetConsistency: value,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "5",
    null,
  ])(
    "rejects invalid minimum observations %j",
    (value) => {
      expect(
        goalAssessmentPolicySchema.safeParse({
          ...DEFAULT_GOAL_ASSESSMENT_POLICY,
          minimumObservations: value,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "minimumCoverage",
    "targetConsistency",
  ] as const)(
    "validates the %s threshold",
    (field) => {
      for (const value of [
        -1,
        10001,
        1.5,
        NaN,
        Infinity,
        "8000",
        null,
      ]) {
        expect(
          goalAssessmentPolicySchema.safeParse({
            ...DEFAULT_GOAL_ASSESSMENT_POLICY,
            [field]: value,
          }).success,
        ).toBe(false);
      }
    },
  );

  it.each([
    null,
    undefined,
    [],
    {},
    "default",
    100,
  ])("rejects malformed policies %j", (value) => {
    expect(
      goalAssessmentPolicySchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("rejects unexpected policy properties", () => {
    expect(
      goalAssessmentPolicySchema.safeParse({
        ...DEFAULT_GOAL_ASSESSMENT_POLICY,
        unknownProperty: true,
      }).success,
    ).toBe(false);
  });

  it("does not mutate caller-owned policies", () => {
    const policy = Object.freeze({
      minimumObservations: 3,
      minimumCoverage: 5000,
      targetConsistency: 9000,
    });

    const result =
      goalAssessmentPolicySchema.parse(policy);

    expect(result).toEqual(policy);
    expect(result).not.toBe(policy);
  });
});