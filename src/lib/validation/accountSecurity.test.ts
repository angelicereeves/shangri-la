import {
  describe,
  expect,
  it,
} from "vitest";

import {
  currentPasswordSchema,
  changePasswordSchema,
  changePasswordFormSchema,
  changeEmailSchema,
} from "@/lib/validation/auth";

const validPasswordChange = {
  currentPassword: "ExistingPassword123!",
  newPassword: "ReplacementPassword456!",
};

describe("Current password validation", () => {
  it("accepts an existing password", () => {
    expect(
      currentPasswordSchema.safeParse("password").success
    ).toBe(true);
  });

  it("supports historical short passwords", () => {
    expect(
      currentPasswordSchema.safeParse("short").success
    ).toBe(true);
  });

  it("preserves password whitespace", () => {
    expect(
      currentPasswordSchema.parse(" password ")
    ).toBe(" password ");
  });

  it.each(["", null, undefined, 123])(
    "rejects invalid current password %s",
    (value) => {
      expect(
        currentPasswordSchema.safeParse(value).success
      ).toBe(false);
    }
  );
});

describe("Password change validation", () => {
  it("accepts valid password changes", () => {
    expect(
      changePasswordSchema.safeParse(
        validPasswordChange
      ).success
    ).toBe(true);
  });

  it("rejects identical passwords", () => {
    expect(
      changePasswordSchema.safeParse({
        currentPassword: "SamePassword123!",
        newPassword: "SamePassword123!",
      }).success
    ).toBe(false);
  });

  it.each([
    "",
    "short",
    "a".repeat(129),
    null,
    undefined,
  ])("rejects invalid new password %s", (value) => {
    expect(
      changePasswordSchema.safeParse({
        ...validPasswordChange,
        newPassword: value,
      }).success
    ).toBe(false);
  });

  it.each([8, 128])(
    "accepts supported password length %s",
    (length) => {
      expect(
        changePasswordSchema.safeParse({
          ...validPasswordChange,
          newPassword: "a".repeat(length),
        }).success
      ).toBe(true);
    }
  );

  it("rejects unexpected fields", () => {
    expect(
      changePasswordSchema.safeParse({
        ...validPasswordChange,
        uid: "another-user",
      }).success
    ).toBe(false);
  });

  it("preserves password whitespace", () => {
    expect(
      changePasswordSchema.parse({
        currentPassword: " ExistingPassword ",
        newPassword: " NewPassword ",
      })
    ).toEqual({
      currentPassword: " ExistingPassword ",
      newPassword: " NewPassword ",
    });
  });
});

describe("Password change form validation", () => {
  it("accepts matching password confirmation", () => {
    expect(
      changePasswordFormSchema.safeParse({
        ...validPasswordChange,
        confirmPassword:
          validPasswordChange.newPassword,
      }).success
    ).toBe(true);
  });

  it("rejects mismatched confirmation", () => {
    expect(
      changePasswordFormSchema.safeParse({
        ...validPasswordChange,
        confirmPassword: "DifferentPassword",
      }).success
    ).toBe(false);
  });

  it("rejects unchanged passwords", () => {
    expect(
      changePasswordFormSchema.safeParse({
        currentPassword: "ExistingPassword123!",
        newPassword: "ExistingPassword123!",
        confirmPassword: "ExistingPassword123!",
      }).success
    ).toBe(false);
  });

  it("requires password confirmation", () => {
    expect(
      changePasswordFormSchema.safeParse(
        validPasswordChange
      ).success
    ).toBe(false);
  });
});

describe("Email change validation", () => {
  it("accepts a valid email change", () => {
    expect(
      changeEmailSchema.safeParse({
        currentPassword: "ExistingPassword",
        newEmail: "member@example.com",
      }).success
    ).toBe(true);
  });

  it("trims email whitespace", () => {
    expect(
      changeEmailSchema.parse({
        currentPassword: "ExistingPassword",
        newEmail: " member@example.com ",
      }).newEmail
    ).toBe("member@example.com");
  });

  it.each([
    "",
    "invalid",
    "member@",
    null,
    undefined,
  ])("rejects invalid email %s", (value) => {
    expect(
      changeEmailSchema.safeParse({
        currentPassword: "ExistingPassword",
        newEmail: value,
      }).success
    ).toBe(false);
  });

  it("requires the current password", () => {
    expect(
      changeEmailSchema.safeParse({
        newEmail: "member@example.com",
      }).success
    ).toBe(false);
  });

  it("rejects unexpected identity fields", () => {
    expect(
      changeEmailSchema.safeParse({
        currentPassword: "ExistingPassword",
        newEmail: "member@example.com",
        uid: "another-user",
      }).success
    ).toBe(false);
  });
});
