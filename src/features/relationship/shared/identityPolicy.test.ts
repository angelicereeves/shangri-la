import {
  describe,
  expect,
  it,
} from "vitest";

import {
  assertEligibleRelationshipAccount,
  assertDistinctRelationshipAccounts,
  allowsIncomingConnectionRequests,
} from "./identityPolicy";

const eligibleAccount = {
  userId: "user-a",
  emailVerified: true,
  disabled: false,
};

describe("relationship account eligibility", () => {
  it("accepts an eligible verified account", () => {
    expect(() =>
      assertEligibleRelationshipAccount(
        eligibleAccount,
      ),
    ).not.toThrow();
  });

  it("rejects unverified accounts", () => {
    expect(() =>
      assertEligibleRelationshipAccount({
        ...eligibleAccount,
        emailVerified: false,
      }),
    ).toThrow("EMAIL_VERIFICATION_REQUIRED");
  });

  it("rejects disabled accounts", () => {
    expect(() =>
      assertEligibleRelationshipAccount({
        ...eligibleAccount,
        disabled: true,
      }),
    ).toThrow("ACCOUNT_UNAVAILABLE");
  });

  it.each(["", " ", "\t"])(
    "rejects invalid identity %j",
    (userId) => {
      expect(() =>
        assertEligibleRelationshipAccount({
          ...eligibleAccount,
          userId,
        }),
      ).toThrow("ACCOUNT_UNAVAILABLE");
    },
  );
});

describe("relationship identity boundaries", () => {
  it("accepts distinct accounts", () => {
    expect(() =>
      assertDistinctRelationshipAccounts(
        "user-a",
        "user-b",
      ),
    ).not.toThrow();
  });

  it("rejects self-connections", () => {
    expect(() =>
      assertDistinctRelationshipAccounts(
        "user-a",
        "user-a",
      ),
    ).toThrow("SELF_CONNECTION");
  });

  it.each([
    ["", "user-b"],
    ["user-a", ""],
    [" ", "user-b"],
    ["user-a", " "],
  ])("rejects missing identity", (actor, target) => {
    expect(() =>
      assertDistinctRelationshipAccounts(
        actor,
        target,
      ),
    ).toThrow("VALIDATION_FAILED");
  });
});

describe("relationship connection privacy", () => {
  it("allows explicitly enabled requests", () => {
    expect(
      allowsIncomingConnectionRequests({
        privacy: {
          allowConnectionRequests: true,
        },
      }),
    ).toBe(true);
  });

  it.each([
    undefined,
    null,
    false,
    [],
    {},
    { privacy: null },
    { privacy: [] },
    { privacy: {} },
    { privacy: { allowConnectionRequests: false } },
    { privacy: { allowConnectionRequests: "true" } },
    { privacy: { allowConnectionRequests: 1 } },
  ])("denies unavailable or invalid consent: %j", (value) => {
    expect(
      allowsIncomingConnectionRequests(value),
    ).toBe(false);
  });
});
