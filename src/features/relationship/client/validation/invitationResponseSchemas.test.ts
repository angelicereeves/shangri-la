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
const invitationId = "invitation-1";
const relationshipId = "relationship-1";

const createdAt = "2026-12-20T12:00:00.000Z";
const expiresAt = "2026-12-27T12:00:00.000Z";
const resolvedAt = "2026-12-21T12:00:00.000Z";

type InvitationOperation =
  | "invitation.sendEmail"
  | "invitation.accept"
  | "invitation.decline"
  | "invitation.cancel"
  | "invitation.get"
  | "invitation.list";

function responseSchema<
  Operation extends InvitationOperation,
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

function createInvitationView() {
  return {
    id: invitationId,
    direction: "incoming" as const,
    participant: {
      userId: otherUserId,
      displayName: "Other user",
    },
    relationshipId: null,
    method: "code" as const,
    status: "pending" as const,
    connectionId: null,
    createdAt,
    expiresAt,
    resolvedAt: null,
  };
}

function createDeclinedInvitation() {
  return {
    id: invitationId,

    senderUserId: otherUserId,
    recipientUserId: actorUserId,

    senderRelationshipId: null,
    recipientRelationshipId: null,

    method: "code" as const,
    status: "declined" as const,

    connectionCodeId: "code-1",
    connectionId: null,

    createdAt,
    updatedAt: resolvedAt,
    expiresAt,
    resolvedAt,
    resolvedByUserId: actorUserId,
  };
}

function createCancelledInvitation() {
  return {
    ...createDeclinedInvitation(),

    senderUserId: actorUserId,
    recipientUserId: otherUserId,

    status: "cancelled" as const,
    resolvedByUserId: actorUserId,
  };
}

describe("Contextual email invitation submission", () => {
  const schema = responseSchema(
    "invitation.sendEmail",
    {
      email: "  PERSON@EXAMPLE.COM  ",
    },
  );

  const result = {
    submitted: true,
    receiptId: "receipt-1",
    expiresAt,
  };

  it("accepts the privacy-preserving acknowledgement", () => {
    expect(
      schema.safeParse(result).success,
    ).toBe(true);
  });

  it("rejects an unsuccessful acknowledgement", () => {
    expect(
      schema.safeParse({
        ...result,
        submitted: false,
      }).success,
    ).toBe(false);
  });

  it.each([
    ["recipientUserId", otherUserId],
    ["accountExists", true],
    ["invitationId", invitationId],
    ["recipientEmail", "person@example.com"],
    ["relationshipId", relationshipId],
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

  it("rejects a missing receipt identifier", () => {
    expect(
      schema.safeParse({
        submitted: true,
        expiresAt,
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
});

describe("Contextual invitation acceptance", () => {
  const result = {
    connectionId: "connection-1",
    relationshipId,
  };

  it("accepts the explicitly requested relationship", () => {
    const schema = responseSchema(
      "invitation.accept",
      {
        invitationId,
        relationshipId,
      },
    );

    expect(
      schema.safeParse(result).success,
    ).toBe(true);
  });

  it("rejects a different explicitly requested relationship", () => {
    const schema = responseSchema(
      "invitation.accept",
      {
        invitationId,
        relationshipId,
      },
    );

    expect(
      schema.safeParse({
        ...result,
        relationshipId: "unrelated-relationship",
      }).success,
    ).toBe(false);
  });

  it("allows a server-selected relationship", () => {
    const schema = responseSchema(
      "invitation.accept",
      { invitationId },
    );

    expect(
      schema.safeParse(result).success,
    ).toBe(true);
  });

  it("allows explicit null relationship selection", () => {
    const schema = responseSchema(
      "invitation.accept",
      {
        invitationId,
        relationshipId: null,
      },
    );

    expect(
      schema.safeParse(result).success,
    ).toBe(true);
  });

  it("accepts repeated identical acceptance results", () => {
    const schema = responseSchema(
      "invitation.accept",
      {
        invitationId,
        relationshipId,
      },
    );

    expect(
      schema.safeParse(result).success,
    ).toBe(true);

    expect(
      schema.safeParse(result).success,
    ).toBe(true);
  });

  it("rejects missing connection identifiers", () => {
    expect(
      responseSchema(
        "invitation.accept",
        { invitationId },
      ).safeParse({
        relationshipId,
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected participant information", () => {
    expect(
      responseSchema(
        "invitation.accept",
        { invitationId },
      ).safeParse({
        ...result,
        participantUserIds: [
          actorUserId,
          otherUserId,
        ],
      }).success,
    ).toBe(false);
  });
});

describe("Contextual invitation decline", () => {
  const schema = responseSchema(
    "invitation.decline",
    { invitationId },
  );

  it("accepts a valid declined invitation", () => {
    expect(
      schema.safeParse(
        createDeclinedInvitation(),
      ).success,
    ).toBe(true);
  });

  it("accepts a valid declined email invitation", () => {
    expect(
      schema.safeParse({
        ...createDeclinedInvitation(),
        method: "email",
        connectionCodeId: null,
      }).success,
    ).toBe(true);
  });

  it("rejects an unrelated invitation identifier", () => {
    expect(
      schema.safeParse({
        ...createDeclinedInvitation(),
        id: "other-invitation",
      }).success,
    ).toBe(false);
  });

  it("rejects a structurally valid foreign invitation", () => {
    expect(
      schema.safeParse({
        ...createDeclinedInvitation(),
        recipientUserId: "foreign-recipient",
        resolvedByUserId: "foreign-recipient",
      }).success,
    ).toBe(false);
  });

  it("rejects an invitation where the actor is the sender", () => {
    expect(
      schema.safeParse({
        ...createDeclinedInvitation(),
        senderUserId: actorUserId,
        recipientUserId: otherUserId,
        resolvedByUserId: otherUserId,
      }).success,
    ).toBe(false);
  });

  it("accepts a valid expired invitation", () => {
    expect(
      schema.safeParse({
        ...createDeclinedInvitation(),
        status: "expired",
        updatedAt: expiresAt,
        resolvedAt: expiresAt,
        resolvedByUserId: null,
      }).success,
    ).toBe(true);
  });

  it("rejects a foreign expired invitation", () => {
    expect(
      schema.safeParse({
        ...createDeclinedInvitation(),
        recipientUserId: "foreign-recipient",
        status: "expired",
        updatedAt: expiresAt,
        resolvedAt: expiresAt,
        resolvedByUserId: null,
      }).success,
    ).toBe(false);
  });

  it("rejects a cancelled invitation result", () => {
    expect(
      schema.safeParse({
        ...createDeclinedInvitation(),
        status: "cancelled",
        resolvedByUserId: otherUserId,
      }).success,
    ).toBe(false);
  });

  it("rejects a pending invitation result", () => {
    expect(
      schema.safeParse({
        ...createDeclinedInvitation(),
        status: "pending",
        resolvedAt: null,
        resolvedByUserId: null,
      }).success,
    ).toBe(false);
  });
});

describe("Contextual invitation cancellation", () => {
  const schema = responseSchema(
    "invitation.cancel",
    { invitationId },
  );

  it("accepts a cancelled code invitation", () => {
    expect(
      schema.safeParse(
        createCancelledInvitation(),
      ).success,
    ).toBe(true);
  });

  it("rejects direct cancellation of an email invitation", () => {
    expect(
      schema.safeParse({
        ...createCancelledInvitation(),
        method: "email",
        connectionCodeId: null,
      }).success,
    ).toBe(false);
  });

  it("rejects an unrelated invitation identifier", () => {
    expect(
      schema.safeParse({
        ...createCancelledInvitation(),
        id: "other-invitation",
      }).success,
    ).toBe(false);
  });

  it("rejects a structurally valid foreign sender", () => {
    expect(
      schema.safeParse({
        ...createCancelledInvitation(),
        senderUserId: "foreign-sender",
        resolvedByUserId: "foreign-sender",
      }).success,
    ).toBe(false);
  });

  it("rejects cancellation by the recipient", () => {
    expect(
      schema.safeParse({
        ...createCancelledInvitation(),
        senderUserId: otherUserId,
        recipientUserId: actorUserId,
        resolvedByUserId: otherUserId,
      }).success,
    ).toBe(false);
  });

  it("accepts an expired code invitation", () => {
    expect(
      schema.safeParse({
        ...createCancelledInvitation(),
        status: "expired",
        updatedAt: expiresAt,
        resolvedAt: expiresAt,
        resolvedByUserId: null,
      }).success,
    ).toBe(true);
  });

  it("rejects an expired email invitation", () => {
    expect(
      schema.safeParse({
        ...createCancelledInvitation(),
        method: "email",
        connectionCodeId: null,
        status: "expired",
        updatedAt: expiresAt,
        resolvedAt: expiresAt,
        resolvedByUserId: null,
      }).success,
    ).toBe(false);
  });

  it("rejects an expired invitation owned by another sender", () => {
    expect(
      schema.safeParse({
        ...createCancelledInvitation(),
        senderUserId: "foreign-sender",
        status: "expired",
        updatedAt: expiresAt,
        resolvedAt: expiresAt,
        resolvedByUserId: null,
      }).success,
    ).toBe(false);
  });

  it("rejects a declined cancellation result", () => {
    expect(
      schema.safeParse({
        ...createCancelledInvitation(),
        status: "declined",
        resolvedByUserId: otherUserId,
      }).success,
    ).toBe(false);
  });
});

describe("Contextual invitation retrieval", () => {
  const schema = responseSchema(
    "invitation.get",
    { invitationId },
  );

  it("accepts the requested incoming invitation", () => {
    expect(
      schema.safeParse(
        createInvitationView(),
      ).success,
    ).toBe(true);
  });

  it("accepts the requested outgoing code invitation", () => {
    expect(
      schema.safeParse({
        ...createInvitationView(),
        direction: "outgoing",
      }).success,
    ).toBe(true);
  });

  it("rejects an unrelated invitation identifier", () => {
    expect(
      schema.safeParse({
        ...createInvitationView(),
        id: "other-invitation",
      }).success,
    ).toBe(false);
  });

  it("rejects the actor as the other participant", () => {
    expect(
      schema.safeParse({
        ...createInvitationView(),
        participant: {
          userId: actorUserId,
          displayName: "Actor",
        },
      }).success,
    ).toBe(false);
  });

  it("allows a concealed participant profile", () => {
    expect(
      schema.safeParse({
        ...createInvitationView(),
        participant: null,
      }).success,
    ).toBe(true);
  });

  it("accepts a concealed outgoing email participant", () => {
    expect(
      schema.safeParse({
        ...createInvitationView(),
        direction: "outgoing",
        method: "email",
        participant: null,
      }).success,
    ).toBe(true);
  });

  it("rejects disclosure of a pending outgoing email participant", () => {
    expect(
      schema.safeParse({
        ...createInvitationView(),
        direction: "outgoing",
        method: "email",
      }).success,
    ).toBe(false);
  });

  it("accepts an accepted outgoing email participant", () => {
    expect(
      schema.safeParse({
        ...createInvitationView(),
        direction: "outgoing",
        method: "email",
        status: "accepted",
        connectionId: "connection-1",
        resolvedAt,
      }).success,
    ).toBe(true);
  });

  it("rejects unexpected private relationship information", () => {
    expect(
      schema.safeParse({
        ...createInvitationView(),
        privateNotes: "Private information",
      }).success,
    ).toBe(false);
  });
});

describe("Contextual invitation pagination", () => {
  const first = createInvitationView();

  const second = {
    ...createInvitationView(),
    id: "invitation-2",
  };

  const schema = responseSchema(
    "invitation.list",
    {
      direction: "incoming",
      limit: 2,
    },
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

  it("accepts a full continuation page", () => {
    expect(
      schema.safeParse({
        items: [first, second],
        nextCursor: second.id,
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

  it("rejects a page exceeding the requested limit", () => {
    expect(
      schema.safeParse({
        items: [
          first,
          second,
          {
            ...first,
            id: "invitation-3",
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects an invitation outside the requested direction", () => {
    expect(
      schema.safeParse({
        items: [
          first,
          {
            ...second,
            direction: "outgoing",
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("accepts the requested outgoing direction", () => {
    const outgoingSchema = responseSchema(
      "invitation.list",
      {
        direction: "outgoing",
        limit: 2,
      },
    );

    expect(
      outgoingSchema.safeParse({
        items: [{
          ...first,
          direction: "outgoing",
        }],
        nextCursor: null,
      }).success,
    ).toBe(true);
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

  it("allows concealed participant profiles", () => {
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

  it("rejects duplicate invitation identifiers", () => {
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
      "invitation.list",
      {
        direction: "incoming",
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
      "invitation.list",
      {
        direction: "incoming",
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

  it("rejects a continuation cursor that repeats the starting cursor", () => {
    const nextSchema = responseSchema(
      "invitation.list",
      {
        direction: "incoming",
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
      "invitation.list",
      { direction: "incoming" },
    );

    const items = Array.from(
      { length: 26 },
      (_, index) => ({
        ...first,
        id: `invitation-${index}`,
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
