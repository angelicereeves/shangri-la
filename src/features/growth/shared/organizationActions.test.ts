import {
  describe,
  expect,
  it,
} from "vitest";

import {
  buildOrganizationLifecycleRequest,
  buildOrganizationReorderRequest,
  canArchiveOrganizationTarget,
  type OrganizationActionTarget,
} from "./organizationActions";

const operationId =
  "a0000000-0000-4000-8000-000000000001";

const entityId =
  "a0000000-0000-4000-8000-000000000002";

const target: OrganizationActionTarget = {
  kind: "domain",
  entityId,
  expectedVersion: 7,
  name: "Development",
  archiveStatus: "active",
  order: 2,
};

describe("Organization lifecycle requests", () => {
  it.each([
    ["domain", "archive", "organization.archiveDomain"],
    ["category", "archive", "organization.archiveCategory"],
    ["subcategory", "archive", "organization.archiveSubcategory"],
    ["tag", "archive", "organization.archiveTag"],
    ["domain", "restore", "organization.restoreDomain"],
    ["category", "restore", "organization.restoreCategory"],
    ["subcategory", "restore", "organization.restoreSubcategory"],
    ["tag", "restore", "organization.restoreTag"],
  ] as const)(
    "constructs %s %s requests",
    (kind, action, operationType) => {
      const result =
        buildOrganizationLifecycleRequest(
          {
            ...target,
            kind,
            archiveStatus:
              action === "archive" ? "active" : "direct",
          },
          action,
          operationId,
        );

      expect(result.success).toBe(true);

      if (result.success) {
        expect(result.data).toEqual({
          operationId,
          operationType,
          payload: {
            entityId,
            expectedVersion: 7,
          },
        });
      }
    },
  );

  it("rejects a missing entity identifier", () => {
    expect(
      buildOrganizationLifecycleRequest(
        {
          ...target,
          entityId: "",
        },
        "archive",
        operationId,
      ).success,
    ).toBe(false);
  });

  it("rejects an invalid expected version", () => {
    expect(
      buildOrganizationLifecycleRequest(
        {
          ...target,
          expectedVersion: -1,
        },
        "restore",
        operationId,
      ).success,
    ).toBe(false);
  });

  it.each([
    ["active", true],
    ["direct", false],
    ["inherited", false],
  ] as const)(
    "evaluates archive eligibility for %s",
    (archiveStatus, expected) => {
      expect(
        canArchiveOrganizationTarget({
          ...target,
          archiveStatus,
        }),
      ).toBe(expected);
    },
  );
});

describe("Organization reorder requests", () => {
  it.each([
    ["domain", "organization.reorderDomain"],
    ["category", "organization.reorderCategory"],
    ["subcategory", "organization.reorderSubcategory"],
  ] as const)(
    "constructs a valid %s reorder request",
    (kind, operationType) => {
      const result =
        buildOrganizationReorderRequest(
          {
            ...target,
            kind,
          },
          5,
          operationId,
        );

      expect(result.success).toBe(true);

      if (result.success) {
        expect(result.data).toEqual({
          operationId,
          operationType,
          payload: {
            entityId,
            expectedVersion: 7,
            order: 5,
          },
        });
      }
    },
  );

  it.each([
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
  ])(
    "rejects an invalid order: %s",
    (order) => {
      expect(
        buildOrganizationReorderRequest(
          {
            ...target,
            kind: "domain",
          },
          order,
          operationId,
        ).success,
      ).toBe(false);
    },
  );

  it("permits order zero", () => {
    expect(
      buildOrganizationReorderRequest(
        {
          ...target,
          kind: "domain",
        },
        0,
        operationId,
      ).success,
    ).toBe(true);
  });

  it("preserves the original target", () => {
    const frozen = Object.freeze({
      ...target,
      kind: "domain" as const,
    });

    buildOrganizationReorderRequest(
      frozen,
      10,
      operationId,
    );

    expect(frozen.order).toBe(2);
    expect(frozen.expectedVersion).toBe(7);
  });
});
