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
const receiptId = "receipt-1";

const createdAt = "2026-12-20T12:00:00.000Z";
const expiresAt = "2026-12-27T12:00:00.000Z";
const cancelledAt = "2026-12-21T12:00:00.000Z";

type ReceiptOperation =
  | "emailReceipt.get"
  | "emailReceipt.list"
  | "emailReceipt.cancel";

function responseSchema<
  Operation extends ReceiptOperation,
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

function createReceipt() {
  return {
    id: receiptId,
    email: "person@example.com",
    relationshipId: null,
    status: "submitted" as const,
    createdAt,
    expiresAt,
    cancelledAt: null,
    connectionId: null,
  };
}

function createCancelledReceipt() {
  return {
    ...createReceipt(),
    status: "cancelled" as const,
    cancelledAt,
  };
}

function createExpiredReceipt() {
  return {
    ...createReceipt(),
    status: "expired" as const,
  };
}

function createAcceptedReceipt() {
  return {
    ...createReceipt(),
    status: "accepted" as const,
    relationshipId: "relationship-1",
    connectionId: "connection-1",
  };
}

describe("Contextual email receipt retrieval", () => {
  const schema = responseSchema(
    "emailReceipt.get",
    { receiptId },
  );

  it("accepts the requested submitted receipt", () => {
    expect(
      schema.safeParse(createReceipt()).success,
    ).toBe(true);
  });

  it.each([
    "pending",
    "declined",
  ])(
    "rejects invitation-specific receipt status %s",
    (status) => {
      expect(
        schema.safeParse({
          ...createReceipt(),
          status,
        }).success,
      ).toBe(false);
    },
  );

  it("accepts a cancelled receipt", () => {
    expect(
      schema.safeParse(
        createCancelledReceipt(),
      ).success,
    ).toBe(true);
  });

  it("accepts an expired receipt", () => {
    expect(
      schema.safeParse(
        createExpiredReceipt(),
      ).success,
    ).toBe(true);
  });

  it("accepts an accepted receipt", () => {
    expect(
      schema.safeParse(
        createAcceptedReceipt(),
      ).success,
    ).toBe(true);
  });

  it("rejects an unrelated receipt identifier", () => {
    expect(
      schema.safeParse({
        ...createReceipt(),
        id: "unrelated-receipt",
      }).success,
    ).toBe(false);
  });

  it("accepts a receipt associated with a relationship", () => {
    expect(
      schema.safeParse({
        ...createReceipt(),
        relationshipId: "relationship-1",
      }).success,
    ).toBe(true);
  });

  it("rejects an invalid email address", () => {
    expect(
      schema.safeParse({
        ...createReceipt(),
        email: "invalid-email",
      }).success,
    ).toBe(false);
  });

  it("rejects a non-normalized email address", () => {
    expect(
      schema.safeParse({
        ...createReceipt(),
        email: "PERSON@EXAMPLE.COM",
      }).success,
    ).toBe(false);
  });

  it("rejects an invalid creation timestamp", () => {
    expect(
      schema.safeParse({
        ...createReceipt(),
        createdAt: "invalid",
      }).success,
    ).toBe(false);
  });

  it("rejects expiration before creation", () => {
    expect(
      schema.safeParse({
        ...createReceipt(),
        expiresAt: "2026-12-19T12:00:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("rejects a cancelled receipt without cancellation metadata", () => {
    expect(
      schema.safeParse({
        ...createCancelledReceipt(),
        cancelledAt: null,
      }).success,
    ).toBe(false);
  });

  it("rejects cancellation before receipt creation", () => {
    expect(
      schema.safeParse({
        ...createCancelledReceipt(),
        cancelledAt: "2026-12-19T12:00:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("rejects an accepted receipt without a connection", () => {
    expect(
      schema.safeParse({
        ...createAcceptedReceipt(),
        connectionId: null,
      }).success,
    ).toBe(false);
  });

  it("rejects an accepted receipt without a relationship", () => {
    expect(
      schema.safeParse({
        ...createAcceptedReceipt(),
        relationshipId: null,
      }).success,
    ).toBe(false);
  });

  it.each([
    ["ownerUserId", actorUserId],
    ["recipientUserId", "recipient-1"],
    ["recipientExists", true],
    ["accountExists", true],
    ["invitationId", "invitation-1"],
    ["deliveryStatus", "delivered"],
    ["privateNotes", "Private information"],
  ] as const)(
    "rejects unexpected disclosure of %s",
    (field, value) => {
      expect(
        schema.safeParse({
          ...createReceipt(),
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );
});

describe("Contextual email receipt cancellation", () => {
  const schema = responseSchema(
    "emailReceipt.cancel",
    { receiptId },
  );

  it("accepts a successfully cancelled receipt", () => {
    expect(
      schema.safeParse(
        createCancelledReceipt(),
      ).success,
    ).toBe(true);
  });

  it("accepts an already expired receipt", () => {
    expect(
      schema.safeParse(
        createExpiredReceipt(),
      ).success,
    ).toBe(true);
  });

  it("accepts an identical idempotent cancellation response", () => {
    const receipt = createCancelledReceipt();

    expect(
      schema.safeParse(receipt).success,
    ).toBe(true);

    expect(
      schema.safeParse(receipt).success,
    ).toBe(true);
  });

  it("rejects an unrelated cancelled receipt", () => {
    expect(
      schema.safeParse({
        ...createCancelledReceipt(),
        id: "unrelated-receipt",
      }).success,
    ).toBe(false);
  });

  it("rejects an unrelated expired receipt", () => {
    expect(
      schema.safeParse({
        ...createExpiredReceipt(),
        id: "unrelated-receipt",
      }).success,
    ).toBe(false);
  });

  it("rejects a submitted cancellation result", () => {
    expect(
      schema.safeParse(createReceipt()).success,
    ).toBe(false);
  });

  it("rejects an accepted cancellation result", () => {
    expect(
      schema.safeParse(
        createAcceptedReceipt(),
      ).success,
    ).toBe(false);
  });

  it("preserves an associated relationship identifier", () => {
    expect(
      schema.safeParse({
        ...createCancelledReceipt(),
        relationshipId: "relationship-1",
      }).success,
    ).toBe(true);
  });

  it("rejects cancellation without a timestamp", () => {
    expect(
      schema.safeParse({
        ...createCancelledReceipt(),
        cancelledAt: null,
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected recipient information", () => {
    expect(
      schema.safeParse({
        ...createCancelledReceipt(),
        recipientUserId: "recipient-1",
      }).success,
    ).toBe(false);
  });
});

describe("Contextual email receipt pagination", () => {
  const first = createReceipt();

  const second = {
    ...createReceipt(),
    id: "receipt-2",
    email: "another@example.com",
  };

  const schema = responseSchema(
    "emailReceipt.list",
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

  it("accepts receipts with different lifecycle statuses", () => {
    expect(
      schema.safeParse({
        items: [
          first,
          {
            ...createCancelledReceipt(),
            id: second.id,
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("accepts multiple receipts for the same email address", () => {
    expect(
      schema.safeParse({
        items: [
          first,
          {
            ...second,
            email: first.email,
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
            id: "receipt-3",
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate receipt identifiers", () => {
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
      "emailReceipt.list",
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
      "emailReceipt.list",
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
      "emailReceipt.list",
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

  it("rejects malformed receipts anywhere in the page", () => {
    expect(
      schema.safeParse({
        items: [
          first,
          {
            ...second,
            email: "invalid-email",
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected recipient information anywhere in the page", () => {
    expect(
      schema.safeParse({
        items: [
          first,
          {
            ...second,
            recipientUserId: "recipient-1",
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected page metadata", () => {
    expect(
      schema.safeParse({
        items: [first],
        nextCursor: null,
        recipientCount: 1,
      }).success,
    ).toBe(false);
  });

  it("uses the normalized default page limit", () => {
    const defaultSchema = responseSchema(
      "emailReceipt.list",
      {},
    );

    const items = Array.from(
      { length: 26 },
      (_, index) => ({
        ...first,
        id: `receipt-${index}`,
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
