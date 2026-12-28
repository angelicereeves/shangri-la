import "server-only";

import {
  getFirebaseAdminAuth,
} from "@/lib/firebase/admin";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

export async function assertRelationshipRevocationAccount(
  userId: string,
): Promise<void> {
  if (!userId.trim()) {
    throw new RelationshipDomainError(
      "UNAUTHENTICATED",
    );
  }

  try {
    const account =
      await getFirebaseAdminAuth().getUser(userId);

    if (
      account.disabled ||
      account.uid !== userId
    ) {
      throw new RelationshipDomainError(
        "ACCOUNT_UNAVAILABLE",
      );
    }
  } catch (error) {
    if (error instanceof RelationshipDomainError) {
      throw error;
    }

    const code =
      typeof error === "object" &&
      error !== null &&
      "code" in error
        ? error.code
        : null;

    if (code === "auth/user-not-found") {
      throw new RelationshipDomainError(
        "ACCOUNT_UNAVAILABLE",
      );
    }

    throw new RelationshipDomainError(
      "TEMPORARILY_UNAVAILABLE",
    );
  }
}
