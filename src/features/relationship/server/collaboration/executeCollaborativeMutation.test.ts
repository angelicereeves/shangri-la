import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  resolveAccount: vi.fn(),
  authorize: vi.fn(),
  readReceipt: vi.fn(),
  persistReceipt: vi.fn(),
  prepare: vi.fn(),
  persistNotification: vi.fn(),
  persistActivity: vi.fn(),
  apply: vi.fn(),
  readSummary: vi.fn(),
  resolveOperation: vi.fn(),
}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: () => ({
    runTransaction: mocks.runTransaction,
  }),
}));

vi.mock("../identity/accountResolution", () => ({
  resolveRelationshipAccount:
    mocks.resolveAccount,
}));

vi.mock("../access/authorizeSharedResource", () => ({
  authorizeSharedResource:
    mocks.authorize,
}));

vi.mock("./mutationReceiptPersistence", () => ({
  readCollaborativeMutationReceipt:
    mocks.readReceipt,

  persistCollaborativeMutationReceipt:
    mocks.persistReceipt,
}));

vi.mock("./collaborativeActivityPersistence", () => ({
  persistCollaborativeActivity:
    mocks.persistActivity,
}));

vi.mock("./prepareCollaborativeMutation", () => ({
  prepareCollaborativeMutation:
    mocks.prepare,
}));

vi.mock(
  "../notifications/collaborativeOwnerNotification",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("../notifications/collaborativeOwnerNotification")
      >();

    return {
      ...original,

      persistCollaborativeOwnerNotification:
        mocks.persistNotification,
    };
  },
);

import type {
  CollaborativeMutationDependencies,
} from "./executeCollaborativeMutation";

import type {
  CollaborativeMutationContext,
} from "@/types/relationship/collaboration";

import type {
  RelationshipResourceReference,
} from "@/types/relationship/resources";

import {
  executeCollaborativeMutation,
} from "./executeCollaborativeMutation";

import {
  createCollaborativeRequestFingerprint,
  createCollaborativeNotificationId,
} from "./mutationIdentity";

import {
  buildCollaborativeMutationReceipt,
} from "./mutationReceiptPolicy";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

const actor = "actor-a";
const owner = "owner-a";

const resource: RelationshipResourceReference = {
  module: "goals",
  resourceType: "goal",
  resourceId: "goal-a",
  ownerUserId: owner,
};

const request = {
  mutationId: "mutation-a",
  grantId: "grant-a",
  expectedGrantRevision: 1,
  resource,
  operation: "progress.record",
  payload: {
    amount: 10,
  },
};

const access = {
  grantId: request.grantId,
  connectionId: "connection-a",
  grantRevision: 1,
  resource,

  permissions: {
    canView: true,
    canCollaborate: true,
    canManageSharing: false,
    capabilities: ["progress.add"],
  },
};

const summary = {
  reference: resource,
  title: "Learn geography",
  description: null,
  categoryId: null,
  categoryLabel: null,
  archived: false,
  updatedAt: null,
};

const change = {
  actionLabel: "Added progress",
  resourceTitle: "Learn geography",
  changedFields: ["progress"],
};

const transaction = {};

const dependencies = {
  resources: {
    readOwnedSummary: mocks.readSummary,
  },

  operations: {
    resolveOperation: mocks.resolveOperation,
  },
} as unknown as CollaborativeMutationDependencies;

beforeEach(() => {
  vi.resetAllMocks();

  mocks.runTransaction.mockImplementation(
    async (callback) => callback(transaction),
  );

  mocks.resolveAccount.mockResolvedValue({
    userId: actor,
    emailVerified: true,
    disabled: false,
  });

  mocks.readReceipt.mockResolvedValue(null);

  mocks.authorize.mockResolvedValue(access);

  mocks.readSummary.mockResolvedValue(summary);

  mocks.resolveOperation.mockReturnValue({
    definition: {
      module: "goals",
      resourceType: "goal",
      operation: "progress.record",
      requiredCapability: "progress.add",
    },
  });

  mocks.prepare.mockResolvedValue({
    outcome: {
      changed: true,
      change,
    },

    apply: mocks.apply,
  });
});

describe("collaborative mutation execution", () => {
  it("authorizes the server-defined capability", async () => {
    await executeCollaborativeMutation(
      actor,
      request,
      dependencies,
    );

    expect(mocks.authorize)
      .toHaveBeenCalledWith(
        transaction,
        actor,
        {
          grantId: request.grantId,
          expectedResource: resource,
          requiredCapability: "progress.add",
        },
        dependencies.resources,
      );
  });

  it("preserves actor and owner attribution", async () => {
    await executeCollaborativeMutation(
      actor,
      request,
      dependencies,
    );

    expect(mocks.prepare)
      .toHaveBeenCalledWith(
        transaction,

        expect.objectContaining({
          actorUserId: actor,
          ownerUserId: owner,
          resource,
          capability: "progress.add",
        }),

        request.payload,
        dependencies.operations,
      );
  });

  it("persists the modification, notification and receipt", async () => {
    const result =
      await executeCollaborativeMutation(
        actor,
        request,
        dependencies,
      );

    expect(result.changed).toBe(true);
    expect(result.notificationId).not.toBeNull();

    expect(mocks.apply)
      .toHaveBeenCalledWith(transaction);

    expect(mocks.persistActivity)
      .toHaveBeenCalledWith(
        transaction,
        expect.objectContaining({
          actorUserId: actor,
          ownerUserId: owner,
          resource,
          notificationId: result.notificationId,
        }),
      );

    expect(mocks.persistNotification)
      .toHaveBeenCalledWith(
        transaction,
        expect.objectContaining({
          id: result.notificationId,
          recipientUserId: owner,
          actorUserId: actor,
          mandatory: true,
        }),
      );

    expect(mocks.persistReceipt)
      .toHaveBeenCalledWith(
        transaction,
        expect.objectContaining({
          result,
          actorUserId: actor,
          ownerUserId: owner,
        }),
      );
  });

  it("completes preparation before applying writes", async () => {
    await executeCollaborativeMutation(
      actor,
      request,
      dependencies,
    );

    const preparationOrder =
      mocks.prepare.mock.invocationCallOrder[0];

    const applyOrder =
      mocks.apply.mock.invocationCallOrder[0];

    const notificationOrder =
      mocks.persistNotification.mock.invocationCallOrder[0];

    const receiptOrder =
      mocks.persistReceipt.mock.invocationCallOrder[0];

    expect(preparationOrder).toBeLessThan(applyOrder);
    const activityOrder =
      mocks.persistActivity.mock.invocationCallOrder[0];

    expect(applyOrder).toBeLessThan(activityOrder);
    expect(activityOrder).toBeLessThan(notificationOrder);
    expect(notificationOrder).toBeLessThan(receiptOrder);
  });

  it("records unchanged outcomes without writes to the resource", async () => {
    mocks.prepare.mockResolvedValue({
      outcome: {
        changed: false,
        change: null,
      },

      apply: mocks.apply,
    });

    const result =
      await executeCollaborativeMutation(
        actor,
        request,
        dependencies,
      );

    expect(result.changed).toBe(false);
    expect(result.notificationId).toBeNull();

    expect(mocks.apply).not.toHaveBeenCalled();
    expect(mocks.persistActivity).not.toHaveBeenCalled();
    expect(mocks.persistNotification).not.toHaveBeenCalled();

    expect(mocks.persistReceipt)
      .toHaveBeenCalledTimes(1);
  });

  it("rejects stale grant revisions", async () => {
    mocks.authorize.mockResolvedValue({
      ...access,
      grantRevision: 2,
    });

    await expect(
      executeCollaborativeMutation(
        actor,
        request,
        dependencies,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(mocks.apply).not.toHaveBeenCalled();
    expect(mocks.persistReceipt).not.toHaveBeenCalled();
  });

  it("rejects missing resources", async () => {
    mocks.readSummary.mockResolvedValue(null);

    await expect(
      executeCollaborativeMutation(
        actor,
        request,
        dependencies,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect(mocks.prepare).not.toHaveBeenCalled();
  });

  it("rejects archived resources", async () => {
    mocks.readSummary.mockResolvedValue({
      ...summary,
      archived: true,
    });

    await expect(
      executeCollaborativeMutation(
        actor,
        request,
        dependencies,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect(mocks.prepare).not.toHaveBeenCalled();
  });

  it("rejects unauthorized operations before preparation", async () => {
    mocks.authorize.mockRejectedValue(
      new RelationshipDomainError(
        "PERMISSION_DENIED",
      ),
    );

    await expect(
      executeCollaborativeMutation(
        actor,
        request,
        dependencies,
      ),
    ).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
    });

    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(mocks.apply).not.toHaveBeenCalled();
    expect(mocks.persistActivity).not.toHaveBeenCalled();
    expect(mocks.persistNotification).not.toHaveBeenCalled();
    expect(mocks.persistReceipt).not.toHaveBeenCalled();
  });

  it("rejects unavailable actor accounts", async () => {
    mocks.resolveAccount.mockRejectedValue(
      new RelationshipDomainError(
        "ACCOUNT_UNAVAILABLE",
      ),
    );

    await expect(
      executeCollaborativeMutation(
        actor,
        request,
        dependencies,
      ),
    ).rejects.toMatchObject({
      code: "ACCOUNT_UNAVAILABLE",
    });

    expect(mocks.runTransaction).not.toHaveBeenCalled();
  });

  it("propagates preparation failures without applying writes", async () => {
    mocks.prepare.mockRejectedValue(
      new RelationshipDomainError(
        "VALIDATION_FAILED",
      ),
    );

    await expect(
      executeCollaborativeMutation(
        actor,
        request,
        dependencies,
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(mocks.apply).not.toHaveBeenCalled();
    expect(mocks.persistActivity).not.toHaveBeenCalled();
    expect(mocks.persistNotification).not.toHaveBeenCalled();
    expect(mocks.persistReceipt).not.toHaveBeenCalled();
  });

  it("propagates notification persistence failures", async () => {
    mocks.persistNotification.mockImplementation(
      () => {
        throw new Error(
          "Notification persistence failed",
        );
      },
    );

    await expect(
      executeCollaborativeMutation(
        actor,
        request,
        dependencies,
      ),
    ).rejects.toThrow(
      "Notification persistence failed",
    );

    expect(mocks.persistReceipt).not.toHaveBeenCalled();
  });
});

describe("collaborative mutation executor replay", () => {
  function createReceipt() {
    const context: CollaborativeMutationContext = {
      mutationId: request.mutationId,
      actorUserId: actor,
      ownerUserId: owner,
      connectionId: access.connectionId,
      grantId: request.grantId,
      grantRevision: 1,
      resource,
      operation: request.operation,
      capability: "progress.add",
      occurredAt: "2026-12-28T10:00:00.000Z",
    };

    return buildCollaborativeMutationReceipt(
      context,

      createCollaborativeRequestFingerprint(
        request,
      ),

      {
        mutationId: context.mutationId,
        resource,
        operation: context.operation,
        changed: true,
        completedAt: context.occurredAt,

        notificationId:
          createCollaborativeNotificationId(
            owner,
            actor,
            context.mutationId,
          ),
      },
    );
  }

  it("returns the original result without repeating writes", async () => {
    const receipt = createReceipt();

    mocks.readReceipt.mockResolvedValue(
      receipt,
    );

    const result =
      await executeCollaborativeMutation(
        actor,
        request,
        dependencies,
      );

    expect(result).toEqual(receipt.result);

    expect(mocks.authorize).not.toHaveBeenCalled();
    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(mocks.apply).not.toHaveBeenCalled();
    expect(mocks.persistActivity).not.toHaveBeenCalled();
    expect(mocks.persistNotification).not.toHaveBeenCalled();
    expect(mocks.persistReceipt).not.toHaveBeenCalled();
  });

  it("rejects conflicting reuse of mutation identifiers", async () => {
    mocks.readReceipt.mockResolvedValue(
      createReceipt(),
    );

    await expect(
      executeCollaborativeMutation(
        actor,
        {
          ...request,
          payload: {
            amount: 100,
          },
        },
        dependencies,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect(mocks.apply).not.toHaveBeenCalled();
    expect(mocks.persistActivity).not.toHaveBeenCalled();
    expect(mocks.persistNotification).not.toHaveBeenCalled();
  });
});

describe("collaborative historical attribution failures", () => {
  it("aborts execution when activity persistence fails", async () => {
    mocks.persistActivity.mockImplementation(
      () => {
        throw new Error(
          "Activity persistence failed",
        );
      },
    );

    await expect(
      executeCollaborativeMutation(
        actor,
        request,
        dependencies,
      ),
    ).rejects.toThrow(
      "Activity persistence failed",
    );

    expect(mocks.persistNotification)
      .not.toHaveBeenCalled();

    expect(mocks.persistReceipt)
      .not.toHaveBeenCalled();
  });
});

/* =========================================================
   Module-specific receipt persistence
========================================================= */

describe("collaborative module-specific receipt persistence", () => {
  const growthResource: RelationshipResourceReference = {
    module: "growth",
    resourceType: "skill",
    resourceId: "skill-a",
    ownerUserId: owner,
  };

  const growthRequest = {
    ...request,
    resource: growthResource,
    operation: "configuration.edit",
    payload: {
      expectedVersion: 1,
      updates: {
        title: "Updated skill",
      },
    },
  };

  const growthChange = {
    actionLabel: "Updated presentation",
    resourceTitle: "Updated skill",
    changedFields: ["title"],
  };

  function configureGrowth(changed = true) {
    const persistGrowthReceipt = vi.fn();

    mocks.resolveOperation.mockReturnValue({
      definition: {
        module: "growth",
        resourceType: "skill",
        operation: "configuration.edit",
        requiredCapability: "configuration.edit",
      },
    });

    mocks.authorize.mockResolvedValue({
      ...access,
      resource: growthResource,
      permissions: {
        ...access.permissions,
        capabilities: ["configuration.edit"],
      },
    });

    mocks.readSummary.mockResolvedValue({
      ...summary,
      reference: growthResource,
      title: "Original skill",
    });

    mocks.prepare.mockResolvedValue({
      outcome: {
        changed,
        change: changed ? growthChange : null,
      },
      apply: mocks.apply,
      persistReceipt: persistGrowthReceipt,
    });

    return persistGrowthReceipt;
  }

  it("persists both receipts for changed Growth operations", async () => {
    const persistGrowthReceipt =
      configureGrowth();

    const result =
      await executeCollaborativeMutation(
        actor,
        growthRequest,
        dependencies,
      );

    expect(result.changed).toBe(true);
    expect(result.resource).toEqual(growthResource);

    expect(mocks.apply)
      .toHaveBeenCalledTimes(1);

    expect(mocks.persistActivity)
      .toHaveBeenCalledTimes(1);

    expect(mocks.persistNotification)
      .toHaveBeenCalledTimes(1);

    expect(persistGrowthReceipt)
      .toHaveBeenCalledWith(transaction);

    expect(persistGrowthReceipt)
      .toHaveBeenCalledTimes(1);

    expect(mocks.persistReceipt)
      .toHaveBeenCalledTimes(1);
  });

  it("persists both receipts for successful no-op operations", async () => {
    const persistGrowthReceipt =
      configureGrowth(false);

    const result =
      await executeCollaborativeMutation(
        actor,
        growthRequest,
        dependencies,
      );

    expect(result.changed).toBe(false);
    expect(result.notificationId).toBeNull();

    expect(mocks.apply)
      .not.toHaveBeenCalled();

    expect(mocks.persistActivity)
      .not.toHaveBeenCalled();

    expect(mocks.persistNotification)
      .not.toHaveBeenCalled();

    expect(persistGrowthReceipt)
      .toHaveBeenCalledWith(transaction);

    expect(persistGrowthReceipt)
      .toHaveBeenCalledTimes(1);

    expect(mocks.persistReceipt)
      .toHaveBeenCalledTimes(1);
  });

  it("persists the Growth receipt after resource changes and before the Relationship receipt", async () => {
    const persistGrowthReceipt =
      configureGrowth();

    await executeCollaborativeMutation(
      actor,
      growthRequest,
      dependencies,
    );

    const preparationOrder =
      mocks.prepare.mock.invocationCallOrder[0];

    const applyOrder =
      mocks.apply.mock.invocationCallOrder[0];

    const activityOrder =
      mocks.persistActivity.mock.invocationCallOrder[0];

    const notificationOrder =
      mocks.persistNotification.mock.invocationCallOrder[0];

    const growthReceiptOrder =
      persistGrowthReceipt.mock.invocationCallOrder[0];

    const relationshipReceiptOrder =
      mocks.persistReceipt.mock.invocationCallOrder[0];

    expect(preparationOrder)
      .toBeLessThan(applyOrder);

    expect(applyOrder)
      .toBeLessThan(activityOrder);

    expect(activityOrder)
      .toBeLessThan(notificationOrder);

    expect(notificationOrder)
      .toBeLessThan(growthReceiptOrder);

    expect(growthReceiptOrder)
      .toBeLessThan(relationshipReceiptOrder);
  });

  it.each([true, false])(
    "propagates receipt persistence failure for changed=%s",
    async (changed) => {
      const persistGrowthReceipt =
        configureGrowth(changed);

      persistGrowthReceipt.mockImplementation(
        () => {
          throw new Error(
            "Growth receipt persistence failed.",
          );
        },
      );

      await expect(
        executeCollaborativeMutation(
          actor,
          growthRequest,
          dependencies,
        ),
      ).rejects.toThrow(
        "Growth receipt persistence failed.",
      );

      expect(mocks.persistReceipt)
        .not.toHaveBeenCalled();
    },
  );

  it("does not persist receipts when authorization fails", async () => {
    const persistGrowthReceipt =
      configureGrowth();

    mocks.authorize.mockRejectedValue(
      new RelationshipDomainError(
        "PERMISSION_DENIED",
      ),
    );

    await expect(
      executeCollaborativeMutation(
        actor,
        growthRequest,
        dependencies,
      ),
    ).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
    });

    expect(persistGrowthReceipt)
      .not.toHaveBeenCalled();

    expect(mocks.persistReceipt)
      .not.toHaveBeenCalled();
  });

  it("does not persist receipts when preparation fails", async () => {
    const persistGrowthReceipt =
      configureGrowth();

    mocks.prepare.mockRejectedValue(
      new RelationshipDomainError(
        "INTEGRITY_ERROR",
      ),
    );

    await expect(
      executeCollaborativeMutation(
        actor,
        growthRequest,
        dependencies,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(persistGrowthReceipt)
      .not.toHaveBeenCalled();

    expect(mocks.persistReceipt)
      .not.toHaveBeenCalled();
  });

  it("does not persist receipts when resource application fails", async () => {
    const persistGrowthReceipt =
      configureGrowth();

    mocks.apply.mockImplementation(() => {
      throw new Error("Resource write failed.");
    });

    await expect(
      executeCollaborativeMutation(
        actor,
        growthRequest,
        dependencies,
      ),
    ).rejects.toThrow(
      "Resource write failed.",
    );

    expect(persistGrowthReceipt)
      .not.toHaveBeenCalled();

    expect(mocks.persistReceipt)
      .not.toHaveBeenCalled();
  });

  it("does not persist receipts when activity persistence fails", async () => {
    const persistGrowthReceipt =
      configureGrowth();

    mocks.persistActivity.mockImplementation(
      () => {
        throw new Error("Activity write failed.");
      },
    );

    await expect(
      executeCollaborativeMutation(
        actor,
        growthRequest,
        dependencies,
      ),
    ).rejects.toThrow(
      "Activity write failed.",
    );

    expect(persistGrowthReceipt)
      .not.toHaveBeenCalled();

    expect(mocks.persistReceipt)
      .not.toHaveBeenCalled();
  });

  it("does not persist receipts when notification persistence fails", async () => {
    const persistGrowthReceipt =
      configureGrowth();

    mocks.persistNotification.mockImplementation(
      () => {
        throw new Error(
          "Notification write failed.",
        );
      },
    );

    await expect(
      executeCollaborativeMutation(
        actor,
        growthRequest,
        dependencies,
      ),
    ).rejects.toThrow(
      "Notification write failed.",
    );

    expect(persistGrowthReceipt)
      .not.toHaveBeenCalled();

    expect(mocks.persistReceipt)
      .not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "does not repeat Growth receipt persistence on replay, changed=%s",
    async (changed) => {
      const persistGrowthReceipt =
        configureGrowth(changed);

      const original =
        await executeCollaborativeMutation(
          actor,
          growthRequest,
          dependencies,
        );

      const storedReceipt =
        mocks.persistReceipt.mock.calls[0][1];

      mocks.readReceipt.mockResolvedValue(
        storedReceipt,
      );

      const replay =
        await executeCollaborativeMutation(
          actor,
          growthRequest,
          dependencies,
        );

      expect(replay).toEqual(original);

      expect(mocks.prepare)
        .toHaveBeenCalledTimes(1);

      expect(persistGrowthReceipt)
        .toHaveBeenCalledTimes(1);

      expect(mocks.persistReceipt)
        .toHaveBeenCalledTimes(1);

      expect(mocks.apply)
        .toHaveBeenCalledTimes(changed ? 1 : 0);

      expect(mocks.persistNotification)
        .toHaveBeenCalledTimes(changed ? 1 : 0);
    },
  );

  it("rejects conflicting Growth replay without repeating persistence", async () => {
    const persistGrowthReceipt =
      configureGrowth();

    await executeCollaborativeMutation(
      actor,
      growthRequest,
      dependencies,
    );

    mocks.readReceipt.mockResolvedValue(
      mocks.persistReceipt.mock.calls[0][1],
    );

    await expect(
      executeCollaborativeMutation(
        actor,
        {
          ...growthRequest,
          payload: {
            ...growthRequest.payload,
            updates: {
              title: "Different title",
            },
          },
        },
        dependencies,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect(mocks.prepare)
      .toHaveBeenCalledTimes(1);

    expect(persistGrowthReceipt)
      .toHaveBeenCalledTimes(1);

    expect(mocks.persistReceipt)
      .toHaveBeenCalledTimes(1);
  });
});
