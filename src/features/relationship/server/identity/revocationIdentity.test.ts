import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminAuth: () => ({
    getUser: mocks.getUser,
  }),
}));

import {
  assertRelationshipRevocationAccount,
} from "./revocationIdentity";

describe("relationship revocation identity", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it.each([true, false])(
    "permits enabled accounts with emailVerified=%s",
    async (emailVerified) => {
      mocks.getUser.mockResolvedValue({
        uid: "user-a",
        disabled: false,
        emailVerified,
      });

      await expect(
        assertRelationshipRevocationAccount("user-a"),
      ).resolves.toBeUndefined();
    },
  );

  it("rejects disabled accounts", async () => {
    mocks.getUser.mockResolvedValue({
      uid: "user-a",
      disabled: true,
      emailVerified: true,
    });

    await expect(
      assertRelationshipRevocationAccount("user-a"),
    ).rejects.toMatchObject({
      code: "ACCOUNT_UNAVAILABLE",
    });
  });

  it("rejects mismatched account identities", async () => {
    mocks.getUser.mockResolvedValue({
      uid: "user-b",
      disabled: false,
      emailVerified: true,
    });

    await expect(
      assertRelationshipRevocationAccount("user-a"),
    ).rejects.toMatchObject({
      code: "ACCOUNT_UNAVAILABLE",
    });
  });

  it("rejects missing accounts", async () => {
    mocks.getUser.mockRejectedValue({
      code: "auth/user-not-found",
    });

    await expect(
      assertRelationshipRevocationAccount("user-a"),
    ).rejects.toMatchObject({
      code: "ACCOUNT_UNAVAILABLE",
    });
  });

  it("handles unexpected authentication failures", async () => {
    mocks.getUser.mockRejectedValue(
      new Error("Unexpected authentication failure"),
    );

    await expect(
      assertRelationshipRevocationAccount("user-a"),
    ).rejects.toMatchObject({
      code: "TEMPORARILY_UNAVAILABLE",
    });
  });

  it.each(["", "   "])(
    "rejects empty identities",
    async (userId) => {
      await expect(
        assertRelationshipRevocationAccount(userId),
      ).rejects.toMatchObject({
        code: "UNAUTHENTICATED",
      });

      expect(mocks.getUser).not.toHaveBeenCalled();
    },
  );
});
