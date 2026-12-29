import { beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";
import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";
import {
  growthAdminDocument,
  growthAdminOperationReceiptDocument,
} from "@/lib/firebase/growthAdminReferences";
import { executeGrowthLearningMutation } from "@/features/growth/server/learning/executeMutation";
import { executeGrowthPathMutation } from "@/features/growth/server/paths/executeMutation";

import {
  assertRelationshipIntegrationEnvironment,
  createAccount,
  createConnectedAccounts,
} from "./support/integrationAccounts";
import { createProductionRelationshipRegistries } from "../resources/productionRegistry";
import { createOwnedSharingGrant } from "../sharing/sharingGrantMutations";
import { executeCollaborativeMutation } from "../collaboration/executeCollaborativeMutation";
import { createGrowthCollaborativeMutationIdentity } from "../collaboration/growth/growthMutationIdentity";
import {
  createCollaborativeActivityId,
  createCollaborativeNotificationId,
  createCollaborativeReceiptId,
} from "../collaboration/mutationIdentity";

beforeAll(() => assertRelationshipIntegrationEnvironment());

type ResourceType = "learning-item" | "path";

async function createCanonicalResource(
  ownerUserId: string,
  resourceType: ResourceType,
) {
  const database = getFirebaseAdminFirestore();
  const operationId = randomUUID();
  const dependencies = {
    database,
    createTimestamp: () => new Date().toISOString(),
  };

  if (resourceType === "learning-item") {
    const result = await executeGrowthLearningMutation({
      userId: ownerUserId,
      request: {
        operationId,
        operationType: "learning.createItem",
        payload: {
          title: "Collaborative Learning",
          description: "Learning description",
          type: "course",
          notes: "Owner-only learning notes",
          favorite: true,
        },
      },
    }, dependencies);

    return {
      resource: {
        module: "growth" as const,
        resourceType,
        resourceId: result.entityId,
        ownerUserId,
      },
      result,
      reference: growthAdminDocument(
        database,
        ownerUserId,
        COLLECTIONS.GROWTH_LEARNING_ITEMS,
        result.entityId,
      ),
    };
  }

  const result = await executeGrowthPathMutation({
    userId: ownerUserId,
    request: {
      operationId,
      operationType: "path.createPath",
      payload: {
        title: "Collaborative Development Path",
        description: "Path description",
        notes: "Owner-only path notes",
        favorite: true,
      },
    },
  }, dependencies);

  return {
    resource: {
      module: "growth" as const,
      resourceType,
      resourceId: result.entityId,
      ownerUserId,
    },
    result,
    reference: growthAdminDocument(
      database,
      ownerUserId,
      COLLECTIONS.GROWTH_PATHS,
      result.entityId,
    ),
  };
}

async function createCanonicalLearningUnit(
  ownerUserId: string,
  learningItemId: string,
) {
  const database = getFirebaseAdminFirestore();
  const result = await executeGrowthLearningMutation({
    userId: ownerUserId,
    request: {
      operationId: randomUUID(),
      operationType: "learning.createUnit",
      payload: {
        learningItemId,
        title: "Existing Learning Unit",
        description: "Existing unit description",
        notes: "Owner-only unit notes",
        order: 0,
        estimatedDurationMs: 900000,
      },
    },
  }, {
    database,
    createTimestamp: () => new Date().toISOString(),
  });

  return result.entityId;
}

async function createCanonicalPathStep(
  ownerUserId: string,
  pathId: string,
  expectedPathVersion: number,
  title = "Existing Path Step",
) {
  const database = getFirebaseAdminFirestore();
  const result = await executeGrowthPathMutation({
    userId: ownerUserId,
    request: {
      operationId: randomUUID(),
      operationType: "path.createStep",
      payload: {
        pathId,
        expectedPathVersion,
        title,
        description: "Existing step description",
        notes: "Owner-only step notes",
        dependencyIds: [],
        skillIds: [],
        learningItemIds: [],
        practiceSessionIds: [],
      },
    },
  }, {
    database,
    createTimestamp: () => new Date().toISOString(),
  });

  return result.entityId;
}

async function createFixture(
  resourceType: ResourceType,
  withChild = false,
) {
  const owner = await createAccount();
  const collaborator = await createAccount();
  const outsider = await createAccount();
  const connection = await createConnectedAccounts(owner, collaborator);
  const canonical = await createCanonicalResource(owner.uid, resourceType);
  let childId: string | undefined;

  if (withChild && resourceType === "learning-item") {
    childId = await createCanonicalLearningUnit(
      owner.uid,
      canonical.resource.resourceId,
    );
  }

  if (withChild && resourceType === "path") {
    childId = await createCanonicalPathStep(
      owner.uid,
      canonical.resource.resourceId,
      canonical.result.version,
    );

    const database = getFirebaseAdminFirestore();
    const path = (await canonical.reference.get()).data();
    await executeGrowthPathMutation({
      userId: owner.uid,
      request: {
        operationId: randomUUID(),
        operationType: "path.setStatus",
        payload: {
          entityId: canonical.resource.resourceId,
          expectedVersion: path?.version,
          status: "active",
        },
      },
    }, {
      database,
      createTimestamp: () => new Date().toISOString(),
    });
  }

  const registries = createProductionRelationshipRegistries();
  const capabilities = resourceType === "learning-item"
    ? ["configuration.edit", "progress.edit", "children.manage", "children.progress"]
    : ["configuration.edit", "children.manage", "children.progress"];
  const grant = await createOwnedSharingGrant(
    owner.uid,
    {
      relationshipId: connection.relationshipId,
      resource: canonical.resource,
      mode: "collaborative",
      capabilities,
    },
    registries.resources,
  );
  const currentVersion = (await canonical.reference.get()).data()?.version as number;

  function request(
    operation: string,
    payload: unknown,
    mutationId = randomUUID(),
    expectedGrantRevision = grant.revision,
  ) {
    return {
      mutationId,
      grantId: grant.id,
      expectedGrantRevision,
      resource: canonical.resource,
      operation,
      payload,
    };
  }

  function execute(input: ReturnType<typeof request>, actor = collaborator.uid) {
    return executeCollaborativeMutation(actor, input, registries);
  }

  async function readArtifacts(mutationId: string) {
    const identity = createGrowthCollaborativeMutationIdentity({
      actorUserId: collaborator.uid,
      ownerUserId: owner.uid,
      mutationId,
    });
    const notificationId = createCollaborativeNotificationId(
      owner.uid,
      collaborator.uid,
      mutationId,
    );
    const activityId = createCollaborativeActivityId(
      collaborator.uid,
      mutationId,
    );
    const receiptId = createCollaborativeReceiptId(
      collaborator.uid,
      mutationId,
    );
    const database = getFirebaseAdminFirestore();
    const refs = {
      growth: growthAdminOperationReceiptDocument(
        database,
        owner.uid,
        identity.operationId,
      ),
      relationship: database.collection("relationshipCollaborativeMutationReceipts").doc(receiptId),
      notification: database.collection("users").doc(owner.uid).collection("notifications").doc(notificationId),
      activity: database.collection("users").doc(owner.uid).collection("collaborativeActivity").doc(activityId),
    };
    const entries = await Promise.all(
      Object.entries(refs).map(async ([key, ref]) => [key, await ref.get()] as const),
    );
    return Object.fromEntries(entries) as Record<keyof typeof refs, Awaited<ReturnType<typeof refs.growth.get>>>;
  }

  return {
    owner,
    collaborator,
    outsider,
    connection,
    canonical,
    childId,
    registries,
    grant,
    currentVersion,
    request,
    execute,
    readArtifacts,
  };
}

async function expectCommittedArtifacts(
  fixture: Awaited<ReturnType<typeof createFixture>>,
  mutationId: string,
  changed = true,
) {
  const artifacts = await fixture.readArtifacts(mutationId);
  expect(artifacts.growth.exists).toBe(true);
  expect(artifacts.relationship.exists).toBe(true);
  expect(artifacts.notification.exists).toBe(changed);
  expect(artifacts.activity.exists).toBe(changed);
}

async function expectNoArtifacts(
  fixture: Awaited<ReturnType<typeof createFixture>>,
  mutationId: string,
) {
  const artifacts = await fixture.readArtifacts(mutationId);
  for (const snapshot of Object.values(artifacts)) {
    expect(snapshot.exists).toBe(false);
  }
}

describe("production collaborative Learning operations", () => {
  it("executes configuration, progress and unit creation through the production registry", async () => {
    const configuration = await createFixture("learning-item");
    const configRequest = configuration.request("configuration.update", {
      expectedVersion: configuration.canonical.result.version,
      updates: { title: "Updated Learning" },
    });
    const configResult = await configuration.execute(configRequest);
    expect(configResult.changed).toBe(true);
    expect((await configuration.canonical.reference.get()).data()).toMatchObject({
      title: "Updated Learning",
      notes: "Owner-only learning notes",
      version: configuration.canonical.result.version + 1,
    });
    await expectCommittedArtifacts(configuration, configRequest.mutationId);

    const progress = await createFixture("learning-item");
    const progressRequest = progress.request("progress.update", {
      expectedVersion: progress.canonical.result.version,
      progressBasisPoints: 2500,
    });
    const progressResult = await progress.execute(progressRequest);
    expect(progressResult.changed).toBe(true);
    expect((await progress.canonical.reference.get()).data()).toMatchObject({
      progressBasisPoints: 2500,
      version: progress.canonical.result.version + 1,
    });
    await expectCommittedArtifacts(progress, progressRequest.mutationId);

    const creation = await createFixture("learning-item");
    const createRequest = creation.request("children.create", {
      learningItemId: creation.canonical.resource.resourceId,
      title: "Collaborative Unit",
      description: "Created by collaborator",
      order: 0,
    });
    const createResult = await creation.execute(createRequest);
    expect(createResult.changed).toBe(true);
    const units = await getFirebaseAdminFirestore()
      .collection(COLLECTIONS.USERS).doc(creation.owner.uid)
      .collection(COLLECTIONS.GROWTH_LEARNING_UNITS)
      .where("learningItemId", "==", creation.canonical.resource.resourceId)
      .get();
    expect(units.docs).toHaveLength(1);
    expect(units.docs[0].data()).toMatchObject({
      title: "Collaborative Unit",
      order: 0,
    });
    expect(units.docs[0].data()).not.toHaveProperty("notes");
    await expectCommittedArtifacts(creation, createRequest.mutationId);
  });

  it("executes unit update and progress while preserving private fields and aggregate history", async () => {
    const update = await createFixture("learning-item", true);
    const updateRequest = update.request("children.update", {
      entityId: update.childId,
      expectedVersion: 1,
      changes: { title: "Updated Unit", description: "Updated description", order: 0 },
    });
    const updateResult = await update.execute(updateRequest);
    expect(updateResult.changed).toBe(true);
    const unitRef = growthAdminDocument(
      getFirebaseAdminFirestore(),
      update.owner.uid,
      COLLECTIONS.GROWTH_LEARNING_UNITS,
      update.childId!,
    );
    expect((await unitRef.get()).data()).toMatchObject({
      title: "Updated Unit",
      notes: "Owner-only unit notes",
      estimatedDurationMs: 900000,
    });
    await expectCommittedArtifacts(update, updateRequest.mutationId);

    const progress = await createFixture("learning-item", true);
    const progressRequest = progress.request("children.progress", {
      entityId: progress.childId,
      expectedVersion: 1,
      status: "completed",
    });
    const progressResult = await progress.execute(progressRequest);
    expect(progressResult.changed).toBe(true);
    expect((await growthAdminDocument(
      getFirebaseAdminFirestore(),
      progress.owner.uid,
      COLLECTIONS.GROWTH_LEARNING_UNITS,
      progress.childId!,
    ).get()).data()).toMatchObject({ status: "completed" });
    expect((await progress.canonical.reference.get()).data()).toMatchObject({
      completedUnits: 1,
      progressBasisPoints: 0,
    });
    const events = await getFirebaseAdminFirestore()
      .collection(COLLECTIONS.USERS).doc(progress.owner.uid)
      .collection(COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS)
      .where("entityId", "==", progress.canonical.resource.resourceId)
      .get();
    expect(events.docs.some((doc) => doc.data().type === "unit-status-changed")).toBe(true);
    await expectCommittedArtifacts(progress, progressRequest.mutationId);
  });

  it("rejects cross-parent Learning mutations without any persistence artifacts", async () => {
    const fixture = await createFixture("learning-item");
    const second = await createCanonicalResource(fixture.owner.uid, "learning-item");
    const request = fixture.request("children.create", {
      learningItemId: second.resource.resourceId,
      title: "Cross-parent unit",
      order: 0,
    });
    await expect(fixture.execute(request)).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
    expect((await second.reference.get()).data()).toMatchObject({ totalUnits: 0, completedUnits: 0 });
    await expectNoArtifacts(fixture, request.mutationId);
  });

  it("rejects protected Learning fields and stale versions", async () => {
    const fixture = await createFixture("learning-item");
    const protectedRequest = fixture.request("configuration.update", {
      expectedVersion: fixture.canonical.result.version,
      updates: { title: "Allowed", notes: "Forbidden" },
    });
    await expect(fixture.execute(protectedRequest)).rejects.toThrow();
    await expectNoArtifacts(fixture, protectedRequest.mutationId);

    const first = fixture.request("configuration.update", {
      expectedVersion: fixture.canonical.result.version,
      updates: { title: "Current version" },
    });
    await fixture.execute(first);

    const staleRequest = fixture.request("configuration.update", {
      expectedVersion: fixture.canonical.result.version,
      updates: { title: "Stale" },
    });
    await expect(fixture.execute(staleRequest)).rejects.toMatchObject({ code: "CONFLICT" });
    await expectNoArtifacts(fixture, staleRequest.mutationId);
  });
});

describe("production collaborative Development Path operations", () => {
  it("executes configuration, step creation, update, reorder and progress through the production registry", async () => {
    const configuration = await createFixture("path");
    const configRequest = configuration.request("configuration.update", {
      expectedVersion: configuration.canonical.result.version,
      updates: { title: "Updated Path" },
    });
    expect((await configuration.execute(configRequest)).changed).toBe(true);
    expect((await configuration.canonical.reference.get()).data()).toMatchObject({
      title: "Updated Path",
      notes: "Owner-only path notes",
    });
    await expectCommittedArtifacts(configuration, configRequest.mutationId);

    const creation = await createFixture("path");
    const createRequest = creation.request("children.create", {
      pathId: creation.canonical.resource.resourceId,
      expectedPathVersion: creation.currentVersion,
      title: "Collaborative Step",
      description: "Created step",
    });
    expect((await creation.execute(createRequest)).changed).toBe(true);
    const createdSteps = await getFirebaseAdminFirestore()
      .collection(COLLECTIONS.USERS).doc(creation.owner.uid)
      .collection(COLLECTIONS.GROWTH_PATH_STEPS)
      .where("pathId", "==", creation.canonical.resource.resourceId)
      .get();
    expect(createdSteps.docs).toHaveLength(1);
    expect(createdSteps.docs[0].data()).toMatchObject({ title: "Collaborative Step", order: 0 });
    await expectCommittedArtifacts(creation, createRequest.mutationId);

    const update = await createFixture("path", true);
    const updateRequest = update.request("children.update", {
      entityId: update.childId,
      expectedVersion: 1,
      pathId: update.canonical.resource.resourceId,
      expectedPathVersion: update.currentVersion,
      changes: { title: "Updated Step", description: "Updated step" },
    });
    expect((await update.execute(updateRequest)).changed).toBe(true);
    expect((await growthAdminDocument(
      getFirebaseAdminFirestore(),
      update.owner.uid,
      COLLECTIONS.GROWTH_PATH_STEPS,
      update.childId!,
    ).get()).data()).toMatchObject({ title: "Updated Step", notes: "Owner-only step notes" });
    await expectCommittedArtifacts(update, updateRequest.mutationId);

    const reorder = await createFixture("path", true);
    const secondStepId = await createCanonicalPathStep(
      reorder.owner.uid,
      reorder.canonical.resource.resourceId,
      reorder.currentVersion,
      "Second Step",
    );
    const reorderRequest = reorder.request("children.reorder", {
      entityId: reorder.childId,
      expectedVersion: 1,
      pathId: reorder.canonical.resource.resourceId,
      expectedPathVersion: reorder.currentVersion + 1,
      order: 2,
    });
    expect(secondStepId).toEqual(expect.any(String));
    expect((await reorder.execute(reorderRequest)).changed).toBe(true);
    expect((await growthAdminDocument(
      getFirebaseAdminFirestore(),
      reorder.owner.uid,
      COLLECTIONS.GROWTH_PATH_STEPS,
      reorder.childId!,
    ).get()).data()).toMatchObject({ order: 2 });
    await expectCommittedArtifacts(reorder, reorderRequest.mutationId);

    const progress = await createFixture("path", true);
    const progressRequest = progress.request("children.progress", {
      entityId: progress.childId,
      expectedVersion: 1,
      pathId: progress.canonical.resource.resourceId,
      expectedPathVersion: progress.currentVersion,
      status: "completed",
    });
    expect((await progress.execute(progressRequest)).changed).toBe(true);
    expect((await growthAdminDocument(
      getFirebaseAdminFirestore(),
      progress.owner.uid,
      COLLECTIONS.GROWTH_PATH_STEPS,
      progress.childId!,
    ).get()).data()).toMatchObject({ status: "completed" });
    expect((await progress.canonical.reference.get()).data()).toMatchObject({ progressBasisPoints: 10000 });
    await expectCommittedArtifacts(progress, progressRequest.mutationId);
  });

  it("rejects an order on step creation and cross-path manipulation", async () => {
    const fixture = await createFixture("path");
    const invalid = fixture.request("children.create", {
      pathId: fixture.canonical.resource.resourceId,
      expectedPathVersion: fixture.currentVersion,
      title: "Invalid order",
      order: 99,
    });
    await expect(fixture.execute(invalid)).rejects.toThrow();
    await expectNoArtifacts(fixture, invalid.mutationId);

    const second = await createCanonicalResource(fixture.owner.uid, "path");
    const crossPath = fixture.request("children.create", {
      pathId: second.resource.resourceId,
      expectedPathVersion: second.result.version,
      title: "Cross-path step",
    });
    await expect(fixture.execute(crossPath)).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
    await expectNoArtifacts(fixture, crossPath.mutationId);
  });

  it("preserves no-op behavior and rejects protected dependencies and stale versions", async () => {
    const fixture = await createFixture("path", true);
    const noOp = fixture.request("configuration.update", {
      expectedVersion: fixture.currentVersion,
      updates: { title: "Collaborative Development Path" },
    });
    const noOpResult = await fixture.execute(noOp);
    expect(noOpResult.changed).toBe(false);
    await expectCommittedArtifacts(fixture, noOp.mutationId, false);

    const protectedRequest = fixture.request("children.update", {
      entityId: fixture.childId,
      expectedVersion: 1,
      pathId: fixture.canonical.resource.resourceId,
      expectedPathVersion: fixture.currentVersion,
      changes: { dependencyIds: [] },
    });
    await expect(fixture.execute(protectedRequest)).rejects.toThrow();
    await expectNoArtifacts(fixture, protectedRequest.mutationId);

    const currentUpdate = fixture.request("children.update", {
      entityId: fixture.childId,
      expectedVersion: 1,
      pathId: fixture.canonical.resource.resourceId,
      expectedPathVersion: fixture.currentVersion,
      changes: { title: "Current step" },
    });
    await fixture.execute(currentUpdate);

    const staleRequest = fixture.request("children.progress", {
      entityId: fixture.childId,
      expectedVersion: 1,
      pathId: fixture.canonical.resource.resourceId,
      expectedPathVersion: fixture.currentVersion,
      status: "completed",
    });
    await expect(fixture.execute(staleRequest)).rejects.toMatchObject({ code: "CONFLICT" });
    await expectNoArtifacts(fixture, staleRequest.mutationId);
  });
});

describe("Learning and Path collaborative authorization, atomicity and concurrency", () => {
  it.each([
    ["learning-item", "progress.update", "progress.edit", { expectedVersion: 1, progressBasisPoints: 1000 }],
    ["learning-item", "children.create", "children.manage", { learningItemId: "wrong", title: "Unit" }],
    ["learning-item", "children.progress", "children.progress", { entityId: "wrong", expectedVersion: 1, status: "completed" }],
    ["path", "children.create", "children.manage", { pathId: "wrong", expectedPathVersion: 1, title: "Step" }],
    ["path", "children.progress", "children.progress", { entityId: "wrong", expectedVersion: 1, pathId: "wrong", expectedPathVersion: 1, status: "completed" }],
  ] as const)("requires the registered capability for %s %s", async (resourceType, operation, capability, payload) => {
    const fixture = await createFixture(resourceType);
    const wrongCapability = resourceType === "path"
      ? (capability === "children.manage" ? "children.progress" : "children.manage")
      : (capability === "progress.edit" ? "children.manage" : "progress.edit");
    const { updateOwnedSharingGrant } = await import("../sharing/sharingGrantMutations");
    const limited = await updateOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: fixture.grant.id,
        expectedRevision: fixture.grant.revision,
        mode: "collaborative",
        capabilities: [wrongCapability],
      },
      fixture.registries.resources,
    );
    const input = fixture.request(operation, {
      ...payload,
      ...(operation === "children.create" && resourceType === "learning-item" ? { learningItemId: fixture.canonical.resource.resourceId } : {}),
      ...(operation === "children.create" && resourceType === "learning-item" ? { order: 0 } : {}),
      ...(operation === "children.create" && resourceType === "path" ? { pathId: fixture.canonical.resource.resourceId, expectedPathVersion: fixture.currentVersion } : {}),
      ...(operation === "children.progress" && resourceType === "learning-item" ? { entityId: "missing" } : {}),
      ...(operation === "children.progress" && resourceType === "path" ? { entityId: "missing", pathId: fixture.canonical.resource.resourceId, expectedPathVersion: fixture.currentVersion } : {}),
    });
    await expect(fixture.execute({ ...input, grantId: limited.id, expectedGrantRevision: limited.revision })).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
    await expectNoArtifacts(fixture, input.mutationId);
  });

  it("rolls back a Learning multi-document mutation on notification collision and recovers idempotently", async () => {
    const fixture = await createFixture("learning-item");
    const request = fixture.request("children.create", {
      learningItemId: fixture.canonical.resource.resourceId,
      title: "Atomic Learning Unit",
      order: 0,
    });
    const artifacts = await fixture.readArtifacts(request.mutationId);
    await artifacts.notification.ref.create({ sentinel: true });
    const before = await fixture.canonical.reference.get();
    await expect(fixture.execute(request)).rejects.toThrow();
    expect((await fixture.canonical.reference.get()).data()).toEqual(before.data());
    const units = await getFirebaseAdminFirestore().collection(COLLECTIONS.USERS).doc(fixture.owner.uid).collection(COLLECTIONS.GROWTH_LEARNING_UNITS).get();
    expect(units.empty).toBe(true);
    const failedArtifacts = await fixture.readArtifacts(request.mutationId);
    expect(failedArtifacts.growth.exists).toBe(false);
    expect(failedArtifacts.relationship.exists).toBe(false);
    await artifacts.notification.ref.delete();
    const recovered = await fixture.execute(request);
    expect(recovered.changed).toBe(true);
    expect(await fixture.execute(request)).toEqual(recovered);
    await expectCommittedArtifacts(fixture, request.mutationId);
  });

  it("allows only one concurrent Learning progress mutation at the same version", async () => {
    const fixture = await createFixture("learning-item");
    const first = fixture.request("progress.update", { expectedVersion: 1, progressBasisPoints: 2000 });
    const second = fixture.request("progress.update", { expectedVersion: 1, progressBasisPoints: 8000 });
    const results = await Promise.allSettled([fixture.execute(first), fixture.execute(second)]);
    expect(results.filter((result) => result.status === "fulfilled"), JSON.stringify(results)).toHaveLength(1);
    expect((await fixture.canonical.reference.get()).data()?.version).toBe(2);
    const committed = results.find((result) => result.status === "fulfilled");
    if (committed?.status === "fulfilled") {
      await expectCommittedArtifacts(fixture, committed.value.mutationId);
    }
  });

  it("allows only one concurrent Path step progress mutation at the same version", async () => {
    const fixture = await createFixture("path", true);
    const first = fixture.request("children.progress", {
      entityId: fixture.childId, expectedVersion: 1, pathId: fixture.canonical.resource.resourceId,
      expectedPathVersion: fixture.currentVersion, status: "completed",
    });
    const second = fixture.request("children.progress", {
      entityId: fixture.childId, expectedVersion: 1, pathId: fixture.canonical.resource.resourceId,
      expectedPathVersion: fixture.currentVersion, status: "in-progress",
    });
    const results = await Promise.allSettled([fixture.execute(first), fixture.execute(second)]);
    expect(results.filter((result) => result.status === "fulfilled"), JSON.stringify(results)).toHaveLength(1);
    expect((await fixture.canonical.reference.get()).data()?.version).toBe(fixture.currentVersion + 1);
  });
});
