import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  requireAuthenticatedUser: vi.fn(),
  resolveRelationshipAccount: vi.fn(),
}));

vi.mock("@/lib/firebase/serverAuth", () => ({
  requireAuthenticatedUser:
    mocks.requireAuthenticatedUser,
}));

vi.mock("./accountResolution", () => ({
  resolveRelationshipAccount:
    mocks.resolveRelationshipAccount,
}));

import {
  requireRelationshipActor,
} from "./requireRelationshipActor";

beforeEach(() => {
  vi.resetAllMocks();

  mocks.requireAuthenticatedUser
    .mockResolvedValue("user-a");

  mocks.resolveRelationshipAccount
    .mockResolvedValue({
      userId: "user-a",
      emailVerified: true,
      disabled: false,
    });
});

describe("trusted relationship actors", () => {
  it("derives identity from authentication", async () => {
    const request = new Request(
      "http://localhost/api/relationship/mutations",
      {
        method: "POST",
        body: JSON.stringify({
          userId: "another-user",
        }),
      },
    );

    await expect(
      requireRelationshipActor(request),
    ).resolves.toEqual({
      userId: "user-a",
    });

    expect(
      mocks.resolveRelationshipAccount,
    ).toHaveBeenCalledWith("user-a");
  });

  it("rejects failed authentication", async () => {
    mocks.requireAuthenticatedUser
      .mockRejectedValue(new Error("Unauthenticated"));

    await expect(
      requireRelationshipActor(
        new Request("http://localhost"),
      ),
    ).rejects.toThrow("Unauthenticated");

    expect(
      mocks.resolveRelationshipAccount,
    ).not.toHaveBeenCalled();
  });

  it("rejects ineligible authenticated accounts", async () => {
    mocks.resolveRelationshipAccount
      .mockRejectedValue(
        new Error("ACCOUNT_UNAVAILABLE"),
      );

    await expect(
      requireRelationshipActor(
        new Request("http://localhost"),
      ),
    ).rejects.toThrow("ACCOUNT_UNAVAILABLE");
  });
});
