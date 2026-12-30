import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Transaction,
} from "firebase-admin/firestore";

import { z } from "zod";

vi.mock("server-only", () => ({}));

import type {
  RelationshipResourceReference,
} from "@/types/relationship/resources";

import type {
  CollaborativeMutationContext,
} from "@/types/relationship/collaboration";

import {
  createResourceRegistry,
} from "../../shared/resources/resourceRegistry";

import type {
  CollaborativeMutationAdapter,
} from "./collaborativeMutationAdapter";

import {
  createCollaborativeOperationRegistry,
} from "./collaborativeOperationRegistry";

import {
  prepareCollaborativeMutation,
} from "./prepareCollaborativeMutation";

const reference: RelationshipResourceReference = {
  module: "goals",
  resourceType: "goal",
  resourceId: "goal-a",
  ownerUserId: "owner-a",
};

const context: CollaborativeMutationContext = {
  mutationId: "mutation-a",
  actorUserId: "actor-a",
  ownerUserId: "owner-a",
  connectionId: "connection-a",
  grantId: "grant-a",
  grantRevision: 1,
  resource: reference,
  operation: "progress.record",
  capability: "progress.add",
  occurredAt: "2026-12-28T10:00:00.000Z",
};

const transaction = {} as Transaction;

const resources = createResourceRegistry([
  {
    module: "goals",
    resourceType: "goal",
    singularLabel: "Goal",
    pluralLabel: "Goals",

    supportedModes: [
      "associated",
      "shared",
      "collaborative",
    ],

    collaborativeCapabilities: [
      {
        id: "progress.add",
        label: "Add progress",
        description: "Record goal progress.",
      },
      {
        id: "details.edit",
        label: "Edit details",
        description: "Modify goal details.",
      },
    ],
  },
  {
    module: "wellness",
    resourceType: "check-in",
    singularLabel: "Check-in",
    pluralLabel: "Check-ins",

    supportedModes: [
      "associated",
      "shared",
    ],

    collaborativeCapabilities: [],
  },
]);

const payloadSchema =
  z.object({
    amount: z.number().positive(),
  }).strict();

function createAdapter(
  overrides:
    Partial<CollaborativeMutationAdapter> = {},
): CollaborativeMutationAdapter {
  return {
    definition: {
      module: "goals",
      resourceType: "goal",
      operation: "progress.record",
      requiredCapability: "progress.add",
    },

    validatePayload:
      vi.fn((payload) =>
        payloadSchema.parse(payload),
      ),

    prepareMutation:
      vi.fn(async () => ({
        outcome: {
          changed: true,

          change: {
            actionLabel: "Added progress",
            resourceTitle: "Learn geography",
            changedFields: ["progress"],
          },
        },

        apply: vi.fn(),
      })),

    ...overrides,
  };
}

describe("collaborative operation registry", () => {
  it("registers explicitly supported operations", () => {
    const registry =
      createCollaborativeOperationRegistry(
        resources,
        [createAdapter()],
      );

    expect(
      registry.resolveOperation(
        reference,
        "progress.record",
      ).definition.requiredCapability,
    ).toBe("progress.add");
  });

  it("supports multiple operations for one resource", () => {
    const registry =
      createCollaborativeOperationRegistry(
        resources,
        [
          createAdapter(),

          createAdapter({
            definition: {
              module: "goals",
              resourceType: "goal",
              operation: "title.update",
              requiredCapability: "details.edit",
            },
          }),
        ],
      );

    expect(
      registry.listOperations(),
    ).toHaveLength(2);

    expect(
      registry.resolveOperation(
        reference,
        "title.update",
      ).definition.requiredCapability,
    ).toBe("details.edit");
  });

  it("rejects duplicate operations", () => {
    expect(() =>
      createCollaborativeOperationRegistry(
        resources,
        [
          createAdapter(),
          createAdapter(),
        ],
      ),
    ).toThrow(
      "Duplicate collaborative operation",
    );
  });

  it("rejects unsupported capabilities", () => {
    expect(() =>
      createCollaborativeOperationRegistry(
        resources,
        [
          createAdapter({
            definition: {
              module: "goals",
              resourceType: "goal",
              operation: "goal.delete",
              requiredCapability: "goal.delete",
            },
          }),
        ],
      ),
    ).toThrow(
      "unsupported resource capability",
    );
  });

  it("rejects operations on read-only resource types", () => {
    expect(() =>
      createCollaborativeOperationRegistry(
        resources,
        [
          createAdapter({
            definition: {
              module: "wellness",
              resourceType: "check-in",
              operation: "check-in.update",
              requiredCapability: "details.edit",
            },
          }),
        ],
      ),
    ).toThrow(
      "unsupported resource capability",
    );
  });

  it("rejects operations on unregistered resources", () => {
    expect(() =>
      createCollaborativeOperationRegistry(
        resources,
        [
          createAdapter({
            definition: {
              module: "goals",
              resourceType: "unknown",
              operation: "progress.record",
              requiredCapability: "progress.add",
            },
          }),
        ],
      ),
    ).toThrow(
      "unsupported resource capability",
    );
  });

  it("rejects wildcard operation definitions", () => {
    expect(() =>
      createCollaborativeOperationRegistry(
        resources,
        [
          createAdapter({
            definition: {
              module: "goals",
              resourceType: "goal",
              operation: "*",
              requiredCapability: "progress.add",
            },
          }),
        ],
      ),
    ).toThrow(
      "Invalid collaborative operation definition",
    );
  });

  it("denies unregistered operations", () => {
    const registry =
      createCollaborativeOperationRegistry(
        resources,
        [createAdapter()],
      );

    expect(() =>
      registry.resolveOperation(
        reference,
        "goal.delete",
      ),
    ).toThrow(
      "Unsupported collaborative operation",
    );
  });

  it("isolates operations by resource type", () => {
    const registry =
      createCollaborativeOperationRegistry(
        resources,
        [createAdapter()],
      );

    expect(() =>
      registry.resolveOperation(
        {
          ...reference,
          resourceType: "milestone",
        },
        "progress.record",
      ),
    ).toThrow(
      "Unsupported collaborative operation",
    );
  });

  it("isolates operations by module", () => {
    const registry =
      createCollaborativeOperationRegistry(
        resources,
        [createAdapter()],
      );

    expect(() =>
      registry.resolveOperation(
        {
          ...reference,
          module: "growth",
        },
        "progress.record",
      ),
    ).toThrow(
      "Unsupported collaborative operation",
    );
  });

  it("allows an empty registry", () => {
    const registry =
      createCollaborativeOperationRegistry(
        resources,
        [],
      );

    expect(
      registry.listOperations(),
    ).toEqual([]);
  });

  it("protects registered definitions from modification", () => {
    const registry =
      createCollaborativeOperationRegistry(
        resources,
        [createAdapter()],
      );

    const operation =
      registry.resolveOperation(
        reference,
        "progress.record",
      );

    expect(
      Object.isFrozen(operation.definition),
    ).toBe(true);

    expect(
      Object.isFrozen(operation),
    ).toBe(true);

    expect(
      Object.isFrozen(registry.listOperations()),
    ).toBe(true);
  });
});

describe("collaborative mutation preparation", () => {
  it("validates payloads and prepares mutations", async () => {
    const adapter = createAdapter();

    const registry =
      createCollaborativeOperationRegistry(
        resources,
        [adapter],
      );

    const prepared =
      await prepareCollaborativeMutation(
        transaction,
        context,
        { amount: 10 },
        registry,
      );

    expect(prepared.outcome.changed).toBe(true);

    expect(
      adapter.validatePayload,
    ).toHaveBeenCalledWith({
      amount: 10,
    });

    expect(
      adapter.prepareMutation,
    ).toHaveBeenCalledWith(
      transaction,
      context,
      { amount: 10 },
    );

    expect(prepared.apply).toBeDefined();
  });

  it("rejects capability mismatches before preparation", async () => {
    const adapter = createAdapter();

    const registry =
      createCollaborativeOperationRegistry(
        resources,
        [adapter],
      );

    await expect(
      prepareCollaborativeMutation(
        transaction,
        {
          ...context,
          capability: "details.edit",
        },
        { amount: 10 },
        registry,
      ),
    ).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
    });

    expect(
      adapter.prepareMutation,
    ).not.toHaveBeenCalled();
  });

  it.each([
    { amount: -1 },
    { amount: 0 },
    { amount: "10" },
    { amount: 10, ownerUserId: "another-owner" },
  ])(
    "rejects invalid operation-specific payloads",
    async (payload) => {
      const adapter = createAdapter();

      const registry =
        createCollaborativeOperationRegistry(
          resources,
          [adapter],
        );

      await expect(
        prepareCollaborativeMutation(
          transaction,
          context,
          payload,
          registry,
        ),
      ).rejects.toThrow();

      expect(
        adapter.prepareMutation,
      ).not.toHaveBeenCalled();
    },
  );

  it("rejects non-serializable payloads", async () => {
    const adapter = createAdapter();

    const registry =
      createCollaborativeOperationRegistry(
        resources,
        [adapter],
      );

    await expect(
      prepareCollaborativeMutation(
        transaction,
        context,
        { amount: Infinity },
        registry,
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      adapter.validatePayload,
    ).not.toHaveBeenCalled();
  });

  it("rejects invalid prepared outcomes", async () => {
    const registry =
      createCollaborativeOperationRegistry(
        resources,
        [
          createAdapter({
            prepareMutation:
              vi.fn(async () => ({
                outcome: {
                  changed: true,
                  change: null,
                },

                apply: vi.fn(),
              })),
          }),
        ],
      );

    await expect(
      prepareCollaborativeMutation(
        transaction,
        context,
        { amount: 10 },
        registry,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("accepts unchanged mutation outcomes", async () => {
    const registry =
      createCollaborativeOperationRegistry(
        resources,
        [
          createAdapter({
            prepareMutation:
              vi.fn(async () => ({
                outcome: {
                  changed: false,
                  change: null,
                },

                apply: vi.fn(),
              })),
          }),
        ],
      );

    const prepared =
      await prepareCollaborativeMutation(
        transaction,
        context,
        { amount: 10 },
        registry,
      );

    expect(prepared.outcome).toEqual({
      changed: false,
      change: null,
    });
  });

  it("does not invoke apply during preparation", async () => {
    const apply = vi.fn();

    const registry =
      createCollaborativeOperationRegistry(
        resources,
        [
          createAdapter({
            prepareMutation:
              vi.fn(async () => ({
                outcome: {
                  changed: true,

                  change: {
                    actionLabel: "Added progress",
                    resourceTitle: "Learn geography",
                    changedFields: ["progress"],
                  },
                },

                apply,
              })),
          }),
        ],
      );

    const prepared =
      await prepareCollaborativeMutation(
        transaction,
        context,
        { amount: 10 },
        registry,
      );

    expect(apply).not.toHaveBeenCalled();

    prepared.apply(transaction);

    expect(apply).toHaveBeenCalledTimes(1);

    expect(apply).toHaveBeenCalledWith(
      transaction,
    );
  });
});
