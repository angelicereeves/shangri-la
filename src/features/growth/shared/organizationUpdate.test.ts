import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createOrganizationEditDraft,
  type OrganizationEditorEntity,
} from "../components/organization/organizationEditorTypes";

import {
  buildOrganizationUpdateRequest,
  getOrganizationEditableChanges,
  hasOrganizationEditableChanges,
} from "./organizationUpdate";

const operationId =
  "a0000000-0000-4000-8000-000000000001";

const original: OrganizationEditorEntity = {
  id: "a0000000-0000-4000-8000-000000000002",
  version: 7,
  name: "Development",
  description: "Existing description",
  color: "#22c55e",
  icon: "book-open",
};

function draft() {
  return createOrganizationEditDraft({
    kind: "domain",
    entity: original,
  });
}

describe("Organization editable changes", () => {
  it("initializes editing from existing entity values", () => {
    expect(draft()).toEqual({
      name: original.name,
      description: original.description,
      color: original.color,
      icon: original.icon,
      parentId: "",
    });
  });

  it("initializes absent optional fields as empty strings", () => {
    expect(
      createOrganizationEditDraft({
        kind: "tag",
        entity: {
          id: original.id,
          version: 1,
          name: "Tag",
        },
      }),
    ).toEqual({
      name: "Tag",
      description: "",
      color: "",
      icon: "",
      parentId: "",
    });
  });

  it("preserves the original parent in the draft", () => {
    expect(
      createOrganizationEditDraft({
        kind: "category",
        parentId: "parent-1",
        entity: original,
      }).parentId,
    ).toBe("parent-1");
  });

  it("omits unchanged fields", () => {
    expect(
      getOrganizationEditableChanges(
        "domain",
        original,
        draft(),
      ),
    ).toEqual({});
  });

  it("detects a changed name", () => {
    expect(
      getOrganizationEditableChanges(
        "domain",
        original,
        {
          ...draft(),
          name: "New name",
        },
      ),
    ).toEqual({
      name: "New name",
    });
  });

  it("trims changed names", () => {
    expect(
      getOrganizationEditableChanges(
        "domain",
        original,
        {
          ...draft(),
          name: "  New name  ",
        },
      ),
    ).toEqual({
      name: "New name",
    });
  });

  it("ignores surrounding whitespace on unchanged values", () => {
    expect(
      getOrganizationEditableChanges(
        "domain",
        original,
        {
          ...draft(),
          name: "  Development  ",
          description: " Existing description ",
        },
      ),
    ).toEqual({});
  });

  it("explicitly clears optional descriptions", () => {
    expect(
      getOrganizationEditableChanges(
        "domain",
        original,
        {
          ...draft(),
          description: "",
        },
      ),
    ).toEqual({
      description: null,
    });
  });

  it("explicitly clears optional colors", () => {
    expect(
      getOrganizationEditableChanges(
        "domain",
        original,
        {
          ...draft(),
          color: "",
        },
      ),
    ).toEqual({
      color: null,
    });
  });

  it("explicitly clears optional icons", () => {
    expect(
      getOrganizationEditableChanges(
        "domain",
        original,
        {
          ...draft(),
          icon: "",
        },
      ),
    ).toEqual({
      icon: null,
    });
  });

  it("does not include icons in tag changes", () => {
    expect(
      getOrganizationEditableChanges(
        "tag",
        original,
        {
          ...draft(),
          icon: "star",
        },
      ),
    ).toEqual({});
  });

  it("does not include parent changes", () => {
    expect(
      getOrganizationEditableChanges(
        "category",
        original,
        {
          ...draft(),
          parentId: "different-parent",
        },
      ),
    ).toEqual({});
  });

  it("detects multiple simultaneous changes", () => {
    expect(
      getOrganizationEditableChanges(
        "domain",
        original,
        {
          ...draft(),
          name: "New name",
          description: "",
          color: "#ef4444",
        },
      ),
    ).toEqual({
      name: "New name",
      description: null,
      color: "#ef4444",
    });
  });

  it("recognizes an unchanged edit", () => {
    expect(
      hasOrganizationEditableChanges(
        "domain",
        original,
        draft(),
      ),
    ).toBe(false);
  });

  it("recognizes a meaningful edit", () => {
    expect(
      hasOrganizationEditableChanges(
        "domain",
        original,
        {
          ...draft(),
          name: "Changed",
        },
      ),
    ).toBe(true);
  });

  it("does not mutate the original entity or draft", () => {
    const entity = Object.freeze({
      ...original,
    });

    const input = Object.freeze({
      ...draft(),
      name: "Changed",
    });

    getOrganizationEditableChanges(
      "domain",
      entity,
      input,
    );

    expect(entity).toEqual(original);
    expect(input.name).toBe("Changed");
  });
});

describe("Organization update requests", () => {
  it.each([
    ["domain", "organization.updateDomain"],
    ["category", "organization.updateCategory"],
    ["subcategory", "organization.updateSubcategory"],
    ["tag", "organization.updateTag"],
  ] as const)(
    "constructs a valid %s update request",
    (kind, operationType) => {
      const result =
        buildOrganizationUpdateRequest(
          kind,
          original,
          {
            ...draft(),
            name: "Updated name",
          },
          operationId,
        );

      expect(result.success).toBe(true);

      if (result.success) {
        expect(result.data).toEqual({
          operationId,
          operationType,
          payload: {
            entityId: original.id,
            expectedVersion: 7,
            changes: {
              name: "Updated name",
            },
          },
        });
      }
    },
  );

  it("preserves the original entity version", () => {
    const result =
      buildOrganizationUpdateRequest(
        "domain",
        {
          ...original,
          version: 42,
        },
        {
          ...draft(),
          name: "Updated name",
        },
        operationId,
      );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(
        result.data.payload.expectedVersion,
      ).toBe(42);
    }
  });

  it("rejects an empty change set", () => {
    expect(
      buildOrganizationUpdateRequest(
        "domain",
        original,
        draft(),
        operationId,
      ).success,
    ).toBe(false);
  });

  it("rejects an empty replacement name", () => {
    expect(
      buildOrganizationUpdateRequest(
        "domain",
        original,
        {
          ...draft(),
          name: " ",
        },
        operationId,
      ).success,
    ).toBe(false);
  });

  it("rejects an invalid replacement color", () => {
    expect(
      buildOrganizationUpdateRequest(
        "domain",
        original,
        {
          ...draft(),
          color: "invalid",
        },
        operationId,
      ).success,
    ).toBe(false);
  });

  it("accepts explicit optional field removal", () => {
    const result =
      buildOrganizationUpdateRequest(
        "domain",
        original,
        {
          ...draft(),
          description: "",
          color: "",
        },
        operationId,
      );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload.changes).toEqual({
        description: null,
        color: null,
      });
    }
  });
});
