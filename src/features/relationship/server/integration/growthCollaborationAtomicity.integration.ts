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
