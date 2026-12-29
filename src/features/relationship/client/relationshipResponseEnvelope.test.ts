import {
  describe,
  expect,
  it,
} from "vitest";

import { z } from "zod";

import {
  relationshipApiErrorCodes,
  relationshipApiErrorCodesComplete,
  relationshipApiErrorStatus,
  relationshipApiFailureSchema,
  createRelationshipResponseEnvelopeSchema,
} from "./relationshipResponseEnvelope";

const resultSchema = z.strictObject({
  id: z.string().min(1),
  version: z.number().int().positive(),
});

const envelopeSchema =
  createRelationshipResponseEnvelopeSchema(
    resultSchema,
  );

describe("Relationship public API error contract", () => {
  it("contains every public API error code", () => {
    expect(relationshipApiErrorCodesComplete).toBe(true);

    expect(
      new Set(relationshipApiErrorCodes).size,
    ).toBe(relationshipApiErrorCodes.length);

    expect(
      Object.keys(relationshipApiErrorStatus).sort(),
    ).toEqual(
      [...relationshipApiErrorCodes].sort(),
    );
  });

  it.each([
    ["UNAUTHENTICATED", 401],
    ["ACCOUNT_UNAVAILABLE", 403],
    ["EMAIL_VERIFICATION_REQUIRED", 403],
    ["VALIDATION_FAILED", 400],
    ["PERMISSION_DENIED", 403],
    ["NOT_FOUND", 404],
    ["CONFLICT", 409],
    ["SELF_CONNECTION", 400],
    ["REQUEST_TOO_LARGE", 413],
    ["RATE_LIMITED", 429],
    ["TEMPORARILY_UNAVAILABLE", 503],
    ["INTERNAL_ERROR", 500],
  ] as const)(
    "maps %s to HTTP %i",
    (code, status) => {
      expect(
        relationshipApiErrorStatus[code],
      ).toBe(status);
    },
  );

  it.each(relationshipApiErrorCodes)(
    "accepts public API failure %s",
    (code) => {
      const response = {
        ok: false,
        error: {
          code,
          message: "Request failed.",
        },
      };

      expect(
        relationshipApiFailureSchema.parse(response),
      ).toEqual(response);

      expect(
        envelopeSchema.parse(response),
      ).toEqual(response);
    },
  );

  it.each([
    "CONNECTION_UNAVAILABLE",
    "INTEGRITY_ERROR",
    "NETWORK_ERROR",
    "REQUEST_ABORTED",
    "INVALID_RESPONSE",
    "UNKNOWN_ERROR",
    "",
  ])(
    "rejects non-public API error %s",
    (code) => {
      expect(
        relationshipApiFailureSchema.safeParse({
          ok: false,
          error: {
            code,
            message: "Request failed.",
          },
        }).success,
      ).toBe(false);
    },
  );
});

describe("Relationship success envelope", () => {
  it("accepts a valid operation result", () => {
    const response = {
      ok: true,
      data: {
        id: "record-a",
        version: 1,
      },
    };

    expect(
      envelopeSchema.parse(response),
    ).toEqual(response);
  });

  it.each([
    null,
    undefined,
    [],
    {},
    { ok: true },
    { ok: true, data: null },
    { ok: true, data: {} },
    { ok: "true", data: { id: "a", version: 1 } },
    { ok: true, data: { id: "", version: 1 } },
    { ok: true, data: { id: "a", version: 0 } },
    { ok: true, data: { id: "a", version: 1.5 } },
    {
      ok: true,
      data: {
        id: "a",
        version: 1,
        privateContent: "unexpected",
      },
    },
    {
      ok: true,
      data: { id: "a", version: 1 },
      privateContent: "unexpected",
    },
    {
      ok: true,
      data: { id: "a", version: 1 },
      error: {
        code: "NOT_FOUND",
        message: "Unexpected error",
      },
    },
  ])(
    "rejects malformed success envelope: %j",
    (response) => {
      expect(
        envelopeSchema.safeParse(response).success,
      ).toBe(false);
    },
  );
});

describe("Relationship failure envelope", () => {
  it.each([
    null,
    undefined,
    {},
    { ok: false },
    { ok: false, error: null },
    { ok: false, error: {} },
    {
      ok: false,
      error: { code: "NOT_FOUND" },
    },
    {
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: "",
      },
    },
    {
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: "x".repeat(1001),
      },
    },
    {
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: "Unavailable",
        stack: "private server stack",
      },
    },
    {
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: "Unavailable",
      },
      data: {
        privateContent: "unexpected",
      },
    },
  ])(
    "rejects malformed failure envelope: %j",
    (response) => {
      expect(
        relationshipApiFailureSchema.safeParse(response).success,
      ).toBe(false);

      expect(
        envelopeSchema.safeParse(response).success,
      ).toBe(false);
    },
  );
});
