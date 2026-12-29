import {
  describe,
  expect,
  it,
} from "vitest";

import {
  INVITATION_TTL_MS,
} from "@/types/relationship/invitations";

import {
  relationshipConnectionProfileSchema,
  relationshipInvitationViewSchema,
  relationshipConnectionViewSchema,
  emailInvitationReceiptViewSchema,
  relationshipInvitationListResultSchema,
  relationshipConnectionListResultSchema,
  emailInvitationReceiptListResultSchema,
  emailInvitationSubmissionResultSchema,
  acceptedConnectionResultSchema,
  declinedInvitationResultSchema,
  cancelledInvitationResultSchema,
  generatedConnectionCodeResultSchema,
  redeemedConnectionCodeResultSchema,
  revokedConnectionCodeResultSchema,
  disconnectedConnectionResultSchema,
} from "./connectionResponses";

const createdAt = "2026-12-29T10:00:00.000Z";
const resolvedAt = "2026-12-29T11:00:00.000Z";

const expiresAt = new Date(
  Date.parse(createdAt) + INVITATION_TTL_MS,
).toISOString();

const earlierAt = "2026-12-28T10:00:00.000Z";

const profile = {
  userId: "participant-1",
  displayName: "Test participant",
};

const invitation = {
  id: "invitation-1",
  direction: "incoming",
  participant: profile,
  relationshipId: null,
  method: "email",
  status: "pending",
  connectionId: null,
  createdAt,
  expiresAt,
  resolvedAt: null,
};

const acceptedInvitation = {
  ...invitation,
  status: "accepted",
  relationshipId: "relationship-1",
  connectionId: "connection-1",
  resolvedAt,
};

const connection = {
  id: "connection-1",
  participant: profile,
  status: "connected",
  connectedAt: createdAt,
  disconnectedAt: null,
  disconnectedBy: null,
};

const disconnectedConnection = {
  ...connection,
  participant: null,
  status: "disconnected",
  disconnectedAt: resolvedAt,
  disconnectedBy: "self",
};

const receipt = {
  id: "receipt-1",
  email: "participant@example.com",
  relationshipId: null,
  status: "submitted",
  createdAt,
  expiresAt,
  cancelledAt: null,
  connectionId: null,
};

const acceptedReceipt = {
  ...receipt,
  status: "accepted",
  relationshipId: "relationship-1",
  connectionId: "connection-1",
};

describe("relationship participant response contracts", () => {
  it("accepts the public participant projection", () => {
    expect(
      relationshipConnectionProfileSchema.parse(profile),
    ).toEqual(profile);
  });

  it.each([
    "email",
    "password",
    "accessToken",
    "privateNotes",
    "phoneNumber",
    "internalMetadata",
  ])("rejects private participant field %s", (field) => {
    expect(
      relationshipConnectionProfileSchema.safeParse({
        ...profile,
        [field]: "private-value",
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    " ",
    "../participant",
    "__private__",
  ])("rejects invalid participant identifier %s", (userId) => {
    expect(
      relationshipConnectionProfileSchema.safeParse({
        ...profile,
        userId,
      }).success,
    ).toBe(false);
  });

  it("requires a display name", () => {
    expect(
      relationshipConnectionProfileSchema.safeParse({
        userId: profile.userId,
      }).success,
    ).toBe(false);
  });
});

describe("relationship invitation response contracts", () => {
  it("accepts an incoming pending invitation", () => {
    expect(
      relationshipInvitationViewSchema.parse(invitation),
    ).toEqual(invitation);
  });

  it("accepts an invitation with an unavailable profile", () => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...invitation,
        participant: null,
      }).success,
    ).toBe(true);
  });

  it("accepts a concealed outgoing email invitation", () => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...invitation,
        direction: "outgoing",
        participant: null,
      }).success,
    ).toBe(true);
  });

  it("rejects an exposed outgoing email participant", () => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...invitation,
        direction: "outgoing",
      }).success,
    ).toBe(false);
  });

  it("accepts an outgoing code invitation", () => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...invitation,
        direction: "outgoing",
        method: "code",
      }).success,
    ).toBe(true);
  });

  it("accepts an accepted invitation", () => {
    expect(
      relationshipInvitationViewSchema.parse(
        acceptedInvitation,
      ),
    ).toEqual(acceptedInvitation);
  });

  it("accepts an accepted outgoing email invitation", () => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...acceptedInvitation,
        direction: "outgoing",
      }).success,
    ).toBe(true);
  });

  it("accepts an accepted invitation with a hidden profile", () => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...acceptedInvitation,
        participant: null,
      }).success,
    ).toBe(true);
  });

  it.each([
    "declined",
    "cancelled",
  ])("accepts a resolved %s invitation", (status) => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...invitation,
        participant: null,
        status,
        resolvedAt,
      }).success,
    ).toBe(true);
  });

  it("accepts effective expiration without persisted resolution", () => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...invitation,
        participant: null,
        status: "expired",
        resolvedAt: null,
      }).success,
    ).toBe(true);
  });

  it("accepts persisted expiration", () => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...invitation,
        participant: null,
        status: "expired",
        resolvedAt: expiresAt,
      }).success,
    ).toBe(true);
  });

  it.each([
    "accepted",
    "declined",
    "cancelled",
  ])("rejects unresolved %s invitations", (status) => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...invitation,
        status,
        connectionId:
          status === "accepted"
            ? "connection-1"
            : null,
      }).success,
    ).toBe(false);
  });

  it("rejects pending invitations with resolution timestamps", () => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...invitation,
        resolvedAt,
      }).success,
    ).toBe(false);
  });

  it("rejects accepted invitations without connections", () => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...acceptedInvitation,
        connectionId: null,
      }).success,
    ).toBe(false);
  });

  it.each([
    "pending",
    "declined",
    "cancelled",
    "expired",
  ])("rejects connections on %s invitations", (status) => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...invitation,
        status,
        connectionId: "connection-1",
        resolvedAt:
          status === "pending"
            ? null
            : resolvedAt,
      }).success,
    ).toBe(false);
  });

  it("rejects invalid invitation expiration", () => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...invitation,
        expiresAt: resolvedAt,
      }).success,
    ).toBe(false);
  });

  it("rejects resolution before creation", () => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...acceptedInvitation,
        resolvedAt: earlierAt,
      }).success,
    ).toBe(false);
  });

  it.each([
    "senderUserId",
    "recipientUserId",
    "senderRelationshipId",
    "recipientRelationshipId",
    "connectionCodeId",
    "codeDigest",
    "resolvedByUserId",
    "privateNotes",
  ])("rejects internal invitation field %s", (field) => {
    expect(
      relationshipInvitationViewSchema.safeParse({
        ...invitation,
        [field]: "private-value",
      }).success,
    ).toBe(false);
  });

  it.each(Object.keys(invitation))(
    "requires invitation field %s",
    (field) => {
      expect(
        relationshipInvitationViewSchema.safeParse({
          ...invitation,
          [field]: undefined,
        }).success,
      ).toBe(false);
    },
  );
});

describe("relationship connection response contracts", () => {
  it("accepts an active connection", () => {
    expect(
      relationshipConnectionViewSchema.parse(connection),
    ).toEqual(connection);
  });

  it("accepts an active connection without a profile", () => {
    expect(
      relationshipConnectionViewSchema.safeParse({
        ...connection,
        participant: null,
      }).success,
    ).toBe(true);
  });

  it.each([
    "self",
    "other",
  ])("accepts a connection disconnected by %s", (disconnectedBy) => {
    expect(
      relationshipConnectionViewSchema.safeParse({
        ...disconnectedConnection,
        disconnectedBy,
      }).success,
    ).toBe(true);
  });

  it("rejects participant exposure after disconnection", () => {
    expect(
      relationshipConnectionViewSchema.safeParse({
        ...disconnectedConnection,
        participant: profile,
      }).success,
    ).toBe(false);
  });

  it("rejects disconnected connections without timestamps", () => {
    expect(
      relationshipConnectionViewSchema.safeParse({
        ...disconnectedConnection,
        disconnectedAt: null,
      }).success,
    ).toBe(false);
  });

  it("rejects disconnected connections without actor attribution", () => {
    expect(
      relationshipConnectionViewSchema.safeParse({
        ...disconnectedConnection,
        disconnectedBy: null,
      }).success,
    ).toBe(false);
  });

  it("rejects active connections with disconnection timestamps", () => {
    expect(
      relationshipConnectionViewSchema.safeParse({
        ...connection,
        disconnectedAt: resolvedAt,
      }).success,
    ).toBe(false);
  });

  it("rejects active connections with disconnection attribution", () => {
    expect(
      relationshipConnectionViewSchema.safeParse({
        ...connection,
        disconnectedBy: "other",
      }).success,
    ).toBe(false);
  });

  it("rejects disconnection before connection", () => {
    expect(
      relationshipConnectionViewSchema.safeParse({
        ...disconnectedConnection,
        disconnectedAt: earlierAt,
      }).success,
    ).toBe(false);
  });

  it.each([
    "participantUserIds",
    "disconnectedByUserId",
    "invitationId",
    "privateNotes",
    "internalMetadata",
  ])("rejects internal connection field %s", (field) => {
    expect(
      relationshipConnectionViewSchema.safeParse({
        ...connection,
        [field]: "private-value",
      }).success,
    ).toBe(false);
  });

  it.each(Object.keys(connection))(
    "requires connection field %s",
    (field) => {
      expect(
        relationshipConnectionViewSchema.safeParse({
          ...connection,
          [field]: undefined,
        }).success,
      ).toBe(false);
    },
  );
});

describe("email invitation receipt response contracts", () => {
  it("accepts a submitted receipt", () => {
    expect(
      emailInvitationReceiptViewSchema.parse(receipt),
    ).toEqual(receipt);
  });

  it("accepts a receipt associated with a relationship", () => {
    expect(
      emailInvitationReceiptViewSchema.safeParse({
        ...receipt,
        relationshipId: "relationship-1",
      }).success,
    ).toBe(true);
  });

  it("accepts an accepted receipt", () => {
    expect(
      emailInvitationReceiptViewSchema.parse(
        acceptedReceipt,
      ),
    ).toEqual(acceptedReceipt);
  });

  it("accepts a cancelled receipt", () => {
    expect(
      emailInvitationReceiptViewSchema.safeParse({
        ...receipt,
        status: "cancelled",
        cancelledAt: resolvedAt,
      }).success,
    ).toBe(true);
  });

  it("accepts an expired receipt", () => {
    expect(
      emailInvitationReceiptViewSchema.safeParse({
        ...receipt,
        status: "expired",
      }).success,
    ).toBe(true);
  });

  it("rejects an accepted receipt without a connection", () => {
    expect(
      emailInvitationReceiptViewSchema.safeParse({
        ...acceptedReceipt,
        connectionId: null,
      }).success,
    ).toBe(false);
  });

  it("rejects an accepted receipt without a relationship", () => {
    expect(
      emailInvitationReceiptViewSchema.safeParse({
        ...acceptedReceipt,
        relationshipId: null,
      }).success,
    ).toBe(false);
  });

  it.each([
    "submitted",
    "cancelled",
    "expired",
  ])("rejects connections on %s receipts", (status) => {
    expect(
      emailInvitationReceiptViewSchema.safeParse({
        ...receipt,
        status,
        connectionId: "connection-1",
        cancelledAt:
          status === "cancelled"
            ? resolvedAt
            : null,
      }).success,
    ).toBe(false);
  });

  it("rejects cancellation without a timestamp", () => {
    expect(
      emailInvitationReceiptViewSchema.safeParse({
        ...receipt,
        status: "cancelled",
      }).success,
    ).toBe(false);
  });

  it.each([
    "submitted",
    "accepted",
    "expired",
  ])("rejects cancellation timestamps on %s receipts", (status) => {
    const base =
      status === "accepted"
        ? acceptedReceipt
        : receipt;

    expect(
      emailInvitationReceiptViewSchema.safeParse({
        ...base,
        status,
        cancelledAt: resolvedAt,
      }).success,
    ).toBe(false);
  });

  it.each([
    earlierAt,
    expiresAt,
    "2027-01-20T10:00:00.000Z",
  ])("rejects invalid cancellation time %s", (cancelledAt) => {
    expect(
      emailInvitationReceiptViewSchema.safeParse({
        ...receipt,
        status: "cancelled",
        cancelledAt,
      }).success,
    ).toBe(false);
  });

  it("rejects incorrect receipt expiration", () => {
    expect(
      emailInvitationReceiptViewSchema.safeParse({
        ...receipt,
        expiresAt: resolvedAt,
      }).success,
    ).toBe(false);
  });

  it.each([
    "invalid-email",
    "Participant@example.com",
    " participant@example.com",
    "participant@example.com ",
  ])("rejects noncanonical email %s", (email) => {
    expect(
      emailInvitationReceiptViewSchema.safeParse({
        ...receipt,
        email,
      }).success,
    ).toBe(false);
  });

  it.each([
    "declined",
    "pending",
    "not-found",
    "ineligible",
  ])("rejects unsupported receipt status %s", (status) => {
    expect(
      emailInvitationReceiptViewSchema.safeParse({
        ...receipt,
        status,
      }).success,
    ).toBe(false);
  });

  it.each([
    "ownerUserId",
    "invitationId",
    "recipientUserId",
    "accountExists",
    "recipientEligible",
    "deliveryStatus",
    "internalMetadata",
  ])("rejects sensitive receipt field %s", (field) => {
    expect(
      emailInvitationReceiptViewSchema.safeParse({
        ...receipt,
        [field]: "private-value",
      }).success,
    ).toBe(false);
  });

  it.each(Object.keys(receipt))(
    "requires receipt field %s",
    (field) => {
      expect(
        emailInvitationReceiptViewSchema.safeParse({
          ...receipt,
          [field]: undefined,
        }).success,
      ).toBe(false);
    },
  );
});

describe.each([
  {
    name: "invitation",
    schema: relationshipInvitationListResultSchema,
    item: invitation,
  },
  {
    name: "connection",
    schema: relationshipConnectionListResultSchema,
    item: connection,
  },
  {
    name: "receipt",
    schema: emailInvitationReceiptListResultSchema,
    item: receipt,
  },
])("$name pagination response contracts", ({ schema, item }) => {
  function items(count: number) {
    return Array.from(
      { length: count },
      (_, index) => ({
        ...item,
        id: `item-${index + 1}`,
      }),
    );
  }

  it("accepts an empty terminal page", () => {
    expect(
      schema.parse({
        items: [],
        nextCursor: null,
      }),
    ).toEqual({
      items: [],
      nextCursor: null,
    });
  });

  it("accepts a populated terminal page", () => {
    expect(
      schema.safeParse({
        items: [item],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("accepts a valid continuation cursor", () => {
    const pageItems = items(3);

    expect(
      schema.safeParse({
        items: pageItems,
        nextCursor: pageItems[2].id,
      }).success,
    ).toBe(true);
  });

  it("accepts the maximum page size", () => {
    expect(
      schema.safeParse({
        items: items(50),
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("rejects oversized pages", () => {
    expect(
      schema.safeParse({
        items: items(51),
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate identifiers", () => {
    expect(
      schema.safeParse({
        items: [item, item],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects continuation cursors on empty pages", () => {
    expect(
      schema.safeParse({
        items: [],
        nextCursor: "item-1",
      }).success,
    ).toBe(false);
  });

  it("rejects mismatched continuation cursors", () => {
    expect(
      schema.safeParse({
        items: items(3),
        nextCursor: "item-1",
      }).success,
    ).toBe(false);
  });

  it("requires the continuation cursor", () => {
    expect(
      schema.safeParse({
        items: [item],
      }).success,
    ).toBe(false);
  });

  it("rejects malformed items", () => {
    expect(
      schema.safeParse({
        items: [
          item,
          {
            ...item,
            id: null,
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected pagination metadata", () => {
    expect(
      schema.safeParse({
        items: [item],
        nextCursor: null,
        internalQuery: "private-query",
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected fields inside page items", () => {
    expect(
      schema.safeParse({
        items: [{
          ...item,
          accessToken: "private-token",
        }],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });
});

describe("relationship operation response contracts", () => {
  const submission = {
    submitted: true,
    receiptId: "receipt-1",
    expiresAt,
  };

  const acceptance = {
    connectionId: "connection-1",
    relationshipId: "relationship-1",
  };

  const generatedCode = {
    code: "0123456789ABCDEF0123456789ABCDEF",
    expiresAt,
  };

  const disconnection = {
    connectionId: "connection-1",
    disconnected: true,
    disconnectedAt: resolvedAt,
  };

  it("accepts a generic email submission acknowledgement", () => {
    expect(
      emailInvitationSubmissionResultSchema.parse(
        submission,
      ),
    ).toEqual(submission);
  });

  it.each([
    "accountExists",
    "recipientUserId",
    "recipientEligible",
    "invitationId",
    "connectionId",
    "emailDelivered",
  ])("rejects submission disclosure field %s", (field) => {
    expect(
      emailInvitationSubmissionResultSchema.safeParse({
        ...submission,
        [field]: true,
      }).success,
    ).toBe(false);
  });

  it("rejects false email submission acknowledgements", () => {
    expect(
      emailInvitationSubmissionResultSchema.safeParse({
        ...submission,
        submitted: false,
      }).success,
    ).toBe(false);
  });

  it("accepts successful connection acceptance", () => {
    expect(
      acceptedConnectionResultSchema.parse(acceptance),
    ).toEqual(acceptance);
  });

  it.each([
    "connectionId",
    "relationshipId",
  ])("requires acceptance field %s", (field) => {
    expect(
      acceptedConnectionResultSchema.safeParse({
        ...acceptance,
        [field]: null,
      }).success,
    ).toBe(false);
  });

  it("rejects extra acceptance metadata", () => {
    expect(
      acceptedConnectionResultSchema.safeParse({
        ...acceptance,
        participantUserId: "private-user",
      }).success,
    ).toBe(false);
  });

  it("accepts a canonical generated connection code", () => {
    expect(
      generatedConnectionCodeResultSchema.parse(
        generatedCode,
      ),
    ).toEqual(generatedCode);
  });

  it.each([
    "",
    "1234",
    "0123456789abcdef0123456789abcdef",
    "G123456789ABCDEF0123456789ABCDEF",
    " 0123456789ABCDEF0123456789ABCDEF",
    "0123456789ABCDEF0123456789ABCDEF0",
  ])("rejects noncanonical connection code %s", (code) => {
    expect(
      generatedConnectionCodeResultSchema.safeParse({
        ...generatedCode,
        code,
      }).success,
    ).toBe(false);
  });

  it.each([
    "codeDigest",
    "digest",
    "ownerUserId",
    "connectionCodeId",
  ])("rejects internal generated-code field %s", (field) => {
    expect(
      generatedConnectionCodeResultSchema.safeParse({
        ...generatedCode,
        [field]: "private-value",
      }).success,
    ).toBe(false);
  });

  it("accepts a generic code redemption acknowledgement", () => {
    expect(
      redeemedConnectionCodeResultSchema.parse({
        submitted: true,
      }),
    ).toEqual({
      submitted: true,
    });
  });

  it.each([
    "connectionId",
    "relationshipId",
    "invitationId",
    "participantUserId",
    "accepted",
  ])("rejects code redemption disclosure field %s", (field) => {
    expect(
      redeemedConnectionCodeResultSchema.safeParse({
        submitted: true,
        [field]: "unexpected-value",
      }).success,
    ).toBe(false);
  });

  it("rejects false code redemption acknowledgements", () => {
    expect(
      redeemedConnectionCodeResultSchema.safeParse({
        submitted: false,
      }).success,
    ).toBe(false);
  });

  it.each([
    true,
    false,
  ])("accepts revocation result %s", (revoked) => {
    expect(
      revokedConnectionCodeResultSchema.parse({
        revoked,
      }),
    ).toEqual({
      revoked,
    });
  });

  it("rejects nonboolean revocation results", () => {
    expect(
      revokedConnectionCodeResultSchema.safeParse({
        revoked: "true",
      }).success,
    ).toBe(false);
  });

  it("rejects extra revocation metadata", () => {
    expect(
      revokedConnectionCodeResultSchema.safeParse({
        revoked: true,
        code: generatedCode.code,
      }).success,
    ).toBe(false);
  });

  it("accepts successful disconnection", () => {
    expect(
      disconnectedConnectionResultSchema.parse(
        disconnection,
      ),
    ).toEqual(disconnection);
  });

  it("rejects false disconnection acknowledgements", () => {
    expect(
      disconnectedConnectionResultSchema.safeParse({
        ...disconnection,
        disconnected: false,
      }).success,
    ).toBe(false);
  });

  it("rejects malformed disconnection timestamps", () => {
    expect(
      disconnectedConnectionResultSchema.safeParse({
        ...disconnection,
        disconnectedAt: "invalid-timestamp",
      }).success,
    ).toBe(false);
  });

  it("rejects private disconnection metadata", () => {
    expect(
      disconnectedConnectionResultSchema.safeParse({
        ...disconnection,
        disconnectedByUserId: "private-user",
      }).success,
    ).toBe(false);
  });

  it.each([
    emailInvitationSubmissionResultSchema,
    acceptedConnectionResultSchema,
    generatedConnectionCodeResultSchema,
    redeemedConnectionCodeResultSchema,
    revokedConnectionCodeResultSchema,
    disconnectedConnectionResultSchema,
    declinedInvitationResultSchema,
    cancelledInvitationResultSchema,
  ])("rejects null operation responses", (schema) => {
    expect(
      schema.safeParse(null).success,
    ).toBe(false);
  });
});

describe("raw invitation mutation response contracts", () => {
  const pendingRecord = {
    id: "invitation-1",

    senderUserId: "sender-1",
    recipientUserId: "recipient-1",

    senderRelationshipId: "relationship-1",
    recipientRelationshipId: null,

    method: "email",
    status: "pending",

    connectionCodeId: null,
    connectionId: null,

    createdAt,
    updatedAt: createdAt,
    expiresAt,

    resolvedAt: null,
    resolvedByUserId: null,
  };

  const declinedRecord = {
    ...pendingRecord,
    status: "declined",
    updatedAt: resolvedAt,
    resolvedAt,
    resolvedByUserId: pendingRecord.recipientUserId,
  };

  const cancelledRecord = {
    ...pendingRecord,
    status: "cancelled",
    updatedAt: resolvedAt,
    resolvedAt,
    resolvedByUserId: pendingRecord.senderUserId,
  };

  const expiredRecord = {
    ...pendingRecord,
    status: "expired",
    updatedAt: expiresAt,
    resolvedAt: expiresAt,
    resolvedByUserId: null,
  };

  const acceptedRecord = {
    ...pendingRecord,
    status: "accepted",
    recipientRelationshipId: "relationship-2",
    connectionId: "connection-1",
    updatedAt: resolvedAt,
    resolvedAt,
    resolvedByUserId: pendingRecord.recipientUserId,
  };

  it("accepts a successfully declined invitation", () => {
    expect(
      declinedInvitationResultSchema.parse(declinedRecord),
    ).toEqual(declinedRecord);
  });

  it("accepts a successfully cancelled invitation", () => {
    expect(
      cancelledInvitationResultSchema.parse(cancelledRecord),
    ).toEqual(cancelledRecord);
  });

  it("accepts expiration during a decline operation", () => {
    expect(
      declinedInvitationResultSchema.parse(expiredRecord),
    ).toEqual(expiredRecord);
  });

  it("accepts expiration during a cancellation operation", () => {
    expect(
      cancelledInvitationResultSchema.parse(expiredRecord),
    ).toEqual(expiredRecord);
  });

  it("rejects cancellation results from decline operations", () => {
    expect(
      declinedInvitationResultSchema.safeParse(cancelledRecord)
        .success,
    ).toBe(false);
  });

  it("rejects decline results from cancellation operations", () => {
    expect(
      cancelledInvitationResultSchema.safeParse(declinedRecord)
        .success,
    ).toBe(false);
  });

  describe.each([
    {
      name: "decline",
      schema: declinedInvitationResultSchema,
      record: declinedRecord,
      wrongActor: pendingRecord.senderUserId,
    },
    {
      name: "cancellation",
      schema: cancelledInvitationResultSchema,
      record: cancelledRecord,
      wrongActor: pendingRecord.recipientUserId,
    },
  ])("$name mutation integrity", ({
    schema,
    record,
    wrongActor,
  }) => {
    it("accepts a resolved code invitation", () => {
      const value = {
        ...record,
        method: "code",
        connectionCodeId: "code-1",
      };

      expect(schema.parse(value)).toEqual(value);
    });

    it("rejects pending invitations", () => {
      expect(
        schema.safeParse(pendingRecord).success,
      ).toBe(false);
    });

    it("rejects accepted invitations", () => {
      expect(
        schema.safeParse(acceptedRecord).success,
      ).toBe(false);
    });

    it("rejects an incorrect resolution actor", () => {
      expect(
        schema.safeParse({
          ...record,
          resolvedByUserId: wrongActor,
        }).success,
      ).toBe(false);
    });

    it("rejects missing resolution actors", () => {
      expect(
        schema.safeParse({
          ...record,
          resolvedByUserId: null,
        }).success,
      ).toBe(false);
    });

    it("rejects missing resolution timestamps", () => {
      expect(
        schema.safeParse({
          ...record,
          resolvedAt: null,
        }).success,
      ).toBe(false);
    });

    it("rejects resolution before creation", () => {
      expect(
        schema.safeParse({
          ...record,
          resolvedAt: earlierAt,
        }).success,
      ).toBe(false);
    });

    it("rejects resolution after the last update", () => {
      expect(
        schema.safeParse({
          ...record,
          updatedAt: createdAt,
        }).success,
      ).toBe(false);
    });

    it("rejects resolution at expiration", () => {
      expect(
        schema.safeParse({
          ...record,
          resolvedAt: expiresAt,
          updatedAt: expiresAt,
        }).success,
      ).toBe(false);
    });

    it("rejects premature expiration", () => {
      expect(
        schema.safeParse({
          ...expiredRecord,
          resolvedAt,
          updatedAt: resolvedAt,
        }).success,
      ).toBe(false);
    });

    it("rejects expiration without a resolution timestamp", () => {
      expect(
        schema.safeParse({
          ...expiredRecord,
          resolvedAt: null,
        }).success,
      ).toBe(false);
    });

    it("rejects expiration attributed to a participant", () => {
      expect(
        schema.safeParse({
          ...expiredRecord,
          resolvedByUserId: pendingRecord.senderUserId,
        }).success,
      ).toBe(false);
    });

    it("rejects connections on expired invitations", () => {
      expect(
        schema.safeParse({
          ...expiredRecord,
          connectionId: "connection-1",
        }).success,
      ).toBe(false);
    });

    it("rejects connections on resolved invitations", () => {
      expect(
        schema.safeParse({
          ...record,
          connectionId: "connection-1",
        }).success,
      ).toBe(false);
    });

    it("rejects identical sender and recipient identifiers", () => {
      expect(
        schema.safeParse({
          ...record,
          recipientUserId: record.senderUserId,
        }).success,
      ).toBe(false);
    });

    it("rejects code invitations without code identifiers", () => {
      expect(
        schema.safeParse({
          ...record,
          method: "code",
        }).success,
      ).toBe(false);
    });

    it("rejects code identifiers on email invitations", () => {
      expect(
        schema.safeParse({
          ...record,
          connectionCodeId: "code-1",
        }).success,
      ).toBe(false);
    });

    it.each([
      "codeDigest",
      "plaintextCode",
      "accessToken",
      "refreshToken",
      "privateNotes",
      "recipientEmail",
      "internalMetadata",
    ])("rejects unexpected field %s", (field) => {
      expect(
        schema.safeParse({
          ...record,
          [field]: "private-value",
        }).success,
      ).toBe(false);
    });

    it.each(Object.keys(pendingRecord))(
      "requires raw invitation field %s",
      (field) => {
        expect(
          schema.safeParse({
            ...record,
            [field]: undefined,
          }).success,
        ).toBe(false);
      },
    );
  });
});
