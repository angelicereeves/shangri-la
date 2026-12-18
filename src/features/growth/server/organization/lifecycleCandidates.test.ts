import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import type {
  GrowthUpdatableOrganizationEntity,
} from "./updatePreparation";

import {
  createGrowthArchiveCandidate,
  createGrowthRestoreCandidate,
} from "./lifecycleCandidates";

const CREATED_AT = "2026-12-13T10:00:00.000Z";
const ARCHIVED_AT = "2026-12-16T12:00:00.000Z";

const base = {
  id: "entity-1",
  userId: "user-1",
  schemaVersion: 1,
  version: 3,
  createdAt: CREATED_AT,
  updatedAt: CREATED_AT,
  name: "Example",
  normalizedName: "example",
  description: "Example description",
  color: "#22c55e",
};

const fixtures = [
  {
    label: "domain",
    entity: {
      ...base,
      kind: "domain",
      order: 2,
      icon: "book",
    },
  },
  {
    label: "category",
    entity: {
      ...base,
      kind: "category",
      domainId: "domain-1",
      order: 2,
      icon: "book",
    },
  },
  {
    label: "subcategory",
    entity: {
      ...base,
      kind: "subcategory",
      categoryId: "category-1",
      order: 2,
      icon: "book",
    },
  },
  {
    label: "tag",
    entity: {
      ...base,
    },
  },
] satisfies {
  label: string;
  entity: GrowthUpdatableOrganizationEntity;
}[];

describe.each(fixtures)(
  "Growth lifecycle candidates: $label",
  ({ entity }) => {
    it("archives without changing other fields", () => {
      const stored = Object.freeze({ ...entity });

      const candidate = createGrowthArchiveCandidate(
        stored,
        ARCHIVED_AT,
      );

      expect(candidate).toStrictEqual({
        ...entity,
        archivedAt: ARCHIVED_AT,
      });

      expect(candidate).not.toBe(stored);
      expect(stored).toStrictEqual(entity);
      expect(stored).not.toHaveProperty("archivedAt");
    });

    it("restores by removing only archivedAt", () => {
      const stored = Object.freeze({
        ...entity,
        archivedAt: ARCHIVED_AT,
      });

      const candidate = createGrowthRestoreCandidate(
        stored,
      );

      expect(candidate).toStrictEqual(entity);
      expect(candidate).not.toHaveProperty("archivedAt");
      expect(candidate).not.toBe(stored);
      expect(stored.archivedAt).toBe(ARCHIVED_AT);
    });

    it("rejects archiving an archived entity", () => {
      expect(() =>
        createGrowthArchiveCandidate(
          {
            ...entity,
            archivedAt: ARCHIVED_AT,
          },
          ARCHIVED_AT,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INVALID_TRANSITION",
        }),
      );
    });

    it("rejects restoring an active entity", () => {
      expect(() =>
        createGrowthRestoreCandidate(entity),
      ).toThrow(
        expect.objectContaining({
          code: "INVALID_TRANSITION",
        }),
      );
    });

    it("rejects an invalid archive timestamp", () => {
      expect(() =>
        createGrowthArchiveCandidate(
          entity,
          "invalid-timestamp",
        ),
      ).toThrow();
    });

    it("preserves the original entity through a round trip", () => {
      const archived = createGrowthArchiveCandidate(
        entity,
        ARCHIVED_AT,
      );

      const restored = createGrowthRestoreCandidate(
        archived,
      );

      expect(restored).toStrictEqual(entity);
    });
  },
);
