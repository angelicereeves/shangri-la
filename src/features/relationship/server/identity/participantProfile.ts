import "server-only";

import type {
  RelationshipConnectionProfile,
} from "@/types/relationship/identity";

import {
  readConnectionProfile,
} from "./accountResolution";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

/**
 * Internal helper.
 *
 * The caller must establish invitation or connection
 * authorization before requesting a profile.
 */
export async function readAvailableParticipantProfile(
  userId: string,
): Promise<RelationshipConnectionProfile | null> {
  try {
    return await readConnectionProfile(userId);
  } catch (error) {
    if (
      error instanceof RelationshipDomainError &&
      (
        error.code === "ACCOUNT_UNAVAILABLE" ||
        error.code === "EMAIL_VERIFICATION_REQUIRED"
      )
    ) {
      return null;
    }

    throw error;
  }
}

/**
 * Request-scoped profile cache.
 *
 * Never reuse this cache across authenticated requests.
 */
export function createParticipantProfileReader() {
  const cache = new Map<
    string,
    Promise<RelationshipConnectionProfile | null>
  >();

  return (
    userId: string,
  ): Promise<RelationshipConnectionProfile | null> => {
    const existing = cache.get(userId);

    if (existing) {
      return existing;
    }

    const pending =
      readAvailableParticipantProfile(userId);

    cache.set(userId, pending);

    return pending;
  };
}
