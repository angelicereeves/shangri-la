import {
  describe,
  expect,
  it,
} from "vitest";

import {
  buildOrganizationMovementRequest,
  isOrganizationMovableKind,
  type OrganizationMovementTarget,
} from "./organizationMovement";

const operationId =
  "a0000000-0000-4000-8000-000000000001";

const entityId =
  "a0000000-0000-4000-8000-000000000002";

const parentId =
  "a0000000-0000-4000-8000-000000000003";

const destinationId =
  "a0000000-0000-4000-8000-000000000004";

const target: OrganizationMovementTarget = {
  kind: "category",
  entityId,
  expectedVersion: 7,
  name: "Development",
  parentId,
};

describe("Organization movement contracts", () => {
  it.each(["category", "subcategory"])(
    "recognizes %s as movable",
    (kind) => {
      expect(
        isOrganizationMovableKind(kind),
      ).toBe(true);
    },
  );

  it.each(["domain", "tag", "unknown", ""])(
    "does not recognize %s as movable",
    (kind) => {
      expect(
        isOrganizationMovableKind(kind),
      ).toBe(false);
    },
  );

  it("constructs a valid category movement request", () => {
    const result =
      buildOrganizationMovementRequest(
        target,
        destinationId,
        operationId,
      );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toEqual({
        operationId,
        operationType: "organization.moveCategory",
        payload: {
          entityId,
          expectedVersion: 7,
          domainId: destinationId,
        },
      });
    }
  });

  it("constructs a valid subcategory movement request", () => {
    const result =
      buildOrganizationMovementRequest(
        {
          ...target,
          kind: "subcategory",
        },
        destinationId,
        operationId,
      );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toEqual({
        operationId,
        operationType: "organization.moveSubcategory",
        payload: {
          entityId,
          expectedVersion: 7,
          categoryId: destinationId,
        },
      });
    }
  });

  it("preserves the original expected version", () => {
    const result =
      buildOrganizationMovementRequest(
        {
          ...target,
          expectedVersion: 42,
        },
        destinationId,
        operationId,
      );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(
        result.data.payload.expectedVersion,
      ).toBe(42);
    }
  });

  it.each([
    "category",
    "subcategory",
  ] as const)(
    "rejects an empty %s destination",
    (kind) => {
      expect(
        buildOrganizationMovementRequest(
          {
            ...target,
            kind,
          },
          "",
          operationId,
        ).success,
      ).toBe(false);
    },
  );

  it("rejects a missing entity identifier", () => {
    expect(
      buildOrganizationMovementRequest(
        {
          ...target,
          entityId: "",
        },
        destinationId,
        operationId,
      ).success,
    ).toBe(false);
  });

  it("rejects a negative expected version", () => {
    expect(
      buildOrganizationMovementRequest(
        {
          ...target,
          expectedVersion: -1,
        },
        destinationId,
        operationId,
      ).success,
    ).toBe(false);
  });

  it("preserves a supplied operation identifier", () => {
    const first =
      buildOrganizationMovementRequest(
        target,
        destinationId,
        operationId,
      );

    const second =
      buildOrganizationMovementRequest(
        target,
        destinationId,
        operationId,
      );

    expect(first.success).toBe(true);
    expect(second).toEqual(first);
  });

  it("generates distinct identifiers for new operations", () => {
    const first =
      buildOrganizationMovementRequest(
        target,
        destinationId,
      );

    const second =
      buildOrganizationMovementRequest(
        target,
        destinationId,
      );

    expect(first.success).toBe(true);
    expect(second.success).toBe(true);

    if (first.success && second.success) {
      expect(first.data.operationId)
        .not.toBe(second.data.operationId);
    }
  });

  it("does not mutate the movement target", () => {
    const frozen = Object.freeze({
      ...target,
    });

    buildOrganizationMovementRequest(
      frozen,
      destinationId,
      operationId,
    );

    expect(frozen).toEqual(target);
  });
});
