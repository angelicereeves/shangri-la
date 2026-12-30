import {
  describe,
  expect,
  it,
} from "vitest";

import {
  RelationshipClientError,
  isRelationshipClientError,
  isRelationshipRequestAborted,
  isRelationshipAccessError,
} from "./relationshipClientError";

import {
  relationshipApiErrorCodes,
  relationshipApiErrorStatus,
} from "./relationshipResponseEnvelope";

describe("Relationship client error contract", () => {
  it.each(relationshipApiErrorCodes)(
    "preserves public API error code %s",
    (code) => {
      const status = relationshipApiErrorStatus[code];

      const error = new RelationshipClientError(
        code,
        status,
      );

      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe("RelationshipClientError");
      expect(error.code).toBe(code);
      expect(error.status).toBe(status);
      expect(error.message.trim().length).toBeGreaterThan(0);
      expect(isRelationshipClientError(error)).toBe(true);
    },
  );

  it.each([
    "REQUEST_ABORTED",
    "NETWORK_ERROR",
    "INVALID_RESPONSE",
  ] as const)(
    "supports client-only error %s",
    (code) => {
      const error = new RelationshipClientError(code);

      expect(error.code).toBe(code);
      expect(error.status).toBeUndefined();
      expect(error.message.trim().length).toBeGreaterThan(0);
    },
  );

  it.each([
    null,
    undefined,
    false,
    0,
    "",
    {},
    [],
    new Error("Unrelated failure"),
    { code: "PERMISSION_DENIED" },
  ])(
    "rejects unrelated errors: %j",
    (value) => {
      expect(isRelationshipClientError(value)).toBe(false);
      expect(isRelationshipRequestAborted(value)).toBe(false);
      expect(isRelationshipAccessError(value)).toBe(false);
    },
  );
});

describe("Relationship access error classification", () => {
  it.each([
    "UNAUTHENTICATED",
    "ACCOUNT_UNAVAILABLE",
    "EMAIL_VERIFICATION_REQUIRED",
    "PERMISSION_DENIED",
    "NOT_FOUND",
  ] as const)(
    "recognizes access failure %s",
    (code) => {
      expect(
        isRelationshipAccessError(
          new RelationshipClientError(code),
        ),
      ).toBe(true);
    },
  );

  it.each([
    "VALIDATION_FAILED",
    "CONFLICT",
    "SELF_CONNECTION",
    "REQUEST_TOO_LARGE",
    "RATE_LIMITED",
    "TEMPORARILY_UNAVAILABLE",
    "INTERNAL_ERROR",
    "REQUEST_ABORTED",
    "NETWORK_ERROR",
    "INVALID_RESPONSE",
  ] as const)(
    "does not classify %s as an access failure",
    (code) => {
      expect(
        isRelationshipAccessError(
          new RelationshipClientError(code),
        ),
      ).toBe(false);
    },
  );
});

describe("Relationship cancellation classification", () => {
  it("recognizes cancelled requests", () => {
    expect(
      isRelationshipRequestAborted(
        new RelationshipClientError("REQUEST_ABORTED"),
      ),
    ).toBe(true);
  });

  it.each([
    ...relationshipApiErrorCodes,
    "NETWORK_ERROR",
    "INVALID_RESPONSE",
  ] as const)(
    "does not classify %s as cancellation",
    (code) => {
      expect(
        isRelationshipRequestAborted(
          new RelationshipClientError(code),
        ),
      ).toBe(false);
    },
  );
});
