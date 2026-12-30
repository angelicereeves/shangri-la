import {
  relationshipResponseSchemas,
  type RelationshipParsedOperationInput,
  type RelationshipResponseRegistry,
} from "../relationshipResponseRegistry";

type ConnectionResponseOperation =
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
  | "connection.disconnect"
  | "emailReceipt.get"
  | "emailReceipt.list"
  | "emailReceipt.cancel";

type ConnectionResponseFactories = {
  readonly [Operation in ConnectionResponseOperation]: (
    input: RelationshipParsedOperationInput<Operation>,
    actorUserId: string,
  ) => RelationshipResponseRegistry[Operation];
};

interface PageRequest {
  readonly limit: number;
  readonly afterId?: string;
}

interface ResponsePage {
  readonly items: readonly {
    readonly id: string;
  }[];
  readonly nextCursor: string | null;
}

function matchesPageRequest(
  page: ResponsePage,
  input: PageRequest,
): boolean {
  return (
    page.items.length <= input.limit &&
    (
      input.afterId === undefined ||
      page.nextCursor !== input.afterId
    ) &&
    (
      input.afterId === undefined ||
      page.items.every(
        (item) => item.id !== input.afterId,
      )
    )
  );
}

function isOtherParticipant(
  participant: {
    readonly userId: string;
  } | null,
  actorUserId: string,
): boolean {
  return (
    participant === null ||
    participant.userId !== actorUserId
  );
}

export const connectionResponseFactories = Object.freeze({
  "invitation.sendEmail": () =>
    relationshipResponseSchemas["invitation.sendEmail"],

  "invitation.accept": (input) =>
    relationshipResponseSchemas["invitation.accept"]
      .refine(
        (result) =>
          input.relationshipId === null ||
          result.relationshipId === input.relationshipId,
        {
          path: ["relationshipId"],
          message: "Unexpected accepted relationship identifier.",
        },
      ),

  "invitation.decline": (input, actorUserId) =>
    relationshipResponseSchemas["invitation.decline"]
      .refine(
        (invitation) =>
          invitation.id === input.invitationId,
        {
          path: ["id"],
          message: "Unexpected invitation identifier.",
        },
      )
      .refine(
        (invitation) =>
          invitation.recipientUserId === actorUserId,
        {
          path: ["recipientUserId"],
          message: "Unexpected invitation recipient.",
        },
      ),

  "invitation.cancel": (input, actorUserId) =>
    relationshipResponseSchemas["invitation.cancel"]
      .refine(
        (invitation) =>
          invitation.id === input.invitationId,
        {
          path: ["id"],
          message: "Unexpected invitation identifier.",
        },
      )
      .refine(
        (invitation) =>
          invitation.senderUserId === actorUserId,
        {
          path: ["senderUserId"],
          message: "Unexpected invitation sender.",
        },
      )
      .refine(
        (invitation) => invitation.method === "code",
        {
          path: ["method"],
          message: "Only code invitations may be cancelled directly.",
        },
      ),

  "invitation.get": (input, actorUserId) =>
    relationshipResponseSchemas["invitation.get"]
      .refine(
        (invitation) =>
          invitation.id === input.invitationId,
        {
          path: ["id"],
          message: "Unexpected invitation identifier.",
        },
      )
      .refine(
        (invitation) =>
          isOtherParticipant(
            invitation.participant,
            actorUserId,
          ),
        {
          path: ["participant"],
          message: "Invalid invitation participant.",
        },
      ),

  "invitation.list": (input, actorUserId) =>
    relationshipResponseSchemas["invitation.list"]
      .refine(
        (page) => matchesPageRequest(page, input),
        {
          path: ["items"],
          message: "Invitation page does not match the request.",
        },
      )
      .superRefine((page, context) => {
        page.items.forEach((invitation, index) => {
          if (invitation.direction !== input.direction) {
            context.addIssue({
              code: "custom",
              path: ["items", index, "direction"],
              message: "Unexpected invitation direction.",
            });
          }

          if (
            !isOtherParticipant(
              invitation.participant,
              actorUserId,
            )
          ) {
            context.addIssue({
              code: "custom",
              path: ["items", index, "participant"],
              message: "Invalid invitation participant.",
            });
          }
        });
      }),

  "code.generate": () =>
    relationshipResponseSchemas["code.generate"],

  "code.redeem": () =>
    relationshipResponseSchemas["code.redeem"],

  "code.revoke": () =>
    relationshipResponseSchemas["code.revoke"],

  "connection.get": (input, actorUserId) =>
    relationshipResponseSchemas["connection.get"]
      .refine(
        (connection) =>
          connection.id === input.connectionId,
        {
          path: ["id"],
          message: "Unexpected connection identifier.",
        },
      )
      .refine(
        (connection) =>
          isOtherParticipant(
            connection.participant,
            actorUserId,
          ),
        {
          path: ["participant"],
          message: "Invalid connection participant.",
        },
      ),

  "connection.list": (input, actorUserId) =>
    relationshipResponseSchemas["connection.list"]
      .refine(
        (page) => matchesPageRequest(page, input),
        {
          path: ["items"],
          message: "Connection page does not match the request.",
        },
      )
      .superRefine((page, context) => {
        page.items.forEach((connection, index) => {
          if (
            !isOtherParticipant(
              connection.participant,
              actorUserId,
            )
          ) {
            context.addIssue({
              code: "custom",
              path: ["items", index, "participant"],
              message: "Invalid connection participant.",
            });
          }
        });
      }),

  "connection.disconnect": (input) =>
    relationshipResponseSchemas["connection.disconnect"]
      .refine(
        (result) =>
          result.connectionId === input.connectionId,
        {
          path: ["connectionId"],
          message: "Unexpected disconnected connection identifier.",
        },
      ),

  "emailReceipt.get": (input) =>
    relationshipResponseSchemas["emailReceipt.get"]
      .refine(
        (receipt) => receipt.id === input.receiptId,
        {
          path: ["id"],
          message: "Unexpected email receipt identifier.",
        },
      ),

  "emailReceipt.list": (input) =>
    relationshipResponseSchemas["emailReceipt.list"]
      .refine(
        (page) => matchesPageRequest(page, input),
        {
          path: ["items"],
          message: "Email receipt page does not match the request.",
        },
      ),

  "emailReceipt.cancel": (input) =>
    relationshipResponseSchemas["emailReceipt.cancel"]
      .refine(
        (receipt) => receipt.id === input.receiptId,
        {
          path: ["id"],
          message: "Unexpected cancelled email receipt identifier.",
        },
      ),
} satisfies ConnectionResponseFactories);
