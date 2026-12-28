import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/firebase/serverAuth", () => ({
  ServerAuthenticationError:
    class ServerAuthenticationError extends Error {},
}));

import {
  RELATIONSHIP_ERROR_CODES,
  type RelationshipErrorCode,
} from "@/types/relationship/errors";

import type {
  RelationshipApiErrorCode,
} from "@/types/relationship/api";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  mapRelationshipApiError,
} from "./relationshipApiErrors";

const expected = {
  UNAUTHENTICATED: [401, "UNAUTHENTICATED"],
  EMAIL_VERIFICATION_REQUIRED: [403, "EMAIL_VERIFICATION_REQUIRED"],
  ACCOUNT_UNAVAILABLE: [403, "ACCOUNT_UNAVAILABLE"],
  VALIDATION_FAILED: [400, "VALIDATION_FAILED"],
  SELF_CONNECTION: [400, "SELF_CONNECTION"],
  CONNECTION_UNAVAILABLE: [409, "CONFLICT"],
  PERMISSION_DENIED: [403, "PERMISSION_DENIED"],
  NOT_FOUND: [404, "NOT_FOUND"],
  CONFLICT: [409, "CONFLICT"],
  RATE_LIMITED: [429, "RATE_LIMITED"],
  REQUEST_TOO_LARGE: [413, "REQUEST_TOO_LARGE"],
  INTEGRITY_ERROR: [500, "INTERNAL_ERROR"],
  TEMPORARILY_UNAVAILABLE: [503, "TEMPORARILY_UNAVAILABLE"],
} satisfies Record<
  RelationshipErrorCode,
  readonly [number, RelationshipApiErrorCode]
>;

describe("Relationship API domain errors", () => {
  it.each(RELATIONSHIP_ERROR_CODES)(
    "maps and sanitizes %s",
    (code) => {
      const logger = vi.spyOn(console, "error")
        .mockImplementation(() => {});

      try {
        const privateMessage =
          "private-account-and-resource-information";

        const result = mapRelationshipApiError(
          new RelationshipDomainError(
            code,
            privateMessage,
          ),
        );

        expect(result.status).toBe(
          expected[code][0],
        );

        expect(result.body.ok).toBe(false);

        expect(result.body.error.code).toBe(
          expected[code][1],
        );

        expect(result.body.error.message.length)
          .toBeGreaterThan(0);

        expect(JSON.stringify(result))
          .not.toContain(privateMessage);

        expect(JSON.stringify(logger.mock.calls))
          .not.toContain(privateMessage);
      } finally {
        logger.mockRestore();
      }
    },
  );

  it("does not expose integrity details", () => {
    const logger = vi.spyOn(console, "error")
      .mockImplementation(() => {});

    try {
      const result = mapRelationshipApiError(
        new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "private-document-path",
        ),
      );

      expect(result.status).toBe(500);

      expect(result.body.error.code)
        .toBe("INTERNAL_ERROR");

      expect(logger).toHaveBeenCalledOnce();

      expect(JSON.stringify(logger.mock.calls))
        .not.toContain("private-document-path");
    } finally {
      logger.mockRestore();
    }
  });

  it("safely handles unexpected runtime domain codes", () => {
    const logger = vi.spyOn(console, "error")
      .mockImplementation(() => {});

    try {
      const result = mapRelationshipApiError(
        new RelationshipDomainError(
          "constructor" as RelationshipErrorCode,
        ),
      );

      expect(result.status).toBe(500);

      expect(result.body.error.code)
        .toBe("INTERNAL_ERROR");
    } finally {
      logger.mockRestore();
    }
  });
});
