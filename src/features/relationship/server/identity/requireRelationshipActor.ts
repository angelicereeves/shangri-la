import "server-only";

import {
  requireAuthenticatedUser,
} from "@/lib/firebase/serverAuth";

import type {
  RelationshipActor,
} from "@/types/relationship/identity";

import {
  resolveRelationshipAccount,
} from "./accountResolution";

/**
 * Establish a trusted actor for relationship operations.
 *
 * The actor UID originates exclusively from verified
 * authentication, not client-provided operation data.
 */
export async function requireRelationshipActor(
  request: Request,
): Promise<RelationshipActor> {
  const userId =
    await requireAuthenticatedUser(request);

  const account =
    await resolveRelationshipAccount(userId);

  return {
    userId: account.userId,
  };
}
