import { describe, expect, it } from "vitest";

import {
  isValidGrowthEntityVersion,
  assertGrowthExpectedVersion,
  getNextGrowthEntityVersion,
  resolveGrowthMutationVersion,
} from "./concurrency";

import {
  GrowthDomainError,
} from "./mutationError";

describe("Growth concurrency", () => {
  it.each([
    1,
    2,
    100,
    Number.MAX_SAFE_INTEGER,
  ])("accepts valid version %s", (version) => {
    expect(
      isValidGrowthEntityVersion(version),
    ).toBe(true);
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "1",
    null,
    undefined,
    true,
    {},
    [],
  ])("rejects invalid version %s", (version) => {
    expect(
      isValidGrowthEntityVersion(version),
    ).toBe(false);
  });

  it("accepts matching expected versions", () => {
    expect(() =>
      assertGrowthExpectedVersion(3, 3),
    ).not.toThrow();
  });

  it("rejects stale expected versions", () => {
    expect(() =>
      assertGrowthExpectedVersion(3, 2),
    ).toThrow(
      expect.objectContaining({
        code: "VERSION_CONFLICT",
      }),
    );
  });

  it("rejects future expected versions", () => {
    expect(() =>
      assertGrowthExpectedVersion(3, 4),
    ).toThrow(
      expect.objectContaining({
        code: "VERSION_CONFLICT",
      }),
    );
  });

  it("distinguishes invalid stored versions", () => {
    expect(() =>
      assertGrowthExpectedVersion(0, 1),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("distinguishes invalid expected versions", () => {
    expect(() =>
      assertGrowthExpectedVersion(1, 0),
    ).toThrow(
      expect.objectContaining({
        code: "VALIDATION_FAILED",
      }),
    );
  });

  it("increments versions exactly once", () => {
    expect(getNextGrowthEntityVersion(1)).toBe(2);
    expect(getNextGrowthEntityVersion(50)).toBe(51);
  });

  it("supports the highest valid version", () => {
    expect(
      getNextGrowthEntityVersion(
        Number.MAX_SAFE_INTEGER - 1,
      ),
    ).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("rejects version overflow", () => {
    expect(() =>
      getNextGrowthEntityVersion(
        Number.MAX_SAFE_INTEGER,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "LIMIT_EXCEEDED",
      }),
    );
  });

  it("rejects advancement of invalid stored versions", () => {
    expect(() =>
      getNextGrowthEntityVersion(-1),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("increments versions for changed mutations", () => {
    expect(
      resolveGrowthMutationVersion(4, 4, true),
    ).toBe(5);
  });

  it("preserves versions for unchanged mutations", () => {
    expect(
      resolveGrowthMutationVersion(4, 4, false),
    ).toBe(4);
  });

  it("rejects stale changed mutations", () => {
    expect(() =>
      resolveGrowthMutationVersion(4, 3, true),
    ).toThrow(
      expect.objectContaining({
        code: "VERSION_CONFLICT",
      }),
    );
  });

  it("rejects stale unchanged mutations", () => {
    expect(() =>
      resolveGrowthMutationVersion(4, 3, false),
    ).toThrow(
      expect.objectContaining({
        code: "VERSION_CONFLICT",
      }),
    );
  });

  it("allows unchanged mutations at the version ceiling", () => {
    expect(
      resolveGrowthMutationVersion(
        Number.MAX_SAFE_INTEGER,
        Number.MAX_SAFE_INTEGER,
        false,
      ),
    ).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("preserves structured domain error metadata", () => {
    const error = new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid input.",
      [
        {
          path: ["title"],
          message: "Required.",
        },
      ],
    );

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("GrowthDomainError");
    expect(error.code).toBe("VALIDATION_FAILED");
    expect(error.fieldErrors).toHaveLength(1);
  });
});

describe("Growth mutation version runtime integrity", () => {
  it.each([
    undefined,
    null,
    0,
    1,
    "",
    "false",
    "true",
    {},
    [],
  ])("rejects invalid change indicator %j", (value) => {
    expect(() =>
      resolveGrowthMutationVersion(
        1,
        1,
        value as boolean,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("verifies concurrency before resolving changes", () => {
    expect(() =>
      resolveGrowthMutationVersion(
        2,
        1,
        undefined as unknown as boolean,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "VERSION_CONFLICT",
      }),
    );
  });

  it("rejects changed mutations at the version ceiling", () => {
    expect(() =>
      resolveGrowthMutationVersion(
        Number.MAX_SAFE_INTEGER,
        Number.MAX_SAFE_INTEGER,
        true,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "LIMIT_EXCEEDED",
      }),
    );
  });
});
