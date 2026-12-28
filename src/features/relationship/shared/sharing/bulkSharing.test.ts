import {
  describe,
  expect,
  it,
} from "vitest";

import {
  bulkSharingSelectionSchema,
  MAX_BULK_SHARING_ITEMS,
  listOwnedSharingGrantsSchema,
} from "@/lib/validation/relationship/sharing";

const selection = {
  relationshipId: "relationship-a",

  resource: {
    module: "goals",
    resourceType: "goal",
    resourceId: "goal-a",
    ownerUserId: "user-a",
  },

  mode: "shared",
  capabilities: [],
};

describe("explicit bulk sharing selection", () => {
  it("accepts explicitly selected resources", () => {
    expect(
      bulkSharingSelectionSchema.safeParse({
        selections: [selection],
      }).success,
    ).toBe(true);
  });

  it("accepts multiple individual resources", () => {
    expect(
      bulkSharingSelectionSchema.safeParse({
        selections: [
          selection,
          {
            ...selection,
            resource: {
              ...selection.resource,
              resourceId: "goal-b",
            },
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("rejects empty selections", () => {
    expect(
      bulkSharingSelectionSchema.safeParse({
        selections: [],
      }).success,
    ).toBe(false);
  });

  it("rejects oversized selections", () => {
    const selections = Array.from(
      {
        length: MAX_BULK_SHARING_ITEMS + 1,
      },
      (_, index) => ({
        ...selection,
        resource: {
          ...selection.resource,
          resourceId: `goal-${index}`,
        },
      }),
    );

    expect(
      bulkSharingSelectionSchema.safeParse({
        selections,
      }).success,
    ).toBe(false);
  });

  it("accepts the maximum batch size", () => {
    const selections = Array.from(
      {
        length: MAX_BULK_SHARING_ITEMS,
      },
      (_, index) => ({
        ...selection,
        resource: {
          ...selection.resource,
          resourceId: `goal-${index}`,
        },
      }),
    );

    expect(
      bulkSharingSelectionSchema.safeParse({
        selections,
      }).success,
    ).toBe(true);
  });

  it("rejects duplicate selections", () => {
    expect(
      bulkSharingSelectionSchema.safeParse({
        selections: [
          selection,
          selection,
        ],
      }).success,
    ).toBe(false);
  });

  it("rejects conflicting connected permissions", () => {
    expect(
      bulkSharingSelectionSchema.safeParse({
        selections: [
          selection,
          {
            ...selection,
            mode: "collaborative",
            capabilities: ["progress.add"],
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("permits separate private associations", () => {
    expect(
      bulkSharingSelectionSchema.safeParse({
        selections: [
          selection,
          {
            ...selection,
            mode: "associated",
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("supports separate relationship selections", () => {
    expect(
      bulkSharingSelectionSchema.safeParse({
        selections: [
          selection,
          {
            ...selection,
            relationshipId: "relationship-b",
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("rejects automatic future sharing", () => {
    expect(
      bulkSharingSelectionSchema.safeParse({
        selections: [selection],
        includeFutureItems: true,
      }).success,
    ).toBe(false);
  });

  it("rejects module-wide wildcard requests", () => {
    expect(
      bulkSharingSelectionSchema.safeParse({
        module: "goals",
        shareAll: true,
      }).success,
    ).toBe(false);
  });
});

describe("owned sharing grant query validation", () => {
  it("provides bounded default pagination", () => {
    expect(
      listOwnedSharingGrantsSchema.parse({}),
    ).toEqual({
      limit: 50,
    });
  });

  it("supports relationship and status filters", () => {
    expect(
      listOwnedSharingGrantsSchema.parse({
        relationshipId: "relationship-a",
        status: "revoked",
        limit: 25,
      }),
    ).toEqual({
      relationshipId: "relationship-a",
      status: "revoked",
      limit: 25,
    });
  });

  it("rejects unbounded pagination", () => {
    expect(
      listOwnedSharingGrantsSchema.safeParse({
        limit: 1000,
      }).success,
    ).toBe(false);
  });

  it("rejects client-supplied owner overrides", () => {
    expect(
      listOwnedSharingGrantsSchema.safeParse({
        ownerUserId: "another-user",
      }).success,
    ).toBe(false);
  });
});
