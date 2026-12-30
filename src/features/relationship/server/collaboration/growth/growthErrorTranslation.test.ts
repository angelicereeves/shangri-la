import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  GROWTH_ERROR_CODES,
  type GrowthErrorCode,
} from "@/types/growth/errors";

import type {
  RelationshipErrorCode,
} from "@/types/relationship/errors";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

import {
  translateCollaborativeGrowthError,
  withCollaborativeGrowthErrors,
} from "./growthErrorTranslation";

/* =========================================================
   Expected error classification
========================================================= */

const EXPECTED_CODES = {
  UNAUTHENTICATED: "UNAUTHENTICATED",
  FORBIDDEN: "PERMISSION_DENIED",
  NOT_FOUND: "NOT_FOUND",
  VALIDATION_FAILED: "VALIDATION_FAILED",
  VERSION_CONFLICT: "CONFLICT",
  INVALID_TRANSITION: "CONFLICT",
  DUPLICATE_OPERATION: "CONFLICT",
  OPERATION_ID_CONFLICT: "CONFLICT",
  REFERENCE_NOT_FOUND: "CONFLICT",
  REFERENCE_ARCHIVED: "CONFLICT",
  DEPENDENCY_CONFLICT: "CONFLICT",
  DEPENDENCY_CYCLE: "CONFLICT",
  ACTIVE_TIMER_EXISTS: "CONFLICT",
  TIMER_ID_MISMATCH: "CONFLICT",
  LIMIT_EXCEEDED: "CONFLICT",
  REQUEST_TOO_LARGE: "REQUEST_TOO_LARGE",
  INTEGRITY_ERROR: "INTEGRITY_ERROR",
  RATE_LIMITED: "RATE_LIMITED",
  TEMPORARILY_UNAVAILABLE: "TEMPORARILY_UNAVAILABLE",
} as const satisfies Record<
  GrowthErrorCode,
  RelationshipErrorCode
>;

const PRIVATE_MESSAGE =
  "Owner owner-private has a private dependency dependency-secret.";

const PRIVATE_FIELD_ERRORS = [
  {
    path: ["privateNotes"],
    message: "Private owner information.",
  },
  {
    path: ["dependencyIds", 0],
    message: "dependency-secret",
  },
];

/* =========================================================
   Exhaustive error translation
========================================================= */

describe("Collaborative Growth error translation", () => {
  it("covers every supported Growth error code", () => {
    expect(
      Object.keys(EXPECTED_CODES).sort(),
    ).toEqual(
      [...GROWTH_ERROR_CODES].sort(),
    );
  });

  it.each(GROWTH_ERROR_CODES)(
    "translates %s into the expected Relationship code",
    (code) => {
      const original = new GrowthDomainError(
        code,
        PRIVATE_MESSAGE,
        PRIVATE_FIELD_ERRORS,
      );

      const translated =
        translateCollaborativeGrowthError(original);

      expect(translated)
        .toBeInstanceOf(RelationshipDomainError);

      expect(translated).toMatchObject({
        code: EXPECTED_CODES[code],
        name: "RelationshipDomainError",
      });

      expect(translated).not.toBe(original);
    },
  );

  it.each(GROWTH_ERROR_CODES)(
    "sanitizes private information for %s",
    (code) => {
      const original = new GrowthDomainError(
        code,
        PRIVATE_MESSAGE,
        PRIVATE_FIELD_ERRORS,
      );

      const translated =
        translateCollaborativeGrowthError(
          original,
        ) as RelationshipDomainError;

      expect(translated.message)
        .not.toContain(PRIVATE_MESSAGE);

      expect(translated.message)
        .not.toContain("owner-private");

      expect(translated.message)
        .not.toContain("dependency-secret");

      expect(translated.message)
        .not.toContain("privateNotes");

      expect(translated.message.length)
        .toBeGreaterThan(0);

      expect(translated)
        .not.toHaveProperty("fieldErrors");

      expect(translated)
        .not.toHaveProperty("cause");

      expect(JSON.stringify(translated))
        .not.toContain("dependency-secret");

      expect(translated.stack)
        .not.toContain(PRIVATE_MESSAGE);
    },
  );

  it("does not mutate the original Growth error", () => {
    const original = new GrowthDomainError(
      "VALIDATION_FAILED",
      PRIVATE_MESSAGE,
      PRIVATE_FIELD_ERRORS,
    );

    translateCollaborativeGrowthError(original);

    expect(original.code)
      .toBe("VALIDATION_FAILED");

    expect(original.message)
      .toBe(PRIVATE_MESSAGE);

    expect(original.fieldErrors)
      .toEqual(PRIVATE_FIELD_ERRORS);

    expect(original.name)
      .toBe("GrowthDomainError");
  });
});

/* =========================================================
   Privacy-preserving conflict classification
========================================================= */

describe("Collaborative Growth conflict privacy", () => {
  const conflictCodes = [
    "VERSION_CONFLICT",
    "INVALID_TRANSITION",
    "DUPLICATE_OPERATION",
    "OPERATION_ID_CONFLICT",
    "REFERENCE_NOT_FOUND",
    "REFERENCE_ARCHIVED",
    "DEPENDENCY_CONFLICT",
    "DEPENDENCY_CYCLE",
    "ACTIVE_TIMER_EXISTS",
    "TIMER_ID_MISMATCH",
    "LIMIT_EXCEEDED",
  ] as const satisfies readonly GrowthErrorCode[];

  it.each(conflictCodes)(
    "returns a generic conflict for %s",
    (code) => {
      const translated =
        translateCollaborativeGrowthError(
          new GrowthDomainError(
            code,
            PRIVATE_MESSAGE,
          ),
        );

      expect(translated).toMatchObject({
        code: "CONFLICT",
        message:
          "The collaborative Growth operation conflicts with the current resource state.",
      });
    },
  );

  it("does not distinguish missing and archived private references", () => {
    const missing =
      translateCollaborativeGrowthError(
        new GrowthDomainError(
          "REFERENCE_NOT_FOUND",
          "Missing private reference.",
        ),
      );

    const archived =
      translateCollaborativeGrowthError(
        new GrowthDomainError(
          "REFERENCE_ARCHIVED",
          "Archived private reference.",
        ),
      );

    expect(missing).toMatchObject({
      code: "CONFLICT",
      message:
        "The collaborative Growth operation conflicts with the current resource state.",
    });

    expect(archived).toMatchObject({
      code: "CONFLICT",
      message:
        "The collaborative Growth operation conflicts with the current resource state.",
    });
  });

  it("preserves the distinction between unavailable targets and private references", () => {
    const target =
      translateCollaborativeGrowthError(
        new GrowthDomainError(
          "NOT_FOUND",
          "Missing target.",
        ),
      );

    const reference =
      translateCollaborativeGrowthError(
        new GrowthDomainError(
          "REFERENCE_NOT_FOUND",
          "Missing private reference.",
        ),
      );

    expect(target).toMatchObject({
      code: "NOT_FOUND",
    });

    expect(reference).toMatchObject({
      code: "CONFLICT",
    });
  });
});

/* =========================================================
   Invalid runtime error classifications
========================================================= */

describe("Collaborative Growth unknown error codes", () => {
  it.each([
    "UNKNOWN_ERROR",
    "",
    "__proto__",
    "constructor",
    "toString",
    "hasOwnProperty",
    null,
    undefined,
    123,
  ])(
    "fails closed for an unsupported code: %s",
    (code) => {
      const original = new GrowthDomainError(
        code as GrowthErrorCode,
        PRIVATE_MESSAGE,
        PRIVATE_FIELD_ERRORS,
      );

      const translated =
        translateCollaborativeGrowthError(original);

      expect(translated)
        .toBeInstanceOf(RelationshipDomainError);

      expect(translated).toMatchObject({
        code: "INTEGRITY_ERROR",
        message:
          "Collaborative Growth integrity validation failed.",
      });

      expect(translated)
        .not.toHaveProperty("fieldErrors");
    },
  );
});

/* =========================================================
   Existing and unexpected error preservation
========================================================= */

describe("Collaborative Growth error preservation", () => {
  it("preserves existing Relationship errors", () => {
    const original = new RelationshipDomainError(
      "PERMISSION_DENIED",
      "Operation denied.",
    );

    expect(
      translateCollaborativeGrowthError(original),
    ).toBe(original);
  });

  it("preserves unexpected Error instances", () => {
    const original = new Error(
      "Unexpected persistence failure.",
    );

    expect(
      translateCollaborativeGrowthError(original),
    ).toBe(original);
  });

  it("preserves unexpected TypeError instances", () => {
    const original = new TypeError(
      "Unexpected runtime failure.",
    );

    expect(
      translateCollaborativeGrowthError(original),
    ).toBe(original);
  });

  it.each([
    null,
    undefined,
    false,
    true,
    0,
    123,
    "unexpected",
    Symbol("unexpected"),
  ])(
    "preserves unexpected thrown values: %s",
    (value) => {
      expect(
        translateCollaborativeGrowthError(value),
      ).toBe(value);
    },
  );

  it("does not trust objects impersonating Growth errors", () => {
    const impersonator = {
      name: "GrowthDomainError",
      code: "VERSION_CONFLICT",
      message: PRIVATE_MESSAGE,
    };

    expect(
      translateCollaborativeGrowthError(
        impersonator,
      ),
    ).toBe(impersonator);
  });

  it("does not translate an existing Relationship error twice", () => {
    const translated =
      translateCollaborativeGrowthError(
        new GrowthDomainError(
          "VERSION_CONFLICT",
          PRIVATE_MESSAGE,
        ),
      );

    expect(
      translateCollaborativeGrowthError(
        translated,
      ),
    ).toBe(translated);
  });
});

/* =========================================================
   Collaborative execution boundary
========================================================= */

describe("Collaborative Growth execution boundary", () => {
  it("returns synchronous results unchanged", async () => {
    const result = {
      entityId: "skill-a",
      version: 2,
      changed: true,
    };

    await expect(
      withCollaborativeGrowthErrors(
        () => result,
      ),
    ).resolves.toBe(result);
  });

  it("returns asynchronous results unchanged", async () => {
    const result = {
      entityId: "skill-a",
      version: 2,
      changed: false,
    };

    await expect(
      withCollaborativeGrowthErrors(
        () => Promise.resolve(result),
      ),
    ).resolves.toBe(result);
  });

  it("preserves undefined results", async () => {
    await expect(
      withCollaborativeGrowthErrors(
        () => undefined,
      ),
    ).resolves.toBeUndefined();
  });

  it("preserves false results", async () => {
    await expect(
      withCollaborativeGrowthErrors(
        () => false,
      ),
    ).resolves.toBe(false);
  });

  it("executes successful operations exactly once", async () => {
    const operation = vi.fn(() => "success");

    await expect(
      withCollaborativeGrowthErrors(operation),
    ).resolves.toBe("success");

    expect(operation).toHaveBeenCalledTimes(1);
  });

  it("translates synchronous Growth failures", async () => {
    const operation = vi.fn(() => {
      throw new GrowthDomainError(
        "VERSION_CONFLICT",
        PRIVATE_MESSAGE,
      );
    });

    await expect(
      withCollaborativeGrowthErrors(operation),
    ).rejects.toMatchObject({
      name: "RelationshipDomainError",
      code: "CONFLICT",
      message:
        "The collaborative Growth operation conflicts with the current resource state.",
    });

    expect(operation).toHaveBeenCalledTimes(1);
  });

  it("translates asynchronous Growth failures", async () => {
    const operation = vi.fn(() =>
      Promise.reject(
        new GrowthDomainError(
          "INTEGRITY_ERROR",
          PRIVATE_MESSAGE,
        ),
      ),
    );

    await expect(
      withCollaborativeGrowthErrors(operation),
    ).rejects.toMatchObject({
      name: "RelationshipDomainError",
      code: "INTEGRITY_ERROR",
      message:
        "Collaborative Growth integrity validation failed.",
    });

    expect(operation).toHaveBeenCalledTimes(1);
  });

  it("preserves synchronous Relationship failures", async () => {
    const original = new RelationshipDomainError(
      "PERMISSION_DENIED",
      "Operation denied.",
    );

    await expect(
      withCollaborativeGrowthErrors(() => {
        throw original;
      }),
    ).rejects.toBe(original);
  });

  it("preserves asynchronous Relationship failures", async () => {
    const original = new RelationshipDomainError(
      "CONFLICT",
      "Stale authorization.",
    );

    await expect(
      withCollaborativeGrowthErrors(
        () => Promise.reject(original),
      ),
    ).rejects.toBe(original);
  });

  it("preserves unexpected synchronous failures", async () => {
    const original = new Error(
      "Unexpected failure.",
    );

    await expect(
      withCollaborativeGrowthErrors(() => {
        throw original;
      }),
    ).rejects.toBe(original);
  });

  it("preserves unexpected asynchronous failures", async () => {
    const original = new Error(
      "Unexpected persistence failure.",
    );

    await expect(
      withCollaborativeGrowthErrors(
        () => Promise.reject(original),
      ),
    ).rejects.toBe(original);
  });

  it("does not retry failed operations", async () => {
    const operation = vi.fn(() => {
      throw new GrowthDomainError(
        "TEMPORARILY_UNAVAILABLE",
        PRIVATE_MESSAGE,
      );
    });

    await expect(
      withCollaborativeGrowthErrors(operation),
    ).rejects.toMatchObject({
      code: "TEMPORARILY_UNAVAILABLE",
    });

    expect(operation).toHaveBeenCalledTimes(1);
  });

  it("does not swallow unexpected thrown values", async () => {
    await expect(
      withCollaborativeGrowthErrors(() => {
        throw "unexpected";
      }),
    ).rejects.toBe("unexpected");
  });
});
