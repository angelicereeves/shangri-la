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
