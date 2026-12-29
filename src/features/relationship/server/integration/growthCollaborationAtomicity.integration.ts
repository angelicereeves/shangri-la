import {
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  getFirebaseAdminAuth,
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  COLLECTIONS,
  DOCUMENTS,
} from "@/config/database";

import {
  assertRelationshipIntegrationEnvironment,
  createAccount,
  submitInvitation,
  requireInvitationId,
} from "./support/integrationAccounts";

import {
  randomUUID,
} from "node:crypto";

import {
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  executeGrowthSkillDefinition,
} from "@/features/growth/server/skills/skillMutations";

import {
  GROWTH_SKILL_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/skillMutations";

import {
  growthSkillSchema,
} from "@/lib/validation/growth/skills";

beforeAll(() => {
  assertRelationshipIntegrationEnvironment();
});

describe("Growth collaboration atomicity fixture", () => {
  it("creates isolated owner and collaborator accounts", async () => {
    const owner = await createAccount();
    const collaborator = await createAccount();

    expect(owner.uid).not.toBe(collaborator.uid);
    expect(owner.email).not.toBe(collaborator.email);

    const auth = getFirebaseAdminAuth();
    const database = getFirebaseAdminFirestore();

    for (const account of [owner, collaborator]) {
      const authAccount = await auth.getUser(account.uid);

      expect(authAccount.email).toBe(account.email);
      expect(authAccount.emailVerified).toBe(true);
      expect(authAccount.disabled).toBe(false);

      const reference = database
        .collection(COLLECTIONS.USERS)
        .doc(account.uid);

      const snapshot = await reference.get();

      expect(snapshot.exists).toBe(true);
      expect(snapshot.data()).toMatchObject({
        uid: account.uid,
        email: account.email,
      });

      const preferences = await reference
        .collection(COLLECTIONS.PREFERENCES)
        .doc(DOCUMENTS.GENERAL_PREFERENCES)
        .get();

      expect(preferences.data()).toMatchObject({
        privacy: {
          allowConnectionRequests: true,
        },
      });
    }
  });

  it("creates an authoritative invitation between fixture accounts", async () => {
    const owner = await createAccount();
    const collaborator = await createAccount();

    const invitation = await submitInvitation(
      owner,
      collaborator,
    );

    expect(invitation.submitted).toBe(true);

    const invitationId = requireInvitationId(
      invitation.invitationId,
    );

    expect(invitationId).toEqual(expect.any(String));
    expect(invitationId.length).toBeGreaterThan(0);
  });
});

/* =========================================================
   Canonical Growth Skill fixture
========================================================= */

async function createCanonicalSkillFixture(
  ownerUserId: string,
  title = "Integration Skill",
) {
  assertRelationshipIntegrationEnvironment();

  const database = getFirebaseAdminFirestore();

  const skillId = randomUUID();

  const request =
    GROWTH_SKILL_REQUEST_SCHEMAS[
      "skill.createSkill"
    ].parse({
      operationId: randomUUID(),
      operationType: "skill.createSkill",
      payload: {
        title,
        description: "Original skill description",
        favorite: true,
        tagIds: [],
        dependencyIds: [],
        targetProficiency: 3,
      },
    });

  const result = await database.runTransaction(
    async (transaction) =>
      executeGrowthSkillDefinition(
        {
          database,
          transaction,
          userId: ownerUserId,
          timestamp: new Date().toISOString(),
        },
        request,
        () => skillId,
      ),
  );

  expect(result.entityId).toBe(skillId);
  expect(result.version).toBe(1);
  expect(result.changed).toBe(true);

  const reference = growthAdminDocument(
    database,
    ownerUserId,
    COLLECTIONS.GROWTH_SKILLS,
    skillId,
  );

  async function readCanonical() {
    const snapshot = await reference.get();

    expect(snapshot.exists).toBe(true);

    return growthSkillSchema.parse(
      snapshot.data(),
    );
  }

  const canonical = await readCanonical();

  expect(canonical.id).toBe(skillId);
  expect(canonical.userId).toBe(ownerUserId);
  expect(canonical.title).toBe(title);

  return {
    database,
    skillId,
    reference,
    canonical,
    readCanonical,
  };
}

/* =========================================================
   Canonical Skill fixture verification
========================================================= */

describe("Growth collaboration canonical Skill fixture", () => {
  it("creates a canonical owner-scoped Skill", async () => {
    const owner = await createAccount();

    const fixture =
      await createCanonicalSkillFixture(
        owner.uid,
      );

    expect(fixture.canonical).toMatchObject({
      id: fixture.skillId,
      userId: owner.uid,
      title: "Integration Skill",
      description: "Original skill description",
      favorite: true,
      version: 1,
      currentProficiency: 0,
      targetProficiency: 3,
      tagIds: [],
      dependencyIds: [],
    });
  });

  it("creates independent Skills for different accounts", async () => {
    const owner = await createAccount();
    const collaborator = await createAccount();

    const first =
      await createCanonicalSkillFixture(
        owner.uid,
      );

    const second =
      await createCanonicalSkillFixture(
        collaborator.uid,
      );

    expect(first.skillId)
      .not.toBe(second.skillId);

    expect(first.canonical.userId)
      .toBe(owner.uid);

    expect(second.canonical.userId)
      .toBe(collaborator.uid);

    const unauthorizedReference =
      growthAdminDocument(
        first.database,
        collaborator.uid,
        COLLECTIONS.GROWTH_SKILLS,
        first.skillId,
      );

    expect(
      (await unauthorizedReference.get()).exists,
    ).toBe(false);
  });

  it("preserves canonical Skill metadata across repeated reads", async () => {
    const owner = await createAccount();

    const fixture =
      await createCanonicalSkillFixture(
        owner.uid,
      );

    expect(
      await fixture.readCanonical(),
    ).toEqual(fixture.canonical);

    expect(
      await fixture.readCanonical(),
    ).toEqual(fixture.canonical);
  });
});

/* =========================================================
   Mutual connection fixture verification
========================================================= */

describe("Growth collaboration mutual connection fixture", () => {
  it("establishes an accepted mutual connection", async () => {
    const {
      createConnectedAccounts,
    } = await import("./support/integrationAccounts");

    const owner = await createAccount();
    const collaborator = await createAccount();

    const connection = await createConnectedAccounts(
      owner,
      collaborator,
    );

    expect(connection.connectionId)
      .toEqual(expect.any(String));

    expect(connection.relationshipId)
      .toEqual(expect.any(String));

    expect(connection.recipientRelationshipId)
      .toEqual(expect.any(String));

    expect(connection.relationshipId)
      .not.toBe(connection.recipientRelationshipId);
  });

  it("links both account relationship records to the same connection", async () => {
    const {
      createConnectedAccounts,
    } = await import("./support/integrationAccounts");

    const {
      relationshipRecordAdminRef,
      relationshipConnectionAdminRef,
    } = await import(
      "@/lib/firebase/relationshipAdminReferences"
    );

    const owner = await createAccount();
    const collaborator = await createAccount();

    const connection = await createConnectedAccounts(
      owner,
      collaborator,
    );

    const [
      ownerRecord,
      collaboratorRecord,
      storedConnection,
    ] = await Promise.all([
      relationshipRecordAdminRef(
        owner.uid,
        connection.relationshipId,
      ).get(),

      relationshipRecordAdminRef(
        collaborator.uid,
        connection.recipientRelationshipId,
      ).get(),

      relationshipConnectionAdminRef(
        connection.connectionId,
      ).get(),
    ]);

    expect(ownerRecord.exists).toBe(true);
    expect(collaboratorRecord.exists).toBe(true);

    expect(ownerRecord.data()?.connectionId)
      .toBe(connection.connectionId);

    expect(collaboratorRecord.data()?.connectionId)
      .toBe(connection.connectionId);

    expect(storedConnection.data()).toMatchObject({
      status: "connected",
      initiatedByUserId: owner.uid,
      acceptedByUserId: collaborator.uid,
    });
  });

  it("keeps the canonical Skill owned exclusively by its owner after connection", async () => {
    const {
      createConnectedAccounts,
    } = await import("./support/integrationAccounts");

    const owner = await createAccount();
    const collaborator = await createAccount();

    const fixture = await createCanonicalSkillFixture(
      owner.uid,
    );

    await createConnectedAccounts(
      owner,
      collaborator,
    );

    expect(await fixture.readCanonical())
      .toEqual(fixture.canonical);

    const collaboratorReference = growthAdminDocument(
      fixture.database,
      collaborator.uid,
      COLLECTIONS.GROWTH_SKILLS,
      fixture.skillId,
    );

    expect(
      (await collaboratorReference.get()).exists,
    ).toBe(false);
  });
});

/* =========================================================
   Connected Growth resource fixture
========================================================= */

async function createConnectedGrowthSkillFixture() {
  const {
    createConnectedAccounts,
  } = await import("./support/integrationAccounts");

  const owner = await createAccount();
  const collaborator = await createAccount();

  const connection = await createConnectedAccounts(
    owner,
    collaborator,
  );

  const skill = await createCanonicalSkillFixture(
    owner.uid,
  );

  const resource = {
    module: "growth" as const,
    resourceType: "skill" as const,
    resourceId: skill.skillId,
    ownerUserId: owner.uid,
  };

  const selection = {
    relationshipId: connection.relationshipId,
    resource,
    mode: "collaborative" as const,
    capabilities: ["configuration.edit"],
  };

  return {
    ...skill,
    owner,
    collaborator,
    connection,
    resource,
    selection,
  };
}

describe("Growth collaboration connected resource fixture", () => {
  it("binds the canonical Skill to the owner's sharing relationship", async () => {
    const fixture =
      await createConnectedGrowthSkillFixture();

    expect(fixture.resource).toEqual({
      module: "growth",
      resourceType: "skill",
      resourceId: fixture.skillId,
      ownerUserId: fixture.owner.uid,
    });

    expect(fixture.selection).toEqual({
      relationshipId:
        fixture.connection.relationshipId,
      resource: fixture.resource,
      mode: "collaborative",
      capabilities: ["configuration.edit"],
    });

    expect(fixture.canonical.userId)
      .toBe(fixture.owner.uid);

    expect(fixture.canonical.version)
      .toBe(1);
  });
});

/* =========================================================
   Collaborative Growth sharing fixture
========================================================= */

async function createCollaborativeGrowthSkillFixture() {
  const fixture =
    await createConnectedGrowthSkillFixture();

  const {
    growthSkillAdapter,
  } = await import(
    "../resources/adapters/growthAdapters"
  );

  const {
    createResourceAdapterRegistry,
  } = await import(
    "../resources/adapterRegistry"
  );

  const {
    createOwnedSharingGrant,
  } = await import(
    "../sharing/sharingGrantMutations"
  );

  const resources =
    createResourceAdapterRegistry([
      growthSkillAdapter,
    ]);

  const grant = await createOwnedSharingGrant(
    fixture.owner.uid,
    fixture.selection,
    resources,
  );

  expect(grant.mode).toBe("collaborative");

  expect(grant.capabilities).toEqual([
    "configuration.edit",
  ]);

  expect(grant.resource).toEqual(
    fixture.resource,
  );

  return {
    ...fixture,
    resources,
    grant,
  };
}

/* =========================================================
   Collaborative sharing authorization
========================================================= */

describe("Growth collaboration sharing authorization", () => {
  it("creates a collaborative grant for the canonical Skill", async () => {
    const fixture =
      await createCollaborativeGrowthSkillFixture();

    expect(fixture.grant).toMatchObject({
      mode: "collaborative",
      capabilities: ["configuration.edit"],
      resource: fixture.resource,
    });

    expect(await fixture.readCanonical())
      .toEqual(fixture.canonical);
  });

  it("provides the authorized collaborator with shared Skill content", async () => {
    const fixture =
      await createCollaborativeGrowthSkillFixture();

    const {
      getSharedResource,
    } = await import(
      "../access/sharedResourceQueries"
    );

    const result = await getSharedResource(
      fixture.collaborator.uid,
      {
        grantId: fixture.grant.id,
      },
      fixture.resources,
    );

    expect(result.resource).toEqual(
      fixture.resource,
    );

    expect(result.summary.title).toBe(
      fixture.canonical.title,
    );

    expect(result.permissions).toMatchObject({
      canView: true,
      canCollaborate: true,
      capabilities: ["configuration.edit"],
    });

    expect(result.content).toBeDefined();
  });

  it("conceals collaborative Skill content from unrelated accounts", async () => {
    const fixture =
      await createCollaborativeGrowthSkillFixture();

    const outsider = await createAccount();

    const {
      getSharedResource,
    } = await import(
      "../access/sharedResourceQueries"
    );

    await expect(
      getSharedResource(
        outsider.uid,
        {
          grantId: fixture.grant.id,
        },
        fixture.resources,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect(await fixture.readCanonical())
      .toEqual(fixture.canonical);
  });
});

/* =========================================================
   Collaborative Skill configuration mutation integration
========================================================= */

async function createGrowthSkillMutationFixture() {
  const fixture =
    await createCollaborativeGrowthSkillFixture();

  const {
    growthSkillConfigurationAdapter,
  } = await import(
    "../collaboration/growth/growthSkillConfigurationAdapter"
  );

  const {
    createCollaborativeOperationRegistry,
  } = await import(
    "../collaboration/collaborativeOperationRegistry"
  );

  const {
    executeCollaborativeMutation,
  } = await import(
    "../collaboration/executeCollaborativeMutation"
  );

  const {
    createGrowthCollaborativeMutationIdentity,
  } = await import(
    "../collaboration/growth/growthMutationIdentity"
  );

  const {
    growthAdminOperationReceiptDocument,
  } = await import(
    "@/lib/firebase/growthAdminReferences"
  );

  const {
    readCollaborativeMutationReceipt,
  } = await import(
    "../collaboration/mutationReceiptPersistence"
  );

  const operations =
    createCollaborativeOperationRegistry(
      fixture.resources.registry,
      [growthSkillConfigurationAdapter],
    );

  function createRequest(
    updates: {
      title?: string;
      description?: string | null;
    },
    expectedVersion = fixture.canonical.version,
    mutationId = randomUUID(),
  ) {
    return {
      mutationId,
      grantId: fixture.grant.id,
      expectedGrantRevision: fixture.grant.revision,
      resource: fixture.resource,
      operation: "configuration.update",
      payload: {
        expectedVersion,
        updates,
      },
    };
  }

  function execute(
    request: ReturnType<typeof createRequest>,
    actorUserId = fixture.collaborator.uid,
  ) {
    return executeCollaborativeMutation(
      actorUserId,
      request,
      {
        resources: fixture.resources,
        operations,
      },
    );
  }

  function growthReceiptReference(
    mutationId: string,
  ) {
    const identity =
      createGrowthCollaborativeMutationIdentity({
        actorUserId: fixture.collaborator.uid,
        ownerUserId: fixture.owner.uid,
        mutationId,
      });

    return growthAdminOperationReceiptDocument(
      fixture.database,
      fixture.owner.uid,
      identity.operationId,
    );
  }

  async function readRelationshipReceipt(
    mutationId: string,
  ) {
    return fixture.database.runTransaction(
      (transaction) =>
        readCollaborativeMutationReceipt(
          transaction,
          fixture.collaborator.uid,
          mutationId,
        ),
    );
  }

  return {
    ...fixture,
    operations,
    createRequest,
    execute,
    growthReceiptReference,
    readRelationshipReceipt,
  };
}

describe("Growth collaborative Skill configuration atomicity", () => {
  it("updates the canonical owner Skill through an authorized collaborator", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const request = fixture.createRequest({
      title: "Collaborative TypeScript",
      description: "Updated by an authorized collaborator",
    });

    const result = await fixture.execute(request);

    expect(result).toMatchObject({
      mutationId: request.mutationId,
      resource: fixture.resource,
      operation: "configuration.update",
      changed: true,
    });

    expect(result.notificationId)
      .toEqual(expect.any(String));

    const updated = await fixture.readCanonical();

    expect(updated).toEqual({
      ...fixture.canonical,
      title: "Collaborative TypeScript",
      normalizedTitle: "collaborative typescript",
      description: "Updated by an authorized collaborator",
      version: fixture.canonical.version + 1,
      updatedAt: result.completedAt,
    });
  });

  it("preserves canonical ownership and prevents collaborator-side duplication", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const request = fixture.createRequest({
      title: "Updated owner Skill",
    });

    await fixture.execute(request);

    const updated = await fixture.readCanonical();

    expect(updated.userId).toBe(fixture.owner.uid);
    expect(updated.id).toBe(fixture.skillId);

    expect(updated.createdAt)
      .toBe(fixture.canonical.createdAt);

    expect(updated.favorite)
      .toBe(fixture.canonical.favorite);

    expect(updated.currentProficiency)
      .toBe(fixture.canonical.currentProficiency);

    expect(updated.targetProficiency)
      .toBe(fixture.canonical.targetProficiency);

    expect(updated.tagIds)
      .toEqual(fixture.canonical.tagIds);

    expect(updated.dependencyIds)
      .toEqual(fixture.canonical.dependencyIds);

    const collaboratorReference =
      growthAdminDocument(
        fixture.database,
        fixture.collaborator.uid,
        COLLECTIONS.GROWTH_SKILLS,
        fixture.skillId,
      );

    expect(
      (await collaboratorReference.get()).exists,
    ).toBe(false);
  });

  it("persists both canonical Growth and Relationship mutation receipts", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const request = fixture.createRequest({
      title: "Receipt verification Skill",
    });

    const growthReceiptReference =
      fixture.growthReceiptReference(
        request.mutationId,
      );

    expect(
      (await growthReceiptReference.get()).exists,
    ).toBe(false);

    const result = await fixture.execute(request);

    const growthReceipt =
      await growthReceiptReference.get();

    expect(growthReceipt.exists).toBe(true);

    expect(growthReceipt.data()).toMatchObject({
      id: growthReceiptReference.id,
      userId: fixture.owner.uid,
      operationType: "skill.updateSkill",
      completedAt: result.completedAt,
      result: {
        entityId: fixture.skillId,
        version: fixture.canonical.version + 1,
        changed: true,
      },
    });

    const relationshipReceipt =
      await fixture.readRelationshipReceipt(
        request.mutationId,
      );

    expect(relationshipReceipt).toBeDefined();

    expect(relationshipReceipt).toMatchObject({
      mutationId: request.mutationId,
      result,
    });

    const updated = await fixture.readCanonical();

    expect(updated.version)
      .toBe(fixture.canonical.version + 1);

    expect(updated.updatedAt)
      .toBe(result.completedAt);
  });

  it("exposes the updated canonical Skill through authorized shared retrieval", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const {
      getSharedResource,
    } = await import(
      "../access/sharedResourceQueries"
    );

    const request = fixture.createRequest({
      title: "Updated shared Skill",
      description: "Updated shared description",
    });

    await fixture.execute(request);

    const shared = await getSharedResource(
      fixture.collaborator.uid,
      {
        grantId: fixture.grant.id,
      },
      fixture.resources,
    );

    expect(shared.resource).toEqual(
      fixture.resource,
    );

    expect(shared.summary.title)
      .toBe("Updated shared Skill");

    expect(shared.permissions).toMatchObject({
      canView: true,
      canCollaborate: true,
      capabilities: ["configuration.edit"],
    });

    expect(shared.content).toBeDefined();

    expect(
      (await fixture.readCanonical()).title,
    ).toBe("Updated shared Skill");
  });
});

/* =========================================================
   Collaborative Skill no-op and idempotency verification
========================================================= */

describe("Growth collaborative Skill no-op and idempotency", () => {
  it("preserves the canonical Skill when presentation values are unchanged", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const request = fixture.createRequest({
      title: fixture.canonical.title,
      description: fixture.canonical.description,
    });

    const result = await fixture.execute(request);

    expect(result).toMatchObject({
      mutationId: request.mutationId,
      resource: fixture.resource,
      operation: "configuration.update",
      changed: false,
      notificationId: null,
    });

    expect(await fixture.readCanonical())
      .toEqual(fixture.canonical);
  });

  it("persists both receipts for an unchanged mutation", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const request = fixture.createRequest({
      title: fixture.canonical.title,
    });

    const result = await fixture.execute(request);

    expect(result.changed).toBe(false);
    expect(result.notificationId).toBeNull();

    const growthReceipt =
      await fixture.growthReceiptReference(
        request.mutationId,
      ).get();

    expect(growthReceipt.exists).toBe(true);

    expect(growthReceipt.data()).toMatchObject({
      userId: fixture.owner.uid,
      operationType: "skill.updateSkill",
      completedAt: result.completedAt,
      result: {
        entityId: fixture.skillId,
        version: fixture.canonical.version,
        changed: false,
      },
    });

    expect(
      await fixture.readRelationshipReceipt(
        request.mutationId,
      ),
    ).toMatchObject({
      mutationId: request.mutationId,
      result,
    });

    expect(await fixture.readCanonical())
      .toEqual(fixture.canonical);
  });

  it("replays a successful mutation without applying the update twice", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const request = fixture.createRequest({
      title: "Idempotent Skill update",
    });

    const first = await fixture.execute(request);

    const canonicalAfterFirst =
      await fixture.readCanonical();

    const receiptReference =
      fixture.growthReceiptReference(
        request.mutationId,
      );

    const receiptAfterFirst =
      (await receiptReference.get()).data();

    const relationshipReceiptAfterFirst =
      await fixture.readRelationshipReceipt(
        request.mutationId,
      );

    const replay = await fixture.execute(request);

    expect(replay).toEqual(first);

    expect(replay.notificationId)
      .toBe(first.notificationId);

    expect(await fixture.readCanonical())
      .toEqual(canonicalAfterFirst);

    expect(canonicalAfterFirst.version)
      .toBe(fixture.canonical.version + 1);

    expect((await receiptReference.get()).data())
      .toEqual(receiptAfterFirst);

    expect(
      await fixture.readRelationshipReceipt(
        request.mutationId,
      ),
    ).toEqual(relationshipReceiptAfterFirst);
  });

  it("replays an unchanged mutation without modifying canonical state", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const request = fixture.createRequest({
      title: fixture.canonical.title,
    });

    const first = await fixture.execute(request);

    const receiptReference =
      fixture.growthReceiptReference(
        request.mutationId,
      );

    const receiptBeforeReplay =
      (await receiptReference.get()).data();

    const replay = await fixture.execute(request);

    expect(replay).toEqual(first);
    expect(replay.changed).toBe(false);
    expect(replay.notificationId).toBeNull();

    expect(await fixture.readCanonical())
      .toEqual(fixture.canonical);

    expect((await receiptReference.get()).data())
      .toEqual(receiptBeforeReplay);
  });

  it("rejects reuse of a mutation ID with a different payload", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const original = fixture.createRequest({
      title: "Original collaborative update",
    });

    const result = await fixture.execute(original);

    const canonicalAfterOriginal =
      await fixture.readCanonical();

    const receiptReference =
      fixture.growthReceiptReference(
        original.mutationId,
      );

    const originalReceipt =
      (await receiptReference.get()).data();

    const conflicting = fixture.createRequest(
      {
        title: "Conflicting collaborative update",
      },
      original.payload.expectedVersion,
      original.mutationId,
    );

    await expect(
      fixture.execute(conflicting),
    ).rejects.toThrow();

    expect(await fixture.readCanonical())
      .toEqual(canonicalAfterOriginal);

    expect((await receiptReference.get()).data())
      .toEqual(originalReceipt);

    expect(
      await fixture.readRelationshipReceipt(
        original.mutationId,
      ),
    ).toMatchObject({
      result,
    });
  });

  it("accepts distinct mutation IDs for successive canonical versions", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const firstRequest = fixture.createRequest({
      title: "First collaborative update",
    });

    const first = await fixture.execute(firstRequest);

    const intermediate =
      await fixture.readCanonical();

    const secondRequest = fixture.createRequest(
      {
        title: "Second collaborative update",
      },
      intermediate.version,
    );

    const second = await fixture.execute(secondRequest);

    expect(first.changed).toBe(true);
    expect(second.changed).toBe(true);

    expect(first.mutationId)
      .not.toBe(second.mutationId);

    expect(first.notificationId)
      .not.toBe(second.notificationId);

    const final = await fixture.readCanonical();

    expect(final).toEqual({
      ...fixture.canonical,
      title: "Second collaborative update",
      normalizedTitle: "second collaborative update",
      version: fixture.canonical.version + 2,
      updatedAt: second.completedAt,
    });

    for (const request of [firstRequest, secondRequest]) {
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
      ).toBeDefined();
    }
  });
});

/* =========================================================
   Collaborative Skill mutation rejection integrity
========================================================= */

describe("Growth collaborative Skill mutation rejection integrity", () => {
  async function expectRejectedWithoutPersistence(
    fixture: Awaited<
      ReturnType<typeof createGrowthSkillMutationFixture>
    >,
    request: ReturnType<typeof fixture.createRequest>,
    actorUserId = fixture.collaborator.uid,
  ) {
    const before = await fixture.readCanonical();

    const receiptReference =
      fixture.growthReceiptReference(
        request.mutationId,
      );

    expect(
      (await receiptReference.get()).exists,
    ).toBe(false);

    await expect(
      fixture.execute(request, actorUserId),
    ).rejects.toThrow();

    expect(await fixture.readCanonical())
      .toEqual(before);

    expect(
      (await receiptReference.get()).exists,
    ).toBe(false);

    expect(
      await fixture.readRelationshipReceipt(
        request.mutationId,
      ),
    ).toBeFalsy();
  }

  it("rejects stale canonical Skill versions", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const first = fixture.createRequest({
      title: "First valid update",
    });

    await fixture.execute(first);

    const stale = fixture.createRequest(
      {
        title: "Stale update",
      },
      fixture.canonical.version,
    );

    await expectRejectedWithoutPersistence(
      fixture,
      stale,
    );

    expect(
      (await fixture.readCanonical()).title,
    ).toBe("First valid update");
  });

  it("rejects future canonical Skill versions", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const request = fixture.createRequest(
      {
        title: "Future version update",
      },
      fixture.canonical.version + 10,
    );

    await expectRejectedWithoutPersistence(
      fixture,
      request,
    );
  });

  it("rejects an empty presentation update", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    await expectRejectedWithoutPersistence(
      fixture,
      fixture.createRequest({}),
    );
  });

  it.each([
    "",
    "   ",
    "x".repeat(201),
  ])("rejects invalid Skill titles: %j", async (title) => {
    const fixture =
      await createGrowthSkillMutationFixture();

    await expectRejectedWithoutPersistence(
      fixture,
      fixture.createRequest({ title }),
    );
  });

  it("rejects oversized descriptions", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    await expectRejectedWithoutPersistence(
      fixture,
      fixture.createRequest({
        description: "x".repeat(5001),
      }),
    );
  });

  it.each([
    ["favorite", false],
    ["currentProficiency", 5],
    ["targetProficiency", 5],
    ["currentAssessmentId", "unauthorized-assessment"],
    ["dependencyIds", ["unauthorized-dependency"]],
    ["tagIds", ["unauthorized-tag"]],
    ["organization", null],
    ["archivedAt", "2026-12-29T12:00:00.000Z"],
    ["userId", "unauthorized-owner"],
    ["id", "unauthorized-skill"],
    ["version", 100],
    ["normalizedTitle", "unauthorized-title"],
    ["createdAt", "2026-12-29T12:00:00.000Z"],
    ["updatedAt", "2026-12-29T12:00:00.000Z"],
    ["schemaVersion", 100],
    ["notes", "Unauthorized private writing"],
  ])(
    "rejects protected field injection: %s",
    async (field, value) => {
      const fixture =
        await createGrowthSkillMutationFixture();

      const request = fixture.createRequest({
        title: "Otherwise valid title",
      });

      const maliciousRequest = {
        ...request,
        payload: {
          ...request.payload,
          updates: {
            ...request.payload.updates,
            [field as string]: value,
          },
        },
      };

      await expectRejectedWithoutPersistence(
        fixture,
        maliciousRequest,
      );
    },
  );

  it("rejects mutations targeting another Skill", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const otherSkill =
      await createCanonicalSkillFixture(
        fixture.owner.uid,
        "Unshared Skill",
      );

    const request = fixture.createRequest({
      title: "Unauthorized target update",
    });

    const maliciousRequest = {
      ...request,
      resource: {
        ...request.resource,
        resourceId: otherSkill.skillId,
      },
    };

    await expectRejectedWithoutPersistence(
      fixture,
      maliciousRequest,
    );

    expect(await otherSkill.readCanonical())
      .toEqual(otherSkill.canonical);
  });

  it("rejects mutations targeting another owner", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const outsider = await createAccount();

    const otherSkill =
      await createCanonicalSkillFixture(
        outsider.uid,
        "Another owner's Skill",
      );

    const request = fixture.createRequest({
      title: "Unauthorized owner update",
    });

    const maliciousRequest = {
      ...request,
      resource: {
        ...request.resource,
        ownerUserId: outsider.uid,
        resourceId: otherSkill.skillId,
      },
    };

    await expectRejectedWithoutPersistence(
      fixture,
      maliciousRequest,
    );

    expect(await otherSkill.readCanonical())
      .toEqual(otherSkill.canonical);
  });

  it("rejects unsupported collaborative Skill operations", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const request = fixture.createRequest({
      title: "Unsupported operation",
    });

    await expectRejectedWithoutPersistence(
      fixture,
      {
        ...request,
        operation: "progress.update",
      },
    );
  });

  it("allows a valid mutation after a rejected request", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const invalid = fixture.createRequest({
      title: "",
    });

    await expectRejectedWithoutPersistence(
      fixture,
      invalid,
    );

    const valid = fixture.createRequest(
      {
        title: "Recovered valid mutation",
      },
      fixture.canonical.version,
      invalid.mutationId,
    );

    const result = await fixture.execute(valid);

    expect(result.changed).toBe(true);

    expect(await fixture.readCanonical())
      .toEqual({
        ...fixture.canonical,
        title: "Recovered valid mutation",
        normalizedTitle: "recovered valid mutation",
        version: fixture.canonical.version + 1,
        updatedAt: result.completedAt,
      });

    expect(
      (
        await fixture.growthReceiptReference(
          valid.mutationId,
        ).get()
      ).exists,
    ).toBe(true);

    expect(
      await fixture.readRelationshipReceipt(
        valid.mutationId,
      ),
    ).toMatchObject({
      result,
    });
  });
});
