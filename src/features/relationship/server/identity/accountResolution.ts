import "server-only";

import {
  getFirebaseAdminAuth,
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  COLLECTIONS,
  DOCUMENTS,
} from "@/config/database";

import type {
  RelationshipAccountIdentity,
  RelationshipConnectionProfile,
} from "@/types/relationship/identity";

import {
  assertEligibleRelationshipAccount,
  assertDistinctRelationshipAccounts,
  allowsIncomingConnectionRequests,
} from "../../shared/identityPolicy";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

function readFirebaseErrorCode(
  error: unknown,
): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }

  return undefined;
}

/**
 * Resolve current account eligibility from Firebase Auth.
 *
 * Firestore profile fields are not authoritative for
 * authentication, verification or account status.
 */
export async function resolveRelationshipAccount(
  userId: string,
): Promise<RelationshipAccountIdentity> {
  if (!userId.trim()) {
    throw new RelationshipDomainError(
      "ACCOUNT_UNAVAILABLE",
    );
  }

  try {
    const account =
      await getFirebaseAdminAuth().getUser(userId);

    const identity: RelationshipAccountIdentity = {
      userId: account.uid,
      emailVerified: account.emailVerified,
      disabled: account.disabled,
    };

    assertEligibleRelationshipAccount(identity);

    return identity;
  } catch (error) {
    if (error instanceof RelationshipDomainError) {
      throw error;
    }

    if (
      readFirebaseErrorCode(error) ===
      "auth/user-not-found"
    ) {
      throw new RelationshipDomainError(
        "ACCOUNT_UNAVAILABLE",
      );
    }

    throw new RelationshipDomainError(
      "TEMPORARILY_UNAVAILABLE",
    );
  }
}

/**
 * Internal exact-email lookup.
 *
 * Must never be exposed as a public account discovery
 * endpoint or return raw Firebase account records.
 */
export async function resolveRelationshipAccountByEmail(
  email: string,
): Promise<RelationshipAccountIdentity | null> {
  const normalizedEmail =
    email.trim().toLowerCase();

  if (
    normalizedEmail.length > 320 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
      normalizedEmail,
    )
  ) {
    throw new RelationshipDomainError(
      "VALIDATION_FAILED",
    );
  }

  try {
    const account =
      await getFirebaseAdminAuth().getUserByEmail(
        normalizedEmail,
      );

    const identity: RelationshipAccountIdentity = {
      userId: account.uid,
      emailVerified: account.emailVerified,
      disabled: account.disabled,
    };

    if (
      identity.disabled ||
      !identity.emailVerified
    ) {
      return null;
    }

    return identity;
  } catch (error) {
    const code = readFirebaseErrorCode(error);

    if (
      code === "auth/user-not-found" ||
      code === "auth/invalid-email"
    ) {
      return null;
    }

    throw new RelationshipDomainError(
      "TEMPORARILY_UNAVAILABLE",
    );
  }
}

/**
 * Internal preference check.
 *
 * Invitation transactions must independently recheck
 * this preference before committing a request.
 */
export async function canReceiveRelationshipRequests(
  userId: string,
): Promise<boolean> {
  if (!userId.trim()) {
    return false;
  }

  const snapshot =
    await getFirebaseAdminFirestore()
      .collection(COLLECTIONS.USERS)
      .doc(userId)
      .collection(COLLECTIONS.PREFERENCES)
      .doc(DOCUMENTS.GENERAL_PREFERENCES)
      .get();

  return (
    snapshot.exists &&
    allowsIncomingConnectionRequests(
      snapshot.data(),
    )
  );
}

/**
 * Internal invitation candidate resolution.
 *
 * A resolved candidate is not an authorized connection.
 * This function does not grant access to personal data.
 */
export async function resolveEmailInvitationCandidate(
  actorUserId: string,
  email: string,
): Promise<RelationshipAccountIdentity | null> {
  await resolveRelationshipAccount(actorUserId);

  const target =
    await resolveRelationshipAccountByEmail(email);

  if (!target) {
    return null;
  }

  assertDistinctRelationshipAccounts(
    actorUserId,
    target.userId,
  );

  if (
    !(await canReceiveRelationshipRequests(
      target.userId,
    ))
  ) {
    return null;
  }

  return target;
}

/**
 * Internal restricted profile projection.
 *
 * Callers must establish authorization before exposing
 * this projection to another account.
 */
export async function readConnectionProfile(
  userId: string,
): Promise<RelationshipConnectionProfile> {
  await resolveRelationshipAccount(userId);

  const snapshot =
    await getFirebaseAdminFirestore()
      .collection(COLLECTIONS.USERS)
      .doc(userId)
      .get();

  if (!snapshot.exists) {
    throw new RelationshipDomainError(
      "ACCOUNT_UNAVAILABLE",
    );
  }

  const data = snapshot.data();

  if (
    !data ||
    data.uid !== userId ||
    typeof data.displayName !== "string" ||
    !data.displayName.trim()
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  return {
    userId,
    displayName: data.displayName.trim(),
  };
}
