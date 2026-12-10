import {
  describe,
  expect,
  it,
} from "vitest";

import {
  editableProfileSchema,
  editableProfilePatchSchema,
  profileUpdateSchema,
} from "@/lib/validation/user";

describe("Editable profile validation", () => {
  it("accepts valid personal information", () => {
    expect(
      editableProfileSchema.parse({
        displayName: "Shangri-La Member",
        firstName: "Member",
      })
    ).toEqual({
      displayName: "Shangri-La Member",
      firstName: "Member",
    });
  });

  it("trims surrounding whitespace", () => {
    expect(
      editableProfileSchema.parse({
        displayName: "  Example Member  ",
        firstName: "  Example  ",
      })
    ).toEqual({
      displayName: "Example Member",
      firstName: "Example",
    });
  });

  it("accepts international names", () => {
    expect(
      editableProfileSchema.safeParse({
        displayName: "Élodie Dervishi",
        firstName: "Élodie",
      }).success
    ).toBe(true);
  });

  it.each([
    "",
    "   ",
    "a".repeat(81),
    null,
    123,
  ])("rejects invalid display name %s", (value) => {
    expect(
      editableProfilePatchSchema.safeParse({
        displayName: value,
      }).success
    ).toBe(false);
  });

  it.each([
    "",
    "   ",
    "a".repeat(81),
    null,
    123,
  ])("rejects invalid preferred name %s", (value) => {
    expect(
      editableProfilePatchSchema.safeParse({
        firstName: value,
      }).success
    ).toBe(false);
  });

  it("accepts the maximum supported name length", () => {
    expect(
      editableProfilePatchSchema.safeParse({
        displayName: "a".repeat(80),
      }).success
    ).toBe(true);
  });

  it("allows independent display name updates", () => {
    expect(
      editableProfilePatchSchema.parse({
        displayName: "New Display Name",
      })
    ).toEqual({
      displayName: "New Display Name",
    });
  });

  it("allows independent preferred name updates", () => {
    expect(
      editableProfilePatchSchema.parse({
        firstName: "New Name",
      })
    ).toEqual({
      firstName: "New Name",
    });
  });

  it("allows both names to be updated together", () => {
    expect(
      editableProfilePatchSchema.safeParse({
        displayName: "New Display Name",
        firstName: "New Name",
      }).success
    ).toBe(true);
  });

  it("rejects empty patches", () => {
    expect(
      editableProfilePatchSchema.safeParse({}).success
    ).toBe(false);
  });

  it("rejects undefined values", () => {
    expect(
      editableProfilePatchSchema.safeParse({
        firstName: undefined,
      }).success
    ).toBe(false);
  });

  it.each([
    "uid",
    "email",
    "role",
    "photoURL",
    "onboardingStatus",
    "onboardingVersion",
    "createdAt",
    "updatedAt",
    "lastLoginAt",
    "unknownField",
  ])("excludes protected field %s", (field) => {
    expect(
      editableProfilePatchSchema.safeParse({
        displayName: "Valid Name",
        [field]: "unexpected",
      }).success
    ).toBe(false);
  });

  it("does not mutate the supplied object", () => {
    const input = Object.freeze({
      firstName: "  Example  ",
    });

    editableProfilePatchSchema.parse(input);

    expect(input.firstName).toBe("  Example  ");
  });

  it("rejects onboarding completion in generic profile updates", () => {
    expect(
      profileUpdateSchema.safeParse({
        onboardingStatus: "completed",
      }).success
    ).toBe(false);
  });

  it("preserves the existing profile photo contract", () => {
    expect(
      profileUpdateSchema.safeParse({
        photoURL: "https://example.com/avatar.png",
      }).success
    ).toBe(true);
  });
});
