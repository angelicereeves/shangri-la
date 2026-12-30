import {
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import { randomUUID } from "node:crypto";

import { COLLECTIONS } from "@/config/database";
import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";
import { growthAdminDocument } from "@/lib/firebase/growthAdminReferences";

import {
  executeGrowthPersonalMutation,
} from "@/features/growth/server/personal/executeMutation";

import {
  executeGrowthCareerMutation,
} from "@/features/growth/server/career/executeMutation";

import {
  growthInterestSchema,
  growthDevelopmentAreaSchema,
} from "@/lib/validation/growth/personal";

import {
  growthCareerDirectionSchema,
  growthCareerRoleSchema,
} from "@/lib/validation/growth/career";

import {
  assertRelationshipIntegrationEnvironment,
  createAccount,
  createConnectedAccounts,
} from "./support/integrationAccounts";

import {
  growthInterestAdapter,
  growthDevelopmentAreaAdapter,
  growthCareerDirectionAdapter,
  growthCareerRoleAdapter,
} from "../resources/adapters/growthAdapters";

import {
  growthSimpleConfigurationAdapters,
} from "../collaboration/growth/growthSimpleConfigurationAdapters";

import {
  createResourceAdapterRegistry,
} from "../resources/adapterRegistry";

import {
  createCollaborativeOperationRegistry,
} from "../collaboration/collaborativeOperationRegistry";

import {
  createOwnedSharingGrant,
} from "../sharing/sharingGrantMutations";

import {
  getSharedResource,
} from "../access/sharedResourceQueries";

import {
  executeCollaborativeMutation,
} from "../collaboration/executeCollaborativeMutation";

import {
  createGrowthCollaborativeMutationIdentity,
} from "../collaboration/growth/growthMutationIdentity";

import {
  growthAdminOperationReceiptDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  readCollaborativeMutationReceipt,
} from "../collaboration/mutationReceiptPersistence";

beforeAll(() => {
  assertRelationshipIntegrationEnvironment();
});

/* =========================================================
   Resource-specific canonical fixture definitions
========================================================= */

const resourceDefinitions = {
  interest: {
    collection: COLLECTIONS.GROWTH_INTERESTS,
    schema: growthInterestSchema,
    adapter: growthInterestAdapter,
    createOperation: "personal.createInterest",
    updateOperation: "personal.updateInterest",
  },

  "development-area": {
    collection: COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    schema: growthDevelopmentAreaSchema,
    adapter: growthDevelopmentAreaAdapter,
    createOperation: "personal.createDevelopmentArea",
    updateOperation: "personal.updateDevelopmentArea",
  },

  "career-direction": {
    collection: COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
    schema: growthCareerDirectionSchema,
    adapter: growthCareerDirectionAdapter,
    createOperation: "career.createDirection",
    updateOperation: "career.updateDirection",
  },

  "career-role": {
    collection: COLLECTIONS.GROWTH_CAREER_ROLES,
    schema: growthCareerRoleSchema,
    adapter: growthCareerRoleAdapter,
    createOperation: "career.createRole",
    updateOperation: "career.updateRole",
  },
} as const;

type ResourceType = keyof typeof resourceDefinitions;

const resourceTypes = [
  "interest",
  "development-area",
  "career-direction",
  "career-role",
] as const satisfies readonly ResourceType[];

/* =========================================================
   Canonical owner resource fixture
========================================================= */

async function createCanonicalResource(
  ownerUserId: string,
  resourceType: ResourceType,
) {
  assertRelationshipIntegrationEnvironment();

  const database = getFirebaseAdminFirestore();
  const definition = resourceDefinitions[resourceType];

  const title = `Integration ${resourceType}`;
  const description = "Original public description";

  const commonPayload = {
    title,
    description,
    favorite: true,
  };

  const payload = (() => {
    switch (resourceType) {
      case "interest":
        return {
          ...commonPayload,
          motivation: "Private interest motivation",
          notes: "Private interest notes",
        };

      case "development-area":
        return {
          ...commonPayload,
          motivation: "Private development motivation",
          notes: "Private development notes",
          desiredOutcome: "Protected development outcome",
        };

      case "career-direction":
        return {
          ...commonPayload,
          motivation: "Private career motivation",
          desiredOutcome: "Protected career outcome",
        };

      case "career-role":
        return {
          ...commonPayload,
        };
    }
  })();

  const input = {
    userId: ownerUserId,
    request: {
      operationId: randomUUID(),
      operationType: definition.createOperation,
      payload,
    },
  };

  const dependencies = {
    database,
    createTimestamp: () => new Date().toISOString(),
  };

  const result =
    resourceType === "interest" ||
    resourceType === "development-area"
      ? await executeGrowthPersonalMutation(
          input,
          dependencies,
        )
      : await executeGrowthCareerMutation(
          input,
          dependencies,
        );

  expect(result).toMatchObject({
    entityId: expect.any(String),
    version: 1,
    changed: true,
  });

  const entityId = result.entityId;

  const reference = growthAdminDocument(
    database,
    ownerUserId,
    definition.collection,
    entityId,
  );

  async function readCanonical() {
    const snapshot = await reference.get();

    expect(snapshot.exists).toBe(true);

    return definition.schema.parse(snapshot.data());
  }

  const canonical = await readCanonical();

  return {
    database,
    definition,
    entityId,
    reference,
    canonical,
    readCanonical,
  };
}

/* =========================================================
   Connected collaborative resource fixture
========================================================= */

async function createSimpleConfigurationFixture(
  resourceType: ResourceType,
) {
  const owner = await createAccount();
  const collaborator = await createAccount();

  const connection = await createConnectedAccounts(
    owner,
    collaborator,
  );

  const entity = await createCanonicalResource(
    owner.uid,
    resourceType,
  );

  const resource = {
    module: "growth" as const,
    resourceType,
    resourceId: entity.entityId,
    ownerUserId: owner.uid,
  };

  const resources = createResourceAdapterRegistry([
    entity.definition.adapter,
  ]);

  const operations = createCollaborativeOperationRegistry(
    resources.registry,
    growthSimpleConfigurationAdapters.filter(
      (adapter) => adapter.definition.resourceType === resourceType,
    ),
  );

  const selection = {
    relationshipId: connection.relationshipId,
    resource,
    mode: "collaborative" as const,
    capabilities: ["configuration.edit"],
  };

  const grant = await createOwnedSharingGrant(
    owner.uid,
    selection,
    resources,
  );

  function createRequest(
    updates: {
      title?: string;
      description?: string | null;
    },
    expectedVersion = entity.canonical.version,
    mutationId = randomUUID(),
  ) {
    return {
      mutationId,
      grantId: grant.id,
      expectedGrantRevision: grant.revision,
      resource,
      operation: "configuration.update",
      payload: {
        expectedVersion,
        updates,
      },
    };
  }

  function execute(
    request: ReturnType<typeof createRequest>,
    actorUserId = collaborator.uid,
  ) {
    return executeCollaborativeMutation(
      actorUserId,
      request,
      { resources, operations },
    );
  }

  function growthReceiptReference(mutationId: string) {
    const identity =
      createGrowthCollaborativeMutationIdentity({
        actorUserId: collaborator.uid,
        ownerUserId: owner.uid,
        mutationId,
      });

    return growthAdminOperationReceiptDocument(
      entity.database,
      owner.uid,
      identity.operationId,
    );
  }

  function readRelationshipReceipt(mutationId: string) {
    return entity.database.runTransaction(
      (transaction) =>
        readCollaborativeMutationReceipt(
          transaction,
          collaborator.uid,
          mutationId,
        ),
    );
  }

  return {
    ...entity,
    owner,
    collaborator,
    connection,
    resource,
    resources,
    operations,
    selection,
    grant,
    createRequest,
    execute,
    growthReceiptReference,
    readRelationshipReceipt,
  };
}

/* =========================================================
   Fixture integrity verification
========================================================= */

describe.each(resourceTypes)(
  "Growth simple configuration fixture: %s",
  (resourceType) => {
    it("creates a canonical owner resource", async () => {
      const owner = await createAccount();

      const fixture = await createCanonicalResource(
        owner.uid,
        resourceType,
      );

      expect(fixture.canonical).toMatchObject({
        id: fixture.entityId,
        userId: owner.uid,
        title: `Integration ${resourceType}`,
        description: "Original public description",
        version: 1,
      });

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);
    });

    it("establishes an authorized collaborative grant", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      expect(fixture.owner.uid)
        .not.toBe(fixture.collaborator.uid);

      expect(fixture.grant).toMatchObject({
        mode: "collaborative",
        capabilities: ["configuration.edit"],
        resource: fixture.resource,
      });

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);
    });

    it("retrieves authorized collaborative content", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const result = await getSharedResource(
        fixture.collaborator.uid,
        { grantId: fixture.grant.id },
        fixture.resources,
      );

      expect(result).toMatchObject({
        resource: fixture.resource,
        summary: {
          title: fixture.canonical.title,
        },
        permissions: {
          canView: true,
          canCollaborate: true,
          capabilities: ["configuration.edit"],
        },
      });

      expect(result.content).toBeDefined();

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);
    });

    it("conceals the resource from unrelated accounts", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const outsider = await createAccount();

      await expect(
        getSharedResource(
          outsider.uid,
          { grantId: fixture.grant.id },
          fixture.resources,
        ),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);
    });

    it("does not duplicate the canonical resource under the collaborator", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const reference = growthAdminDocument(
        fixture.database,
        fixture.collaborator.uid,
        fixture.definition.collection,
        fixture.entityId,
      );

      expect((await reference.get()).exists)
        .toBe(false);

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);
    });
  },
);

/* =========================================================
   Successful collaborative configuration mutations
========================================================= */

describe.each(resourceTypes)(
  "Growth simple configuration mutations: %s",
  (resourceType) => {
    it("updates the canonical title and preserves all other fields", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const title = "Updated collaborative title";

      const request = fixture.createRequest({
        title,
      });

      const result = await fixture.execute(request);

      expect(result).toMatchObject({
        mutationId: request.mutationId,
        resource: fixture.resource,
        operation: "configuration.update",
        changed: true,
        notificationId: expect.any(String),
      });

      expect(await fixture.readCanonical()).toEqual({
        ...fixture.canonical,
        title,
        normalizedTitle: "updated collaborative title",
        version: fixture.canonical.version + 1,
        updatedAt: result.completedAt,
      });
    });

    it("updates the description without modifying the title", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const description =
        "Updated collaborative description";

      const result = await fixture.execute(
        fixture.createRequest({
          description,
        }),
      );

      expect(result.changed).toBe(true);

      expect(await fixture.readCanonical()).toEqual({
        ...fixture.canonical,
        description,
        version: fixture.canonical.version + 1,
        updatedAt: result.completedAt,
      });
    });

    it("updates the title and description in one canonical version", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const title = "Combined configuration update";
      const description = "Combined description update";

      const result = await fixture.execute(
        fixture.createRequest({
          title,
          description,
        }),
      );

      expect(result.changed).toBe(true);

      expect(await fixture.readCanonical()).toEqual({
        ...fixture.canonical,
        title,
        normalizedTitle: "combined configuration update",
        description,
        version: fixture.canonical.version + 1,
        updatedAt: result.completedAt,
      });
    });

    it("normalizes surrounding whitespace before canonical persistence", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const result = await fixture.execute(
        fixture.createRequest({
          title: "  Normalized collaborative title  ",
          description: "  Normalized description  ",
        }),
      );

      expect(result.changed).toBe(true);

      expect(await fixture.readCanonical()).toEqual({
        ...fixture.canonical,
        title: "Normalized collaborative title",
        normalizedTitle: "normalized collaborative title",
        description: "Normalized description",
        version: fixture.canonical.version + 1,
        updatedAt: result.completedAt,
      });
    });

    it("removes the optional description when explicitly cleared", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const result = await fixture.execute(
        fixture.createRequest({
          description: null,
        }),
      );

      expect(result.changed).toBe(true);

      const expected = {
        ...fixture.canonical,
        version: fixture.canonical.version + 1,
        updatedAt: result.completedAt,
      };

      delete expected.description;

      const canonical = await fixture.readCanonical();

      expect(canonical).toEqual(expected);

      expect(
        Object.hasOwn(canonical, "description"),
      ).toBe(false);

      const snapshot = await fixture.reference.get();

      expect(
        Object.hasOwn(snapshot.data() ?? {}, "description"),
      ).toBe(false);
    });

    it("preserves an explicitly empty description", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const result = await fixture.execute(
        fixture.createRequest({
          description: "",
        }),
      );

      expect(result.changed).toBe(true);

      expect(await fixture.readCanonical()).toEqual({
        ...fixture.canonical,
        description: "",
        version: fixture.canonical.version + 1,
        updatedAt: result.completedAt,
      });

      const snapshot = await fixture.reference.get();

      expect(snapshot.data()?.description).toBe("");
    });

    it("supports sequential updates using the current canonical version", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const first = await fixture.execute(
        fixture.createRequest({
          title: "First collaborative update",
        }),
      );

      expect(first.changed).toBe(true);

      const intermediate =
        await fixture.readCanonical();

      expect(intermediate.version)
        .toBe(fixture.canonical.version + 1);

      const second = await fixture.execute(
        fixture.createRequest(
          {
            description: "Second collaborative update",
          },
          intermediate.version,
        ),
      );

      expect(second.changed).toBe(true);

      expect(await fixture.readCanonical()).toEqual({
        ...fixture.canonical,
        title: "First collaborative update",
        normalizedTitle: "first collaborative update",
        description: "Second collaborative update",
        version: fixture.canonical.version + 2,
        updatedAt: second.completedAt,
      });
    });

    it("returns updated canonical content through authorized retrieval", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const title = "Updated shared resource";
      const description = "Updated shared description";

      const result = await fixture.execute(
        fixture.createRequest({
          title,
          description,
        }),
      );

      expect(result.changed).toBe(true);

      const shared = await getSharedResource(
        fixture.collaborator.uid,
        { grantId: fixture.grant.id },
        fixture.resources,
      );

      expect(shared).toMatchObject({
        resource: fixture.resource,
        summary: {
          title,
        },
        content: {
          title,
          description,
          version: fixture.canonical.version + 1,
        },
        permissions: {
          canView: true,
          canCollaborate: true,
          capabilities: ["configuration.edit"],
        },
      });
    });

    it("preserves exclusive canonical ownership after collaboration", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const result = await fixture.execute(
        fixture.createRequest({
          title: "Collaborative ownership verification",
        }),
      );

      expect(result.changed).toBe(true);

      const canonical = await fixture.readCanonical();

      expect(canonical.userId).toBe(fixture.owner.uid);
      expect(canonical.id).toBe(fixture.entityId);

      const collaboratorReference = growthAdminDocument(
        fixture.database,
        fixture.collaborator.uid,
        fixture.definition.collection,
        fixture.entityId,
      );

      expect(
        (await collaboratorReference.get()).exists,
      ).toBe(false);

      expect(await fixture.readCanonical()).toEqual({
        ...fixture.canonical,
        title: "Collaborative ownership verification",
        normalizedTitle: "collaborative ownership verification",
        version: fixture.canonical.version + 1,
        updatedAt: result.completedAt,
      });
    });
  },
);

/* =========================================================
   No-op, idempotency and receipt integrity
========================================================= */

describe.each(resourceTypes)(
  "Growth simple configuration idempotency: %s",
  (resourceType) => {
    it("preserves canonical state for an identical title", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const request = fixture.createRequest({
        title: fixture.canonical.title,
      });

      const result = await fixture.execute(request);

      expect(result.changed).toBe(false);
      expect(result.notificationId).toBeNull();

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);
    });

    it("preserves canonical state for an identical description", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const result = await fixture.execute(
        fixture.createRequest({
          description: fixture.canonical.description!,
        }),
      );

      expect(result.changed).toBe(false);
      expect(result.notificationId).toBeNull();

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);
    });

    it("treats normalization-only changes as a no-op", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const result = await fixture.execute(
        fixture.createRequest({
          title: `  ${fixture.canonical.title}  `,
          description: `  ${fixture.canonical.description}  `,
        }),
      );

      expect(result.changed).toBe(false);
      expect(result.notificationId).toBeNull();

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);
    });

    it("treats repeated description removal as a no-op", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const first = await fixture.execute(
        fixture.createRequest({
          description: null,
        }),
      );

      expect(first.changed).toBe(true);

      const intermediate =
        await fixture.readCanonical();

      const second = await fixture.execute(
        fixture.createRequest(
          { description: null },
          intermediate.version,
        ),
      );

      expect(second.changed).toBe(false);
      expect(second.notificationId).toBeNull();

      expect(await fixture.readCanonical())
        .toEqual(intermediate);
    });

    it("treats repeated empty descriptions as a no-op", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const first = await fixture.execute(
        fixture.createRequest({
          description: "",
        }),
      );

      expect(first.changed).toBe(true);

      const intermediate =
        await fixture.readCanonical();

      const second = await fixture.execute(
        fixture.createRequest(
          { description: "" },
          intermediate.version,
        ),
      );

      expect(second.changed).toBe(false);
      expect(second.notificationId).toBeNull();

      expect(await fixture.readCanonical())
        .toEqual(intermediate);
    });

    it("replays a changed mutation without another canonical write", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const request = fixture.createRequest({
        title: "Idempotent configuration update",
      });

      const first = await fixture.execute(request);

      expect(first.changed).toBe(true);

      const canonical =
        await fixture.readCanonical();

      const second = await fixture.execute(request);

      expect(second).toEqual(first);

      expect(await fixture.readCanonical())
        .toEqual(canonical);

      expect(canonical.version)
        .toBe(fixture.canonical.version + 1);
    });

    it("replays a no-op mutation without changing canonical state", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const request = fixture.createRequest({
        title: fixture.canonical.title,
      });

      const first = await fixture.execute(request);
      const second = await fixture.execute(request);

      expect(first.changed).toBe(false);
      expect(first.notificationId).toBeNull();
      expect(second).toEqual(first);

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);
    });

    it("rejects mutation identifier reuse with different content", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const request = fixture.createRequest({
        title: "Original committed update",
      });

      const first = await fixture.execute(request);

      expect(first.changed).toBe(true);

      const canonical =
        await fixture.readCanonical();

      const growthReceiptBefore =
        await fixture.growthReceiptReference(
          request.mutationId,
        ).get();

      const relationshipReceiptBefore =
        await fixture.readRelationshipReceipt(
          request.mutationId,
        );

      expect(growthReceiptBefore.exists).toBe(true);
      expect(relationshipReceiptBefore).toBeTruthy();

      const conflictingRequest = {
        ...request,
        payload: {
          ...request.payload,
          updates: {
            title: "Conflicting mutation content",
          },
        },
      };

      await expect(
        fixture.execute(conflictingRequest),
      ).rejects.toThrow();

      expect(await fixture.readCanonical())
        .toEqual(canonical);

      expect(
        (
          await fixture.growthReceiptReference(
            request.mutationId,
          ).get()
        ).data(),
      ).toEqual(growthReceiptBefore.data());

      expect(
        await fixture.readRelationshipReceipt(
          request.mutationId,
        ),
      ).toEqual(relationshipReceiptBefore);

      expect(await fixture.execute(request))
        .toEqual(first);
    });

    it("persists matching Growth and Relationship receipts for changed mutations", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const title = "Receipt verification update";

      const request = fixture.createRequest({
        title,
      });

      const growthReference =
        fixture.growthReceiptReference(
          request.mutationId,
        );

      expect((await growthReference.get()).exists)
        .toBe(false);

      const result = await fixture.execute(request);

      expect(result.changed).toBe(true);

      const growthReceipt =
        await growthReference.get();

      const relationshipReceipt =
        await fixture.readRelationshipReceipt(
          request.mutationId,
        );

      expect(growthReceipt.exists).toBe(true);

      expect(growthReceipt.data()).toMatchObject({
        id: growthReference.id,
        userId: fixture.owner.uid,
        operationType: fixture.definition.updateOperation,
        completedAt: result.completedAt,
        result: {
          entityId: fixture.entityId,
          version: fixture.canonical.version + 1,
          changed: true,
        },
      });

      expect(relationshipReceipt).toMatchObject({
        result,
      });

      const originalReceipt = growthReceipt.data();

      expect(await fixture.execute(request))
        .toEqual(result);

      expect((await growthReference.get()).data())
        .toEqual(originalReceipt);

      expect(
        await fixture.readRelationshipReceipt(
          request.mutationId,
        ),
      ).toEqual(relationshipReceipt);
    });

    it("persists matching receipts for no-op mutations", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const request = fixture.createRequest({
        title: fixture.canonical.title,
      });

      const growthReference =
        fixture.growthReceiptReference(
          request.mutationId,
        );

      expect((await growthReference.get()).exists)
        .toBe(false);

      const result = await fixture.execute(request);

      expect(result.changed).toBe(false);
      expect(result.notificationId).toBeNull();

      const growthReceipt =
        await growthReference.get();

      expect(growthReceipt.exists).toBe(true);

      expect(growthReceipt.data()).toMatchObject({
        id: growthReference.id,
        userId: fixture.owner.uid,
        operationType: fixture.definition.updateOperation,
        completedAt: result.completedAt,
        result: {
          entityId: fixture.entityId,
          version: fixture.canonical.version,
          changed: false,
        },
      });

      const relationshipReceipt =
        await fixture.readRelationshipReceipt(
          request.mutationId,
        );

      expect(relationshipReceipt).toMatchObject({
        result,
      });

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);

      expect(await fixture.execute(request))
        .toEqual(result);

      expect((await growthReference.get()).data())
        .toEqual(growthReceipt.data());

      expect(
        await fixture.readRelationshipReceipt(
          request.mutationId,
        ),
      ).toEqual(relationshipReceipt);
    });

    it("replays an earlier mutation after a subsequent canonical update", async () => {
      const fixture =
        await createSimpleConfigurationFixture(resourceType);

      const firstRequest = fixture.createRequest({
        title: "Earlier committed title",
      });

      const first = await fixture.execute(firstRequest);

      expect(first.changed).toBe(true);

      const intermediate =
        await fixture.readCanonical();

      const second = await fixture.execute(
        fixture.createRequest(
          {
            title: "Latest committed title",
          },
          intermediate.version,
        ),
      );

      expect(second.changed).toBe(true);

      const latest = await fixture.readCanonical();

      expect(latest.title)
        .toBe("Latest committed title");

      expect(latest.version)
        .toBe(fixture.canonical.version + 2);

      expect(await fixture.execute(firstRequest))
        .toEqual(first);

      expect(await fixture.readCanonical())
        .toEqual(latest);
    });
  },
);

/* =========================================================
   Mutation security and side-effect integrity
========================================================= */

async function createSimpleConfigurationEffectsFixture(
  resourceType: ResourceType,
) {
  const fixture =
    await createSimpleConfigurationFixture(resourceType);

  const {
    userNotificationsAdminRef,
    collaborativeActivityCollectionAdminRef,
  } = await import(
    "@/lib/firebase/relationshipAdminReferences"
  );

  async function readEffects() {
    const [
      ownerNotifications,
      collaboratorNotifications,
      ownerActivity,
      collaboratorActivity,
    ] = await Promise.all([
      userNotificationsAdminRef(fixture.owner.uid).get(),
      userNotificationsAdminRef(fixture.collaborator.uid).get(),
      collaborativeActivityCollectionAdminRef(
        fixture.owner.uid,
      ).get(),
      collaborativeActivityCollectionAdminRef(
        fixture.collaborator.uid,
      ).get(),
    ]);

    function records(
      snapshot: typeof ownerNotifications,
    ) {
      return snapshot.docs
        .map((document) => ({
          id: document.id,
          data: document.data(),
        }))
        .sort((left, right) =>
          left.id.localeCompare(right.id),
        );
    }

    return {
      ownerNotifications: records(ownerNotifications),
      collaboratorNotifications: records(
        collaboratorNotifications,
      ),
      ownerActivity: records(ownerActivity),
      collaboratorActivity: records(collaboratorActivity),
    };
  }

  const baseline = await readEffects();

  return {
    ...fixture,
    readEffects,
    baseline,
  };
}

type SimpleEffectsFixture = Awaited<
  ReturnType<typeof createSimpleConfigurationEffectsFixture>
>;

async function expectRejectedSimpleMutation(
  fixture: SimpleEffectsFixture,
  request: ReturnType<SimpleEffectsFixture["createRequest"]>,
  actorUserId = fixture.collaborator.uid,
) {
  const canonicalBefore = await fixture.readCanonical();
  const effectsBefore = await fixture.readEffects();

  const growthReference =
    fixture.growthReceiptReference(request.mutationId);

  expect((await growthReference.get()).exists)
    .toBe(false);

  await expect(
    fixture.execute(request, actorUserId),
  ).rejects.toThrow();

  expect(await fixture.readCanonical())
    .toEqual(canonicalBefore);

  expect(await fixture.readEffects())
    .toEqual(effectsBefore);

  expect((await growthReference.get()).exists)
    .toBe(false);

  expect(
    await fixture.readRelationshipReceipt(
      request.mutationId,
    ),
  ).toBeNull();
}

const invalidConfigurationUpdates = [
  {
    name: "empty update",
    updates: {},
  },
  {
    name: "empty title",
    updates: { title: "" },
  },
  {
    name: "whitespace-only title",
    updates: { title: "   " },
  },
  {
    name: "oversized title",
    updates: { title: "x".repeat(201) },
  },
  {
    name: "oversized description",
    updates: { description: "x".repeat(5001) },
  },
  {
    name: "null title",
    updates: { title: null },
  },
  {
    name: "numeric title",
    updates: { title: 42 },
  },
  {
    name: "object description",
    updates: { description: { text: "Invalid" } },
  },
  {
    name: "ownership change",
    updates: {
      title: "Unauthorized change",
      userId: "different-owner",
    },
  },
  {
    name: "entity identifier change",
    updates: {
      title: "Unauthorized change",
      id: "different-entity",
    },
  },
  {
    name: "favorite change",
    updates: {
      title: "Unauthorized change",
      favorite: false,
    },
  },
  {
    name: "organization change",
    updates: {
      title: "Unauthorized change",
      organization: null,
    },
  },
  {
    name: "tag change",
    updates: {
      title: "Unauthorized change",
      tagIds: [],
    },
  },
  {
    name: "archive change",
    updates: {
      title: "Unauthorized change",
      archivedAt: null,
    },
  },
  {
    name: "version change",
    updates: {
      title: "Unauthorized change",
      version: 99,
    },
  },
  {
    name: "schema version change",
    updates: {
      title: "Unauthorized change",
      schemaVersion: 99,
    },
  },
  {
    name: "normalized title override",
    updates: {
      title: "Unauthorized change",
      normalizedTitle: "injected",
    },
  },
  {
    name: "creation timestamp change",
    updates: {
      title: "Unauthorized change",
      createdAt: "2020-01-01T00:00:00.000Z",
    },
  },
  {
    name: "update timestamp change",
    updates: {
      title: "Unauthorized change",
      updatedAt: "2020-01-01T00:00:00.000Z",
    },
  },
  {
    name: "private motivation change",
    updates: {
      title: "Unauthorized change",
      motivation: "Injected motivation",
    },
  },
  {
    name: "private notes change",
    updates: {
      title: "Unauthorized change",
      notes: "Injected notes",
    },
  },
  {
    name: "desired outcome change",
    updates: {
      title: "Unauthorized change",
      desiredOutcome: "Injected outcome",
    },
  },
  {
    name: "career status change",
    updates: {
      title: "Unauthorized change",
      status: "completed",
    },
  },
  {
    name: "target date change",
    updates: {
      title: "Unauthorized change",
      targetDate: "2027-01-01",
    },
  },
  {
    name: "skill association change",
    updates: {
      title: "Unauthorized change",
      skillIds: [],
    },
  },
  {
    name: "path association change",
    updates: {
      title: "Unauthorized change",
      pathIds: [],
    },
  },
  {
    name: "career direction association change",
    updates: {
      title: "Unauthorized change",
      directionIds: [],
    },
  },
  {
    name: "skill requirements change",
    updates: {
      title: "Unauthorized change",
      skillRequirements: [],
    },
  },
  {
    name: "responsibilities change",
    updates: {
      title: "Unauthorized change",
      responsibilities: [],
    },
  },
  {
    name: "qualifications change",
    updates: {
      title: "Unauthorized change",
      qualifications: [],
    },
  },
];

describe.each(resourceTypes)(
  "Growth simple configuration security: %s",
  (resourceType) => {
    it.each(invalidConfigurationUpdates)(
      "rejects $name without persistent side effects",
      async ({ updates }) => {
        const fixture =
          await createSimpleConfigurationEffectsFixture(
            resourceType,
          );

        const request = fixture.createRequest({
          title: "Valid placeholder",
        });

        const invalidRequest = {
          ...request,
          payload: {
            ...request.payload,
            updates,
          },
        } as unknown as typeof request;

        await expectRejectedSimpleMutation(
          fixture,
          invalidRequest,
        );
      },
    );

    it.each([
      0,
      -1,
      1.5,
      Number.MAX_SAFE_INTEGER + 1,
    ])(
      "rejects invalid expected version %s",
      async (expectedVersion) => {
        const fixture =
          await createSimpleConfigurationEffectsFixture(
            resourceType,
          );

        await expectRejectedSimpleMutation(
          fixture,
          fixture.createRequest(
            { title: "Invalid version update" },
            expectedVersion,
          ),
        );
      },
    );

    it("rejects a future canonical version", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      await expectRejectedSimpleMutation(
        fixture,
        fixture.createRequest(
          { title: "Future version update" },
          fixture.canonical.version + 1,
        ),
      );
    });

    it("rejects a stale canonical version after a successful update", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const first = await fixture.execute(
        fixture.createRequest({
          title: "Committed canonical update",
        }),
      );

      expect(first.changed).toBe(true);

      await expectRejectedSimpleMutation(
        fixture,
        fixture.createRequest({
          title: "Stale canonical update",
        }),
      );
    });

    it("rejects a stale grant revision", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const request = fixture.createRequest({
        title: "Invalid grant revision",
      });

      await expectRejectedSimpleMutation(
        fixture,
        {
          ...request,
          expectedGrantRevision:
            fixture.grant.revision + 1,
        },
      );
    });

    it("rejects unsupported collaborative operations", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const request = fixture.createRequest({
        title: "Unsupported operation",
      });

      await expectRejectedSimpleMutation(
        fixture,
        {
          ...request,
          operation: "progress.update",
        },
      );
    });

    it("rejects unknown resource identifiers", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const request = fixture.createRequest({
        title: "Unknown resource update",
      });

      await expectRejectedSimpleMutation(
        fixture,
        {
          ...request,
          resource: {
            ...request.resource,
            resourceId: randomUUID(),
          },
        },
      );
    });

    it("rejects an unrelated actor", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const outsider = await createAccount();

      await expectRejectedSimpleMutation(
        fixture,
        fixture.createRequest({
          title: "Outsider update",
        }),
        outsider.uid,
      );
    });

    it("rejects owner use of the collaborative mutation endpoint", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      await expectRejectedSimpleMutation(
        fixture,
        fixture.createRequest({
          title: "Owner collaborative update",
        }),
        fixture.owner.uid,
      );
    });

    it("preserves populated protected canonical fields", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      switch (resourceType) {
        case "interest":
          expect(fixture.canonical).toMatchObject({
            motivation: "Private interest motivation",
            notes: "Private interest notes",
            favorite: true,
          });
          break;

        case "development-area":
          expect(fixture.canonical).toMatchObject({
            motivation: "Private development motivation",
            notes: "Private development notes",
            desiredOutcome: "Protected development outcome",
            favorite: true,
          });
          break;

        case "career-direction":
          expect(fixture.canonical).toMatchObject({
            motivation: "Private career motivation",
            desiredOutcome: "Protected career outcome",
            favorite: true,
          });
          break;

        case "career-role":
          expect(fixture.canonical).toMatchObject({
            favorite: true,
          });
          break;
      }

      const result = await fixture.execute(
        fixture.createRequest({
          title: "Protected field verification",
          description: "Updated public description",
        }),
      );

      expect(result.changed).toBe(true);

      expect(await fixture.readCanonical()).toEqual({
        ...fixture.canonical,
        title: "Protected field verification",
        normalizedTitle: "protected field verification",
        description: "Updated public description",
        version: fixture.canonical.version + 1,
        updatedAt: result.completedAt,
      });
    });
  },
);

/* =========================================================
   Notification and activity persistence
========================================================= */

describe.each(resourceTypes)(
  "Growth simple configuration side effects: %s",
  (resourceType) => {
    it("creates exactly one owner notification and activity record", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const request = fixture.createRequest({
        title: "Notification integrity update",
        description: "Activity integrity update",
      });

      const result = await fixture.execute(request);

      expect(result.changed).toBe(true);
      expect(result.notificationId).toEqual(
        expect.any(String),
      );

      const after = await fixture.readEffects();

      const notifications =
        after.ownerNotifications.filter(
          (record) =>
            !fixture.baseline.ownerNotifications.some(
              (previous) => previous.id === record.id,
            ),
        );

      const activity =
        after.ownerActivity.filter(
          (record) =>
            !fixture.baseline.ownerActivity.some(
              (previous) => previous.id === record.id,
            ),
        );

      expect(notifications).toHaveLength(1);
      expect(activity).toHaveLength(1);

      expect(notifications[0].id)
        .toBe(result.notificationId);

      expect(notifications[0].data).toMatchObject({
        id: result.notificationId,
        type: "collaboration.resource.changed",
        recipientUserId: fixture.owner.uid,
        actorUserId: fixture.collaborator.uid,
        mutationId: request.mutationId,
        resource: fixture.resource,
        operation: "configuration.update",
        mandatory: true,
        createdAt: result.completedAt,
        readAt: null,
        change: {
          resourceTitle: "Notification integrity update",
          changedFields: ["title", "description"],
        },
      });

      expect(activity[0].data).toMatchObject({
        mutationId: request.mutationId,
        notificationId: result.notificationId,
        actorUserId: fixture.collaborator.uid,
        ownerUserId: fixture.owner.uid,
        grantId: fixture.grant.id,
        grantRevision: fixture.grant.revision,
        resource: fixture.resource,
        operation: "configuration.update",
        capability: "configuration.edit",
        occurredAt: result.completedAt,
        change: {
          resourceTitle: "Notification integrity update",
          changedFields: ["title", "description"],
        },
      });

      expect(after.collaboratorNotifications)
        .toEqual(fixture.baseline.collaboratorNotifications);
    });

    it("reports only the title when the title changes", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const result = await fixture.execute(
        fixture.createRequest({
          title: "Title-only notification",
        }),
      );

      const effects = await fixture.readEffects();

      const notification =
        effects.ownerNotifications.find(
          (record) =>
            record.id === result.notificationId,
        );

      expect(notification?.data).toMatchObject({
        change: {
          resourceTitle: "Title-only notification",
          changedFields: ["title"],
        },
      });
    });

    it("reports only the description when the description changes", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const result = await fixture.execute(
        fixture.createRequest({
          description: "Description-only notification",
        }),
      );

      const effects = await fixture.readEffects();

      const notification =
        effects.ownerNotifications.find(
          (record) =>
            record.id === result.notificationId,
        );

      expect(notification?.data).toMatchObject({
        change: {
          resourceTitle: fixture.canonical.title,
          changedFields: ["description"],
        },
      });
    });

    it("does not persist notifications or activity for no-op mutations", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const request = fixture.createRequest({
        title: fixture.canonical.title,
      });

      const result = await fixture.execute(request);

      expect(result.changed).toBe(false);
      expect(result.notificationId).toBeNull();

      expect(await fixture.readEffects())
        .toEqual(fixture.baseline);

      expect(
        (
          await fixture.growthReceiptReference(
            request.mutationId,
          ).get()
        ).exists,
      ).toBe(true);

      expect(
        await fixture.readRelationshipReceipt(
          request.mutationId,
        ),
      ).toMatchObject({ result });
    });

    it("does not duplicate notifications or activity on replay", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const request = fixture.createRequest({
        title: "Replay side-effect verification",
      });

      const first = await fixture.execute(request);

      expect(first.changed).toBe(true);

      const after = await fixture.readEffects();

      expect(await fixture.execute(request))
        .toEqual(first);

      expect(await fixture.readEffects())
        .toEqual(after);
    });

    it("does not create side effects when replaying a no-op", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const request = fixture.createRequest({
        title: fixture.canonical.title,
      });

      const first = await fixture.execute(request);

      expect(first.changed).toBe(false);

      expect(await fixture.execute(request))
        .toEqual(first);

      expect(await fixture.readEffects())
        .toEqual(fixture.baseline);
    });

    it("creates distinct notifications for distinct committed mutations", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const first = await fixture.execute(
        fixture.createRequest({
          title: "First notification",
        }),
      );

      const intermediate =
        await fixture.readCanonical();

      const second = await fixture.execute(
        fixture.createRequest(
          { title: "Second notification" },
          intermediate.version,
        ),
      );

      expect(first.changed).toBe(true);
      expect(second.changed).toBe(true);

      expect(first.notificationId)
        .not.toBe(second.notificationId);

      const effects = await fixture.readEffects();

      expect(effects.ownerNotifications)
        .toHaveLength(
          fixture.baseline.ownerNotifications.length + 2,
        );

      expect(effects.ownerActivity)
        .toHaveLength(
          fixture.baseline.ownerActivity.length + 2,
        );

      expect(effects.collaboratorNotifications)
        .toEqual(
          fixture.baseline.collaboratorNotifications,
        );
    });
  },
);

/* =========================================================
   Deterministic mutation artifact references
========================================================= */

async function getSimpleMutationArtifactReferences(
  fixture: SimpleEffectsFixture,
  mutationId: string,
) {
  const {
    createCollaborativeReceiptId,
    createCollaborativeNotificationId,
    createCollaborativeActivityId,
  } = await import("../collaboration/mutationIdentity");

  const {
    userNotificationAdminRef,
    collaborativeActivityAdminRef,
    collaborativeMutationReceiptAdminRef,
  } = await import(
    "@/lib/firebase/relationshipAdminReferences"
  );

  const receiptId = createCollaborativeReceiptId(
    fixture.collaborator.uid,
    mutationId,
  );

  const notificationId = createCollaborativeNotificationId(
    fixture.owner.uid,
    fixture.collaborator.uid,
    mutationId,
  );

  const activityId = createCollaborativeActivityId(
    fixture.collaborator.uid,
    mutationId,
  );

  return {
    growthReceipt: fixture.growthReceiptReference(
      mutationId,
    ),

    relationshipReceipt:
      collaborativeMutationReceiptAdminRef(receiptId),

    notification: userNotificationAdminRef(
      fixture.owner.uid,
      notificationId,
    ),

    activity: collaborativeActivityAdminRef(
      fixture.owner.uid,
      activityId,
    ),
  };
}

async function expectSimpleMutationArtifactsAbsent(
  fixture: SimpleEffectsFixture,
  mutationId: string,
) {
  const references =
    await getSimpleMutationArtifactReferences(
      fixture,
      mutationId,
    );

  for (const reference of Object.values(references)) {
    expect((await reference.get()).exists)
      .toBe(false);
  }
}

/* =========================================================
   Atomic persistence collision and recovery verification
========================================================= */

const collisionTargets = [
  "growthReceipt",
  "notification",
  "activity",
] as const;

describe.each(resourceTypes)(
  "Growth simple configuration atomicity: %s",
  (resourceType) => {
    it.each(collisionTargets)(
      "rolls back the complete mutation when %s already exists",
      async (collisionTarget) => {
        const fixture =
          await createSimpleConfigurationEffectsFixture(
            resourceType,
          );

        const request = fixture.createRequest({
          title: "Atomic collision recovery",
          description: "Atomic collision description",
        });

        const references =
          await getSimpleMutationArtifactReferences(
            fixture,
            request.mutationId,
          );

        await expectSimpleMutationArtifactsAbsent(
          fixture,
          request.mutationId,
        );

        const collisionReference =
          references[collisionTarget];

        const sentinel = {
          sentinel: true,
          collisionTarget,
          mutationId: request.mutationId,
        };

        await collisionReference.create(sentinel);

        const effectsBefore =
          await fixture.readEffects();

        await expect(
          fixture.execute(request),
        ).rejects.toThrow();

        expect(await fixture.readCanonical())
          .toEqual(fixture.canonical);

        expect(await fixture.readEffects())
          .toEqual(effectsBefore);

        expect(
          (await collisionReference.get()).data(),
        ).toEqual(sentinel);

        for (const [key, reference] of Object.entries(
          references,
        )) {
          if (key !== collisionTarget) {
            expect((await reference.get()).exists)
              .toBe(false);
          }
        }

        await collisionReference.delete();

        expect(await fixture.readEffects())
          .toEqual(fixture.baseline);

        const result = await fixture.execute(request);

        expect(result.changed).toBe(true);

        expect(await fixture.readCanonical()).toEqual({
          ...fixture.canonical,
          title: "Atomic collision recovery",
          normalizedTitle: "atomic collision recovery",
          description: "Atomic collision description",
          version: fixture.canonical.version + 1,
          updatedAt: result.completedAt,
        });

        for (const reference of Object.values(
          references,
        )) {
          expect((await reference.get()).exists)
            .toBe(true);
        }

        const committedEffects =
          await fixture.readEffects();

        expect(committedEffects.ownerNotifications)
          .toHaveLength(
            fixture.baseline.ownerNotifications.length + 1,
          );

        expect(committedEffects.ownerActivity)
          .toHaveLength(
            fixture.baseline.ownerActivity.length + 1,
          );

        expect(await fixture.execute(request))
          .toEqual(result);

        expect(await fixture.readEffects())
          .toEqual(committedEffects);
      },
    );

    it("rejects a no-op Growth receipt collision and recovers cleanly", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const request = fixture.createRequest({
        title: fixture.canonical.title,
      });

      const references =
        await getSimpleMutationArtifactReferences(
          fixture,
          request.mutationId,
        );

      const sentinel = {
        sentinel: true,
        mutationId: request.mutationId,
      };

      await references.growthReceipt.create(sentinel);

      await expect(
        fixture.execute(request),
      ).rejects.toThrow();

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);

      expect(await fixture.readEffects())
        .toEqual(fixture.baseline);

      expect(
        (await references.growthReceipt.get()).data(),
      ).toEqual(sentinel);

      expect(
        (await references.relationshipReceipt.get()).exists,
      ).toBe(false);

      expect(
        (await references.notification.get()).exists,
      ).toBe(false);

      expect(
        (await references.activity.get()).exists,
      ).toBe(false);

      await references.growthReceipt.delete();

      const result = await fixture.execute(request);

      expect(result.changed).toBe(false);
      expect(result.notificationId).toBeNull();

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);

      expect(await fixture.readEffects())
        .toEqual(fixture.baseline);

      expect(
        (await references.growthReceipt.get()).exists,
      ).toBe(true);

      expect(
        (await references.relationshipReceipt.get()).exists,
      ).toBe(true);

      expect(
        (await references.notification.get()).exists,
      ).toBe(false);

      expect(
        (await references.activity.get()).exists,
      ).toBe(false);
    });
  },
);

/* =========================================================
   Concurrent collaborative mutation integrity
========================================================= */

describe.each(resourceTypes)(
  "Growth simple configuration concurrency: %s",
  (resourceType) => {
    it("commits an identical concurrent mutation only once", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const request = fixture.createRequest({
        title: "Concurrent identical update",
      });

      const results = await Promise.all([
        fixture.execute(request),
        fixture.execute(request),
        fixture.execute(request),
      ]);

      expect(results[0].changed).toBe(true);

      for (const result of results) {
        expect(result).toEqual(results[0]);
      }

      expect(await fixture.readCanonical()).toEqual({
        ...fixture.canonical,
        title: "Concurrent identical update",
        normalizedTitle: "concurrent identical update",
        version: fixture.canonical.version + 1,
        updatedAt: results[0].completedAt,
      });

      const effects = await fixture.readEffects();

      expect(effects.ownerNotifications)
        .toHaveLength(
          fixture.baseline.ownerNotifications.length + 1,
        );

      expect(effects.ownerActivity)
        .toHaveLength(
          fixture.baseline.ownerActivity.length + 1,
        );

      expect(effects.collaboratorNotifications)
        .toEqual(
          fixture.baseline.collaboratorNotifications,
        );

      const references =
        await getSimpleMutationArtifactReferences(
          fixture,
          request.mutationId,
        );

      for (const reference of Object.values(
        references,
      )) {
        expect((await reference.get()).exists)
          .toBe(true);
      }
    }, 30_000);

    it("commits only one competing update against the same canonical version", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const requests = [
        fixture.createRequest({
          title: "Competing update one",
        }),
        fixture.createRequest({
          title: "Competing update two",
        }),
        fixture.createRequest({
          title: "Competing update three",
        }),
      ];

      const results = await Promise.allSettled(
        requests.map((request) =>
          fixture.execute(request),
        ),
      );

      const successful = results.filter(
        (result) => result.status === "fulfilled",
      );

      const rejected = results.filter(
        (result) => result.status === "rejected",
      );

      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(2);

      const winner = successful[0].value;

      expect(winner.changed).toBe(true);

      const winningRequest = requests.find(
        (request) =>
          request.mutationId === winner.mutationId,
      );

      if (!winningRequest) {
        throw new Error("Winning request not found.");
      }

      const title = winningRequest.payload.updates.title;

      if (!title) {
        throw new Error("Winning title not found.");
      }

      expect(await fixture.readCanonical()).toEqual({
        ...fixture.canonical,
        title,
        normalizedTitle: title.toLowerCase(),
        version: fixture.canonical.version + 1,
        updatedAt: winner.completedAt,
      });

      for (const request of requests) {
        if (request.mutationId !== winner.mutationId) {
          await expectSimpleMutationArtifactsAbsent(
            fixture,
            request.mutationId,
          );
        }
      }

      const effects = await fixture.readEffects();

      expect(effects.ownerNotifications)
        .toHaveLength(
          fixture.baseline.ownerNotifications.length + 1,
        );

      expect(effects.ownerActivity)
        .toHaveLength(
          fixture.baseline.ownerActivity.length + 1,
        );

      expect(await fixture.execute(winningRequest))
        .toEqual(winner);

      expect(await fixture.readEffects())
        .toEqual(effects);
    }, 30_000);

    it("preserves state under concurrent identical no-op requests", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const request = fixture.createRequest({
        title: fixture.canonical.title,
      });

      const results = await Promise.all([
        fixture.execute(request),
        fixture.execute(request),
        fixture.execute(request),
      ]);

      for (const result of results) {
        expect(result).toEqual(results[0]);
        expect(result.changed).toBe(false);
        expect(result.notificationId).toBeNull();
      }

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);

      expect(await fixture.readEffects())
        .toEqual(fixture.baseline);

      const references =
        await getSimpleMutationArtifactReferences(
          fixture,
          request.mutationId,
        );

      expect(
        (await references.growthReceipt.get()).exists,
      ).toBe(true);

      expect(
        (await references.relationshipReceipt.get()).exists,
      ).toBe(true);

      expect(
        (await references.notification.get()).exists,
      ).toBe(false);

      expect(
        (await references.activity.get()).exists,
      ).toBe(false);
    }, 30_000);

    it("supports distinct concurrent no-op mutations without canonical writes", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const requests = Array.from(
        { length: 3 },
        () =>
          fixture.createRequest({
            title: fixture.canonical.title,
          }),
      );

      const results = await Promise.all(
        requests.map((request) =>
          fixture.execute(request),
        ),
      );

      expect(
        new Set(
          results.map((result) => result.mutationId),
        ).size,
      ).toBe(3);

      for (const result of results) {
        expect(result.changed).toBe(false);
        expect(result.notificationId).toBeNull();

        const references =
          await getSimpleMutationArtifactReferences(
            fixture,
            result.mutationId,
          );

        expect(
          (await references.growthReceipt.get()).exists,
        ).toBe(true);

        expect(
          (await references.relationshipReceipt.get()).exists,
        ).toBe(true);

        expect(
          (await references.notification.get()).exists,
        ).toBe(false);

        expect(
          (await references.activity.get()).exists,
        ).toBe(false);
      }

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);

      expect(await fixture.readEffects())
        .toEqual(fixture.baseline);
    }, 30_000);

    it("rejects conflicting concurrent requests sharing one mutation identifier", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const firstRequest = fixture.createRequest({
        title: "Identifier conflict one",
      });

      const secondRequest = fixture.createRequest(
        {
          title: "Identifier conflict two",
        },
        fixture.canonical.version,
        firstRequest.mutationId,
      );

      const requests = [
        firstRequest,
        secondRequest,
      ];

      const results = await Promise.allSettled(
        requests.map((request) =>
          fixture.execute(request),
        ),
      );

      expect(
        results.filter(
          (result) => result.status === "fulfilled",
        ),
      ).toHaveLength(1);

      expect(
        results.filter(
          (result) => result.status === "rejected",
        ),
      ).toHaveLength(1);

      const winnerIndex = results.findIndex(
        (result) => result.status === "fulfilled",
      );

      const winner = results[winnerIndex];

      if (winner.status !== "fulfilled") {
        throw new Error("Winning mutation not found.");
      }

      const winningRequest = requests[winnerIndex];
      const losingRequest = requests[1 - winnerIndex];

      const title = winningRequest.payload.updates.title;

      if (!title) {
        throw new Error("Winning title not found.");
      }

      expect(await fixture.readCanonical()).toEqual({
        ...fixture.canonical,
        title,
        normalizedTitle: title.toLowerCase(),
        version: fixture.canonical.version + 1,
        updatedAt: winner.value.completedAt,
      });

      const effects = await fixture.readEffects();

      expect(effects.ownerNotifications)
        .toHaveLength(
          fixture.baseline.ownerNotifications.length + 1,
        );

      expect(effects.ownerActivity)
        .toHaveLength(
          fixture.baseline.ownerActivity.length + 1,
        );

      expect(await fixture.execute(winningRequest))
        .toEqual(winner.value);

      await expect(
        fixture.execute(losingRequest),
      ).rejects.toThrow();

      expect(await fixture.readEffects())
        .toEqual(effects);
    }, 30_000);

    it("maintains canonical integrity when changed and no-op mutations compete", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const changedRequest = fixture.createRequest({
        title: "Concurrent changed title",
      });

      const noOpRequest = fixture.createRequest({
        title: fixture.canonical.title,
      });

      const [changed, noOp] =
        await Promise.allSettled([
          fixture.execute(changedRequest),
          fixture.execute(noOpRequest),
        ]);

      expect(changed.status).toBe("fulfilled");

      if (changed.status !== "fulfilled") {
        throw new Error("Changed mutation failed.");
      }

      expect(changed.value.changed).toBe(true);

      expect(await fixture.readCanonical()).toEqual({
        ...fixture.canonical,
        title: "Concurrent changed title",
        normalizedTitle: "concurrent changed title",
        version: fixture.canonical.version + 1,
        updatedAt: changed.value.completedAt,
      });

      if (noOp.status === "fulfilled") {
        expect(noOp.value.changed).toBe(false);
        expect(noOp.value.notificationId).toBeNull();

        expect(await fixture.execute(noOpRequest))
          .toEqual(noOp.value);
      } else {
        await expectSimpleMutationArtifactsAbsent(
          fixture,
          noOpRequest.mutationId,
        );
      }

      const effects = await fixture.readEffects();

      expect(effects.ownerNotifications)
        .toHaveLength(
          fixture.baseline.ownerNotifications.length + 1,
        );

      expect(effects.ownerActivity)
        .toHaveLength(
          fixture.baseline.ownerActivity.length + 1,
        );
    }, 30_000);

    it("allows a rejected competing mutation to retry with the current version", async () => {
      const fixture =
        await createSimpleConfigurationEffectsFixture(
          resourceType,
        );

      const requests = [
        fixture.createRequest({
          title: "First competing title",
        }),
        fixture.createRequest({
          title: "Second competing title",
        }),
      ];

      const results = await Promise.allSettled(
        requests.map((request) =>
          fixture.execute(request),
        ),
      );

      expect(
        results.filter(
          (result) => result.status === "fulfilled",
        ),
      ).toHaveLength(1);

      expect(
        results.filter(
          (result) => result.status === "rejected",
        ),
      ).toHaveLength(1);

      const losingIndex = results.findIndex(
        (result) => result.status === "rejected",
      );

      const losingRequest = requests[losingIndex];

      await expectSimpleMutationArtifactsAbsent(
        fixture,
        losingRequest.mutationId,
      );

      const intermediate =
        await fixture.readCanonical();

      const retryRequest = fixture.createRequest(
        losingRequest.payload.updates,
        intermediate.version,
        losingRequest.mutationId,
      );

      const retry = await fixture.execute(retryRequest);

      expect(retry.changed).toBe(true);

      const title = retryRequest.payload.updates.title;

      if (!title) {
        throw new Error("Retry title not found.");
      }

      expect(await fixture.readCanonical()).toEqual({
        ...fixture.canonical,
        title,
        normalizedTitle: title.toLowerCase(),
        version: fixture.canonical.version + 2,
        updatedAt: retry.completedAt,
      });

      const effects = await fixture.readEffects();

      expect(effects.ownerNotifications)
        .toHaveLength(
          fixture.baseline.ownerNotifications.length + 2,
        );

      expect(effects.ownerActivity)
        .toHaveLength(
          fixture.baseline.ownerActivity.length + 2,
        );

      expect(await fixture.execute(retryRequest))
        .toEqual(retry);
    }, 30_000);
  },
);
