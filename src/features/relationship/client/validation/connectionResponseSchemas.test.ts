import {
  describe,
  expect,
  it,
} from "vitest";

import {
  relationshipApiRequestSchema,
} from "@/lib/validation/relationship/api";

import type {
  RelationshipOperationInput,
  RelationshipParsedOperationInput,
} from "../relationshipResponseRegistry";

import {
  getRelationshipContextualResponseSchema,
} from "../relationshipContextualResponseRegistry";

const actorUserId = "actor-1";
const otherUserId = "other-user";
const connectionId = "connection-1";

const connectedAt = "2026-12-20T12:00:00.000Z";
const disconnectedAt = "2026-12-21T12:00:00.000Z";
const expiresAt = "2026-12-27T12:00:00.000Z";

type ConnectionOperation =
  | "connection.get"
  | "connection.list"
  | "connection.disconnect";

function responseSchema<
  Operation extends ConnectionOperation,
>(
  operation: Operation,
  input: RelationshipOperationInput<Operation>,
) {
  const request = relationshipApiRequestSchema.parse({
    operation,
    input,
  });

  return getRelationshipContextualResponseSchema(
    operation,
    request.input as RelationshipParsedOperationInput<Operation>,
    actorUserId,
  );
}

function createConnection() {
  return {
    id: connectionId,

    participant: {
      userId: otherUserId,
      displayName: "Other user",
    },

    status: "connected" as const,

    connectedAt,
    disconnectedAt: null,
    disconnectedBy: null,
  };
}

function createDisconnectedConnection() {
  return {
    ...createConnection(),

    participant: null,

    status: "disconnected" as const,

    disconnectedAt,
    disconnectedBy: "self" as const,
  };
}

describe("Contextual connection code generation", () => {
  const schema =
    getRelationshipContextualResponseSchema(
      "code.generate",
      {} as RelationshipParsedOperationInput<"code.generate">,
      actorUserId,
    );

  const result = {
    code: "0123456789ABCDEF0123456789ABCDEF",
    expiresAt,
  };

  it("accepts a valid generated connection code", () => {
    expect(
      schema.safeParse(result).success,
    ).toBe(true);
  });

  it.each([
    "",
    "ABC",
    "0123456789ABCDEF0123456789ABCDE",
    "0123456789ABCDEF0123456789ABCDEFF",
    "0123456789abcdef0123456789abcdef",
    "G123456789ABCDEF0123456789ABCDEF",
    " 0123456789ABCDEF0123456789ABCDEF",
    "0123456789ABCDEF0123456789ABCDEF ",
  ])(
    "rejects an invalid generated code: %s",
    (code) => {
      expect(
        schema.safeParse({
          ...result,
          code,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects a missing code", () => {
    expect(
      schema.safeParse({
        expiresAt,
      }).success,
    ).toBe(false);
  });

  it("rejects a missing expiration timestamp", () => {
    expect(
      schema.safeParse({
        code: result.code,
      }).success,
    ).toBe(false);
  });

  it("rejects an invalid expiration timestamp", () => {
    expect(
      schema.safeParse({
        ...result,
        expiresAt: "invalid",
      }).success,
    ).toBe(false);
  });

  it.each([
    ["ownerUserId", actorUserId],
    ["recipientUserId", otherUserId],
    ["connectionId", connectionId],
    ["relationshipId", "relationship-1"],
    ["codeHash", "private-code-hash"],
  ] as const)(
    "rejects unexpected disclosure of %s",
    (field, value) => {
      expect(
        schema.safeParse({
          ...result,
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );
});

describe("Contextual connection code redemption", () => {
  const schema =
    getRelationshipContextualResponseSchema(
      "code.redeem",
      {} as RelationshipParsedOperationInput<"code.redeem">,
      actorUserId,
    );

  it("accepts a privacy-preserving acknowledgement", () => {
    expect(
      schema.safeParse({
        submitted: true,
      }).success,
    ).toBe(true);
  });

  it("rejects a false submission acknowledgement", () => {
    expect(
      schema.safeParse({
        submitted: false,
      }).success,
    ).toBe(false);
  });

  it("rejects a missing acknowledgement", () => {
    expect(
      schema.safeParse({}).success,
    ).toBe(false);
  });

  it.each([
    ["codeExists", true],
    ["codeValid", true],
    ["ownerUserId", otherUserId],
    ["invitationId", "invitation-1"],
    ["connectionId", connectionId],
    ["relationshipId", "relationship-1"],
  ] as const)(
    "rejects unexpected disclosure of %s",
    (field, value) => {
      expect(
        schema.safeParse({
          submitted: true,
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );
});

describe("Contextual connection code revocation", () => {
  const schema =
    getRelationshipContextualResponseSchema(
      "code.revoke",
      {} as RelationshipParsedOperationInput<"code.revoke">,
      actorUserId,
    );

  it("accepts a successful revocation", () => {
    expect(
      schema.safeParse({
        revoked: true,
      }).success,
    ).toBe(true);
  });

  it("accepts an unchanged revocation outcome", () => {
    expect(
      schema.safeParse({
        revoked: false,
      }).success,
    ).toBe(true);
  });

  it("rejects a missing revocation outcome", () => {
    expect(
      schema.safeParse({}).success,
    ).toBe(false);
  });

  it.each([
    null,
    "true",
    "false",
    0,
    1,
  ])(
    "rejects a non-boolean revocation outcome: %s",
    (revoked) => {
      expect(
        schema.safeParse({
          revoked,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects unexpected code disclosure", () => {
    expect(
      schema.safeParse({
        revoked: true,
        code: "0123456789ABCDEF0123456789ABCDEF",
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected owner information", () => {
    expect(
      schema.safeParse({
        revoked: true,
        ownerUserId: actorUserId,
      }).success,
    ).toBe(false);
  });
});

describe("Contextual connection retrieval", () => {
  const schema = responseSchema(
    "connection.get",
    { connectionId },
  );

  it("accepts the requested connected connection", () => {
    expect(
      schema.safeParse(
        createConnection(),
      ).success,
    ).toBe(true);
  });

  it("rejects an unrelated connection identifier", () => {
    expect(
      schema.safeParse({
        ...createConnection(),
        id: "unrelated-connection",
      }).success,
    ).toBe(false);
  });

  it("rejects the actor as the other participant", () => {
    expect(
      schema.safeParse({
        ...createConnection(),
        participant: {
          userId: actorUserId,
          displayName: "Actor",
        },
      }).success,
    ).toBe(false);
  });

  it("accepts an unavailable participant profile", () => {
    expect(
      schema.safeParse({
        ...createConnection(),
        participant: null,
      }).success,
    ).toBe(true);
  });

  it("accepts a disconnected connection", () => {
    expect(
      schema.safeParse(
        createDisconnectedConnection(),
      ).success,
    ).toBe(true);
  });

  it("accepts disconnection initiated by the other participant", () => {
    expect(
      schema.safeParse({
        ...createDisconnectedConnection(),
        disconnectedBy: "other",
      }).success,
    ).toBe(true);
  });

  it("rejects participant disclosure after disconnection", () => {
    expect(
      schema.safeParse({
        ...createDisconnectedConnection(),
        participant: {
          userId: otherUserId,
          displayName: "Other user",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects a connected connection with disconnection metadata", () => {
    expect(
      schema.safeParse({
        ...createConnection(),
        disconnectedAt,
        disconnectedBy: "self",
      }).success,
    ).toBe(false);
  });

  it("rejects a disconnected connection without a timestamp", () => {
    expect(
      schema.safeParse({
        ...createDisconnectedConnection(),
        disconnectedAt: null,
      }).success,
    ).toBe(false);
  });

  it("rejects a disconnected connection without an initiating party", () => {
    expect(
      schema.safeParse({
        ...createDisconnectedConnection(),
        disconnectedBy: null,
      }).success,
    ).toBe(false);
  });

  it("rejects disconnection before connection creation", () => {
    expect(
      schema.safeParse({
        ...createDisconnectedConnection(),
        disconnectedAt: "2026-12-19T12:00:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected private relationship data", () => {
    expect(
      schema.safeParse({
        ...createConnection(),
        privateNotes: "Private notes",
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected participant email addresses", () => {
    expect(
      schema.safeParse({
        ...createConnection(),
        participant: {
          userId: otherUserId,
          displayName: "Other user",
          email: "person@example.com",
        },
      }).success,
    ).toBe(false);
  });
});

describe("Contextual connection pagination", () => {
  const first = createConnection();

  const second = {
    ...createConnection(),
    id: "connection-2",
  };

  const schema = responseSchema(
    "connection.list",
    { limit: 2 },
  );

  it("accepts an empty terminal page", () => {
    expect(
      schema.safeParse({
        items: [],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("accepts a partial terminal page", () => {
    expect(
      schema.safeParse({
        items: [first],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("accepts a full terminal page", () => {
    expect(
      schema.safeParse({
        items: [first, second],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("accepts a full continuation page", () => {
    expect(
      schema.safeParse({
        items: [first, second],
        nextCursor: second.id,
      }).success,
    ).toBe(true);
  });

  it("accepts connected and disconnected connections together", () => {
    expect(
      schema.safeParse({
        items: [
          first,
          {
            ...createDisconnectedConnection(),
            id: second.id,
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("rejects a page exceeding the requested limit", () => {
    expect(
      schema.safeParse({
        items: [
          first,
          second,
          {
            ...first,
            id: "connection-3",
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects the actor as a participant anywhere in the page", () => {
    expect(
      schema.safeParse({
        items: [
          first,
          {
            ...second,
            participant: {
              userId: actorUserId,
              displayName: "Actor",
            },
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("allows unavailable participant profiles", () => {
    expect(
      schema.safeParse({
        items: [
          first,
          {
            ...second,
            participant: null,
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("rejects participant disclosure in disconnected entries", () => {
    expect(
      schema.safeParse({
        items: [
          first,
          {
            ...createDisconnectedConnection(),
            id: second.id,
            participant: first.participant,
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate connection identifiers", () => {
    expect(
      schema.safeParse({
        items: [first, first],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects an unrelated continuation cursor", () => {
    expect(
      schema.safeParse({
        items: [first, second],
        nextCursor: "unrelated-cursor",
      }).success,
    ).toBe(false);
  });

  it("accepts a page after the requested cursor", () => {
    const nextSchema = responseSchema(
      "connection.list",
      {
        limit: 2,
        afterId: first.id,
      },
    );

    expect(
      nextSchema.safeParse({
        items: [second],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("rejects a repeated starting cursor", () => {
    const nextSchema = responseSchema(
      "connection.list",
      {
        limit: 2,
        afterId: first.id,
      },
    );

    expect(
      nextSchema.safeParse({
        items: [first, second],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects a repeated continuation cursor", () => {
    const nextSchema = responseSchema(
      "connection.list",
      {
        limit: 2,
        afterId: first.id,
      },
    );

    expect(
      nextSchema.safeParse({
        items: [first],
        nextCursor: first.id,
      }).success,
    ).toBe(false);
  });

  it("uses the normalized default page limit", () => {
    const defaultSchema = responseSchema(
      "connection.list",
      {},
    );

    const items = Array.from(
      { length: 26 },
      (_, index) => ({
        ...first,
        id: `connection-${index}`,
      }),
    );

    expect(
      defaultSchema.safeParse({
        items: items.slice(0, 25),
        nextCursor: null,
      }).success,
    ).toBe(true);

    expect(
      defaultSchema.safeParse({
        items,
        nextCursor: null,
      }).success,
    ).toBe(false);
  });
});

describe("Contextual connection disconnection", () => {
  const schema = responseSchema(
    "connection.disconnect",
    { connectionId },
  );

  const result = {
    connectionId,
    disconnected: true,
    disconnectedAt,
  };

  it("accepts the requested disconnection result", () => {
    expect(
      schema.safeParse(result).success,
    ).toBe(true);
  });

  it("rejects an unrelated connection identifier", () => {
    expect(
      schema.safeParse({
        ...result,
        connectionId: "unrelated-connection",
      }).success,
    ).toBe(false);
  });

  it("rejects a false disconnection acknowledgement", () => {
    expect(
      schema.safeParse({
        ...result,
        disconnected: false,
      }).success,
    ).toBe(false);
  });

  it("rejects a missing disconnection timestamp", () => {
    expect(
      schema.safeParse({
        connectionId,
        disconnected: true,
      }).success,
    ).toBe(false);
  });

  it("rejects an invalid disconnection timestamp", () => {
    expect(
      schema.safeParse({
        ...result,
        disconnectedAt: "invalid",
      }).success,
    ).toBe(false);
  });

  it("accepts an identical idempotent disconnection response", () => {
    expect(
      schema.safeParse(result).success,
    ).toBe(true);

    expect(
      schema.safeParse(result).success,
    ).toBe(true);
  });

  it("rejects unexpected participant information", () => {
    expect(
      schema.safeParse({
        ...result,
        participant: {
          userId: otherUserId,
          displayName: "Other user",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected sharing grant information", () => {
    expect(
      schema.safeParse({
        ...result,
        revokedGrantIds: ["grant-1"],
      }).success,
    ).toBe(false);
  });
});
