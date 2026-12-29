import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  getFirebaseAdminFirestore: vi.fn(),
}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore:
    mocks.getFirebaseAdminFirestore,
}));

import {
  growthSimpleConfigurationAdapters,
} from "./growthSimpleConfigurationAdapters";

import type {
  CollaborativeMutationAdapter,
} from "../collaborativeMutationAdapter";

type MutationContext = Parameters<
  CollaborativeMutationAdapter["prepareMutation"]
>[1];

type MutationTransaction = Parameters<
  CollaborativeMutationAdapter["prepareMutation"]
>[0];

const validPayload = {
  expectedVersion: 1,
  updates: {
    title: "Updated configuration",
  },
};

function createContext(
  resourceType: MutationContext["resource"]["resourceType"],
): MutationContext {
  return {
    mutationId: "mutation-context-test",
    actorUserId: "collaborator-user",
    ownerUserId: "owner-user",
    connectionId: "connection-test",
    grantId: "grant-test",
    grantRevision: 1,
    resource: {
      module: "growth",
      resourceType,
      resourceId: "growth-entity",
      ownerUserId: "owner-user",
    },
    operation: "configuration.update",
    capability: "configuration.edit",
    occurredAt: "2026-12-29T12:00:00.000Z",
  };
}

function createTransaction() {
  const methods = {
    get: vi.fn(),
    set: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };

  return {
    methods,
    transaction:
      methods as unknown as MutationTransaction,
  };
}

describe.each(
  growthSimpleConfigurationAdapters.map(
    (adapter) => ({
      resourceType: adapter.definition.resourceType,
      adapter,
    }),
  ),
)(
  "Growth $resourceType mutation context enforcement",
  ({ resourceType, adapter }) => {
    beforeEach(() => {
      vi.resetAllMocks();

      mocks.getFirebaseAdminFirestore.mockImplementation(
        () => {
          throw new Error(
            "Unexpected Firebase Admin access",
          );
        },
      );
    });

    const invalidContexts: ReadonlyArray<{
      label: string;
      modify: (
        context: MutationContext,
      ) => MutationContext;
    }> = [
      {
        label: "incorrect resource module",
        modify: (context) => ({
          ...context,
          resource: {
            ...context.resource,
            module: "goals",
          },
        }),
      },
      {
        label: "incorrect Growth resource type",
        modify: (context) => ({
          ...context,
          resource: {
            ...context.resource,
            resourceType: "skill",
          },
        }),
      },
      {
        label: "resource owner mismatch",
        modify: (context) => ({
          ...context,
          resource: {
            ...context.resource,
            ownerUserId: "unrelated-owner",
          },
        }),
      },
      {
        label: "context owner mismatch",
        modify: (context) => ({
          ...context,
          ownerUserId: "unrelated-owner",
        }),
      },
      {
        label: "owner acting as collaborator",
        modify: (context) => ({
          ...context,
          actorUserId: context.ownerUserId,
        }),
      },
      {
        label: "incorrect collaborative operation",
        modify: (context) => ({
          ...context,
          operation: "progress.update",
        }),
      },
      {
        label: "incorrect collaborative capability",
        modify: (context) => ({
          ...context,
          capability: "progress.edit",
        }),
      },
    ];

    it.each(invalidContexts)(
      "rejects $label before accessing persistence",
      async ({ modify }) => {
        const { transaction, methods } =
          createTransaction();

        const context = modify(
          createContext(resourceType),
        );

        await expect(
          adapter.prepareMutation(
            transaction,
            context,
            validPayload,
          ),
        ).rejects.toThrow();

        expect(
          mocks.getFirebaseAdminFirestore,
        ).not.toHaveBeenCalled();

        for (const method of Object.values(methods)) {
          expect(method).not.toHaveBeenCalled();
        }
      },
    );

    it.each([
      "interest",
      "development-area",
      "career-direction",
      "career-role",
    ] as const)(
      "enforces resource isolation against %s",
      async (otherResourceType) => {
        if (otherResourceType === resourceType) {
          return;
        }

        const { transaction, methods } =
          createTransaction();

        const context = createContext(resourceType);

        await expect(
          adapter.prepareMutation(
            transaction,
            {
              ...context,
              resource: {
                ...context.resource,
                resourceType: otherResourceType,
              },
            },
            validPayload,
          ),
        ).rejects.toThrow();

        expect(
          mocks.getFirebaseAdminFirestore,
        ).not.toHaveBeenCalled();

        for (const method of Object.values(methods)) {
          expect(method).not.toHaveBeenCalled();
        }
      },
    );

    const invalidPayloads: ReadonlyArray<{
      label: string;
      payload: unknown;
    }> = [
      {
        label: "missing payload",
        payload: undefined,
      },
      {
        label: "null payload",
        payload: null,
      },
      {
        label: "empty payload",
        payload: {},
      },
      {
        label: "missing version",
        payload: {
          updates: {
            title: "Updated title",
          },
        },
      },
      {
        label: "invalid version",
        payload: {
          expectedVersion: 0,
          updates: {
            title: "Updated title",
          },
        },
      },
      {
        label: "empty updates",
        payload: {
          expectedVersion: 1,
          updates: {},
        },
      },
      {
        label: "private notes modification",
        payload: {
          expectedVersion: 1,
          updates: {
            title: "Updated title",
            notes: "Unauthorized private notes",
          },
        },
      },
      {
        label: "ownership modification",
        payload: {
          expectedVersion: 1,
          updates: {
            title: "Updated title",
            userId: "another-user",
          },
        },
      },
      {
        label: "lifecycle modification",
        payload: {
          expectedVersion: 1,
          updates: {
            title: "Updated title",
            archivedAt: null,
          },
        },
      },
      {
        label: "association modification",
        payload: {
          expectedVersion: 1,
          updates: {
            title: "Updated title",
            tagIds: ["another-tag"],
          },
        },
      },
      {
        label: "unexpected top-level field",
        payload: {
          ...validPayload,
          entityId: "another-entity",
        },
      },
    ];

    it.each(invalidPayloads)(
      "independently rejects $label during preparation",
      async ({ payload }) => {
        const { transaction, methods } =
          createTransaction();

        await expect(
          adapter.prepareMutation(
            transaction,
            createContext(resourceType),
            payload,
          ),
        ).rejects.toThrow();

        expect(
          mocks.getFirebaseAdminFirestore,
        ).not.toHaveBeenCalled();

        for (const method of Object.values(methods)) {
          expect(method).not.toHaveBeenCalled();
        }
      },
    );

    it("allows a valid context to reach persistence initialization", async () => {
      const { transaction } =
        createTransaction();

      await expect(
        adapter.prepareMutation(
          transaction,
          createContext(resourceType),
          validPayload,
        ),
      ).rejects.toThrow(
        "Unexpected Firebase Admin access",
      );

      expect(
        mocks.getFirebaseAdminFirestore,
      ).toHaveBeenCalledTimes(1);
    });
  },
);
