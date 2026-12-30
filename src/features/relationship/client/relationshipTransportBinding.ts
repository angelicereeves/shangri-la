import { auth } from "@/lib/firebase/client";

import {
  createRelationshipTransport,
  type RelationshipTransport,
} from "./relationshipTransport";

/**
 * Production Relationship transport.
 *
 * Resolve the authenticated account at request time rather
 * than capturing an account during module initialization.
 *
 * All requests continue through the existing authenticated
 * transport and its cancellation, account isolation, request
 * validation, and response validation safeguards.
 */
export const relationshipTransport: RelationshipTransport =
  createRelationshipTransport({
    getCurrentUser: () => auth.currentUser,

    fetch: (input, init) =>
      globalThis.fetch(input, init),
  });
