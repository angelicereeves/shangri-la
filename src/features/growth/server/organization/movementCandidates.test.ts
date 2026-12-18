import {
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import type {
  GrowthCategory,
  GrowthSubcategory,
} from "@/types/growth/organization";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthCategoryMovementCandidate,
  createGrowthSubcategoryMovementCandidate,
  type GrowthMovementCandidateResult,
} from "./movementCandidates";

/* =========================================================
   Fixtures
========================================================= */

const CREATED_AT = "2026-12-13T12:00:00.000Z";
const UPDATED_AT = "2026-12-15T12:00:00.000Z";
const ARCHIVED_AT = "2026-12-15T13:00:00.000Z";

function createCategory(): GrowthCategory {
  return {
    id: "category-1",
    userId: "user-1",
    schemaVersion: 1,
    version: 3,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,

    kind: "category",
    domainId: "domain-1",

    name: "Programming",
    normalizedName: "programming",
    description: "Original description",
    color: "#123456",
    icon: "code",
    order: 4,
  };
}

function createSubcategory(): GrowthSubcategory {
  return {
    id: "subcategory-1",
    userId: "user-1",
    schemaVersion: 1,
    version: 5,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,

    kind: "subcategory",
    categoryId: "category-1",

    name: "TypeScript",
    normalizedName: "typescript",
    description: "Original description",
    color: "#ABCDEF",
    icon: "book-open",
    order: 7,
  };
}

/* =========================================================
   Shared test contracts
========================================================= */

type MovableEntity =
  | GrowthCategory
  | GrowthSubcategory;

interface MovementTestCase<
  Entity extends MovableEntity,
> {
  readonly label: string;

  readonly createEntity: () => Entity;

  readonly move: (
    stored: Readonly<Entity>,
    destination: string,
  ) => GrowthMovementCandidateResult<Entity>;

  readonly parentField:
    Entity extends GrowthCategory
      ? "domainId"
      : "categoryId";

  readonly sourceParentId: string;

  readonly destinationParentId: string;
}

function expectGrowthError(
  execute: () => unknown,
  code: string,
  message: string,
): void {
  expect(execute).toThrow(GrowthDomainError);

  expect(execute).toThrow(
    expect.objectContaining({
      code,
      message,
    }),
  );
}

/* =========================================================
   Shared movement behavior
========================================================= */

function testMovementCandidates<
  Entity extends MovableEntity,
>(
  fixture: MovementTestCase<Entity>,
): void {
  const {
    label,
    createEntity,
    move,
    parentField,
    sourceParentId,
    destinationParentId,
  } = fixture;

  describe(label, () => {
    it("replaces only the direct parent relationship", () => {
      const stored = createEntity();

      const result = move(
        stored,
        destinationParentId,
      );

      expect(result).toEqual({
        candidate: {
          ...stored,
          [parentField]: destinationParentId,
        },

        changed: true,

        previousParentId: sourceParentId,

        destinationParentId,
      });
    });

    it("recognizes movement to the current parent as a no-op", () => {
      const stored = createEntity();

      const result = move(
        stored,
        sourceParentId,
      );

      expect(result).toEqual({
        candidate: stored,

        changed: false,

        previousParentId: sourceParentId,

        destinationParentId: sourceParentId,
      });

      expect(result.candidate).not.toBe(stored);
    });

    it.each([
      true,
      false,
    ])(
      "does not mutate frozen input when changed=%s",
      (changed) => {
        const stored = Object.freeze(
          createEntity(),
        );

        const original = { ...stored };

        const result = move(
          stored,
          changed
            ? destinationParentId
            : sourceParentId,
        );

        expect(stored).toEqual(original);

        expect(result.candidate).not.toBe(stored);

        expect(result.changed).toBe(changed);
      },
    );

    it("returns an independently mutable candidate", () => {
      const stored = createEntity();

      const original = { ...stored };

      const result = move(
        stored,
        destinationParentId,
      );

      result.candidate.name = "Replacement";
      result.candidate.order = 99;
      result.candidate.version = 100;

      expect(stored).toEqual(original);
    });

    it.each([
      true,
      false,
    ])(
      "preserves identity and metadata when changed=%s",
      (changed) => {
        const stored = createEntity();

        const result = move(
          stored,
          changed
            ? destinationParentId
            : sourceParentId,
        );

        expect(result.candidate).toMatchObject({
          id: stored.id,
          userId: stored.userId,
          kind: stored.kind,
          schemaVersion: stored.schemaVersion,
          version: stored.version,
          createdAt: stored.createdAt,
          updatedAt: stored.updatedAt,
        });
      },
    );

    it.each([
      true,
      false,
    ])(
      "preserves presentation fields when changed=%s",
      (changed) => {
        const stored = createEntity();

        const result = move(
          stored,
          changed
            ? destinationParentId
            : sourceParentId,
        );

        expect(result.candidate).toMatchObject({
          name: stored.name,
          normalizedName: stored.normalizedName,
          description: stored.description,
          color: stored.color,
          icon: stored.icon,
          order: stored.order,
        });
      },
    );

    it.each([
      "description",
      "color",
      "icon",
      "archivedAt",
    ] as const)(
      "preserves absence of optional field %s",
      (field) => {
        const stored = createEntity();

        delete stored[field];

        const result = move(
          stored,
          destinationParentId,
        );

        expect(
          Object.hasOwn(result.candidate, field),
        ).toBe(false);
      },
    );

    it.each([
      true,
      false,
    ])(
      "preserves archive metadata when changed=%s",
      (changed) => {
        const stored = {
          ...createEntity(),
          archivedAt: ARCHIVED_AT,
        };

        const result = move(
          stored,
          changed
            ? destinationParentId
            : sourceParentId,
        );

        expect(
          result.candidate.archivedAt,
        ).toBe(ARCHIVED_AT);
      },
    );

    it("preserves zero presentation order", () => {
      const stored = {
        ...createEntity(),
        order: 0,
      };

      const result = move(
        stored,
        destinationParentId,
      );

      expect(result.candidate.order).toBe(0);
    });

    it("preserves maximum presentation order", () => {
      const stored = {
        ...createEntity(),
        order: Number.MAX_SAFE_INTEGER,
      };

      const result = move(
        stored,
        destinationParentId,
      );

      expect(result.candidate.order).toBe(
        Number.MAX_SAFE_INTEGER,
      );
    });

    it("does not advance the maximum entity version", () => {
      const stored = {
        ...createEntity(),
        version:
          GROWTH_VALIDATION_LIMITS.maximumVersion,
      };

      const result = move(
        stored,
        destinationParentId,
      );

      expect(result.changed).toBe(true);

      expect(result.candidate.version).toBe(
        stored.version,
      );
    });

    it.each([
      true,
      false,
    ])(
      "produces deterministic results when changed=%s",
      (changed) => {
        const stored = createEntity();

        const destination = changed
          ? destinationParentId
          : sourceParentId;

        const first = move(
          stored,
          destination,
        );

        const second = move(
          stored,
          destination,
        );

        expect(first).toEqual(second);

        expect(first).not.toBe(second);

        expect(first.candidate).not.toBe(
          second.candidate,
        );
      },
    );

    it("does not normalize destination identifier casing", () => {
      const stored = createEntity();

      const destination =
        sourceParentId.toUpperCase();

      const result = move(
        stored,
        destination,
      );

      expect(result.changed).toBe(true);

      expect(result.destinationParentId).toBe(
        destination,
      );
    });

    it.each([
      "destination with spaces",
      "destination_123",
      "destination-456",
      "destination.789",
      "学习",
      "développement",
      "a",
      "x".repeat(
        GROWTH_VALIDATION_LIMITS.entityIdLength,
      ),
    ])(
      "preserves valid destination identifier %j",
      (destination) => {
        const result = move(
          createEntity(),
          destination,
        );

        expect(result.changed).toBe(true);

        expect(result.destinationParentId).toBe(
          destination,
        );

        expect(result.candidate).toMatchObject({
          [parentField]: destination,
        });
      },
    );

    it.each([
      "",
      " ",
      " destination",
      "destination ",
      "\tdestination",
      "destination\n",
      ".",
      "..",
      "/",
      "parent/child",
      "__reserved__",
      "____",
      "parent\u0000child",
      "parent\u0001child",
      "parent\u001fchild",
      "parent\u007fchild",
      "x".repeat(
        GROWTH_VALIDATION_LIMITS.entityIdLength + 1,
      ),
      null,
      undefined,
      0,
      123,
      NaN,
      Infinity,
      true,
      false,
      {},
      [],
      ["destination"],
      new String("destination"),
      { id: "destination" },
    ])(
      "rejects invalid destination identifier %j",
      (destination) => {
        const stored = createEntity();

        const original = { ...stored };

        expectGrowthError(
          () =>
            move(
              stored,
              destination as string,
            ),
          "VALIDATION_FAILED",
          "Invalid organization movement destination identifier.",
        );

        expect(stored).toEqual(original);
      },
    );

    it("rejects a destination matching the entity's own ID", () => {
      const stored = createEntity();

      const original = { ...stored };

      expectGrowthError(
        () => move(stored, stored.id),
        "VALIDATION_FAILED",
        "An organization entity cannot be its own parent.",
      );

      expect(stored).toEqual(original);
    });

    it("preserves the original source parent across repeated calls", () => {
      const stored = createEntity();

      const first = move(
        stored,
        destinationParentId,
      );

      const second = move(
        stored,
        "another-parent",
      );

      expect(first.previousParentId).toBe(
        sourceParentId,
      );

      expect(second.previousParentId).toBe(
        sourceParentId,
      );

      expect(first.destinationParentId).toBe(
        destinationParentId,
      );

      expect(second.destinationParentId).toBe(
        "another-parent",
      );

      expect(stored).toMatchObject({
        [parentField]: sourceParentId,
      });
    });

    it("uses the supplied candidate's current parent in sequential movement", () => {
      const first = move(
        createEntity(),
        destinationParentId,
      );

      const second = move(
        first.candidate,
        "another-parent",
      );

      expect(second.previousParentId).toBe(
        destinationParentId,
      );

      expect(second.destinationParentId).toBe(
        "another-parent",
      );

      expect(second.changed).toBe(true);
    });
  });
}

/* =========================================================
   Category movement
========================================================= */

testMovementCandidates<GrowthCategory>({
  label: "createGrowthCategoryMovementCandidate",

  createEntity: createCategory,

  move: createGrowthCategoryMovementCandidate,

  parentField: "domainId",

  sourceParentId: "domain-1",

  destinationParentId: "domain-2",
});

/* =========================================================
   Subcategory movement
========================================================= */

testMovementCandidates<GrowthSubcategory>({
  label: "createGrowthSubcategoryMovementCandidate",

  createEntity: createSubcategory,

  move: createGrowthSubcategoryMovementCandidate,

  parentField: "categoryId",

  sourceParentId: "category-1",

  destinationParentId: "category-2",
});

/* =========================================================
   Entity-specific contracts
========================================================= */

describe("movement candidate type contracts", () => {
  it("preserves the category return type", () => {
    const result =
      createGrowthCategoryMovementCandidate(
        createCategory(),
        "domain-2",
      );

    expectTypeOf(result).toEqualTypeOf<
      GrowthMovementCandidateResult<GrowthCategory>
    >();

    expectTypeOf(
      result.candidate,
    ).toEqualTypeOf<GrowthCategory>();

    expectTypeOf(
      result.candidate.kind,
    ).toEqualTypeOf<"category">();

    expect(
      Object.hasOwn(
        result.candidate,
        "categoryId",
      ),
    ).toBe(false);
  });

  it("preserves the subcategory return type", () => {
    const result =
      createGrowthSubcategoryMovementCandidate(
        createSubcategory(),
        "category-2",
      );

    expectTypeOf(result).toEqualTypeOf<
      GrowthMovementCandidateResult<GrowthSubcategory>
    >();

    expectTypeOf(
      result.candidate,
    ).toEqualTypeOf<GrowthSubcategory>();

    expectTypeOf(
      result.candidate.kind,
    ).toEqualTypeOf<"subcategory">();

    expect(
      Object.hasOwn(
        result.candidate,
        "domainId",
      ),
    ).toBe(false);
  });
});
