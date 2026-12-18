import {
  describe,
  expect,
  it,
} from "vitest";

import {
  buildOrganizationCreationRequest,
  getNextOrganizationOrder,
} from "./organizationCreation";

import {
  createOrganizationDraft,
} from "../components/organization/organizationEditorTypes";

const operationId =
  "a0000000-0000-4000-8000-000000000001";

const parentId =
  "a0000000-0000-4000-8000-000000000002";

function draft() {
  return {
    ...createOrganizationDraft(parentId),
    name: "Software Development",
    description: "Professional development",
    color: "#22c55e",
  };
}

describe("Organization creation requests", () => {
  it("constructs a valid domain request", () => {
    const result = buildOrganizationCreationRequest(
      "domain",
      draft(),
      3,
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toMatchObject({
        operationId,
        operationType: "organization.createDomain",
        payload: {
          name: "Software Development",
          description: "Professional development",
          color: "#22c55e",
          order: 3,
        },
      });
    }
  });

  it("constructs a valid category request", () => {
    const result = buildOrganizationCreationRequest(
      "category",
      draft(),
      2,
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toMatchObject({
        operationId,
        operationType: "organization.createCategory",
        payload: {
          domainId: parentId,
          order: 2,
        },
      });
    }
  });

  it("constructs a valid subcategory request", () => {
    const result = buildOrganizationCreationRequest(
      "subcategory",
      draft(),
      1,
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toMatchObject({
        operationId,
        operationType: "organization.createSubcategory",
        payload: {
          categoryId: parentId,
          order: 1,
        },
      });
    }
  });

  it("constructs a tag without ordering or parent fields", () => {
    const result = buildOrganizationCreationRequest(
      "tag",
      draft(),
      99,
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toEqual({
        operationId,
        operationType: "organization.createTag",
        payload: {
          name: "Software Development",
          description: "Professional development",
          color: "#22c55e",
        },
      });
    }
  });

  it("trims surrounding whitespace", () => {
    const result = buildOrganizationCreationRequest(
      "domain",
      {
        ...draft(),
        name: "  Software Development  ",
        description: "  Description  ",
      },
      0,
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload).toMatchObject({
        name: "Software Development",
        description: "Description",
      });
    }
  });

  it("omits empty optional fields", () => {
    const result = buildOrganizationCreationRequest(
      "domain",
      {
        ...createOrganizationDraft(),
        name: "Development",
        description: "   ",
      },
      0,
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload).toEqual({
        name: "Development",
        order: 0,
      });
    }
  });

  it.each([
    "domain",
    "category",
    "subcategory",
    "tag",
  ] as const)(
    "rejects an empty %s name",
    (kind) => {
      const result =
        buildOrganizationCreationRequest(
          kind,
          {
            ...draft(),
            name: "   ",
          },
          0,
          operationId,
        );

      expect(result.success).toBe(false);
    },
  );

  it.each([
    "category",
    "subcategory",
  ] as const)(
    "rejects a missing %s parent",
    (kind) => {
      const result =
        buildOrganizationCreationRequest(
          kind,
          {
            ...draft(),
            parentId: "",
          },
          0,
          operationId,
        );

      expect(result.success).toBe(false);
    },
  );

  it("rejects an invalid color", () => {
    const result = buildOrganizationCreationRequest(
      "domain",
      {
        ...draft(),
        color: "invalid-color",
      },
      0,
      operationId,
    );

    expect(result.success).toBe(false);
  });

  it("rejects negative ordering", () => {
    const result = buildOrganizationCreationRequest(
      "domain",
      draft(),
      -1,
      operationId,
    );

    expect(result.success).toBe(false);
  });

  it("rejects fractional ordering", () => {
    const result = buildOrganizationCreationRequest(
      "domain",
      draft(),
      1.5,
      operationId,
    );

    expect(result.success).toBe(false);
  });

  it("preserves an explicitly supplied operation identifier", () => {
    const first = buildOrganizationCreationRequest(
      "domain",
      draft(),
      0,
      operationId,
    );

    const second = buildOrganizationCreationRequest(
      "domain",
      draft(),
      0,
      operationId,
    );

    expect(first.success).toBe(true);
    expect(second).toEqual(first);
  });

  it("generates distinct identifiers for new requests", () => {
    const first = buildOrganizationCreationRequest(
      "domain",
      draft(),
      0,
    );

    const second = buildOrganizationCreationRequest(
      "domain",
      draft(),
      0,
    );

    expect(first.success).toBe(true);
    expect(second.success).toBe(true);

    if (first.success && second.success) {
      expect(first.data.operationId)
        .not.toBe(second.data.operationId);
    }
  });
});

describe("Organization ordering", () => {
  it("starts an empty collection at zero", () => {
    expect(
      getNextOrganizationOrder([]),
    ).toBe(0);
  });

  it("appends after the highest existing order", () => {
    expect(
      getNextOrganizationOrder([
        { order: 4 },
        { order: 1 },
        { order: 9 },
      ]),
    ).toBe(10);
  });

  it("handles duplicate existing order values", () => {
    expect(
      getNextOrganizationOrder([
        { order: 2 },
        { order: 2 },
        { order: 2 },
      ]),
    ).toBe(3);
  });

  it("does not mutate the input collection", () => {
    const entities = Object.freeze([
      Object.freeze({ order: 8 }),
      Object.freeze({ order: 2 }),
    ]);

    expect(
      getNextOrganizationOrder(entities),
    ).toBe(9);

    expect(entities).toEqual([
      { order: 8 },
      { order: 2 },
    ]);
  });
});
