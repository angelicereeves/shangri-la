import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createOrganizationDraft,
  isOrganizationDraftDirty,
  ORGANIZATION_COLORS,
} from "./organizationEditorTypes";

describe("Organization editor drafts", () => {
  it("creates an empty draft", () => {
    expect(createOrganizationDraft()).toEqual({
      name: "",
      description: "",
      color: "",
      icon: "",
      parentId: "",
    });
  });

  it("preserves the selected parent", () => {
    expect(
      createOrganizationDraft("parent-1").parentId,
    ).toBe("parent-1");
  });

  it("recognizes an unchanged draft", () => {
    expect(
      isOrganizationDraftDirty(
        createOrganizationDraft(),
        createOrganizationDraft(),
      ),
    ).toBe(false);
  });

  it.each([
    "name",
    "description",
    "color",
    "icon",
    "parentId",
  ] as const)(
    "detects changes to %s",
    (field) => {
      const initial = createOrganizationDraft();

      expect(
        isOrganizationDraftDirty(
          {
            ...initial,
            [field]: "changed",
          },
          initial,
        ),
      ).toBe(true);
    },
  );

  it("recognizes reverted changes", () => {
    const initial =
      createOrganizationDraft("parent-1");

    const changed = {
      ...initial,
      name: "New name",
    };

    expect(
      isOrganizationDraftDirty(changed, initial),
    ).toBe(true);

    expect(
      isOrganizationDraftDirty(
        { ...changed, name: "" },
        initial,
      ),
    ).toBe(false);
  });

  it("provides unique valid hexadecimal colors", () => {
    expect(
      new Set(ORGANIZATION_COLORS).size,
    ).toBe(ORGANIZATION_COLORS.length);

    for (const color of ORGANIZATION_COLORS) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});
