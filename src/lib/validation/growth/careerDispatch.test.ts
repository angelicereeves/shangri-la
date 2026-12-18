import {
  describe,
  expect,
  it,
} from "vitest";

import {
  parseGrowthCareerRequest,
} from "./careerDispatch";

import {
  GROWTH_CAREER_REQUEST_SCHEMAS,
} from "./careerMutations";

const OPERATION_ID = "operation-001";
const ENTITY_ID = "entity-001";

describe("Career request dispatch", () => {
  const versioned = {
    entityId: ENTITY_ID,
    expectedVersion: 1,
  };

  const requests = [
    {
      operationType: "career.createDirection",
      payload: {
        title: "Software Engineering",
      },
    },
    {
      operationType: "career.updateDirection",
      payload: {
        ...versioned,
        changes: {
          title: "Full Stack Engineering",
        },
      },
    },
    {
      operationType: "career.changeDirectionStatus",
      payload: {
        ...versioned,
        status: "exploring",
      },
    },
    {
      operationType: "career.archiveDirection",
      payload: versioned,
    },
    {
      operationType: "career.restoreDirection",
      payload: versioned,
    },
    {
      operationType: "career.createRole",
      payload: {
        title: "Software Developer",
      },
    },
    {
      operationType: "career.updateRole",
      payload: {
        ...versioned,
        changes: {
          title: "Senior Software Developer",
        },
      },
    },
    {
      operationType: "career.archiveRole",
      payload: versioned,
    },
    {
      operationType: "career.restoreRole",
      payload: versioned,
    },
    {
      operationType: "career.createHistory",
      payload: {
        title: "Software Developer",
        experienceType: "employment",
      },
    },
    {
      operationType: "career.correctHistory",
      payload: {
        ...versioned,
        changes: {
          title: "Full Stack Developer",
        },
      },
    },
    {
      operationType: "career.voidHistory",
      payload: versioned,
    },
    {
      operationType: "career.restoreHistory",
      payload: versioned,
    },
  ] as const;

  it("covers every registered Career operation", () => {
    expect(
      requests.map(
        (request) => request.operationType,
      ).sort(),
    ).toStrictEqual(
      Object.keys(
        GROWTH_CAREER_REQUEST_SCHEMAS,
      ).sort(),
    );
  });

  it.each(requests)(
    "dispatches $operationType through its exact schema",
    (request) => {
      const input = {
        operationId: OPERATION_ID,
        ...request,
      };

      const expected =
        GROWTH_CAREER_REQUEST_SCHEMAS[
          request.operationType
        ].parse(input);

      expect(
        parseGrowthCareerRequest(input),
      ).toStrictEqual(expected);
    },
  );

  it.each(requests)(
    "rejects unexpected payload fields for $operationType",
    (request) => {
      expect(() =>
        parseGrowthCareerRequest({
          operationId: OPERATION_ID,
          ...request,
          payload: {
            ...request.payload,
            unexpectedField: true,
          },
        }),
      ).toThrow(
        expect.objectContaining({
          code: "VALIDATION_FAILED",
        }),
      );
    },
  );

  it.each([
    "career.unknown",
    "personal.createInterest",
    "skills.createSkill",
    "constructor",
    "__proto__",
    "toString",
  ])(
    "rejects unsupported operation %s",
    (operationType) => {
      expect(() =>
        parseGrowthCareerRequest({
          operationId: OPERATION_ID,
          operationType,
          payload: {},
        }),
      ).toThrow(
        expect.objectContaining({
          code: "VALIDATION_FAILED",
        }),
      );
    },
  );

  it.each([
    null,
    undefined,
    [],
    123,
    "career.createDirection",
    {},
    { operationType: 123 },
  ])(
    "rejects malformed request envelopes: %j",
    (input) => {
      expect(() =>
        parseGrowthCareerRequest(input),
      ).toThrow(
        expect.objectContaining({
          code: "VALIDATION_FAILED",
        }),
      );
    },
  );

  it("rejects unexpected envelope fields", () => {
    expect(() =>
      parseGrowthCareerRequest({
        operationId: OPERATION_ID,
        operationType: "career.createDirection",
        payload: {
          title: "Software Engineering",
        },
        userId: "untrusted-user",
      }),
    ).toThrow(
      expect.objectContaining({
        code: "VALIDATION_FAILED",
      }),
    );
  });

  it("rejects missing operation identifiers", () => {
    expect(() =>
      parseGrowthCareerRequest({
        operationType: "career.createDirection",
        payload: {
          title: "Software Engineering",
        },
      }),
    ).toThrow(
      expect.objectContaining({
        code: "VALIDATION_FAILED",
      }),
    );
  });
});
