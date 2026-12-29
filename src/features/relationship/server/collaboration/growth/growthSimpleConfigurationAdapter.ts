import "server-only";

import type { z } from "zod";

import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  loadGrowthEntity,
} from "@/features/growth/server/entityPersistence";

import type {
  GrowthPersistenceContext,
} from "@/features/growth/server/entityPersistence";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import type {
  CollaborativeMutationAdapter,
} from "../collaborativeMutationAdapter";

import {
  GROWTH_SIMPLE_CONFIGURATION_OPERATION,
  GROWTH_SIMPLE_CONFIGURATION_CAPABILITY,
  collaborativeGrowthSimpleConfigurationSchema,
} from "./growthSimpleConfigurationPayload";

import type {
  GrowthSimpleConfigurationResourceType,
  CollaborativeGrowthSimpleConfiguration,
} from "./growthSimpleConfigurationPayload";

import {
  createGrowthSimpleConfigurationScope,
  resolveGrowthSimpleConfigurationCollection,
} from "./growthSimpleConfigurationScope";

import {
  assertGrowthSimpleConfigurationIntegrity,
} from "./growthSimpleConfigurationIntegrity";

import type {
  GrowthSimpleConfigurationEntity,
} from "./growthSimpleConfigurationIntegrity";

import {
  createGrowthCollaborativeMutationIdentity,
} from "./growthMutationIdentity";

import {
  prepareGrowthOperationReceipt,
} from "./growthReceiptPersistence";

import {
  withCollaborativeGrowthErrors,
} from "./growthErrorTranslation";

interface SimpleConfigurationResult {
  readonly entityId: string;
  readonly version: number;
  readonly changed: boolean;
}

interface SimpleConfigurationRequest {
  readonly operationType: GrowthOperationType;
  readonly payload: unknown;
}

interface SimpleConfigurationDefinition<
  Schema extends z.ZodType<GrowthSimpleConfigurationEntity>,
  Request extends SimpleConfigurationRequest,
> {
  readonly resourceType: GrowthSimpleConfigurationResourceType;
  readonly actionLabel: string;
  readonly schema: Schema;

  readonly createRequest: (
    operationId: string,
    entityId: string,
    configuration: CollaborativeGrowthSimpleConfiguration,
  ) => Request;

  readonly execute: (
    context: GrowthPersistenceContext,
    request: Request,
    entityId: string,
  ) => Promise<SimpleConfigurationResult>;
}

function integrityFailure(): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    "Invalid collaborative Growth configuration mutation.",
  );
}

export function createGrowthSimpleConfigurationAdapter<
  Schema extends z.ZodType<GrowthSimpleConfigurationEntity>,
  Request extends SimpleConfigurationRequest,
>(
  definition: SimpleConfigurationDefinition<Schema, Request>,
): CollaborativeMutationAdapter {
  const {
    resourceType,
    actionLabel,
    schema,
    createRequest,
    execute,
  } = definition;

  const collection =
    resolveGrowthSimpleConfigurationCollection(resourceType);

  return {
    definition: {
      module: "growth",
      resourceType,
      operation: GROWTH_SIMPLE_CONFIGURATION_OPERATION,
      requiredCapability:
        GROWTH_SIMPLE_CONFIGURATION_CAPABILITY,
    },

    validatePayload(payload) {
      return collaborativeGrowthSimpleConfigurationSchema.parse(
        payload,
      );
    },

    async prepareMutation(transaction, context, payload) {
      return withCollaborativeGrowthErrors(async () => {
        if (
          context.resource.module !== "growth" ||
          context.resource.resourceType !== resourceType ||
          context.resource.ownerUserId !== context.ownerUserId ||
          context.actorUserId === context.ownerUserId ||
          context.operation !==
            GROWTH_SIMPLE_CONFIGURATION_OPERATION ||
          context.capability !==
            GROWTH_SIMPLE_CONFIGURATION_CAPABILITY
        ) {
          integrityFailure();
        }

        const configuration =
          collaborativeGrowthSimpleConfigurationSchema.parse(
            payload,
          );

        const database = getFirebaseAdminFirestore();

        const entityId = context.resource.resourceId;

        const identity =
          createGrowthCollaborativeMutationIdentity({
            actorUserId: context.actorUserId,
            ownerUserId: context.ownerUserId,
            mutationId: context.mutationId,
          });

        const request = createRequest(
          identity.operationId,
          entityId,
          configuration,
        );

        const staging =
          createGrowthSimpleConfigurationScope({
            database,
            transaction,
            ownerUserId: context.ownerUserId,
            resourceType,
            entityId,
          });

        const canonicalContext = {
          database,
          transaction: staging.transaction,
          userId: context.ownerUserId,
          timestamp: context.occurredAt,
        };

        const loaded = await loadGrowthEntity(
          canonicalContext,
          collection,
          entityId,
          schema,
          {
            archive: "active",
            expectedVersion: configuration.expectedVersion,
          },
        );

        const result = await execute(
          canonicalContext,
          request,
          entityId,
        );

        const prepared = staging.prepare();
        const writes = prepared.inspect();

        if (
          writes.length > 1 ||
          (
            writes.length === 1 &&
            writes[0].kind !== "set"
          )
        ) {
          integrityFailure();
        }

        const proposed =
          writes.length === 0
            ? loaded.entity
            : parseCanonicalGrowthDocument(
                writes[0].data,
                schema,
              );

        const verified =
          assertGrowthSimpleConfigurationIntegrity({
            stored: loaded.entity,
            proposed,
            updates: configuration.updates,
            timestamp: context.occurredAt,
            result,
            writeCount: prepared.writeCount,
          });

        const receipt =
          await prepareGrowthOperationReceipt({
            database,
            transaction,
            context,
            operationType: request.operationType,
            payload: request.payload,
            result,
          });

        return {
          outcome: verified.changed
            ? {
                changed: true,
                change: {
                  actionLabel,
                  resourceTitle: proposed.title,
                  changedFields: [
                    ...verified.changedFields,
                  ],
                },
              }
            : {
                changed: false,
                change: null,
              },

          apply(targetTransaction) {
            prepared.apply(targetTransaction);
          },

          persistReceipt(targetTransaction) {
            receipt.persist(targetTransaction);
          },
        };
      });
    },
  };
}
