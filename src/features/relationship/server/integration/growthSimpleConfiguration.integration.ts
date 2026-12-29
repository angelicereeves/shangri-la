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

  const payload = {
    title,
    description,
    favorite: true,
  };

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
