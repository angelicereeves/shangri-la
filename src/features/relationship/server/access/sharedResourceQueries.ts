import "server-only";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import type {
  SharedResourceView,
} from "@/types/relationship/sharedResources";

import {
  getSharedResourceSchema,
} from "@/lib/validation/relationship/sharedResources";

import {
  resolveRelationshipAccount,
} from "../identity/accountResolution";

import type {
  ResourceAdapterRegistry,
} from "../resources/adapterRegistry";

import {
  validateSharedResourceContent,
} from "../resources/sharedContentIntegrity";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  authorizeSharedResource,
} from "./authorizeSharedResource";

export async function getSharedResource(
  actorUserId: string,
  input: unknown,
  adapters: ResourceAdapterRegistry,
): Promise<SharedResourceView> {
  const request =
    getSharedResourceSchema.parse(input);

  await resolveRelationshipAccount(
    actorUserId,
  );

  const database =
    getFirebaseAdminFirestore();

  return database.runTransaction(
    async (transaction) => {
      const access =
        await authorizeSharedResource(
          transaction,
          actorUserId,
          {
            grantId: request.grantId,
          },
          adapters,
        );

      const result =
        await adapters.readSharedContent(
          transaction,
          access.resource,
        );

      if (
        result === null ||
        result.summary.archived
      ) {
        throw new RelationshipDomainError(
          "NOT_FOUND",
        );
      }

      return {
        ...access,

        summary: result.summary,

        content:
          validateSharedResourceContent(
            result.content,
          ),
      };
    },
  );
}
