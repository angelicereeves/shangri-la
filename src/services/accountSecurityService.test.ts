import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  auth: {
    currentUser: null as unknown,
  },
  credential: vi.fn(),
  reauthenticate: vi.fn(),
  updatePassword: vi.fn(),
  verifyBeforeUpdateEmail: vi.fn(),
}));

vi.mock("firebase/auth", () => ({
  EmailAuthProvider: {
    PROVIDER_ID: "password",
    credential: mocks.credential,
  },
  reauthenticateWithCredential:
    mocks.reauthenticate,
  updatePassword: mocks.updatePassword,
  verifyBeforeUpdateEmail:
    mocks.verifyBeforeUpdateEmail,
}));

vi.mock("@/lib/firebase/client", () => ({
  auth: mocks.auth,
}));

import {
  confirmAccountPassword,
  changeAccountPassword,
  requestAccountEmailChange,
} from "@/services/accountSecurityService";

const uid = "account-security-user";

const validInput = {
  currentPassword: "ExistingPassword123!",
  newPassword: "ReplacementPassword456!",
};

function createUser(
  overrides: Record<string, unknown> = {}
) {
  return {
    uid,
    email: "member@example.com",
    providerData: [
      {
        providerId: "password",
      },
    ],
    ...overrides,
  };
}

const credential = {
  providerId: "password",
};

beforeEach(() => {
  vi.resetAllMocks();

  mocks.auth.currentUser = createUser();

  mocks.credential.mockReturnValue(
    credential
  );

  mocks.reauthenticate.mockResolvedValue(
    undefined
  );

  mocks.updatePassword.mockResolvedValue(
    undefined
  );

  mocks.verifyBeforeUpdateEmail.mockResolvedValue(
    undefined
  );
});

describe("Account password confirmation", () => {
  it("reauthenticates the current account", async () => {
    await confirmAccountPassword(
      uid,
      validInput.currentPassword
    );

    expect(
      mocks.credential
    ).toHaveBeenCalledWith(
      "member@example.com",
      validInput.currentPassword
    );

    expect(
      mocks.reauthenticate
    ).toHaveBeenCalledWith(
      mocks.auth.currentUser,
      credential
    );

    expect(
      mocks.updatePassword
    ).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests", async () => {
    mocks.auth.currentUser = null;

    await expect(
      confirmAccountPassword(
        uid,
        validInput.currentPassword
      )
    ).rejects.toThrow();

    expect(
      mocks.reauthenticate
    ).not.toHaveBeenCalled();
  });

  it("rejects a mismatched account", async () => {
    await expect(
      confirmAccountPassword(
        "different-user",
        validInput.currentPassword
      )
    ).rejects.toThrow();

    expect(
      mocks.reauthenticate
    ).not.toHaveBeenCalled();
  });

  it("rejects an empty password", async () => {
    await expect(
      confirmAccountPassword(uid, "")
    ).rejects.toThrow();

    expect(
      mocks.reauthenticate
    ).not.toHaveBeenCalled();
  });

  it("rejects accounts without an email", async () => {
    mocks.auth.currentUser = createUser({
      email: null,
    });

    await expect(
      confirmAccountPassword(
        uid,
        validInput.currentPassword
      )
    ).rejects.toThrow();

    expect(
      mocks.reauthenticate
    ).not.toHaveBeenCalled();
  });

  it("rejects unsupported authentication providers", async () => {
    mocks.auth.currentUser = createUser({
      providerData: [
        {
          providerId: "google.com",
        },
      ],
    });

    await expect(
      confirmAccountPassword(
        uid,
        validInput.currentPassword
      )
    ).rejects.toThrow();

    expect(
      mocks.reauthenticate
    ).not.toHaveBeenCalled();
  });
});

describe("Account password changes", () => {
  it("reauthenticates before changing the password", async () => {
    await changeAccountPassword(
      uid,
      validInput
    );

    expect(
      mocks.reauthenticate
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.updatePassword
    ).toHaveBeenCalledWith(
      mocks.auth.currentUser,
      validInput.newPassword
    );

    expect(
      mocks.reauthenticate.mock.invocationCallOrder[0]
    ).toBeLessThan(
      mocks.updatePassword.mock.invocationCallOrder[0]
    );
  });

  it("does not change passwords after failed reauthentication", async () => {
    const error = new Error(
      "Incorrect current password"
    );

    mocks.reauthenticate.mockRejectedValue(
      error
    );

    await expect(
      changeAccountPassword(uid, validInput)
    ).rejects.toBe(error);

    expect(
      mocks.updatePassword
    ).not.toHaveBeenCalled();
  });

  it("rejects invalid replacement passwords", async () => {
    await expect(
      changeAccountPassword(uid, {
        ...validInput,
        newPassword: "short",
      })
    ).rejects.toThrow();

    expect(
      mocks.reauthenticate
    ).not.toHaveBeenCalled();

    expect(
      mocks.updatePassword
    ).not.toHaveBeenCalled();
  });

  it("rejects unchanged passwords", async () => {
    await expect(
      changeAccountPassword(uid, {
        currentPassword:
          validInput.currentPassword,
        newPassword:
          validInput.currentPassword,
      })
    ).rejects.toThrow();

    expect(
      mocks.updatePassword
    ).not.toHaveBeenCalled();
  });

  it("rejects password changes for another account", async () => {
    await expect(
      changeAccountPassword(
        "different-user",
        validInput
      )
    ).rejects.toThrow();

    expect(
      mocks.reauthenticate
    ).not.toHaveBeenCalled();

    expect(
      mocks.updatePassword
    ).not.toHaveBeenCalled();
  });

  it("prevents password changes after logout during reauthentication", async () => {
    mocks.reauthenticate.mockImplementation(
      async () => {
        mocks.auth.currentUser = null;
      }
    );

    await expect(
      changeAccountPassword(uid, validInput)
    ).rejects.toThrow();

    expect(
      mocks.updatePassword
    ).not.toHaveBeenCalled();
  });

  it("prevents password changes after switching accounts", async () => {
    mocks.reauthenticate.mockImplementation(
      async () => {
        mocks.auth.currentUser = createUser({
          uid: "different-user",
        });
      }
    );

    await expect(
      changeAccountPassword(uid, validInput)
    ).rejects.toThrow();

    expect(
      mocks.updatePassword
    ).not.toHaveBeenCalled();
  });

  it("rejects replacement authentication sessions with the same UID", async () => {
    mocks.reauthenticate.mockImplementation(
      async () => {
        mocks.auth.currentUser = createUser();
      }
    );

    await expect(
      changeAccountPassword(uid, validInput)
    ).rejects.toThrow();

    expect(
      mocks.updatePassword
    ).not.toHaveBeenCalled();
  });

  it("propagates password update failures", async () => {
    const error = new Error(
      "Password update failed"
    );

    mocks.updatePassword.mockRejectedValue(
      error
    );

    await expect(
      changeAccountPassword(uid, validInput)
    ).rejects.toBe(error);
  });

  it("preserves the original input", async () => {
    const input = Object.freeze({
      ...validInput,
    });

    await changeAccountPassword(uid, input);

    expect(input).toEqual(validInput);
  });
});

describe("Verified account email changes", () => {
  const emailInput = {
    currentPassword: "ExistingPassword123!",
    newEmail: "replacement@example.com",
  };

  it("requests verification after reauthentication", async () => {
    await requestAccountEmailChange(uid, emailInput);

    expect(
      mocks.reauthenticate
    ).toHaveBeenCalledTimes(1);

    expect(
      mocks.verifyBeforeUpdateEmail
    ).toHaveBeenCalledWith(
      mocks.auth.currentUser,
      emailInput.newEmail
    );

    expect(
      mocks.reauthenticate.mock.invocationCallOrder[0]
    ).toBeLessThan(
      mocks.verifyBeforeUpdateEmail.mock.invocationCallOrder[0]
    );
  });

  it("rejects the existing email address", async () => {
    await expect(
      requestAccountEmailChange(uid, {
        ...emailInput,
        newEmail: "member@example.com",
      })
    ).rejects.toThrow();

    expect(mocks.reauthenticate).not.toHaveBeenCalled();
    expect(mocks.verifyBeforeUpdateEmail).not.toHaveBeenCalled();
  });

  it("rejects case-only email changes", async () => {
    await expect(
      requestAccountEmailChange(uid, {
        ...emailInput,
        newEmail: "MEMBER@example.com",
      })
    ).rejects.toThrow();

    expect(mocks.verifyBeforeUpdateEmail).not.toHaveBeenCalled();
  });

  it("rejects malformed email addresses", async () => {
    await expect(
      requestAccountEmailChange(uid, {
        ...emailInput,
        newEmail: "invalid",
      })
    ).rejects.toThrow();

    expect(mocks.reauthenticate).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests", async () => {
    mocks.auth.currentUser = null;

    await expect(
      requestAccountEmailChange(uid, emailInput)
    ).rejects.toThrow();

    expect(mocks.verifyBeforeUpdateEmail).not.toHaveBeenCalled();
  });

  it("rejects requests targeting another account", async () => {
    await expect(
      requestAccountEmailChange("another-user", emailInput)
    ).rejects.toThrow();

    expect(mocks.reauthenticate).not.toHaveBeenCalled();
  });

  it("rejects accounts without an email address", async () => {
    mocks.auth.currentUser = createUser({
      email: null,
    });

    await expect(
      requestAccountEmailChange(uid, emailInput)
    ).rejects.toThrow();

    expect(mocks.verifyBeforeUpdateEmail).not.toHaveBeenCalled();
  });

  it("does not request verification after failed reauthentication", async () => {
    mocks.reauthenticate.mockRejectedValue(
      new Error("Incorrect password")
    );

    await expect(
      requestAccountEmailChange(uid, emailInput)
    ).rejects.toThrow();

    expect(mocks.verifyBeforeUpdateEmail).not.toHaveBeenCalled();
  });

  it("rejects logout during reauthentication", async () => {
    mocks.reauthenticate.mockImplementation(async () => {
      mocks.auth.currentUser = null;
    });

    await expect(
      requestAccountEmailChange(uid, emailInput)
    ).rejects.toThrow();

    expect(mocks.verifyBeforeUpdateEmail).not.toHaveBeenCalled();
  });

  it("rejects account switching during reauthentication", async () => {
    mocks.reauthenticate.mockImplementation(async () => {
      mocks.auth.currentUser = createUser({
        uid: "another-user",
      });
    });

    await expect(
      requestAccountEmailChange(uid, emailInput)
    ).rejects.toThrow();

    expect(mocks.verifyBeforeUpdateEmail).not.toHaveBeenCalled();
  });

  it("rejects replacement sessions with the same UID", async () => {
    mocks.reauthenticate.mockImplementation(async () => {
      mocks.auth.currentUser = createUser();
    });

    await expect(
      requestAccountEmailChange(uid, emailInput)
    ).rejects.toThrow();

    expect(mocks.verifyBeforeUpdateEmail).not.toHaveBeenCalled();
  });

  it("propagates verification request failures", async () => {
    const error = new Error("Email already in use");

    mocks.verifyBeforeUpdateEmail.mockRejectedValue(error);

    await expect(
      requestAccountEmailChange(uid, emailInput)
    ).rejects.toBe(error);
  });

  it("normalizes surrounding email whitespace", async () => {
    await requestAccountEmailChange(uid, {
      ...emailInput,
      newEmail: " replacement@example.com ",
    });

    expect(
      mocks.verifyBeforeUpdateEmail
    ).toHaveBeenCalledWith(
      mocks.auth.currentUser,
      "replacement@example.com"
    );
  });

  it("preserves the original input", async () => {
    const input = Object.freeze({
      ...emailInput,
    });

    await requestAccountEmailChange(uid, input);

    expect(input).toEqual(emailInput);
  });
});
