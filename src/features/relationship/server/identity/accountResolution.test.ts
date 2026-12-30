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
  getUserByEmail: vi.fn(),
  get: vi.fn(),
  collection: vi.fn(),
  doc: vi.fn(),
}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminAuth: () => ({
    getUser: mocks.getUser,
    getUserByEmail: mocks.getUserByEmail,
  }),
  getFirebaseAdminFirestore: () => ({
    collection: mocks.collection,
  }),
}));

import {
  resolveRelationshipAccount,
  resolveRelationshipAccountByEmail,
  canReceiveRelationshipRequests,
  resolveEmailInvitationCandidate,
  readConnectionProfile,
} from "./accountResolution";

const actor = {
  uid: "user-a",
  emailVerified: true,
  disabled: false,
};

const target = {
  uid: "user-b",
  emailVerified: true,
  disabled: false,
};

beforeEach(() => {
  vi.resetAllMocks();

  mocks.getUser.mockResolvedValue(actor);
  mocks.getUserByEmail.mockResolvedValue(target);

  mocks.collection.mockReturnValue({
    doc: mocks.doc,
  });

  mocks.doc.mockReturnValue({
    collection: mocks.collection,
    get: mocks.get,
  });

  mocks.get.mockResolvedValue({
    exists: true,
    data: () => ({
      privacy: {
        allowConnectionRequests: true,
      },
    }),
  });
});

describe("trusted relationship account resolution", () => {
  it("returns a restricted account identity", async () => {
    await expect(
      resolveRelationshipAccount("user-a"),
    ).resolves.toEqual({
      userId: "user-a",
      emailVerified: true,
      disabled: false,
    });
  });

  it("rejects unverified accounts", async () => {
    mocks.getUser.mockResolvedValue({
      ...actor,
      emailVerified: false,
    });

    await expect(
      resolveRelationshipAccount("user-a"),
    ).rejects.toThrow("EMAIL_VERIFICATION_REQUIRED");
  });

  it("rejects disabled accounts", async () => {
    mocks.getUser.mockResolvedValue({
      ...actor,
      disabled: true,
    });

    await expect(
      resolveRelationshipAccount("user-a"),
    ).rejects.toThrow("ACCOUNT_UNAVAILABLE");
  });

  it("rejects missing accounts", async () => {
    mocks.getUser.mockRejectedValue({
      code: "auth/user-not-found",
    });

    await expect(
      resolveRelationshipAccount("user-a"),
    ).rejects.toThrow("ACCOUNT_UNAVAILABLE");
  });

  it("handles unexpected authentication failures", async () => {
    mocks.getUser.mockRejectedValue(
      new Error("Internal Firebase error"),
    );

    await expect(
      resolveRelationshipAccount("user-a"),
    ).rejects.toThrow("TEMPORARILY_UNAVAILABLE");
  });
});

describe("internal email resolution", () => {
  it("normalizes an email before lookup", async () => {
    await resolveRelationshipAccountByEmail(
      " Example@Example.com ",
    );

    expect(
      mocks.getUserByEmail,
    ).toHaveBeenCalledWith("example@example.com");
  });

  it("returns null for unknown accounts", async () => {
    mocks.getUserByEmail.mockRejectedValue({
      code: "auth/user-not-found",
    });

    await expect(
      resolveRelationshipAccountByEmail(
        "example@example.com",
      ),
    ).resolves.toBeNull();
  });

  it("returns null for disabled accounts", async () => {
    mocks.getUserByEmail.mockResolvedValue({
      ...target,
      disabled: true,
    });

    await expect(
      resolveRelationshipAccountByEmail(
        "example@example.com",
      ),
    ).resolves.toBeNull();
  });

  it("returns null for unverified accounts", async () => {
    mocks.getUserByEmail.mockResolvedValue({
      ...target,
      emailVerified: false,
    });

    await expect(
      resolveRelationshipAccountByEmail(
        "example@example.com",
      ),
    ).resolves.toBeNull();
  });

  it("rejects malformed email addresses", async () => {
    await expect(
      resolveRelationshipAccountByEmail("invalid"),
    ).rejects.toThrow("VALIDATION_FAILED");

    expect(
      mocks.getUserByEmail,
    ).not.toHaveBeenCalled();
  });
});

describe("connection request privacy", () => {
  it("allows explicitly enabled requests", async () => {
    await expect(
      canReceiveRelationshipRequests("user-b"),
    ).resolves.toBe(true);
  });

  it("denies missing preferences", async () => {
    mocks.get.mockResolvedValue({
      exists: false,
    });

    await expect(
      canReceiveRelationshipRequests("user-b"),
    ).resolves.toBe(false);
  });

  it("denies explicitly disabled requests", async () => {
    mocks.get.mockResolvedValue({
      exists: true,
      data: () => ({
        privacy: {
          allowConnectionRequests: false,
        },
      }),
    });

    await expect(
      canReceiveRelationshipRequests("user-b"),
    ).resolves.toBe(false);
  });
});

describe("email invitation candidates", () => {
  it("resolves an eligible candidate", async () => {
    await expect(
      resolveEmailInvitationCandidate(
        "user-a",
        "example@example.com",
      ),
    ).resolves.toEqual({
      userId: "user-b",
      emailVerified: true,
      disabled: false,
    });
  });

  it("rejects self-connections", async () => {
    mocks.getUserByEmail.mockResolvedValue(actor);

    await expect(
      resolveEmailInvitationCandidate(
        "user-a",
        "example@example.com",
      ),
    ).rejects.toThrow("SELF_CONNECTION");
  });

  it("does not resolve candidates without consent", async () => {
    mocks.get.mockResolvedValue({
      exists: false,
    });

    await expect(
      resolveEmailInvitationCandidate(
        "user-a",
        "example@example.com",
      ),
    ).resolves.toBeNull();
  });
});

describe("restricted connection profiles", () => {
  it("excludes private account fields", async () => {
    mocks.get.mockResolvedValue({
      exists: true,
      data: () => ({
        uid: "user-a",
        displayName: "Example User",
        email: "private@example.com",
        role: "admin",
        privateNotes: "Private information",
      }),
    });

    await expect(
      readConnectionProfile("user-a"),
    ).resolves.toEqual({
      userId: "user-a",
      displayName: "Example User",
    });
  });

  it("rejects inconsistent profile ownership", async () => {
    mocks.get.mockResolvedValue({
      exists: true,
      data: () => ({
        uid: "another-user",
        displayName: "Example User",
      }),
    });

    await expect(
      readConnectionProfile("user-a"),
    ).rejects.toThrow("INTEGRITY_ERROR");
  });

  it("rejects missing profiles", async () => {
    mocks.get.mockResolvedValue({
      exists: false,
    });

    await expect(
      readConnectionProfile("user-a"),
    ).rejects.toThrow("ACCOUNT_UNAVAILABLE");
  });
});
