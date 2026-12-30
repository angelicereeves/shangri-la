import type {
  RelationshipAccountIdentity,
} from "@/types/relationship/identity";

import {
  RelationshipDomainError,
} from "./relationshipError";

export function assertEligibleRelationshipAccount(
  account: RelationshipAccountIdentity,
): void {
  if (
    typeof account.userId !== "string" ||
    account.userId.trim().length === 0 ||
    account.disabled !== false
  ) {
    throw new RelationshipDomainError(
      "ACCOUNT_UNAVAILABLE",
    );
  }

  if (account.emailVerified !== true) {
    throw new RelationshipDomainError(
      "EMAIL_VERIFICATION_REQUIRED",
    );
  }
}

export function assertDistinctRelationshipAccounts(
  actorUserId: string,
  targetUserId: string,
): void {
  if (
    !actorUserId.trim() ||
    !targetUserId.trim()
  ) {
    throw new RelationshipDomainError(
      "VALIDATION_FAILED",
    );
  }

  if (actorUserId === targetUserId) {
    throw new RelationshipDomainError(
      "SELF_CONNECTION",
    );
  }
}

/**
 * Missing or malformed privacy preferences must
 * never implicitly authorize incoming requests.
 */
export function allowsIncomingConnectionRequests(
  preferences: unknown,
): boolean {
  if (
    typeof preferences !== "object" ||
    preferences === null ||
    Array.isArray(preferences)
  ) {
    return false;
  }

  const privacy = (
    preferences as Record<string, unknown>
  ).privacy;

  if (
    typeof privacy !== "object" ||
    privacy === null ||
    Array.isArray(privacy)
  ) {
    return false;
  }

  return (
    privacy as Record<string, unknown>
  ).allowConnectionRequests === true;
}
