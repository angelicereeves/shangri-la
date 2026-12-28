import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Transaction,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import type {
  RelationshipResourceReference,
  RelationshipResourceSummary,
} from "@/types/relationship/resources";

import type {
  RelationshipResourceAdapter,
} from "./resourceAdapter";

import {
  createResourceAdapterRegistry,
} from "./adapterRegistry";

const reference: RelationshipResourceReference = {
  module: "goals",
  resourceType: "goal",
  resourceId: "goal-a",
  ownerUserId: "user-a",
};

const summary: RelationshipResourceSummary = {
  reference,
  title: "Learn geography",
  description: null,
  categoryId: "learning",
  categoryLabel: "Learning",
  archived: false,
  updatedAt: null,
};

const transaction = {} as Transaction;

const request = {
  ownerUserId: "user-a",
  limit: 10,
};

function createAdapter(
  overrides:
    Partial<RelationshipResourceAdapter> = {},
): RelationshipResourceAdapter {
  return {
    definition: {
      module: "goals",
      resourceType: "goal",
      singularLabel: "Goal",
      pluralLabel: "Goals",
      supportedModes: [
        "associated",
        "shared",
      ],
      collaborativeCapabilities: [],
    },

    discoverOwnedResources:
      vi.fn().mockResolvedValue({
        items: [summary],
        nextCursor: null,
      }),

    readOwnedSummary:
      vi.fn().mockResolvedValue(summary),

    readSharedContent:
      vi.fn().mockResolvedValue({
        summary,
        content: {
          progress: 50,
        },
      }),

    ...overrides,
  };
}

describe("resource adapter registry", () => {
  it("discovers explicitly registered resources", async () => {
    const registry =
      createResourceAdapterRegistry([
        createAdapter(),
      ]);

    const page =
      await registry.discoverOwnedResources(
        "goals",
        "goal",
        request,
      );

    expect(page.items).toEqual([summary]);
  });

  it("retrieves a validated resource summary", async () => {
    const registry =
      createResourceAdapterRegistry([
        createAdapter(),
      ]);

    expect(
      await registry.readOwnedSummary(
        transaction,
        reference,
      ),
    ).toEqual(summary);
  });

  it("retrieves projected shared content", async () => {
    const registry =
      createResourceAdapterRegistry([
        createAdapter(),
      ]);

    expect(
      await registry.readSharedContent(
        transaction,
        reference,
      ),
    ).toEqual({
      summary,
      content: {
        progress: 50,
      },
    });
  });

  it("handles missing resources", async () => {
    const registry =
      createResourceAdapterRegistry([
        createAdapter({
          readOwnedSummary:
            vi.fn().mockResolvedValue(null),
        }),
      ]);

    expect(
      await registry.readOwnedSummary(
        transaction,
        reference,
      ),
    ).toBeNull();
  });

  it("rejects duplicate adapters", () => {
    expect(() =>
      createResourceAdapterRegistry([
        createAdapter(),
        createAdapter(),
      ]),
    ).toThrow("Duplicate resource definition");
  });

  it("rejects unknown adapters", async () => {
    const registry =
      createResourceAdapterRegistry([]);

    await expect(
      registry.readOwnedSummary(
        transaction,
        reference,
      ),
    ).rejects.toThrow(
      "Unsupported resource type",
    );
  });

  it.each([
    { ownerUserId: "user-b" },
    { resourceId: "goal-b" },
    { resourceType: "milestone" },
    { module: "journal" },
  ])(
    "rejects mismatched references: %j",
    async (patch) => {
      const registry =
        createResourceAdapterRegistry([
          createAdapter({
            readOwnedSummary:
              vi.fn().mockResolvedValue({
                ...summary,
                reference: {
                  ...reference,
                  ...patch,
                },
              }),
          }),
        ]);

      await expect(
        registry.readOwnedSummary(
          transaction,
          reference,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    },
  );

  it("rejects cross-account discovery results", async () => {
    const registry =
      createResourceAdapterRegistry([
        createAdapter({
          discoverOwnedResources:
            vi.fn().mockResolvedValue({
              items: [{
                ...summary,
                reference: {
                  ...reference,
                  ownerUserId: "user-b",
                },
              }],
              nextCursor: null,
            }),
        }),
      ]);

    await expect(
      registry.discoverOwnedResources(
        "goals",
        "goal",
        request,
      ),
    ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
  });

  it("rejects duplicate discovery results", async () => {
    const registry =
      createResourceAdapterRegistry([
        createAdapter({
          discoverOwnedResources:
            vi.fn().mockResolvedValue({
              items: [summary, summary],
              nextCursor: null,
            }),
        }),
      ]);

    await expect(
      registry.discoverOwnedResources(
        "goals",
        "goal",
        request,
      ),
    ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
  });

  it("enforces category selection", async () => {
    const registry =
      createResourceAdapterRegistry([
        createAdapter(),
      ]);

    await expect(
      registry.discoverOwnedResources(
        "goals",
        "goal",
        {
          ...request,
          categoryId: "another-category",
        },
      ),
    ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
  });

  it("rejects invalid discovery cursors", async () => {
    const registry =
      createResourceAdapterRegistry([
        createAdapter({
          discoverOwnedResources:
            vi.fn().mockResolvedValue({
              items: [summary],
              nextCursor: "incorrect-id",
            }),
        }),
      ]);

    await expect(
      registry.discoverOwnedResources(
        "goals",
        "goal",
        request,
      ),
    ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
  });

  it("rejects shared content for association-only resources", async () => {
    const adapter = createAdapter();

    const registry =
      createResourceAdapterRegistry([
        {
          ...adapter,
          definition: {
            ...adapter.definition,
            supportedModes: ["associated"],
          },
        },
      ]);

    await expect(
      registry.readSharedContent(
        transaction,
        reference,
      ),
    ).rejects.toThrow("PERMISSION_DENIED");

    expect(
      adapter.readSharedContent,
    ).not.toHaveBeenCalled();
  });

  it("rejects mismatched shared content summaries", async () => {
    const registry =
      createResourceAdapterRegistry([
        createAdapter({
          readSharedContent:
            vi.fn().mockResolvedValue({
              summary: {
                ...summary,
                reference: {
                  ...reference,
                  ownerUserId: "user-b",
                },
              },
              content: {},
            }),
        }),
      ]);

    await expect(
      registry.readSharedContent(
        transaction,
        reference,
      ),
    ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
  });
});
