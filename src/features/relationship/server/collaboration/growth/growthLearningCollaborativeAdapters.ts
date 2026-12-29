import "server-only";

import type { Firestore, Transaction } from "firebase-admin/firestore";
import { z } from "zod";

import { COLLECTIONS } from "@/config/database";
import type { GrowthCollectionName } from "@/config/growthPersistence";
import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";
import {
  growthAdminDocument,
  newGrowthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";
import {
  GROWTH_LEARNING_REQUEST_SCHEMAS,
  type GrowthLearningRequest,
} from "@/lib/validation/growth/learningMutations";
import {
  growthLearningUnitSchema,
} from "@/lib/validation/growth/learning";
import {
  executeGrowthLearningItemMutation,
} from "@/features/growth/server/learning/itemMutations";
import {
  executeGrowthLearningUnitMutation,
} from "@/features/growth/server/learning/unitMutations";
import {
  loadGrowthLearningItem,
} from "@/features/growth/server/learning/learningPersistence";
import type { GrowthPersistenceContext } from "@/features/growth/server/entityPersistence";
import type { GrowthOperationType } from "@/types/growth/operations";
import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";
import type { CollaborativeMutationAdapter } from "../collaborativeMutationAdapter";
import type { CollaborativeMutationContext } from "@/types/relationship/collaboration";
import {
  createGrowthTransactionStaging,
} from "./growthTransactionStaging";
import { createGrowthWriteAuthorization } from "./growthWriteScope";
import { prepareGrowthOperationReceipt } from "./growthReceiptPersistence";
import { withCollaborativeGrowthErrors } from "./growthErrorTranslation";
import { createGrowthCollaborativeMutationIdentity } from "./growthMutationIdentity";

const itemConfigurationPayload = z.strictObject({
  expectedVersion: z.number().int().positive(),
  updates: z.strictObject({
    title: z.string().trim().min(1).max(500).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
  }).refine((value) => Object.keys(value).length > 0),
});

const progressPayload = z.strictObject({
  expectedVersion: z.number().int().positive(),
  progressBasisPoints: z.number().int().min(0).max(10000),
});

const createUnitPayload = z.strictObject({
  learningItemId: z.string().min(1),
  title: z.string().trim().min(1).max(500),
  description: z.string().trim().max(5000).optional(),
  order: z.number().int().min(0),
  estimatedDurationMs: z.number().int().positive().optional(),
});

const updateUnitPayload = z.strictObject({
  entityId: z.string().min(1),
  expectedVersion: z.number().int().positive(),
  changes: z.strictObject({
    title: z.string().trim().min(1).max(500).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    order: z.number().int().min(0).optional(),
  }).refine((value) => Object.keys(value).length > 0),
});

const progressUnitPayload = z.strictObject({
  entityId: z.string().min(1),
  expectedVersion: z.number().int().positive(),
  status: z.enum(["not-started", "in-progress", "completed"]),
});

type LearningKind =
  | "configuration"
  | "progress"
  | "create-unit"
  | "update-unit"
  | "progress-unit";

function fail(message: string): never {
  throw new GrowthDomainError("INTEGRITY_ERROR", message);
}

export function assertLearningChildBelongsToResource(
  resourceLearningItemId: string,
  childLearningItemId: string,
): void {
  if (resourceLearningItemId !== childLearningItemId) {
    throw new GrowthDomainError("FORBIDDEN", "Learning child parent mismatch.");
  }
}

function ensureContext(
  context: CollaborativeMutationContext,
  resourceType: string,
  operation: string,
  capability: string,
): void {
  if (
    context.resource.module !== "growth" ||
    context.resource.resourceType !== resourceType ||
    context.resource.ownerUserId !== context.ownerUserId ||
    context.actorUserId === context.ownerUserId ||
    context.operation !== operation ||
    context.capability !== capability
  ) fail("Invalid collaborative Learning mutation context.");
}

function scope(
  database: Firestore,
  transaction: Transaction,
  ownerUserId: string,
  documents: readonly { collection: GrowthCollectionName; documentId: string; kind: "set" | "create" }[],
  reads: readonly { collection: GrowthCollectionName; documentId: string }[],
  queries: readonly { collection: GrowthCollectionName; field: string; value: string }[],
) {
  return createGrowthTransactionStaging({
    database,
    transaction,
    authorizeWrite: createGrowthWriteAuthorization(database, {
      ownerUserId,
      documents,
    }),
    readScope: {
      ownerUserId,
      documents: reads,
      queries: queries.map((query) => ({ ...query, kind: "equality" as const })),
    },
  });
}

function requestFor(
  operationType: keyof typeof GROWTH_LEARNING_REQUEST_SCHEMAS,
  operationId: string,
  payload: unknown,
): GrowthLearningRequest {
  return GROWTH_LEARNING_REQUEST_SCHEMAS[operationType].parse({
    operationId,
    operationType,
    payload,
  }) as GrowthLearningRequest;
}

function configurationAdapter(): CollaborativeMutationAdapter {
  return createLearningAdapter(
    "configuration.update",
    "configuration.edit",
    "configuration",
  );
}

function createLearningAdapter(
  operation: string,
  capability: string,
  kind: LearningKind,
): CollaborativeMutationAdapter {
  return {
    definition: {
      module: "growth",
      resourceType: "learning-item",
      operation,
      requiredCapability: capability,
    },
    validatePayload(payload) {
      if (kind === "configuration") return itemConfigurationPayload.parse(payload);
      if (kind === "progress") return progressPayload.parse(payload);
      if (kind === "create-unit") return createUnitPayload.parse(payload);
      if (kind === "update-unit") return updateUnitPayload.parse(payload);
      return progressUnitPayload.parse(payload);
    },
    async prepareMutation(transaction, context, rawPayload) {
      return withCollaborativeGrowthErrors(async () => {
        ensureContext(context, "learning-item", operation, capability);
        const database = getFirebaseAdminFirestore();
        const identity = createGrowthCollaborativeMutationIdentity({
          actorUserId: context.actorUserId,
          ownerUserId: context.ownerUserId,
          mutationId: context.mutationId,
        });
        const payload = rawPayload as Record<string, unknown>;
        const itemId = context.resource.resourceId;
        let unitId: string | undefined;
        let parentId = itemId;
        let canonicalRequest: GrowthLearningRequest;
        let reads: { collection: GrowthCollectionName; documentId: string }[] = [{ collection: COLLECTIONS.GROWTH_LEARNING_ITEMS, documentId: itemId }];
        let writes: { collection: GrowthCollectionName; documentId: string; kind: "set" | "create" }[] = [
          { collection: COLLECTIONS.GROWTH_LEARNING_ITEMS, documentId: itemId, kind: "set" },
        ];
        let queries: { collection: GrowthCollectionName; field: string; value: string }[] = [
          { collection: COLLECTIONS.GROWTH_LEARNING_UNITS, field: "learningItemId", value: itemId },
          { collection: COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS, field: "entityId", value: itemId },
        ];

        if (kind === "configuration") {
          const value = itemConfigurationPayload.parse(payload);
          canonicalRequest = requestFor("learning.updateItem", identity.operationId, {
            entityId: itemId,
            expectedVersion: value.expectedVersion,
            changes: value.updates,
          });
          reads = [{ collection: COLLECTIONS.GROWTH_LEARNING_ITEMS, documentId: itemId }];
          queries = [];
        } else if (kind === "progress") {
          const value = progressPayload.parse(payload);
          canonicalRequest = requestFor("learning.setProgress", identity.operationId, {
            entityId: itemId,
            expectedVersion: value.expectedVersion,
            progressBasisPoints: value.progressBasisPoints,
          });
          writes.push({ collection: COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS, documentId: identity.operationId, kind: "create" });
        } else {
          if (kind === "create-unit") {
            const value = createUnitPayload.parse(payload);
            assertLearningChildBelongsToResource(itemId, value.learningItemId);
            parentId = value.learningItemId;
            unitId = newGrowthAdminDocument(
              database,
              context.ownerUserId,
              COLLECTIONS.GROWTH_LEARNING_UNITS,
            ).id;
            canonicalRequest = requestFor("learning.createUnit", identity.operationId, {
              ...value,
            });
          } else {
            unitId = String(payload.entityId);
            const unitSnapshot = await transaction.get(
              growthAdminDocument(database, context.ownerUserId, COLLECTIONS.GROWTH_LEARNING_UNITS, unitId),
            );
            if (!unitSnapshot.exists) throw new GrowthDomainError("NOT_FOUND", "Learning unit unavailable.");
            const unit = growthLearningUnitSchema.parse(unitSnapshot.data());
            if (unit.id !== unitId || unit.userId !== context.ownerUserId) fail("Invalid Learning unit identity.");
            assertLearningChildBelongsToResource(itemId, unit.learningItemId);
            parentId = unit.learningItemId;
            if (kind === "update-unit") {
              const value = updateUnitPayload.parse(payload);
              canonicalRequest = requestFor("learning.updateUnit", identity.operationId, {
                entityId: unitId,
                expectedVersion: value.expectedVersion,
                changes: value.changes,
              });
            } else {
              const value = progressUnitPayload.parse(payload);
              canonicalRequest = requestFor("learning.updateUnit", identity.operationId, {
                entityId: unitId,
                expectedVersion: value.expectedVersion,
                changes: { status: value.status },
              });
            }
          }
          reads = [
            { collection: COLLECTIONS.GROWTH_LEARNING_ITEMS, documentId: parentId },
            { collection: COLLECTIONS.GROWTH_LEARNING_UNITS, documentId: unitId! },
          ];
          writes = [
            { collection: COLLECTIONS.GROWTH_LEARNING_ITEMS, documentId: parentId, kind: "set" },
            { collection: COLLECTIONS.GROWTH_LEARNING_UNITS, documentId: unitId!, kind: kind === "create-unit" ? "create" : "set" },
            { collection: COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS, documentId: identity.operationId, kind: "create" },
          ];
          queries = [
            { collection: COLLECTIONS.GROWTH_LEARNING_UNITS, field: "learningItemId", value: parentId },
            { collection: COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS, field: "entityId", value: parentId },
          ];
        }

        const staging = scope(database, transaction, context.ownerUserId, writes, reads, queries);
        const canonicalContext: GrowthPersistenceContext = {
          database,
          transaction: staging.transaction,
          userId: context.ownerUserId,
          timestamp: context.occurredAt,
        };
        const parent = await loadGrowthLearningItem(canonicalContext, parentId, { archive: "active" });
        const result = kind === "configuration" || kind === "progress"
          ? await executeGrowthLearningItemMutation(canonicalContext, canonicalRequest as never, { entityId: itemId, eventId: identity.operationId })
          : await executeGrowthLearningUnitMutation(canonicalContext, canonicalRequest as never, { entityId: unitId!, eventId: identity.operationId });
        const prepared = staging.prepare();
        const receipt = await prepareGrowthOperationReceipt({
          database,
          transaction,
          context,
          operationType: canonicalRequest.operationType as GrowthOperationType,
          payload: canonicalRequest.payload,
          result,
        });
        return {
          outcome: result.changed
            ? { changed: true, change: { actionLabel: `Updated Learning ${kind}`, resourceTitle: parent.entity.title, changedFields: [kind] } }
            : { changed: false, change: null },
          apply(target: Transaction) { prepared.apply(target); },
          persistReceipt(target: Transaction) { receipt.persist(target); },
        };
      });
    },
  };
}

export const growthLearningCollaborativeAdapters = Object.freeze([
  configurationAdapter(),
  createLearningAdapter("progress.update", "progress.edit", "progress"),
  createLearningAdapter("children.create", "children.manage", "create-unit"),
  createLearningAdapter("children.update", "children.manage", "update-unit"),
  createLearningAdapter("children.progress", "children.progress", "progress-unit"),
]);
