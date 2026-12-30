import {
  describe,
  expectTypeOf,
  it,
  vi,
} from "vitest";

import {
  createServiceContractHarness,
} from "../testing/serviceContractHarness";

import type {
  RelationshipService,
  RelationshipServiceRequest,
} from "./relationshipService";

import type {
  RelationshipOperationResult,
} from "./relationshipResponseRegistry";

vi.mock("./relationshipTransportBinding", () => ({
  relationshipTransport: vi.fn(),
}));

const actorUserId = "actor-1";
const otherUserId = "other-user";
const invitationId = "invitation-1";
const relationshipId = "relationship-1";
const connectionId = "connection-1";

const createdAt = "2026-12-20T12:00:00.000Z";
const resolvedAt = "2026-12-21T12:00:00.000Z";
const expiresAt = "2026-12-27T12:00:00.000Z";

const code = "0123456789ABCDEF0123456789ABCDEF";

function harness() {
  return createServiceContractHarness(actorUserId);
}

function invitationView() {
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

function declinedInvitation() {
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

function cancelledInvitation() {
  return {
    ...declinedInvitation(),
    senderUserId: actorUserId,
    recipientUserId: otherUserId,
    status: "cancelled" as const,
  };
}

function connected() {
  return {
    id: connectionId,
    participant: {
      userId: otherUserId,
      displayName: "Other user",
    },
    status: "connected" as const,
    connectedAt: createdAt,
    disconnectedAt: null,
    disconnectedBy: null,
  };
}

function disconnected() {
  return {
    ...connected(),
    participant: null,
    status: "disconnected" as const,
    disconnectedAt: resolvedAt,
    disconnectedBy: "self" as const,
  };
}

describe("Relationship invitation service contracts", () => {
  it("submits normalized email invitations", async () => {
    const request = {
      operation: "invitation.sendEmail",
      input: {
        email: "  PERSON@EXAMPLE.COM  ",
      },
    } satisfies RelationshipServiceRequest<"invitation.sendEmail">;

    const result = {
      submitted: true,
      receiptId: "receipt-1",
      expiresAt,
    };

    const test = harness();

    await test.verify(request, result, true);

    for (const disclosure of [
      { recipientUserId: otherUserId },
      { accountExists: true },
      { invitationId },
      { recipientEmail: "person@example.com" },
      { relationshipId },
    ]) {
      await test.verify(
        request,
        { ...result, ...disclosure },
        false,
      );
    }
  });

  it("accepts only the explicitly requested relationship", async () => {
    const request = {
      operation: "invitation.accept",
      input: {
        invitationId,
        relationshipId,
      },
    } satisfies RelationshipServiceRequest<"invitation.accept">;

    const result = {
      connectionId,
      relationshipId,
    };

    const test = harness();

    await test.verify(request, result, true);

    await test.verify(request, {
      ...result,
      relationshipId: "foreign-relationship",
    }, false);

    await test.verify(request, {
      ...result,
      participantUserIds: [
        actorUserId,
        otherUserId,
      ],
    }, false);
  });

  it("allows server-selected relationships", async () => {
    const test = harness();

    const result = {
      connectionId,
      relationshipId,
    };

    await test.verify({
      operation: "invitation.accept",
      input: { invitationId },
    }, result, true);

    await test.verify({
      operation: "invitation.accept",
      input: {
        invitationId,
        relationshipId: null,
      },
    }, result, true);
  });

  it("validates declined invitation ownership", async () => {
    const request = {
      operation: "invitation.decline",
      input: { invitationId },
    } satisfies RelationshipServiceRequest<"invitation.decline">;

    const result = declinedInvitation();
    const test = harness();

    await test.verify(request, result, true);

    await test.verify(request, {
      ...result,
      id: "foreign-invitation",
    }, false);

    await test.verify(request, {
      ...result,
      recipientUserId: "foreign-recipient",
      resolvedByUserId: "foreign-recipient",
    }, false);

    await test.verify(request, {
      ...result,
      method: "email",
      connectionCodeId: null,
    }, true);

    await test.verify(request, {
      ...result,
      status: "expired",
      updatedAt: expiresAt,
      resolvedAt: expiresAt,
      resolvedByUserId: null,
    }, true);
  });

  it("validates cancelled invitation ownership and method", async () => {
    const request = {
      operation: "invitation.cancel",
      input: { invitationId },
    } satisfies RelationshipServiceRequest<"invitation.cancel">;

    const result = cancelledInvitation();
    const test = harness();

    await test.verify(request, result, true);

    await test.verify(request, {
      ...result,
      id: "foreign-invitation",
    }, false);

    await test.verify(request, {
      ...result,
      senderUserId: "foreign-sender",
      resolvedByUserId: "foreign-sender",
    }, false);

    await test.verify(request, {
      ...result,
      method: "email",
      connectionCodeId: null,
    }, false);

    await test.verify(request, {
      ...result,
      status: "expired",
      updatedAt: expiresAt,
      resolvedAt: expiresAt,
      resolvedByUserId: null,
    }, true);
  });

  it("retrieves only the requested invitation", async () => {
    const request = {
      operation: "invitation.get",
      input: { invitationId },
    } satisfies RelationshipServiceRequest<"invitation.get">;

    const result = invitationView();
    const test = harness();

    await test.verify(request, result, true);

    await test.verify(request, {
      ...result,
      id: "foreign-invitation",
    }, false);

    await test.verify(request, {
      ...result,
      participant: {
        userId: actorUserId,
        displayName: "Actor",
      },
    }, false);

    await test.verify(request, {
      ...result,
      direction: "outgoing",
      method: "email",
      participant: null,
    }, true);

    await test.verify(request, {
      ...result,
      direction: "outgoing",
      method: "email",
    }, false);

    await test.verify(request, {
      ...result,
      privateNotes: "Private information",
    }, false);
  });

  it("enforces invitation pagination and direction", async () => {
    const request = {
      operation: "invitation.list",
      input: {
        direction: "incoming",
        limit: 2,
      },
    } satisfies RelationshipServiceRequest<"invitation.list">;

    const first = invitationView();
    const second = {
      ...first,
      id: "invitation-2",
    };

    const test = harness();

    await test.verify(request, {
      items: [first, second],
      nextCursor: second.id,
    }, true);

    await test.verify(request, {
      items: [],
      nextCursor: null,
    }, true);

    await test.verify(request, {
      items: [
        first,
        { ...second, direction: "outgoing" },
      ],
      nextCursor: null,
    }, false);

    await test.verify(request, {
      items: [first, first],
      nextCursor: null,
    }, false);

    await test.verify(request, {
      items: [first, second],
      nextCursor: "foreign-cursor",
    }, false);

    await test.verify({
      ...request,
      input: {
        ...request.input,
        afterId: first.id,
      },
    }, {
      items: [first, second],
      nextCursor: null,
    }, false);

    await test.verify({
      ...request,
      input: {
        ...request.input,
        afterId: first.id,
      },
    }, {
      items: [second],
      nextCursor: null,
    }, true);
  });

  it("enforces the normalized invitation page limit", async () => {
    const request = {
      operation: "invitation.list",
      input: { direction: "incoming" },
    } satisfies RelationshipServiceRequest<"invitation.list">;

    const items = Array.from(
      { length: 26 },
      (_, index) => ({
        ...invitationView(),
        id: `invitation-${index}`,
      }),
    );

    const test = harness();

    await test.verify(request, {
      items: items.slice(0, 25),
      nextCursor: null,
    }, true);

    await test.verify(request, {
      items,
      nextCursor: null,
    }, false);
  });
});

describe("Relationship connection code service contracts", () => {
  it("validates generated connection codes", async () => {
    const request = {
      operation: "code.generate",
      input: {},
    } satisfies RelationshipServiceRequest<"code.generate">;

    const result = { code, expiresAt };
    const test = harness();

    await test.verify(request, result, true);

    for (const invalidCode of [
      "",
      "ABC",
      code.toLowerCase(),
      `${code}A`,
      ` ${code}`,
    ]) {
      await test.verify(request, {
        ...result,
        code: invalidCode,
      }, false);
    }

    await test.verify(request, {
      ...result,
      codeHash: "private-hash",
    }, false);

    await test.verify(request, {
      ...result,
      ownerUserId: actorUserId,
    }, false);
  });

  it("preserves privacy during code redemption", async () => {
    const request = {
      operation: "code.redeem",
      input: { code },
    } satisfies RelationshipServiceRequest<"code.redeem">;

    const test = harness();

    await test.verify(request, {
      submitted: true,
    }, true);

    await test.verify(request, {
      submitted: false,
    }, false);

    for (const disclosure of [
      { codeExists: true },
      { codeValid: true },
      { ownerUserId: otherUserId },
      { invitationId },
      { connectionId },
      { relationshipId },
    ]) {
      await test.verify(request, {
        submitted: true,
        ...disclosure,
      }, false);
    }
  });

  it("accepts both valid code revocation outcomes", async () => {
    const request = {
      operation: "code.revoke",
      input: { code },
    } satisfies RelationshipServiceRequest<"code.revoke">;

    const test = harness();

    await test.verify(request, {
      revoked: true,
    }, true);

    await test.verify(request, {
      revoked: false,
    }, true);

    await test.verify(request, {
      revoked: "true",
    }, false);

    await test.verify(request, {
      revoked: true,
      code,
    }, false);

    await test.verify(request, {
      revoked: true,
      ownerUserId: actorUserId,
    }, false);
  });
});

describe("Relationship connection service contracts", () => {
  it("validates connection identity and participant privacy", async () => {
    const request = {
      operation: "connection.get",
      input: { connectionId },
    } satisfies RelationshipServiceRequest<"connection.get">;

    const result = connected();
    const test = harness();

    await test.verify(request, result, true);

    await test.verify(
      request,
      disconnected(),
      true,
    );

    await test.verify(request, {
      ...result,
      id: "foreign-connection",
    }, false);

    await test.verify(request, {
      ...result,
      participant: {
        userId: actorUserId,
        displayName: "Actor",
      },
    }, false);

    await test.verify(request, {
      ...disconnected(),
      participant: result.participant,
    }, false);

    await test.verify(request, {
      ...result,
      participant: {
        ...result.participant,
        email: "private@example.com",
      },
    }, false);

    await test.verify(request, {
      ...result,
      privateNotes: "Private information",
    }, false);
  });

  it("enforces connection pagination integrity", async () => {
    const request = {
      operation: "connection.list",
      input: { limit: 2 },
    } satisfies RelationshipServiceRequest<"connection.list">;

    const first = connected();
    const second = {
      ...connected(),
      id: "connection-2",
    };

    const test = harness();

    await test.verify(request, {
      items: [first, second],
      nextCursor: second.id,
    }, true);

    await test.verify(request, {
      items: [
        first,
        {
          ...disconnected(),
          id: second.id,
        },
      ],
      nextCursor: null,
    }, true);

    await test.verify(request, {
      items: [first, first],
      nextCursor: null,
    }, false);

    await test.verify(request, {
      items: [first, second],
      nextCursor: "foreign-cursor",
    }, false);

    await test.verify(request, {
      items: [
        first,
        {
          ...disconnected(),
          id: second.id,
          participant: first.participant,
        },
      ],
      nextCursor: null,
    }, false);

    await test.verify({
      ...request,
      input: {
        ...request.input,
        afterId: first.id,
      },
    }, {
      items: [first, second],
      nextCursor: null,
    }, false);

    await test.verify({
      ...request,
      input: {
        ...request.input,
        afterId: first.id,
      },
    }, {
      items: [second],
      nextCursor: null,
    }, true);
  });

  it("enforces the normalized connection page limit", async () => {
    const request = {
      operation: "connection.list",
      input: {},
    } satisfies RelationshipServiceRequest<"connection.list">;

    const items = Array.from(
      { length: 26 },
      (_, index) => ({
        ...connected(),
        id: `connection-${index}`,
      }),
    );

    const test = harness();

    await test.verify(request, {
      items: items.slice(0, 25),
      nextCursor: null,
    }, true);

    await test.verify(request, {
      items,
      nextCursor: null,
    }, false);
  });

  it("validates disconnection acknowledgements", async () => {
    const request = {
      operation: "connection.disconnect",
      input: { connectionId },
    } satisfies RelationshipServiceRequest<"connection.disconnect">;

    const result = {
      connectionId,
      disconnected: true,
      disconnectedAt: resolvedAt,
    };

    const test = harness();

    await test.verify(request, result, true);
    await test.verify(request, result, true);

    await test.verify(request, {
      ...result,
      connectionId: "foreign-connection",
    }, false);

    await test.verify(request, {
      ...result,
      disconnected: false,
    }, false);

    await test.verify(request, {
      ...result,
      participant: connected().participant,
    }, false);

    await test.verify(request, {
      ...result,
      revokedGrantIds: ["grant-1"],
    }, false);
  });
});

describe("Relationship connection service type contracts", () => {
  it("preserves all twelve operation-specific result types", () => {
    type Operation =
      | "invitation.sendEmail"
      | "invitation.accept"
      | "invitation.decline"
      | "invitation.cancel"
      | "invitation.get"
      | "invitation.list"
      | "code.generate"
      | "code.redeem"
      | "code.revoke"
      | "connection.get"
      | "connection.list"
      | "connection.disconnect";

    type Actual = {
      [Key in Operation]: ReturnType<
        typeof execute<RelationshipServiceRequest<Key>>
      >;
    };

    type Expected = {
      [Key in Operation]: Promise<
        RelationshipOperationResult<Key>
      >;
    };

    function execute<
      Request extends RelationshipServiceRequest<Operation>,
    >(
      service: RelationshipService,
      request: Request,
    ) {
      return service(request, {
        expectedUserId: actorUserId,
      });
    }

    expectTypeOf<Actual>().toEqualTypeOf<Expected>();
  });
});
