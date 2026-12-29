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

/* =========================================================
   Collaborative Skill notification and activity persistence
========================================================= */

async function createGrowthSkillActivityFixture() {
  const fixture =
    await createGrowthSkillMutationFixture();

  const {
    userNotificationsAdminRef,
    collaborativeActivityCollectionAdminRef,
  } = await import(
    "@/lib/firebase/relationshipAdminReferences"
  );

  async function readCollection(
    reference: ReturnType<
      typeof userNotificationsAdminRef
    >,
  ) {
    const snapshot = await reference.get();

    return snapshot.docs
      .map((document) => ({
        id: document.id,
        data: document.data(),
      }))
      .sort((first, second) =>
        first.id.localeCompare(second.id),
      );
  }

  async function readEffects() {
    const [
      ownerNotifications,
      collaboratorNotifications,
      ownerActivity,
      collaboratorActivity,
    ] = await Promise.all([
      readCollection(
        userNotificationsAdminRef(
          fixture.owner.uid,
        ),
      ),
      readCollection(
        userNotificationsAdminRef(
          fixture.collaborator.uid,
        ),
      ),
      readCollection(
        collaborativeActivityCollectionAdminRef(
          fixture.owner.uid,
        ),
      ),
      readCollection(
        collaborativeActivityCollectionAdminRef(
          fixture.collaborator.uid,
        ),
      ),
    ]);

    return {
      ownerNotifications,
      collaboratorNotifications,
      ownerActivity,
      collaboratorActivity,
    };
  }

  const baseline = await readEffects();

  return {
    ...fixture,
    readEffects,
    baseline,
  };
}

function findNewGrowthEffectRecords<
  RecordType extends { id: string },
>(
  before: readonly RecordType[],
  after: readonly RecordType[],
): RecordType[] {
  const existingIds = new Set(
    before.map((record) => record.id),
  );

  return after.filter(
    (record) => !existingIds.has(record.id),
  );
}

describe("Growth collaborative Skill notification and activity persistence", () => {
  it("persists exactly one owner notification for a changed Skill", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const request = fixture.createRequest({
      title: "Notification verification Skill",
    });

    const result = await fixture.execute(request);

    const after = await fixture.readEffects();

    const notifications =
      findNewGrowthEffectRecords(
        fixture.baseline.ownerNotifications,
        after.ownerNotifications,
      );

    expect(result.changed).toBe(true);
    expect(result.notificationId).not.toBeNull();

    expect(notifications).toHaveLength(1);

    expect(notifications[0].id)
      .toBe(result.notificationId);

    expect(after.ownerNotifications)
      .toHaveLength(
        fixture.baseline.ownerNotifications.length + 1,
      );

    expect(after.ownerNotifications)
      .toEqual(
        expect.arrayContaining(
          fixture.baseline.ownerNotifications,
        ),
      );
  });

  it("persists exactly one owner activity record for a changed Skill", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const request = fixture.createRequest({
      title: "Activity verification Skill",
    });

    const result = await fixture.execute(request);

    expect(result.changed).toBe(true);

    const after = await fixture.readEffects();

    const activity =
      findNewGrowthEffectRecords(
        fixture.baseline.ownerActivity,
        after.ownerActivity,
      );

    expect(activity).toHaveLength(1);

    expect(after.ownerActivity)
      .toHaveLength(
        fixture.baseline.ownerActivity.length + 1,
      );

    expect(after.ownerActivity)
      .toEqual(
        expect.arrayContaining(
          fixture.baseline.ownerActivity,
        ),
      );
  });

  it("does not create collaborator-side notifications or activity records", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const request = fixture.createRequest({
      title: "Owner-only effects Skill",
    });

    const result = await fixture.execute(request);

    expect(result.changed).toBe(true);

    const after = await fixture.readEffects();

    expect(after.collaboratorNotifications)
      .toEqual(
        fixture.baseline.collaboratorNotifications,
      );

    expect(after.collaboratorActivity)
      .toEqual(
        fixture.baseline.collaboratorActivity,
      );
  });

  it("does not persist notifications or activity for a no-op", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const request = fixture.createRequest({
      title: fixture.canonical.title,
    });

    const result = await fixture.execute(request);

    expect(result.changed).toBe(false);
    expect(result.notificationId).toBeNull();

    expect(await fixture.readEffects())
      .toEqual(fixture.baseline);

    expect(await fixture.readCanonical())
      .toEqual(fixture.canonical);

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

  it("does not duplicate or modify persisted effects during replay", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const request = fixture.createRequest({
      title: "Replay effects verification Skill",
    });

    const first = await fixture.execute(request);

    const afterFirst = await fixture.readEffects();

    expect(
      findNewGrowthEffectRecords(
        fixture.baseline.ownerNotifications,
        afterFirst.ownerNotifications,
      ),
    ).toHaveLength(1);

    expect(
      findNewGrowthEffectRecords(
        fixture.baseline.ownerActivity,
        afterFirst.ownerActivity,
      ),
    ).toHaveLength(1);

    const replay = await fixture.execute(request);

    expect(replay).toEqual(first);

    expect(await fixture.readEffects())
      .toEqual(afterFirst);
  });

  it("does not persist effects for invalid presentation updates", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const request = fixture.createRequest({
      title: "",
    });

    await expect(
      fixture.execute(request),
    ).rejects.toThrow();

    expect(await fixture.readEffects())
      .toEqual(fixture.baseline);

    expect(await fixture.readCanonical())
      .toEqual(fixture.canonical);
  });

  it("does not persist effects for an unauthorized actor", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const outsider = await createAccount();

    const request = fixture.createRequest({
      title: "Unauthorized effects attempt",
    });

    await expect(
      fixture.execute(request, outsider.uid),
    ).rejects.toThrow();

    expect(await fixture.readEffects())
      .toEqual(fixture.baseline);

    expect(await fixture.readCanonical())
      .toEqual(fixture.canonical);
  });

  it("does not modify existing effects when a mutation ID conflicts", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const original = fixture.createRequest({
      title: "Original effects verification",
    });

    await fixture.execute(original);

    const afterOriginal =
      await fixture.readEffects();

    const conflicting = fixture.createRequest(
      {
        title: "Conflicting effects verification",
      },
      original.payload.expectedVersion,
      original.mutationId,
    );

    await expect(
      fixture.execute(conflicting),
    ).rejects.toThrow();

    expect(await fixture.readEffects())
      .toEqual(afterOriginal);
  });

  it("creates independent effects for successive canonical mutations", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const firstRequest = fixture.createRequest({
      title: "First effects verification",
    });

    const first = await fixture.execute(firstRequest);

    const intermediate =
      await fixture.readCanonical();

    const afterFirst =
      await fixture.readEffects();

    const secondRequest = fixture.createRequest(
      {
        title: "Second effects verification",
      },
      intermediate.version,
    );

    const second =
      await fixture.execute(secondRequest);

    const afterSecond =
      await fixture.readEffects();

    expect(first.notificationId).not.toBeNull();
    expect(second.notificationId).not.toBeNull();

    expect(first.notificationId)
      .not.toBe(second.notificationId);

    const notifications =
      findNewGrowthEffectRecords(
        fixture.baseline.ownerNotifications,
        afterSecond.ownerNotifications,
      );

    const activity =
      findNewGrowthEffectRecords(
        fixture.baseline.ownerActivity,
        afterSecond.ownerActivity,
      );

    expect(notifications).toHaveLength(2);
    expect(activity).toHaveLength(2);

    expect(
      notifications.map((record) => record.id),
    ).toEqual(
      expect.arrayContaining([
        first.notificationId,
        second.notificationId,
      ]),
    );

    expect(afterSecond.ownerNotifications)
      .toEqual(
        expect.arrayContaining(
          afterFirst.ownerNotifications,
        ),
      );

    expect(afterSecond.ownerActivity)
      .toEqual(
        expect.arrayContaining(
          afterFirst.ownerActivity,
        ),
      );

    expect(afterSecond.collaboratorNotifications)
      .toEqual(
        fixture.baseline.collaboratorNotifications,
      );

    expect(afterSecond.collaboratorActivity)
      .toEqual(
        fixture.baseline.collaboratorActivity,
      );
  });
});

/* =========================================================
   Collaborative Skill effect content and privacy integrity
========================================================= */

async function readGrowthSkillMutationArtifacts(
  fixture: Awaited<
    ReturnType<typeof createGrowthSkillMutationFixture>
  >,
  mutationId: string,
) {
  const {
    createCollaborativeReceiptId,
    createCollaborativeNotificationId,
    createCollaborativeActivityId,
  } = await import(
    "../collaboration/mutationIdentity"
  );

  const {
    userNotificationAdminRef,
    collaborativeActivityAdminRef,
    collaborativeMutationReceiptAdminRef,
  } = await import(
    "@/lib/firebase/relationshipAdminReferences"
  );

  const receiptId =
    createCollaborativeReceiptId(
      fixture.collaborator.uid,
      mutationId,
    );

  const notificationId =
    createCollaborativeNotificationId(
      fixture.owner.uid,
      fixture.collaborator.uid,
      mutationId,
    );

  const activityId =
    createCollaborativeActivityId(
      fixture.collaborator.uid,
      mutationId,
    );

  const [
    notification,
    activity,
    relationshipReceipt,
    growthReceipt,
  ] = await Promise.all([
    userNotificationAdminRef(
      fixture.owner.uid,
      notificationId,
    ).get(),

    collaborativeActivityAdminRef(
      fixture.owner.uid,
      activityId,
    ).get(),

    collaborativeMutationReceiptAdminRef(
      receiptId,
    ).get(),

    fixture.growthReceiptReference(
      mutationId,
    ).get(),
  ]);

  return {
    receiptId,
    notificationId,
    activityId,
    notification,
    activity,
    relationshipReceipt,
    growthReceipt,
  };
}

describe("Growth collaborative Skill effect content integrity", () => {
  it("persists exact owner notification and activity contracts", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const request = fixture.createRequest({
      title: "Verified collaborative Skill",
      description: "Updated Skill description",
    });

    const result = await fixture.execute(request);

    const artifacts =
      await readGrowthSkillMutationArtifacts(
        fixture,
        request.mutationId,
      );

    expect(result.notificationId)
      .toBe(artifacts.notificationId);

    const change = {
      actionLabel: "Updated Skill configuration",
      resourceTitle: "Verified collaborative Skill",
      changedFields: ["title", "description"],
    };

    expect(artifacts.notification.exists)
      .toBe(true);

    expect(artifacts.notification.data())
      .toEqual({
        id: artifacts.notificationId,
        type: "collaboration.resource.changed",
        recipientUserId: fixture.owner.uid,
        actorUserId: fixture.collaborator.uid,
        connectionId: fixture.connection.connectionId,
        mutationId: request.mutationId,
        resource: fixture.resource,
        operation: "configuration.update",
        change,
        mandatory: true,
        createdAt: result.completedAt,
        readAt: null,
      });

    expect(artifacts.activity.exists)
      .toBe(true);

    expect(artifacts.activity.data())
      .toEqual({
        id: artifacts.activityId,
        mutationId: request.mutationId,
        receiptId: artifacts.receiptId,
        notificationId: artifacts.notificationId,
        actorUserId: fixture.collaborator.uid,
        ownerUserId: fixture.owner.uid,
        connectionId: fixture.connection.connectionId,
        grantId: fixture.grant.id,
        grantRevision: fixture.grant.revision,
        resource: fixture.resource,
        operation: "configuration.update",
        capability: "configuration.edit",
        change,
        occurredAt: result.completedAt,
      });

    expect(artifacts.relationshipReceipt.exists)
      .toBe(true);

    expect(artifacts.growthReceipt.exists)
      .toBe(true);

    expect(artifacts.relationshipReceipt.data())
      .toMatchObject({ result });

    expect(artifacts.growthReceipt.data())
      .toMatchObject({
        completedAt: result.completedAt,
        userId: fixture.owner.uid,
        operationType: "skill.updateSkill",
      });
  });

  it("persists records accepted by authoritative storage parsers", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const {
      parseStoredCollaborativeNotification,
    } = await import(
      "../notifications/collaborativeOwnerNotification"
    );

    const {
      parseStoredCollaborativeActivity,
    } = await import(
      "../collaboration/collaborativeActivityPolicy"
    );

    const request = fixture.createRequest({
      title: "Canonical effect parser verification",
    });

    const result = await fixture.execute(request);

    const artifacts =
      await readGrowthSkillMutationArtifacts(
        fixture,
        request.mutationId,
      );

    const notification =
      parseStoredCollaborativeNotification(
        artifacts.notification.data(),
        fixture.owner.uid,
        artifacts.notificationId,
      );

    const activity =
      parseStoredCollaborativeActivity(
        artifacts.activity.data(),
        fixture.owner.uid,
        artifacts.activityId,
      );

    expect(notification)
      .toEqual(artifacts.notification.data());

    expect(activity)
      .toEqual(artifacts.activity.data());

    expect(activity.notificationId)
      .toBe(notification.id);

    expect(activity.receiptId)
      .toBe(artifacts.relationshipReceipt.id);

    expect(activity.occurredAt)
      .toBe(notification.createdAt);

    expect(activity.occurredAt)
      .toBe(result.completedAt);

    expect(activity.change)
      .toEqual(notification.change);
  });

  it.each([
    "title",
    "description",
  ] as const)(
    "reports only the changed presentation field: %s",
    async (field) => {
      const fixture =
        await createGrowthSkillMutationFixture();

      const updates =
        field === "title"
          ? {
              title: "Changed title only",
              description: fixture.canonical.description,
            }
          : {
              title: fixture.canonical.title,
              description: "Changed description only",
            };

      const request =
        fixture.createRequest(updates);

      await fixture.execute(request);

      const artifacts =
        await readGrowthSkillMutationArtifacts(
          fixture,
          request.mutationId,
        );

      const updated =
        await fixture.readCanonical();

      const expectedChange = {
        actionLabel: "Updated Skill configuration",
        resourceTitle: updated.title,
        changedFields: [field],
      };

      expect(
        artifacts.notification.data()?.change,
      ).toEqual(expectedChange);

      expect(
        artifacts.activity.data()?.change,
      ).toEqual(expectedChange);
    },
  );

  it("reports description removal without including previous private values", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const request = fixture.createRequest({
      description: null,
    });

    const result = await fixture.execute(request);

    expect(result.changed).toBe(true);

    const updated =
      await fixture.readCanonical();

    expect(
      Object.hasOwn(updated, "description"),
    ).toBe(false);

    const artifacts =
      await readGrowthSkillMutationArtifacts(
        fixture,
        request.mutationId,
      );

    const expectedChange = {
      actionLabel: "Updated Skill configuration",
      resourceTitle: fixture.canonical.title,
      changedFields: ["description"],
    };

    expect(
      artifacts.notification.data()?.change,
    ).toEqual(expectedChange);

    expect(
      artifacts.activity.data()?.change,
    ).toEqual(expectedChange);

    for (const snapshot of [
      artifacts.notification,
      artifacts.activity,
    ]) {
      expect(
        JSON.stringify(snapshot.data()),
      ).not.toContain(
        fixture.canonical.description!,
      );
    }
  });

  it("does not disclose description contents or protected Skill fields in effects", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const description =
      `DESCRIPTION-CONTENT-${randomUUID()}`;

    const request = fixture.createRequest({
      description,
    });

    await fixture.execute(request);

    const artifacts =
      await readGrowthSkillMutationArtifacts(
        fixture,
        request.mutationId,
      );

    for (const snapshot of [
      artifacts.notification,
      artifacts.activity,
    ]) {
      expect(snapshot.exists).toBe(true);

      const serialized =
        JSON.stringify(snapshot.data());

      expect(serialized)
        .not.toContain(description);

      expect(serialized)
        .not.toContain(
          fixture.canonical.description!,
        );

      for (const field of [
        "favorite",
        "currentProficiency",
        "targetProficiency",
        "currentAssessmentId",
        "dependencyIds",
        "tagIds",
        "organization",
        "normalizedTitle",
        "schemaVersion",
        "payload",
        "expectedVersion",
        "updates",
        "notes",
      ]) {
        expect(serialized)
          .not.toContain(`"${field}":`);
      }

      expect(snapshot.data()?.change)
        .toEqual({
          actionLabel: "Updated Skill configuration",
          resourceTitle: fixture.canonical.title,
          changedFields: ["description"],
        });
    }

    expect(
      (await fixture.readCanonical()).description,
    ).toBe(description);
  });

  it("does not report normalization-only differences as actual changes", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const request = fixture.createRequest({
      title: `  ${fixture.canonical.title}  `,
      description:
        `  ${fixture.canonical.description}  `,
    });

    const result = await fixture.execute(request);

    expect(result.changed).toBe(false);
    expect(result.notificationId).toBeNull();

    const artifacts =
      await readGrowthSkillMutationArtifacts(
        fixture,
        request.mutationId,
      );

    expect(artifacts.notification.exists)
      .toBe(false);

    expect(artifacts.activity.exists)
      .toBe(false);

    expect(artifacts.relationshipReceipt.exists)
      .toBe(true);

    expect(artifacts.growthReceipt.exists)
      .toBe(true);

    expect(await fixture.readCanonical())
      .toEqual(fixture.canonical);
  });

  it("keeps derived metadata out of the reported changed fields", async () => {
    const fixture =
      await createGrowthSkillMutationFixture();

    const request = fixture.createRequest({
      title: "Derived metadata verification",
    });

    const result = await fixture.execute(request);

    const updated =
      await fixture.readCanonical();

    expect(updated.normalizedTitle)
      .toBe("derived metadata verification");

    expect(updated.version)
      .toBe(fixture.canonical.version + 1);

    expect(updated.updatedAt)
      .toBe(result.completedAt);

    const artifacts =
      await readGrowthSkillMutationArtifacts(
        fixture,
        request.mutationId,
      );

    for (const snapshot of [
      artifacts.notification,
      artifacts.activity,
    ]) {
      expect(snapshot.data()?.change)
        .toEqual({
          actionLabel: "Updated Skill configuration",
          resourceTitle: updated.title,
          changedFields: ["title"],
        });
    }
  });
});

/* =========================================================
   Collaborative Skill forced transaction rollback
========================================================= */

type GrowthSkillRollbackStage =
  | "before-apply"
  | "after-apply"
  | "before-growth-receipt"
  | "after-growth-receipt";

async function createGrowthSkillRollbackFixture(
  failureStage: GrowthSkillRollbackStage,
) {
  const fixture =
    await createGrowthSkillActivityFixture();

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

  type MutationAdapter = typeof growthSkillConfigurationAdapter;

  const failureMessage =
    `Forced Growth rollback: ${failureStage}`;

  let failureCount = 0;

  function fail(): never {
    failureCount += 1;
    throw new Error(failureMessage);
  }

  const failingAdapter: MutationAdapter = {
    definition:
      growthSkillConfigurationAdapter.definition,

    validatePayload(payload) {
      return growthSkillConfigurationAdapter
        .validatePayload(payload);
    },

    async prepareMutation(
      transaction,
      context,
      payload,
    ) {
      const prepared =
        await growthSkillConfigurationAdapter
          .prepareMutation(
            transaction,
            context,
            payload,
          );

      return {
        outcome: prepared.outcome,

        apply(targetTransaction) {
          if (failureStage === "before-apply") {
            fail();
          }

          prepared.apply(targetTransaction);

          if (failureStage === "after-apply") {
            fail();
          }
        },

        persistReceipt(targetTransaction) {
          if (
            failureStage === "before-growth-receipt"
          ) {
            fail();
          }

          if (!prepared.persistReceipt) {
            throw new Error(
              "Expected canonical Growth receipt persistence.",
            );
          }

          prepared.persistReceipt(
            targetTransaction,
          );

          if (
            failureStage === "after-growth-receipt"
          ) {
            fail();
          }
        },
      };
    },
  };

  const failingOperations =
    createCollaborativeOperationRegistry(
      fixture.resources.registry,
      [failingAdapter],
    );

  function executeWithFailure(
    request: ReturnType<typeof fixture.createRequest>,
  ) {
    return executeCollaborativeMutation(
      fixture.collaborator.uid,
      request,
      {
        resources: fixture.resources,
        operations: failingOperations,
      },
    );
  }

  return {
    ...fixture,
    executeWithFailure,
    failureMessage,
    getFailureCount: () => failureCount,
  };
}

describe("Growth collaborative Skill forced transaction rollback", () => {
  it.each([
    "before-apply",
    "after-apply",
    "before-growth-receipt",
    "after-growth-receipt",
  ] as const)(
    "rolls back every mutation artifact when failure occurs at %s",
    async (failureStage) => {
      const fixture =
        await createGrowthSkillRollbackFixture(
          failureStage,
        );

      const request = fixture.createRequest({
        title: "This update must roll back",
        description: "This description must roll back",
      });

      const before =
        await readGrowthSkillMutationArtifacts(
          fixture,
          request.mutationId,
        );

      for (const snapshot of [
        before.notification,
        before.activity,
        before.relationshipReceipt,
        before.growthReceipt,
      ]) {
        expect(snapshot.exists).toBe(false);
      }

      await expect(
        fixture.executeWithFailure(request),
      ).rejects.toThrow(
        fixture.failureMessage,
      );

      expect(fixture.getFailureCount())
        .toBeGreaterThan(0);

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);

      expect(await fixture.readEffects())
        .toEqual(fixture.baseline);

      const after =
        await readGrowthSkillMutationArtifacts(
          fixture,
          request.mutationId,
        );

      for (const snapshot of [
        after.notification,
        after.activity,
        after.relationshipReceipt,
        after.growthReceipt,
      ]) {
        expect(snapshot.exists).toBe(false);
      }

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
    },
  );

  it.each([
    "before-growth-receipt",
    "after-growth-receipt",
  ] as const)(
    "rolls back unchanged mutation receipts when failure occurs at %s",
    async (failureStage) => {
      const fixture =
        await createGrowthSkillRollbackFixture(
          failureStage,
        );

      const request = fixture.createRequest({
        title: fixture.canonical.title,
      });

      await expect(
        fixture.executeWithFailure(request),
      ).rejects.toThrow(
        fixture.failureMessage,
      );

      expect(fixture.getFailureCount())
        .toBeGreaterThan(0);

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);

      expect(await fixture.readEffects())
        .toEqual(fixture.baseline);

      const artifacts =
        await readGrowthSkillMutationArtifacts(
          fixture,
          request.mutationId,
        );

      for (const snapshot of [
        artifacts.notification,
        artifacts.activity,
        artifacts.relationshipReceipt,
        artifacts.growthReceipt,
      ]) {
        expect(snapshot.exists).toBe(false);
      }
    },
  );

  it("allows the same mutation ID to succeed after a complete rollback", async () => {
    const fixture =
      await createGrowthSkillRollbackFixture(
        "after-growth-receipt",
      );

    const request = fixture.createRequest({
      title: "Recovered atomic Skill update",
    });

    await expect(
      fixture.executeWithFailure(request),
    ).rejects.toThrow(
      fixture.failureMessage,
    );

    expect(await fixture.readCanonical())
      .toEqual(fixture.canonical);

    expect(await fixture.readEffects())
      .toEqual(fixture.baseline);

    const rolledBack =
      await readGrowthSkillMutationArtifacts(
        fixture,
        request.mutationId,
      );

    for (const snapshot of [
      rolledBack.notification,
      rolledBack.activity,
      rolledBack.relationshipReceipt,
      rolledBack.growthReceipt,
    ]) {
      expect(snapshot.exists).toBe(false);
    }

    const result = await fixture.execute(request);

    expect(result.changed).toBe(true);

    expect(await fixture.readCanonical())
      .toEqual({
        ...fixture.canonical,
        title: "Recovered atomic Skill update",
        normalizedTitle:
          "recovered atomic skill update",
        version: fixture.canonical.version + 1,
        updatedAt: result.completedAt,
      });

    const recovered =
      await readGrowthSkillMutationArtifacts(
        fixture,
        request.mutationId,
      );

    for (const snapshot of [
      recovered.notification,
      recovered.activity,
      recovered.relationshipReceipt,
      recovered.growthReceipt,
    ]) {
      expect(snapshot.exists).toBe(true);
    }

    expect(result.notificationId)
      .toBe(recovered.notificationId);

    const effects = await fixture.readEffects();

    expect(
      findNewGrowthEffectRecords(
        fixture.baseline.ownerNotifications,
        effects.ownerNotifications,
      ),
    ).toHaveLength(1);

    expect(
      findNewGrowthEffectRecords(
        fixture.baseline.ownerActivity,
        effects.ownerActivity,
      ),
    ).toHaveLength(1);

    const replay = await fixture.execute(request);

    expect(replay).toEqual(result);

    expect(await fixture.readEffects())
      .toEqual(effects);
  });

  it("preserves previously committed mutations when a later transaction fails", async () => {
    const fixture =
      await createGrowthSkillRollbackFixture(
        "after-growth-receipt",
      );

    const firstRequest = fixture.createRequest({
      title: "Previously committed Skill",
    });

    const first =
      await fixture.execute(firstRequest);

    expect(first.changed).toBe(true);

    const committedCanonical =
      await fixture.readCanonical();

    const committedEffects =
      await fixture.readEffects();

    const committedArtifacts =
      await readGrowthSkillMutationArtifacts(
        fixture,
        firstRequest.mutationId,
      );

    const secondRequest = fixture.createRequest(
      {
        title: "Failed subsequent update",
      },
      committedCanonical.version,
    );

    await expect(
      fixture.executeWithFailure(secondRequest),
    ).rejects.toThrow(
      fixture.failureMessage,
    );

    expect(await fixture.readCanonical())
      .toEqual(committedCanonical);

    expect(await fixture.readEffects())
      .toEqual(committedEffects);

    const preservedArtifacts =
      await readGrowthSkillMutationArtifacts(
        fixture,
        firstRequest.mutationId,
      );

    for (const key of [
      "notification",
      "activity",
      "relationshipReceipt",
      "growthReceipt",
    ] as const) {
      expect(preservedArtifacts[key].exists)
        .toBe(true);

      expect(preservedArtifacts[key].data())
        .toEqual(
          committedArtifacts[key].data(),
        );
    }

    const failedArtifacts =
      await readGrowthSkillMutationArtifacts(
        fixture,
        secondRequest.mutationId,
      );

    for (const snapshot of [
      failedArtifacts.notification,
      failedArtifacts.activity,
      failedArtifacts.relationshipReceipt,
      failedArtifacts.growthReceipt,
    ]) {
      expect(snapshot.exists).toBe(false);
    }

    expect(
      await fixture.execute(firstRequest),
    ).toEqual(first);
  });
});

/* =========================================================
   Collaborative Skill concurrency integrity
========================================================= */

describe("Growth collaborative Skill concurrency integrity", () => {
  it("applies simultaneous identical requests exactly once", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const request = fixture.createRequest({
      title: "Concurrent identical Skill update",
    });

    const results = await Promise.all([
      fixture.execute(request),
      fixture.execute(request),
      fixture.execute(request),
    ]);

    const first = results[0];

    expect(first.changed).toBe(true);

    for (const result of results) {
      expect(result).toEqual(first);
    }

    expect(await fixture.readCanonical())
      .toEqual({
        ...fixture.canonical,
        title: "Concurrent identical Skill update",
        normalizedTitle:
          "concurrent identical skill update",
        version: fixture.canonical.version + 1,
        updatedAt: first.completedAt,
      });

    const effects = await fixture.readEffects();

    expect(
      findNewGrowthEffectRecords(
        fixture.baseline.ownerNotifications,
        effects.ownerNotifications,
      ),
    ).toHaveLength(1);

    expect(
      findNewGrowthEffectRecords(
        fixture.baseline.ownerActivity,
        effects.ownerActivity,
      ),
    ).toHaveLength(1);

    const artifacts =
      await readGrowthSkillMutationArtifacts(
        fixture,
        request.mutationId,
      );

    for (const snapshot of [
      artifacts.notification,
      artifacts.activity,
      artifacts.relationshipReceipt,
      artifacts.growthReceipt,
    ]) {
      expect(snapshot.exists).toBe(true);
    }

    expect(artifacts.relationshipReceipt.data())
      .toMatchObject({ result: first });

    expect(artifacts.growthReceipt.data())
      .toMatchObject({
        result: {
          entityId: fixture.skillId,
          version: fixture.canonical.version + 1,
          changed: true,
        },
      });
  });

  it("replays simultaneous identical no-op requests without creating effects", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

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

    const artifacts =
      await readGrowthSkillMutationArtifacts(
        fixture,
        request.mutationId,
      );

    expect(artifacts.notification.exists)
      .toBe(false);

    expect(artifacts.activity.exists)
      .toBe(false);

    expect(artifacts.relationshipReceipt.exists)
      .toBe(true);

    expect(artifacts.growthReceipt.exists)
      .toBe(true);
  });

  it("allows only one competing mutation against the same canonical version", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const requests = [
      fixture.createRequest({
        title: "Concurrent candidate one",
      }),
      fixture.createRequest({
        title: "Concurrent candidate two",
      }),
      fixture.createRequest({
        title: "Concurrent candidate three",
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
    ).toHaveLength(2);

    const winnerIndex = results.findIndex(
      (result) => result.status === "fulfilled",
    );

    const winner = results[winnerIndex];

    if (winner.status !== "fulfilled") {
      throw new Error(
        "Expected a successful concurrent mutation.",
      );
    }

    const winningRequest = requests[winnerIndex];

    const winningTitle =
      winningRequest.payload.updates.title!;

    expect(winner.value.changed).toBe(true);

    expect(await fixture.readCanonical())
      .toEqual({
        ...fixture.canonical,
        title: winningTitle,
        normalizedTitle:
          winningTitle.toLowerCase(),
        version: fixture.canonical.version + 1,
        updatedAt: winner.value.completedAt,
      });

    for (const [index, request] of requests.entries()) {
      const artifacts =
        await readGrowthSkillMutationArtifacts(
          fixture,
          request.mutationId,
        );

      const shouldExist = index === winnerIndex;

      for (const snapshot of [
        artifacts.notification,
        artifacts.activity,
        artifacts.relationshipReceipt,
        artifacts.growthReceipt,
      ]) {
        expect(snapshot.exists)
          .toBe(shouldExist);
      }
    }

    const effects = await fixture.readEffects();

    expect(
      findNewGrowthEffectRecords(
        fixture.baseline.ownerNotifications,
        effects.ownerNotifications,
      ),
    ).toHaveLength(1);

    expect(
      findNewGrowthEffectRecords(
        fixture.baseline.ownerActivity,
        effects.ownerActivity,
      ),
    ).toHaveLength(1);
  });

  it("prevents simultaneous conflicting payloads from sharing a mutation ID", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const mutationId = randomUUID();

    const requests = [
      fixture.createRequest(
        { title: "Conflicting candidate one" },
        fixture.canonical.version,
        mutationId,
      ),
      fixture.createRequest(
        { title: "Conflicting candidate two" },
        fixture.canonical.version,
        mutationId,
      ),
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
      throw new Error(
        "Expected a successful mutation.",
      );
    }

    const winningRequest = requests[winnerIndex];

    const losingRequest =
      requests[winnerIndex === 0 ? 1 : 0];

    const canonical =
      await fixture.readCanonical();

    expect(canonical.title)
      .toBe(winningRequest.payload.updates.title);

    expect(canonical.version)
      .toBe(fixture.canonical.version + 1);

    expect(
      await fixture.execute(winningRequest),
    ).toEqual(winner.value);

    await expect(
      fixture.execute(losingRequest),
    ).rejects.toThrow();

    expect(await fixture.readCanonical())
      .toEqual(canonical);

    const effects = await fixture.readEffects();

    expect(
      findNewGrowthEffectRecords(
        fixture.baseline.ownerNotifications,
        effects.ownerNotifications,
      ),
    ).toHaveLength(1);

    expect(
      findNewGrowthEffectRecords(
        fixture.baseline.ownerActivity,
        effects.ownerActivity,
      ),
    ).toHaveLength(1);

    const artifacts =
      await readGrowthSkillMutationArtifacts(
        fixture,
        mutationId,
      );

    expect(artifacts.relationshipReceipt.data())
      .toMatchObject({
        result: winner.value,
      });

    expect(artifacts.growthReceipt.data())
      .toMatchObject({
        result: {
          entityId: fixture.skillId,
          version: canonical.version,
          changed: true,
        },
      });
  });

  it("prevents lost updates when title and description changes compete", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const requests = [
      fixture.createRequest({
        title: "Concurrent title change",
      }),
      fixture.createRequest({
        description: "Concurrent description change",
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

    const winnerIndex = results.findIndex(
      (result) => result.status === "fulfilled",
    );

    const intermediate =
      await fixture.readCanonical();

    expect(intermediate.version)
      .toBe(fixture.canonical.version + 1);

    if (winnerIndex === 0) {
      expect(intermediate.title)
        .toBe("Concurrent title change");

      expect(intermediate.description)
        .toBe(fixture.canonical.description);
    } else {
      expect(intermediate.title)
        .toBe(fixture.canonical.title);

      expect(intermediate.description)
        .toBe("Concurrent description change");
    }

    const losingRequest =
      requests[winnerIndex === 0 ? 1 : 0];

    const rejectedArtifacts =
      await readGrowthSkillMutationArtifacts(
        fixture,
        losingRequest.mutationId,
      );

    for (const snapshot of [
      rejectedArtifacts.notification,
      rejectedArtifacts.activity,
      rejectedArtifacts.relationshipReceipt,
      rejectedArtifacts.growthReceipt,
    ]) {
      expect(snapshot.exists).toBe(false);
    }

    const retry = fixture.createRequest(
      losingRequest.payload.updates,
      intermediate.version,
      losingRequest.mutationId,
    );

    const recovered =
      await fixture.execute(retry);

    expect(recovered.changed).toBe(true);

    expect(await fixture.readCanonical())
      .toEqual({
        ...fixture.canonical,
        title: "Concurrent title change",
        normalizedTitle: "concurrent title change",
        description: "Concurrent description change",
        version: fixture.canonical.version + 2,
        updatedAt: recovered.completedAt,
      });

    const effects = await fixture.readEffects();

    expect(
      findNewGrowthEffectRecords(
        fixture.baseline.ownerNotifications,
        effects.ownerNotifications,
      ),
    ).toHaveLength(2);

    expect(
      findNewGrowthEffectRecords(
        fixture.baseline.ownerActivity,
        effects.ownerActivity,
      ),
    ).toHaveLength(2);
  });

  it("preserves canonical state during simultaneous independent no-op mutations", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const requests = [
      fixture.createRequest({
        title: fixture.canonical.title,
      }),
      fixture.createRequest({
        description: fixture.canonical.description,
      }),
      fixture.createRequest({
        title: fixture.canonical.title,
        description: fixture.canonical.description,
      }),
    ];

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
    }

    expect(await fixture.readCanonical())
      .toEqual(fixture.canonical);

    expect(await fixture.readEffects())
      .toEqual(fixture.baseline);

    for (const request of requests) {
      const artifacts =
        await readGrowthSkillMutationArtifacts(
          fixture,
          request.mutationId,
        );

      expect(artifacts.notification.exists)
        .toBe(false);

      expect(artifacts.activity.exists)
        .toBe(false);

      expect(artifacts.relationshipReceipt.exists)
        .toBe(true);

      expect(artifacts.growthReceipt.exists)
        .toBe(true);

      expect(artifacts.growthReceipt.data())
        .toMatchObject({
          result: {
            entityId: fixture.skillId,
            version: fixture.canonical.version,
            changed: false,
          },
        });
    }
  });
});

/* =========================================================
   Collaborative Skill authorization lifecycle integrity
========================================================= */

async function assertGrowthSkillMutationDenied(
  fixture: Awaited<
    ReturnType<typeof createGrowthSkillActivityFixture>
  >,
  request: ReturnType<typeof fixture.createRequest>,
  expectedCode?: string,
) {
  const canonical = await fixture.readCanonical();
  const effects = await fixture.readEffects();

  if (expectedCode) {
    await expect(
      fixture.execute(request),
    ).rejects.toMatchObject({
      code: expectedCode,
    });
  } else {
    await expect(
      fixture.execute(request),
    ).rejects.toThrow();
  }

  expect(await fixture.readCanonical())
    .toEqual(canonical);

  expect(await fixture.readEffects())
    .toEqual(effects);

  const artifacts =
    await readGrowthSkillMutationArtifacts(
      fixture,
      request.mutationId,
    );

  for (const snapshot of [
    artifacts.notification,
    artifacts.activity,
    artifacts.relationshipReceipt,
    artifacts.growthReceipt,
  ]) {
    expect(snapshot.exists).toBe(false);
  }
}

describe("Growth collaborative Skill authorization lifecycle", () => {
  it("rejects new mutations after sharing is revoked", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const {
      revokeOwnedSharingGrant,
    } = await import(
      "../sharing/sharingGrantMutations"
    );

    const revoked = await revokeOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: fixture.grant.id,
        expectedRevision: fixture.grant.revision,
      },
    );

    expect(revoked.status).toBe("revoked");

    await assertGrowthSkillMutationDenied(
      fixture,
      fixture.createRequest({
        title: "Revoked sharing mutation",
      }),
      "NOT_FOUND",
    );
  });

  it("rejects mutations after collaboration is downgraded to read-only sharing", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const {
      updateOwnedSharingGrant,
    } = await import(
      "../sharing/sharingGrantMutations"
    );

    const updated = await updateOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: fixture.grant.id,
        expectedRevision: fixture.grant.revision,
        mode: "shared",
        capabilities: [],
      },
      fixture.resources,
    );

    expect(updated.capabilities).toEqual([]);

    const request = fixture.createRequest({
      title: "Read-only sharing mutation",
    });

    await assertGrowthSkillMutationDenied(
      fixture,
      {
        ...request,
        expectedGrantRevision: updated.revision,
      },
    );
  });

  it("rejects new mutations after the owner disconnects", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const {
      disconnectOwnedConnection,
    } = await import(
      "../connections/disconnectConnection"
    );

    await disconnectOwnedConnection(
      fixture.owner.uid,
      {
        connectionId:
          fixture.connection.connectionId,
      },
    );

    await assertGrowthSkillMutationDenied(
      fixture,
      fixture.createRequest({
        title: "Disconnected owner mutation",
      }),
      "NOT_FOUND",
    );
  });

  it("rejects new mutations after the collaborator disconnects", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const {
      disconnectOwnedConnection,
    } = await import(
      "../connections/disconnectConnection"
    );

    await disconnectOwnedConnection(
      fixture.collaborator.uid,
      {
        connectionId:
          fixture.connection.connectionId,
      },
    );

    await assertGrowthSkillMutationDenied(
      fixture,
      fixture.createRequest({
        title: "Disconnected collaborator mutation",
      }),
      "NOT_FOUND",
    );
  });

  it("requires the current grant revision after sharing is restored", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const {
      revokeOwnedSharingGrant,
      reshareOwnedGrant,
    } = await import(
      "../sharing/sharingGrantMutations"
    );

    const revoked = await revokeOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: fixture.grant.id,
        expectedRevision: fixture.grant.revision,
      },
    );

    const restored = await reshareOwnedGrant(
      fixture.owner.uid,
      {
        grantId: fixture.grant.id,
        expectedRevision: revoked.revision,
        mode: "collaborative",
        capabilities: ["configuration.edit"],
      },
      fixture.resources,
    );

    expect(restored.status).toBe("active");

    expect(restored.revision)
      .toBeGreaterThan(fixture.grant.revision);

    const stale = fixture.createRequest({
      title: "Restored collaboration update",
    });

    await assertGrowthSkillMutationDenied(
      fixture,
      stale,
      "CONFLICT",
    );

    const current = {
      ...stale,
      expectedGrantRevision: restored.revision,
    };

    const result = await fixture.execute(current);

    expect(result.changed).toBe(true);

    expect(await fixture.readCanonical())
      .toEqual({
        ...fixture.canonical,
        title: "Restored collaboration update",
        normalizedTitle:
          "restored collaboration update",
        version: fixture.canonical.version + 1,
        updatedAt: result.completedAt,
      });
  });

  it("rejects new mutations against an archived canonical Skill", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const archiveRequest =
      GROWTH_SKILL_REQUEST_SCHEMAS[
        "skill.archiveSkill"
      ].parse({
        operationId: randomUUID(),
        operationType: "skill.archiveSkill",
        payload: {
          entityId: fixture.skillId,
          expectedVersion: fixture.canonical.version,
        },
      });

    await fixture.database.runTransaction(
      (transaction) =>
        executeGrowthSkillDefinition(
          {
            database: fixture.database,
            transaction,
            userId: fixture.owner.uid,
            timestamp: new Date().toISOString(),
          },
          archiveRequest,
          () => {
            throw new Error(
              "Unexpected Skill allocation.",
            );
          },
        ),
    );

    const archived =
      await fixture.readCanonical();

    expect(archived.archivedAt).toBeTruthy();

    await assertGrowthSkillMutationDenied(
      fixture,
      fixture.createRequest(
        {
          title: "Archived Skill mutation",
        },
        archived.version,
      ),
    );
  });

  it("preserves previously committed artifacts after sharing is revoked", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const {
      revokeOwnedSharingGrant,
    } = await import(
      "../sharing/sharingGrantMutations"
    );

    const request = fixture.createRequest({
      title: "Previously authorized Skill update",
    });

    const result = await fixture.execute(request);

    const committed =
      await readGrowthSkillMutationArtifacts(
        fixture,
        request.mutationId,
      );

    await revokeOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: fixture.grant.id,
        expectedRevision: fixture.grant.revision,
      },
    );

    const canonical =
      await fixture.readCanonical();

    await assertGrowthSkillMutationDenied(
      fixture,
      fixture.createRequest(
        {
          title: "Unauthorized subsequent update",
        },
        canonical.version,
      ),
      "NOT_FOUND",
    );

    const preserved =
      await readGrowthSkillMutationArtifacts(
        fixture,
        request.mutationId,
      );

    for (const key of [
      "notification",
      "activity",
      "relationshipReceipt",
      "growthReceipt",
    ] as const) {
      expect(preserved[key].exists).toBe(true);

      expect(preserved[key].data())
        .toEqual(committed[key].data());
    }

    expect(preserved.relationshipReceipt.data())
      .toMatchObject({ result });
  });
});

/* =========================================================
   Owner and collaborator concurrency integrity
========================================================= */

async function executeOwnerSkillConfiguration(
  fixture: Awaited<
    ReturnType<typeof createGrowthSkillMutationFixture>
  >,
  changes: {
    title?: string;
    description?: string | null;
  },
  expectedVersion: number,
) {
  const request =
    GROWTH_SKILL_REQUEST_SCHEMAS[
      "skill.updateSkill"
    ].parse({
      operationId: randomUUID(),
      operationType: "skill.updateSkill",
      payload: {
        entityId: fixture.skillId,
        expectedVersion,
        changes,
      },
    });

  return fixture.database.runTransaction(
    (transaction) =>
      executeGrowthSkillDefinition(
        {
          database: fixture.database,
          transaction,
          userId: fixture.owner.uid,
          timestamp: new Date().toISOString(),
        },
        request,
        () => {
          throw new Error(
            "Unexpected Skill allocation.",
          );
        },
      ),
  );
}

describe("Growth Skill owner and collaborator concurrency", () => {
  it("rejects a stale collaborator mutation after an owner update", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const request = fixture.createRequest({
      title: "Stale collaborator title",
    });

    const ownerResult =
      await executeOwnerSkillConfiguration(
        fixture,
        {
          title: "Updated by the owner",
        },
        fixture.canonical.version,
      );

    expect(ownerResult.changed).toBe(true);

    await assertGrowthSkillMutationDenied(
      fixture,
      request,
    );

    const canonical =
      await fixture.readCanonical();

    expect(canonical.title)
      .toBe("Updated by the owner");

    expect(canonical.version)
      .toBe(fixture.canonical.version + 1);
  });

  it("rejects a stale owner mutation after a collaborator update", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    await fixture.execute(
      fixture.createRequest({
        title: "Updated by the collaborator",
      }),
    );

    const canonical =
      await fixture.readCanonical();

    const effects =
      await fixture.readEffects();

    await expect(
      executeOwnerSkillConfiguration(
        fixture,
        {
          title: "Stale owner update",
        },
        fixture.canonical.version,
      ),
    ).rejects.toThrow();

    expect(await fixture.readCanonical())
      .toEqual(canonical);

    expect(await fixture.readEffects())
      .toEqual(effects);
  });

  it("allows only one competing owner or collaborator mutation at the same version", async () => {
    const fixture =
      await createGrowthSkillActivityFixture();

    const request = fixture.createRequest({
      description: "Concurrent collaborator description",
    });

    const [owner, collaborator] =
      await Promise.allSettled([
        executeOwnerSkillConfiguration(
          fixture,
          {
            title: "Concurrent owner title",
          },
          fixture.canonical.version,
        ),
        fixture.execute(request),
      ]);

    expect(
      [owner, collaborator].filter(
        (result) => result.status === "fulfilled",
      ),
    ).toHaveLength(1);

    const intermediate =
      await fixture.readCanonical();

    expect(intermediate.version)
      .toBe(fixture.canonical.version + 1);

    const artifacts =
      await readGrowthSkillMutationArtifacts(
        fixture,
        request.mutationId,
      );

    if (owner.status === "fulfilled") {
      expect(intermediate.title)
        .toBe("Concurrent owner title");

      expect(intermediate.description)
        .toBe(fixture.canonical.description);

      for (const snapshot of [
        artifacts.notification,
        artifacts.activity,
        artifacts.relationshipReceipt,
        artifacts.growthReceipt,
      ]) {
        expect(snapshot.exists).toBe(false);
      }

      await fixture.execute(
        fixture.createRequest(
          request.payload.updates,
          intermediate.version,
          request.mutationId,
        ),
      );
    } else {
      expect(intermediate.title)
        .toBe(fixture.canonical.title);

      expect(intermediate.description)
        .toBe("Concurrent collaborator description");

      for (const snapshot of [
        artifacts.notification,
        artifacts.activity,
        artifacts.relationshipReceipt,
        artifacts.growthReceipt,
      ]) {
        expect(snapshot.exists).toBe(true);
      }

      await executeOwnerSkillConfiguration(
        fixture,
        {
          title: "Concurrent owner title",
        },
        intermediate.version,
      );
    }

    const final =
      await fixture.readCanonical();

    expect(final).toEqual({
      ...fixture.canonical,
      title: "Concurrent owner title",
      normalizedTitle: "concurrent owner title",
      description: "Concurrent collaborator description",
      version: fixture.canonical.version + 2,
      updatedAt: final.updatedAt,
    });

    const effects =
      await fixture.readEffects();

    expect(
      findNewGrowthEffectRecords(
        fixture.baseline.ownerNotifications,
        effects.ownerNotifications,
      ),
    ).toHaveLength(1);

    expect(
      findNewGrowthEffectRecords(
        fixture.baseline.ownerActivity,
        effects.ownerActivity,
      ),
    ).toHaveLength(1);
  });
});

/* =========================================================
   Collaborative Skill commit-time atomicity
========================================================= */

describe("Growth collaborative Skill commit-time atomicity", () => {
  it.each([
    "notification",
    "activity",
  ] as const)(
    "rolls back the entire mutation when the %s document already exists",
    async (collisionTarget) => {
      const fixture =
        await createGrowthSkillActivityFixture();

      const request = fixture.createRequest({
        title: "Commit collision Skill update",
        description: "Must not persist during collision",
      });

      const initial =
        await readGrowthSkillMutationArtifacts(
          fixture,
          request.mutationId,
        );

      for (const snapshot of [
        initial.notification,
        initial.activity,
        initial.relationshipReceipt,
        initial.growthReceipt,
      ]) {
        expect(snapshot.exists).toBe(false);
      }

      const collisionReference =
        initial[collisionTarget].ref;

      const sentinel = {
        collisionMarker: randomUUID(),
        preserved: true,
      };

      await collisionReference.create(sentinel);

      const baselineEffects =
        await fixture.readEffects();

      const baselineCanonical =
        await fixture.readCanonical();

      await expect(
        fixture.execute(request),
      ).rejects.toThrow();

      expect(await fixture.readCanonical())
        .toEqual(baselineCanonical);

      expect(await fixture.readEffects())
        .toEqual(baselineEffects);

      const failed =
        await readGrowthSkillMutationArtifacts(
          fixture,
          request.mutationId,
        );

      expect(failed[collisionTarget].exists)
        .toBe(true);

      expect(failed[collisionTarget].data())
        .toEqual(sentinel);

      const otherTarget =
        collisionTarget === "notification"
          ? "activity"
          : "notification";

      expect(failed[otherTarget].exists)
        .toBe(false);

      expect(failed.relationshipReceipt.exists)
        .toBe(false);

      expect(failed.growthReceipt.exists)
        .toBe(false);

      await collisionReference.delete();

      expect(await fixture.readEffects())
        .toEqual(fixture.baseline);

      const recovered =
        await fixture.execute(request);

      expect(recovered.changed).toBe(true);

      expect(await fixture.readCanonical())
        .toEqual({
          ...fixture.canonical,
          title: "Commit collision Skill update",
          normalizedTitle:
            "commit collision skill update",
          description:
            "Must not persist during collision",
          version: fixture.canonical.version + 1,
          updatedAt: recovered.completedAt,
        });

      const committed =
        await readGrowthSkillMutationArtifacts(
          fixture,
          request.mutationId,
        );

      for (const snapshot of [
        committed.notification,
        committed.activity,
        committed.relationshipReceipt,
        committed.growthReceipt,
      ]) {
        expect(snapshot.exists).toBe(true);
      }

      expect(committed[collisionTarget].data())
        .not.toEqual(sentinel);

      const committedEffects =
        await fixture.readEffects();

      expect(
        findNewGrowthEffectRecords(
          fixture.baseline.ownerNotifications,
          committedEffects.ownerNotifications,
        ),
      ).toHaveLength(1);

      expect(
        findNewGrowthEffectRecords(
          fixture.baseline.ownerActivity,
          committedEffects.ownerActivity,
        ),
      ).toHaveLength(1);

      expect(await fixture.execute(request))
        .toEqual(recovered);

      expect(await fixture.readEffects())
        .toEqual(committedEffects);
    },
  );

  it.each([
    "changed",
    "unchanged",
  ] as const)(
    "preserves all state when an existing Growth receipt blocks a %s mutation",
    async (mutationKind) => {
      const fixture =
        await createGrowthSkillActivityFixture();

      const request = fixture.createRequest({
        title:
          mutationKind === "changed"
            ? "Blocked Growth receipt update"
            : fixture.canonical.title,
      });

      const initial =
        await readGrowthSkillMutationArtifacts(
          fixture,
          request.mutationId,
        );

      expect(initial.growthReceipt.exists)
        .toBe(false);

      const sentinel = {
        collisionMarker: randomUUID(),
        preserved: true,
      };

      await initial.growthReceipt.ref.create(
        sentinel,
      );

      await expect(
        fixture.execute(request),
      ).rejects.toThrow();

      expect(await fixture.readCanonical())
        .toEqual(fixture.canonical);

      expect(await fixture.readEffects())
        .toEqual(fixture.baseline);

      const failed =
        await readGrowthSkillMutationArtifacts(
          fixture,
          request.mutationId,
        );

      expect(failed.growthReceipt.data())
        .toEqual(sentinel);

      expect(failed.relationshipReceipt.exists)
        .toBe(false);

      expect(failed.notification.exists)
        .toBe(false);

      expect(failed.activity.exists)
        .toBe(false);

      await initial.growthReceipt.ref.delete();

      const recovered =
        await fixture.execute(request);

      expect(recovered.changed)
        .toBe(mutationKind === "changed");

      const committed =
        await readGrowthSkillMutationArtifacts(
          fixture,
          request.mutationId,
        );

      expect(committed.growthReceipt.exists)
        .toBe(true);

      expect(committed.relationshipReceipt.exists)
        .toBe(true);

      expect(committed.notification.exists)
        .toBe(mutationKind === "changed");

      expect(committed.activity.exists)
        .toBe(mutationKind === "changed");

      expect(committed.growthReceipt.data())
        .toMatchObject({
          result: {
            entityId: fixture.skillId,
            version:
              fixture.canonical.version +
              Number(mutationKind === "changed"),
            changed: mutationKind === "changed",
          },
        });

      const canonical =
        await fixture.readCanonical();

      expect(canonical.version)
        .toBe(
          fixture.canonical.version +
          Number(mutationKind === "changed"),
        );

      if (mutationKind === "unchanged") {
        expect(canonical)
          .toEqual(fixture.canonical);

        expect(await fixture.readEffects())
          .toEqual(fixture.baseline);
      }

      expect(await fixture.execute(request))
        .toEqual(recovered);
    },
  );
});
