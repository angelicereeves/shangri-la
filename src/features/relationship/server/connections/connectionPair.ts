import "server-only";

import { createHash } from "node:crypto";

import {
  canonicalConnectionParticipants,
} from "../../shared/connectionPolicy";

export function createConnectionPairId(
  firstUserId: string,
  secondUserId: string,
): string {
  const participants =
    canonicalConnectionParticipants(
      firstUserId,
      secondUserId,
    );

  return createHash("sha256")
    .update(
      JSON.stringify([
        "relationship-pair-v1",
        ...participants,
      ]),
    )
    .digest("hex");
}
