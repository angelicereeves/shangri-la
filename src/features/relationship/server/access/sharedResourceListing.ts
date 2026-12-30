import "server-only";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  RELATIONSHIP_COLLECTIONS,
} from "@/lib/firebase/relationshipPaths";

import {
  listSharedResourcesSchema,
} from "@/lib/validation/relationship/sharedResources";

import type {
  SharedResourceListItem,
  SharedResourcePage,
} from "@/types/relationship/sharedResources";

import type {
  ResourceAdapterRegistry,
} from "../resources/adapterRegistry";

import {
  resolveRelationshipAccount,
} from "../identity/accountResolution";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  authorizeSharedResource,
} from "./authorizeSharedResource";

const MAX_SCANNED_GRANTS = 100;
const SCAN_BATCH_SIZE = 25;

export async function listSharedResources(
  actorUserId: string,
  input: unknown,
  adapters: ResourceAdapterRegistry,
): Promise<SharedResourcePage> {
  const request =
    listSharedResourcesSchema.parse(input);

  await resolveRelationshipAccount(
    actorUserId,
  );

  const database =
    getFirebaseAdminFirestore();

  let baseQuery = database
    .collection(
      RELATIONSHIP_COLLECTIONS.SHARING_GRANTS,
    )
    .where(
      "recipientUserId",
      "==",
      actorUserId,
    )
    .where(
      "status",
      "==",
      "active",
    );

  if (request.connectionId !== undefined) {
    baseQuery = baseQuery.where(
      "connectionId",
      "==",
      request.connectionId,
    );
  }

  if (request.module !== undefined) {
    baseQuery = baseQuery.where(
      "resource.module",
      "==",
      request.module,
    );
  }

  if (request.resourceType !== undefined) {
    baseQuery = baseQuery.where(
      "resource.resourceType",
      "==",
      request.resourceType,
    );
  }

  baseQuery =
    baseQuery.orderBy("__name__");

  return database.runTransaction(
    async (transaction) => {
      const items:
        SharedResourceListItem[] = [];

      let cursor = request.afterId;
      let scanned = 0;
      let exhausted = false;

      while (
        items.length < request.limit &&
        scanned < MAX_SCANNED_GRANTS
      ) {
        const batchSize = Math.min(
          SCAN_BATCH_SIZE,
          MAX_SCANNED_GRANTS - scanned,
        );

        let query = baseQuery;

        if (cursor !== undefined) {
          query = query.startAfter(cursor);
        }

        const snapshot =
          await transaction.get(
            query.limit(batchSize + 1),
          );

        const documents =
          snapshot.docs.slice(0, batchSize);

        if (documents.length === 0) {
          exhausted = true;
          break;
        }

        let processed = 0;

        for (const document of documents) {
          cursor = document.id;
          scanned++;
          processed++;

          try {
            const access =
              await authorizeSharedResource(
                transaction,
                actorUserId,
                {
                  grantId: document.id,
                },
                adapters,
              );

            if (
              request.connectionId !== undefined &&
              access.connectionId !==
                request.connectionId
            ) {
              continue;
            }

            if (
              request.module !== undefined &&
              access.resource.module !==
                request.module
            ) {
              continue;
            }

            if (
              request.resourceType !== undefined &&
              access.resource.resourceType !==
                request.resourceType
            ) {
              continue;
            }

            const result =
              await adapters.readSharedContent(
                transaction,
                access.resource,
              );

            if (
              result === null ||
              result.summary.archived
            ) {
              continue;
            }

            items.push({
              ...access,
              summary: result.summary,
            });
          } catch (error) {
            if (
              error instanceof RelationshipDomainError &&
              error.code === "NOT_FOUND"
            ) {
              continue;
            }

            throw error;
          }

          if (items.length >= request.limit) {
            break;
          }
        }

        exhausted =
          processed === documents.length &&
          snapshot.docs.length <= batchSize;

        if (exhausted) {
          break;
        }
      }

      return {
        items,

        nextCursor:
          exhausted
            ? null
            : cursor ?? null,
      };
    },
  );
}
