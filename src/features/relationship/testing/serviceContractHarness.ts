import { expect, vi } from "vitest";

import {
  relationshipApiRequestSchema,
  type RelationshipApiRequestInput,
} from "@/lib/validation/relationship/api";

import {
  createRelationshipService,
} from "../client/relationshipService";

import {
  createRelationshipTransport,
} from "../client/relationshipTransport";

export function createServiceContractHarness(
  actorUserId: string,
) {
  const user = {
    uid: actorUserId,
    getIdToken: vi.fn(
      async () => "contract-test-token",
    ),
  };

  const fetch = vi.fn<typeof globalThis.fetch>();

  const execute = createRelationshipService(
    createRelationshipTransport({
      getCurrentUser: () => user,
      fetch,
    }),
  );

  async function verify(
    request: RelationshipApiRequestInput,
    response: unknown,
    accepted: boolean,
  ): Promise<void> {
    fetch.mockClear();
    user.getIdToken.mockClear();

    const normalized =
      relationshipApiRequestSchema.parse(request);

    fetch.mockResolvedValueOnce(
      Response.json({
        ok: true,
        data: response,
      }),
    );

    const result = execute(request, {
      expectedUserId: actorUserId,
    });

    if (accepted) {
      await expect(result).resolves.toBeDefined();
    } else {
      await expect(result).rejects.toMatchObject({
        code: "INVALID_RESPONSE",
        status: 200,
      });
    }

    expect(fetch).toHaveBeenCalledTimes(1);

    expect(user.getIdToken)
      .toHaveBeenCalledTimes(1);

    expect(fetch).toHaveBeenCalledWith(
      "/api/relationship",
      expect.objectContaining({
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        redirect: "error",
        body: JSON.stringify(normalized),
        headers: expect.objectContaining({
          Authorization:
            "Bearer contract-test-token",
        }),
      }),
    );
  }

  return { verify };
}
