import {
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import type {
  GrowthCategory,
  GrowthSubcategory,
} from "@/types/growth/organization";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthCategoryCandidate,
  createGrowthSubcategoryCandidate,
} from "./entityConstruction";

import {
  createGrowthCategoryMovementCandidate,
  createGrowthSubcategoryMovementCandidate,
  type GrowthMovementCandidateResult,
} from "./movementCandidates";

import {
  prepareGrowthCategoryMovement,
  prepareGrowthSubcategoryMovement,
  type GrowthMovableOrganizationEntity,
  type GrowthOrganizationMovementInput,
} from "./movementPreparation";

import type {
  GrowthOrganizationUpdateContext,
  GrowthPreparedOrganizationUpdate,
} from "./updatePreparation";

/* =========================================================
   Fixtures
========================================================= */

const CREATED = "2026-12-13T12:00:00.000Z";
const UPDATED = "2026-12-14T12:00:00.000Z";
const MOVED = "2026-12-15T12:00:00.000Z";

const creationContext = {
  userId: "user-1",
  generatedEntityId: "entity-1",
  timestamp: CREATED,
};

const presentation = {
  name: "Programming",
  description: "Original description",
  color: "#123456",
  icon: "code",
  order: 4,
};

const category: Readonly<GrowthCategory> =
  Object.freeze({
    ...createGrowthCategoryCandidate(
      creationContext,
      {
        ...presentation,
        domainId: "domain-1",
      },
    ).entity,
    version: 3,
    updatedAt: UPDATED,
  });

const subcategory: Readonly<GrowthSubcategory> =
  Object.freeze({
    ...createGrowthSubcategoryCandidate(
      creationContext,
      {
        ...presentation,
        categoryId: "category-1",
      },
    ).entity,
    version: 5,
    updatedAt: UPDATED,
  });

/* =========================================================
   Shared test utilities
========================================================= */

interface MovementFixture<
  Entity extends GrowthMovableOrganizationEntity,
> {
  readonly label: string;

  readonly stored: Readonly<Entity>;

  readonly sourceParentId: string;

  readonly destinationParentId: string;

  readonly parentField:
    Entity extends GrowthCategory
      ? "domainId"
      : "categoryId";

  readonly construct: (
    stored: Readonly<Entity>,
    destination: string,
  ) => GrowthMovementCandidateResult<Entity>;

  readonly prepare: (
    context: GrowthOrganizationUpdateContext,
    input: GrowthOrganizationMovementInput<Entity>,
  ) => GrowthPreparedOrganizationUpdate<Entity>;
}

function expectGrowthError(
  execute: () => unknown,
  code: string,
  message?: string,
): void {
  expect(execute).toThrow(GrowthDomainError);

  expect(execute).toThrow(
    expect.objectContaining({
      code,
      ...(message === undefined
        ? {}
        : { message }),
    }),
  );
}

/* =========================================================
   Shared movement preparation behavior
========================================================= */

function testMovementPreparation<
  Entity extends GrowthMovableOrganizationEntity,
>(
  fixture: MovementFixture<Entity>,
): void {
  const {
    label,
    stored,
    sourceParentId,
    destinationParentId,
    parentField,
    construct,
    prepare,
  } = fixture;

  const context: GrowthOrganizationUpdateContext =
    Object.freeze({
      userId: stored.userId,
      documentId: stored.id,
      expectedVersion: stored.version,
      timestamp: MOVED,
    });

  function run(
    options: {
      stored?: Readonly<Entity>;

      destination?: string;

      contextChanges?:
        Partial<GrowthOrganizationUpdateContext>;

      modifyMovement?: (
        movement: GrowthMovementCandidateResult<Entity>,
      ) => GrowthMovementCandidateResult<Entity>;
    } = {},
  ): GrowthPreparedOrganizationUpdate<Entity> {
    const current = options.stored ?? stored;

    const destination =
      options.destination ?? destinationParentId;

    const original = construct(
      current,
      destination,
    );

    const movement = options.modifyMovement
      ? options.modifyMovement(original)
      : original;

    return prepare(
      {
        ...context,
        expectedVersion: current.version,
        ...options.contextChanges,
      },
      {
        stored: current,
        destinationParentId: destination,
        movement,
      },
    );
  }

  describe(label, () => {
    /* =====================================================
       Successful movement
    ===================================================== */

    it("prepares a complete canonical movement document", () => {
      const expected = {
        ...stored,
        [parentField]: destinationParentId,
        version: stored.version + 1,
        updatedAt: MOVED,
      };

      expect(run()).toEqual({
        entity: expected,
        version: stored.version + 1,
        changed: true,
        document: expected,
      });
    });

    it("preserves the original entity identity", () => {
      const result = run();

      expect(result.entity).toMatchObject({
        id: stored.id,
        userId: stored.userId,
        kind: stored.kind,
        schemaVersion: stored.schemaVersion,
        createdAt: stored.createdAt,
      });
    });

    it("preserves every presentation field", () => {
      const result = run();

      expect(result.entity).toMatchObject({
        name: stored.name,
        normalizedName: stored.normalizedName,
        description: stored.description,
        color: stored.color,
        icon: stored.icon,
        order: stored.order,
      });
    });

    it("advances the version exactly once", () => {
      const result = run();

      expect(result.version).toBe(
        stored.version + 1,
      );

      expect(result.entity.version).toBe(
        stored.version + 1,
      );

      expect(result.document?.version).toBe(
        stored.version + 1,
      );
    });

    it("uses the supplied stable server timestamp", () => {
      const timestamp =
        "2026-12-15T18:00:00.000Z";

      const result = run({
        contextChanges: { timestamp },
      });

      expect(result.entity.updatedAt).toBe(
        timestamp,
      );

      expect(result.document?.updatedAt).toBe(
        timestamp,
      );
    });

    it("permits equal consecutive timestamps", () => {
      const result = run({
        contextChanges: {
          timestamp: stored.updatedAt,
        },
      });

      expect(result.changed).toBe(true);

      expect(result.entity.updatedAt).toBe(
        stored.updatedAt,
      );

      expect(result.version).toBe(
        stored.version + 1,
      );
    });

    /* =====================================================
       Unchanged movement
    ===================================================== */

    it("prepares a same-parent movement as a no-op", () => {
      expect(
        run({
          destination: sourceParentId,
        }),
      ).toEqual({
        entity: stored,
        version: stored.version,
        changed: false,
        document: null,
      });
    });

    it("preserves the original timestamp for a no-op", () => {
      const result = run({
        destination: sourceParentId,
      });

      expect(result.entity.updatedAt).toBe(
        stored.updatedAt,
      );

      expect(result.document).toBeNull();
    });

    it("returns an independent entity for a no-op", () => {
      const result = run({
        destination: sourceParentId,
      });

      expect(result.entity).toEqual(stored);

      expect(result.entity).not.toBe(stored);
    });

    /* =====================================================
       Movement result integrity
    ===================================================== */

    it("rejects an incorrect previous parent", () => {
      expectGrowthError(
        () =>
          run({
            modifyMovement: (movement) => ({
              ...movement,
              previousParentId: "wrong-parent",
            }),
          }),
        "INTEGRITY_ERROR",
        "Organization movement source parent mismatch.",
      );
    });

    it("rejects an incorrect destination parent", () => {
      expectGrowthError(
        () =>
          run({
            modifyMovement: (movement) => ({
              ...movement,
              destinationParentId: "wrong-parent",
            }),
          }),
        "INTEGRITY_ERROR",
        "Organization movement destination parent mismatch.",
      );
    });

    it("rejects a consistently forged destination", () => {
      expectGrowthError(
        () =>
          run({
            modifyMovement: () =>
              construct(
                stored,
                "unauthorized-destination",
              ),
          }),
        "INTEGRITY_ERROR",
        "Organization movement destination parent mismatch.",
      );
    });

    it("rejects an incorrect candidate parent", () => {
      expectGrowthError(
        () =>
          run({
            modifyMovement: (movement) => ({
              ...movement,
              candidate: {
                ...movement.candidate,
                [parentField]: "wrong-parent",
              },
            }),
          }),
        "INTEGRITY_ERROR",
        "Organization movement candidate contains unexpected changes.",
      );
    });

    it("rejects a candidate retaining the original parent", () => {
      expectGrowthError(
        () =>
          run({
            modifyMovement: (movement) => ({
              ...movement,
              candidate: {
                ...movement.candidate,
                [parentField]: sourceParentId,
              },
            }),
          }),
        "INTEGRITY_ERROR",
        "Organization movement candidate contains unexpected changes.",
      );
    });

    it("rejects a false change indicator for movement", () => {
      expectGrowthError(
        () =>
          run({
            modifyMovement: (movement) => ({
              ...movement,
              changed: false,
            }),
          }),
        "INTEGRITY_ERROR",
        "Organization movement change indicator mismatch.",
      );
    });

    it("rejects a true change indicator for a no-op", () => {
      expectGrowthError(
        () =>
          run({
            destination: sourceParentId,
            modifyMovement: (movement) => ({
              ...movement,
              changed: true,
            }),
          }),
        "INTEGRITY_ERROR",
        "Organization movement change indicator mismatch.",
      );
    });

    it.each([
      null,
      undefined,
      0,
      1,
      "true",
      "false",
      {},
      [],
    ])(
      "rejects a nonboolean change indicator %j",
      (changed) => {
        expectGrowthError(
          () =>
            run({
              modifyMovement: (movement) => ({
                ...movement,
                changed:
                  changed as unknown as boolean,
              }),
            }),
          "INTEGRITY_ERROR",
          "Organization movement change indicator mismatch.",
        );
      },
    );

    it.each([
      null,
      undefined,
      false,
      0,
      "invalid",
      [],
    ])(
      "rejects an invalid movement result %j",
      (movement) => {
        expectGrowthError(
          () =>
            prepare(
              context,
              {
                stored,
                destinationParentId,
                movement:
                  movement as unknown as
                    GrowthMovementCandidateResult<Entity>,
              },
            ),
          "INTEGRITY_ERROR",
          "Invalid organization movement candidate result.",
        );
      },
    );

    /* =====================================================
       Protected candidate fields
    ===================================================== */

    const protectedChanges = [
      { id: "other-entity" },
      { userId: "other-user" },
      { kind: "domain" },
      { schemaVersion: 99 },
      { version: 99 },
      { createdAt: UPDATED },
      { updatedAt: MOVED },
      { name: "Learning" },
      { normalizedName: "learning" },
      {
        name: "Learning",
        normalizedName: "learning",
      },
      {
        name: "PROGRAMMING",
        normalizedName: "programming",
      },
      { description: "Replacement description" },
      { description: null },
      { description: undefined },
      { color: "#FFFFFF" },
      { color: null },
      { color: undefined },
      { icon: "book-open" },
      { icon: null },
      { icon: undefined },
      { order: 0 },
      { order: 99 },
      { archivedAt: UPDATED },
      { archivedAt: undefined },
      { unexpectedField: true },
      { favorite: true },
      { tagIds: ["tag-1"] },
    ];

    describe.each([
      {
        mode: "changed movement",
        destination: destinationParentId,
      },
      {
        mode: "unchanged movement",
        destination: sourceParentId,
      },
    ])(
      "$mode protected fields",
      ({ destination }) => {
        it.each(protectedChanges)(
          "rejects unexpected candidate changes %j",
          (changes) => {
            expectGrowthError(
              () =>
                run({
                  destination,
                  modifyMovement: (movement) => ({
                    ...movement,
                    candidate: {
                      ...movement.candidate,
                      ...changes,
                    } as Entity,
                  }),
                }),
              "INTEGRITY_ERROR",
              "Organization movement candidate contains unexpected changes.",
            );
          },
        );
      },
    );

    it.each([
      "description",
      "color",
      "icon",
    ] as const)(
      "rejects removal of protected optional field %s",
      (field) => {
        expectGrowthError(
          () =>
            run({
              modifyMovement: (movement) => {
                const candidate = {
                  ...movement.candidate,
                };

                delete candidate[field];

                return {
                  ...movement,
                  candidate,
                };
              },
            }),
          "INTEGRITY_ERROR",
          "Organization movement candidate contains unexpected changes.",
        );
      },
    );

    it("rejects an unexpected cross-kind parent field", () => {
      const unexpectedField =
        parentField === "domainId"
          ? "categoryId"
          : "domainId";

      expectGrowthError(
        () =>
          run({
            modifyMovement: (movement) => ({
              ...movement,
              candidate: {
                ...movement.candidate,
                [unexpectedField]: "other-parent",
              },
            }),
          }),
        "INTEGRITY_ERROR",
        "Organization movement candidate contains unexpected changes.",
      );
    });

    /* =====================================================
       Optional and lifecycle field preservation
    ===================================================== */

    it.each([
      "description",
      "color",
      "icon",
      "archivedAt",
    ] as const)(
      "preserves absence of optional field %s",
      (field) => {
        const current = { ...stored };

        delete current[field];

        const result = run({
          stored: current,
        });

        expect(
          Object.hasOwn(result.entity, field),
        ).toBe(false);

        expect(
          Object.hasOwn(result.document!, field),
        ).toBe(false);
      },
    );

    it("preserves existing archive metadata", () => {
      const current = {
        ...stored,
        archivedAt: UPDATED,
      };

      const result = run({
        stored: current,
      });

      expect(result.entity.archivedAt).toBe(
        UPDATED,
      );

      expect(result.document?.archivedAt).toBe(
        UPDATED,
      );
    });

    it("rejects removal of existing archive metadata", () => {
      const current = {
        ...stored,
        archivedAt: UPDATED,
      };

      expectGrowthError(
        () =>
          run({
            stored: current,
            modifyMovement: (movement) => {
              const candidate = {
                ...movement.candidate,
              };

              delete candidate.archivedAt;

              return {
                ...movement,
                candidate,
              };
            },
          }),
        "INTEGRITY_ERROR",
        "Organization movement candidate contains unexpected changes.",
      );
    });

    /* =====================================================
       Destination validation
    ===================================================== */

    it.each([
      "",
      " ",
      " destination",
      "destination ",
      ".",
      "..",
      "parent/child",
      "__reserved__",
      "parent\u0000child",
      "x".repeat(
        GROWTH_VALIDATION_LIMITS.entityIdLength + 1,
      ),
      null,
      undefined,
      123,
      {},
      [],
    ])(
      "rejects invalid destination %j",
      (destination) => {
        const movement = construct(
          stored,
          destinationParentId,
        );

        expectGrowthError(
          () =>
            prepare(
              context,
              {
                stored,
                destinationParentId:
                  destination as string,
                movement,
              },
            ),
          "VALIDATION_FAILED",
          "Invalid organization movement destination identifier.",
        );
      },
    );

    it("rejects self-parenting", () => {
      expectGrowthError(
        () =>
          prepare(
            context,
            {
              stored,
              destinationParentId: stored.id,
              movement: construct(
                stored,
                destinationParentId,
              ),
            },
          ),
        "VALIDATION_FAILED",
        "An organization entity cannot be its own parent.",
      );
    });

    /* =====================================================
       Concurrency
    ===================================================== */

    describe.each([
      {
        mode: "changed movement",
        destination: destinationParentId,
      },
      {
        mode: "unchanged movement",
        destination: sourceParentId,
      },
    ])(
      "$mode concurrency",
      ({ destination }) => {
        it.each([
          -1,
          1,
        ])(
          "rejects a stale expected version offset %s",
          (offset) => {
            expectGrowthError(
              () =>
                run({
                  destination,
                  contextChanges: {
                    expectedVersion:
                      stored.version + offset,
                  },
                }),
              "VERSION_CONFLICT",
            );
          },
        );

        it.each([
          0,
          -1,
          1.5,
          NaN,
          Infinity,
          GROWTH_VALIDATION_LIMITS.maximumVersion + 1,
          "3",
          null,
          undefined,
        ])(
          "rejects an invalid expected version %j",
          (expectedVersion) => {
            expectGrowthError(
              () =>
                run({
                  destination,
                  contextChanges: {
                    expectedVersion:
                      expectedVersion as number,
                  },
                }),
              "VALIDATION_FAILED",
            );
          },
        );
      },
    );

    it("rejects changed movement at maximum version", () => {
      const current = {
        ...stored,
        version:
          GROWTH_VALIDATION_LIMITS.maximumVersion,
      };

      expectGrowthError(
        () =>
          run({
            stored: current,
          }),
        "LIMIT_EXCEEDED",
      );
    });

    it("permits unchanged movement at maximum version", () => {
      const current = {
        ...stored,
        version:
          GROWTH_VALIDATION_LIMITS.maximumVersion,
      };

      const result = run({
        stored: current,
        destination: sourceParentId,
      });

      expect(result).toEqual({
        entity: current,
        version: current.version,
        changed: false,
        document: null,
      });
    });

    /* =====================================================
       Server timestamp integrity
    ===================================================== */

    it("rejects movement preceding the previous update", () => {
      expectGrowthError(
        () =>
          run({
            contextChanges: {
              timestamp: CREATED,
            },
          }),
        "INTEGRITY_ERROR",
        "Growth entity update timestamp precedes its previous update.",
      );
    });

    it.each([
      undefined,
      null,
      123,
      {},
    ])(
      "rejects a missing or nonstring timestamp %j",
      (timestamp) => {
        expectGrowthError(
          () =>
            run({
              contextChanges: {
                timestamp:
                  timestamp as unknown as string,
              },
            }),
          "INTEGRITY_ERROR",
          "Organization update requires a server timestamp.",
        );
      },
    );

    it.each([
      "",
      "invalid",
      "2026-12-15",
      "2026-12-15T12:00:00Z",
      "2026-12-15T13:00:00.000+01:00",
    ])(
      "rejects a noncanonical server timestamp %j",
      (timestamp) => {
        expect(() =>
          run({
            contextChanges: { timestamp },
          }),
        ).toThrow(GrowthDomainError);
      },
    );

    it("validates the server timestamp even for a no-op", () => {
      expect(() =>
        run({
          destination: sourceParentId,
          contextChanges: {
            timestamp: "invalid",
          },
        }),
      ).toThrow(GrowthDomainError);
    });

    /* =====================================================
       Authoritative identity
    ===================================================== */

    describe.each([
      destinationParentId,
      sourceParentId,
    ])(
      "identity validation for destination %s",
      (destination) => {
        it("rejects an incorrect document identity", () => {
          expectGrowthError(
            () =>
              run({
                destination,
                contextChanges: {
                  documentId: "other-entity",
                },
              }),
            "INTEGRITY_ERROR",
          );
        });

        it("rejects an incorrect owner identity", () => {
          expectGrowthError(
            () =>
              run({
                destination,
                contextChanges: {
                  userId: "other-user",
                },
              }),
            "INTEGRITY_ERROR",
          );
        });
      },
    );

    /* =====================================================
       Stored document integrity
    ===================================================== */

    it.each([
      { normalizedName: "incorrect" },
      { name: " Programming " },
      { name: "" },
      { description: undefined },
      { description: null },
      { color: "red" },
      { icon: "Invalid Icon" },
      { order: -1 },
      { order: 1.5 },
      { version: 0 },
      { version: 1.5 },
      { schemaVersion: 99 },
      { kind: "domain" },
      { createdAt: "invalid" },
      { updatedAt: "invalid" },
      { archivedAt: MOVED },
      { unexpectedField: true },
    ])(
      "rejects a corrupted stored document %j",
      (changes) => {
        const current = {
          ...stored,
          ...changes,
        } as Entity;

        expectGrowthError(
          () =>
            run({
              stored: current,
            }),
          "INTEGRITY_ERROR",
        );
      },
    );

    it("rejects a corrupted stored parent instead of repairing it", () => {
      const current = {
        ...stored,
        [parentField]: "invalid/parent",
      } as Entity;

      expectGrowthError(
        () =>
          run({
            stored: current,
          }),
        "INTEGRITY_ERROR",
      );
    });

    it("rejects a self-parented stored entity instead of repairing it", () => {
      const current = {
        ...stored,
        [parentField]: stored.id,
      } as Entity;

      expectGrowthError(
        () =>
          run({
            stored: current,
          }),
        "INTEGRITY_ERROR",
      );
    });

    it("rejects a corrupted stored document for a no-op", () => {
      expectGrowthError(
        () =>
          run({
            stored: {
              ...stored,
              normalizedName: "incorrect",
            },
            destination: sourceParentId,
          }),
        "INTEGRITY_ERROR",
      );
    });

    /* =====================================================
       Immutability and determinism
    ===================================================== */

    it("accepts frozen context, stored entity and movement", () => {
      const movement = construct(
        stored,
        destinationParentId,
      );

      Object.freeze(movement.candidate);
      Object.freeze(movement);

      const input = Object.freeze({
        stored,
        destinationParentId,
        movement,
      });

      const result = prepare(
        context,
        input,
      );

      expect(result.changed).toBe(true);

      expect(result.version).toBe(
        stored.version + 1,
      );
    });

    it("does not mutate the supplied movement candidate", () => {
      const movement = construct(
        stored,
        destinationParentId,
      );

      const original = structuredClone(movement);

      prepare(
        context,
        {
          stored,
          destinationParentId,
          movement,
        },
      );

      expect(movement).toEqual(original);
    });

    it("does not mutate the authoritative stored entity", () => {
      const original = structuredClone(stored);

      run();

      expect(stored).toEqual(original);
    });

    it("produces deterministic independent results", () => {
      const first = run();
      const second = run();

      expect(first).toEqual(second);

      expect(first).not.toBe(second);

      expect(first.entity).not.toBe(
        second.entity,
      );

      expect(first.document).not.toBe(
        second.document,
      );
    });

    it("ignores candidate property insertion order", () => {
      const result = run({
        modifyMovement: (movement) => ({
          ...movement,
          candidate: Object.fromEntries(
            Object.entries(
              movement.candidate,
            ).reverse(),
          ) as unknown as Entity,
        }),
      });

      expect(result).toEqual(run());
    });

    it("does not reuse the intermediate candidate as the final entity", () => {
      const movement = construct(
        stored,
        destinationParentId,
      );

      const result = prepare(
        context,
        {
          stored,
          destinationParentId,
          movement,
        },
      );

      expect(result.entity).not.toBe(
        movement.candidate,
      );

      expect(result.document).not.toBe(
        movement.candidate,
      );

      expect(movement.candidate.version).toBe(
        stored.version,
      );
    });

    it("supports sequential prepared movements", () => {
      const first = run();

      const second = run({
        stored: first.entity,
        destination: "another-parent",
        contextChanges: {
          timestamp:
            "2026-12-15T13:00:00.000Z",
        },
      });

      expect(second.version).toBe(
        stored.version + 2,
      );

      expect(second.entity).toMatchObject({
        [parentField]: "another-parent",
      });

      expect(second.changed).toBe(true);
    });
  });
}

/* =========================================================
   Category movement preparation
========================================================= */

testMovementPreparation<GrowthCategory>({
  label: "category movement preparation",

  stored: category,

  sourceParentId: "domain-1",

  destinationParentId: "domain-2",

  parentField: "domainId",

  construct: createGrowthCategoryMovementCandidate,

  prepare: prepareGrowthCategoryMovement,
});

/* =========================================================
   Subcategory movement preparation
========================================================= */

testMovementPreparation<GrowthSubcategory>({
  label: "subcategory movement preparation",

  stored: subcategory,

  sourceParentId: "category-1",

  destinationParentId: "category-2",

  parentField: "categoryId",

  construct: createGrowthSubcategoryMovementCandidate,

  prepare: prepareGrowthSubcategoryMovement,
});

/* =========================================================
   Entity-specific type contracts
========================================================= */

describe("movement preparation type contracts", () => {
  it("preserves the category preparation return type", () => {
    expectTypeOf(
      prepareGrowthCategoryMovement,
    ).returns.toEqualTypeOf<
      GrowthPreparedOrganizationUpdate<GrowthCategory>
    >();
  });

  it("preserves the subcategory preparation return type", () => {
    expectTypeOf(
      prepareGrowthSubcategoryMovement,
    ).returns.toEqualTypeOf<
      GrowthPreparedOrganizationUpdate<GrowthSubcategory>
    >();
  });

  it("preserves the category preparation input type", () => {
    expectTypeOf(
      prepareGrowthCategoryMovement,
    ).parameter(1).toEqualTypeOf<
      GrowthOrganizationMovementInput<GrowthCategory>
    >();
  });

  it("preserves the subcategory preparation input type", () => {
    expectTypeOf(
      prepareGrowthSubcategoryMovement,
    ).parameter(1).toEqualTypeOf<
      GrowthOrganizationMovementInput<GrowthSubcategory>
    >();
  });
});
