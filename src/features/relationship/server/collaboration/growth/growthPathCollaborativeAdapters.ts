import "server-only";

import type { Firestore, Transaction } from "firebase-admin/firestore";
import { z } from "zod";

import { COLLECTIONS } from "@/config/database";
import type { GrowthCollectionName } from "@/config/growthPersistence";
import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";
import {
  growthAdminCollection,
  growthAdminDocument,
  newGrowthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";
import { GROWTH_PATH_REQUEST_SCHEMAS, type GrowthPathRequest } from "@/lib/validation/growth/pathMutations";
import { executeGrowthPathEntityMutation } from "@/features/growth/server/paths/pathEntityExecution";
import { executeGrowthPathStepMutation } from "@/features/growth/server/paths/pathStepExecution";
import { loadGrowthPath } from "@/features/growth/server/paths/pathPersistence";
import type { GrowthPersistenceContext } from "@/features/growth/server/entityPersistence";
import type { GrowthOperationType } from "@/types/growth/operations";
import type { CollaborativeMutationAdapter } from "../collaborativeMutationAdapter";
import type { CollaborativeMutationContext } from "@/types/relationship/collaboration";
import { GrowthDomainError } from "@/features/growth/shared/mutationError";
import { createGrowthTransactionStaging } from "./growthTransactionStaging";
import { createGrowthWriteAuthorization } from "./growthWriteScope";
import { prepareGrowthOperationReceipt } from "./growthReceiptPersistence";
import { withCollaborativeGrowthErrors } from "./growthErrorTranslation";
import { createGrowthCollaborativeMutationIdentity } from "./growthMutationIdentity";

const pathConfigurationPayload = z.strictObject({
  expectedVersion: z.number().int().positive(),
  updates: z.strictObject({
    title: z.string().trim().min(1).max(500).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
  }).refine((value) => Object.keys(value).length > 0),
});

const createStepPayload = z.strictObject({
  pathId: z.string().min(1),
  expectedPathVersion: z.number().int().positive(),
  title: z.string().trim().min(1).max(500),
  description: z.string().trim().max(5000).optional(),
  order: z.number().int().min(0),
});

const updateStepPayload = z.strictObject({
  entityId: z.string().min(1),
  expectedVersion: z.number().int().positive(),
  pathId: z.string().min(1),
  expectedPathVersion: z.number().int().positive(),
  changes: z.strictObject({
    title: z.string().trim().min(1).max(500).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
  }).refine((value) => Object.keys(value).length > 0),
});

const reorderStepPayload = z.strictObject({
  entityId: z.string().min(1),
  expectedVersion: z.number().int().positive(),
  pathId: z.string().min(1),
  expectedPathVersion: z.number().int().positive(),
  order: z.number().int().min(0),
});

const progressStepPayload = z.strictObject({
  entityId: z.string().min(1),
  expectedVersion: z.number().int().positive(),
  pathId: z.string().min(1),
  expectedPathVersion: z.number().int().positive(),
  status: z.enum(["not-started", "in-progress", "completed"]),
});

type PathKind = "configuration" | "create-step" | "update-step" | "reorder-step" | "progress-step";

function fail(message: string): never { throw new GrowthDomainError("INTEGRITY_ERROR", message); }

function ensureContext(context: CollaborativeMutationContext, operation: string, capability: string): void {
  if (context.resource.module !== "growth" || context.resource.resourceType !== "path" || context.resource.ownerUserId !== context.ownerUserId || context.actorUserId === context.ownerUserId || context.operation !== operation || context.capability !== capability) fail("Invalid collaborative Path mutation context.");
}

function buildScope(database: Firestore, transaction: Transaction, ownerUserId: string, documents: { collection: GrowthCollectionName; documentId: string; kind: "set" | "create" }[], reads: { collection: GrowthCollectionName; documentId: string }[], queries: { collection: GrowthCollectionName; field: string; value: string }[]) {
  return createGrowthTransactionStaging({
    database,
    transaction,
    authorizeWrite: createGrowthWriteAuthorization(database, { ownerUserId, documents }),
    readScope: { ownerUserId, documents: reads, queries: queries.map((query) => ({ ...query, kind: "equality" as const })) },
  });
}

function requestFor(operationType: keyof typeof GROWTH_PATH_REQUEST_SCHEMAS, operationId: string, payload: unknown): GrowthPathRequest {
  return GROWTH_PATH_REQUEST_SCHEMAS[operationType].parse({ operationId, operationType, payload }) as GrowthPathRequest;
}

function adapter(operation: string, capability: string, kind: PathKind): CollaborativeMutationAdapter {
  return {
    definition: { module: "growth", resourceType: "path", operation, requiredCapability: capability },
    validatePayload(payload) {
      if (kind === "configuration") return pathConfigurationPayload.parse(payload);
      if (kind === "create-step") return createStepPayload.parse(payload);
      if (kind === "update-step") return updateStepPayload.parse(payload);
      if (kind === "reorder-step") return reorderStepPayload.parse(payload);
      return progressStepPayload.parse(payload);
    },
    async prepareMutation(transaction, context, rawPayload) {
      return withCollaborativeGrowthErrors(async () => {
        ensureContext(context, operation, capability);
        const database = getFirebaseAdminFirestore();
        const identity = createGrowthCollaborativeMutationIdentity({ actorUserId: context.actorUserId, ownerUserId: context.ownerUserId, mutationId: context.mutationId });
        const payload = rawPayload as Record<string, unknown>;
        const pathId = kind === "configuration" ? context.resource.resourceId : String(payload.pathId);
        if (kind !== "configuration" && pathId !== context.resource.resourceId) throw new GrowthDomainError("FORBIDDEN", "Path ownership mismatch.");
        const pathSnapshot = await transaction.get(growthAdminDocument(database, context.ownerUserId, COLLECTIONS.GROWTH_PATHS, pathId));
        if (!pathSnapshot.exists) throw new GrowthDomainError("NOT_FOUND", "Development path unavailable.");
        const stepsSnapshot = await transaction.get(growthAdminCollection(database, context.ownerUserId, COLLECTIONS.GROWTH_PATH_STEPS).where("pathId", "==", pathId));
        const stepIds = stepsSnapshot.docs.map((doc) => doc.id);
        const eventId = identity.operationId;
        let stepId: string | undefined;
        let canonicalRequest: GrowthPathRequest;
        if (kind === "configuration") {
          const value = pathConfigurationPayload.parse(payload);
          canonicalRequest = requestFor("path.updatePath", identity.operationId, { entityId: pathId, expectedVersion: value.expectedVersion, changes: value.updates });
        } else if (kind === "create-step") {
          const value = createStepPayload.parse(payload);
          stepId = newGrowthAdminDocument(
            database,
            context.ownerUserId,
            COLLECTIONS.GROWTH_PATH_STEPS,
          ).id;
          canonicalRequest = requestFor("path.createStep", identity.operationId, { ...value });
          stepIds.push(stepId);
        } else {
          stepId = String(payload.entityId);
          if (!stepIds.includes(stepId)) throw new GrowthDomainError("NOT_FOUND", "Development path step unavailable.");
          if (kind === "update-step") {
            const value = updateStepPayload.parse(payload);
            canonicalRequest = requestFor("path.updateStep", identity.operationId, { entityId: stepId, expectedVersion: value.expectedVersion, pathId, expectedPathVersion: value.expectedPathVersion, changes: value.changes });
          } else if (kind === "reorder-step") {
            const value = reorderStepPayload.parse(payload);
            canonicalRequest = requestFor("path.reorderStep", identity.operationId, value);
          } else {
            const value = progressStepPayload.parse(payload);
            canonicalRequest = requestFor("path.setStepStatus", identity.operationId, value);
          }
        }
        const reads = [
          { collection: COLLECTIONS.GROWTH_PATHS, documentId: pathId },
          ...stepIds.map((id) => ({ collection: COLLECTIONS.GROWTH_PATH_STEPS, documentId: id })),
        ];
        const writes = [
          { collection: COLLECTIONS.GROWTH_PATHS, documentId: pathId, kind: "set" as const },
          ...((kind !== "configuration") ? [{ collection: COLLECTIONS.GROWTH_PATH_STEPS, documentId: stepId!, kind: kind === "create-step" ? "create" as const : "set" as const }] : []),
          { collection: COLLECTIONS.GROWTH_PATH_EVENTS, documentId: eventId, kind: "create" as const },
          ...stepIds.filter((id) => id !== stepId).map((id) => ({ collection: COLLECTIONS.GROWTH_PATH_STEPS, documentId: id, kind: "set" as const })),
        ];
        const staging = buildScope(database, transaction, context.ownerUserId, writes, reads, [
          { collection: COLLECTIONS.GROWTH_PATH_STEPS, field: "pathId", value: pathId },
          { collection: COLLECTIONS.GROWTH_PATH_EVENTS, field: "entityId", value: pathId },
        ]);
        const canonicalContext: GrowthPersistenceContext = { database, transaction: staging.transaction, userId: context.ownerUserId, timestamp: context.occurredAt };
        const parent = await loadGrowthPath(canonicalContext, pathId, { archive: "active" });
        const result = kind === "configuration"
          ? await executeGrowthPathEntityMutation(canonicalContext, canonicalRequest as never, { entityId: pathId, eventId })
          : await executeGrowthPathStepMutation(canonicalContext, canonicalRequest as never, { entityId: stepId!, eventId });
        const prepared = staging.prepare();
        const receipt = await prepareGrowthOperationReceipt({ database, transaction, context, operationType: canonicalRequest.operationType as GrowthOperationType, payload: canonicalRequest.payload, result });
        return {
          outcome: result.changed ? { changed: true, change: { actionLabel: `Updated Development Path ${kind}`, resourceTitle: parent.entity.title, changedFields: [kind] } } : { changed: false, change: null },
          apply(target: Transaction) { prepared.apply(target); },
          persistReceipt(target: Transaction) { receipt.persist(target); },
        };
      });
    },
  };
}

export const growthPathCollaborativeAdapters = Object.freeze([
  adapter("configuration.update", "configuration.edit", "configuration"),
  adapter("children.create", "children.manage", "create-step"),
  adapter("children.update", "children.manage", "update-step"),
  adapter("children.reorder", "children.manage", "reorder-step"),
  adapter("children.progress", "children.progress", "progress-step"),
]);
