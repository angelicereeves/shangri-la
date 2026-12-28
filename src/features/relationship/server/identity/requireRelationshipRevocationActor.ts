import "server-only";

import {
  requireAuthenticatedUser,
} from "@/lib/firebase/serverAuth";

import type {
  RelationshipActor,
} from "@/types/relationship/identity";

import {
  assertRelationshipRevocationAccount,
} from "./revocationIdentity";

export async function requireRelationshipRevocationActor(
  request: Request,
): Promise<RelationshipActor> {
  const userId =
    await requireAuthenticatedUser(request);

  await assertRelationshipRevocationAccount(
    userId,
  );

  return { userId };
}
