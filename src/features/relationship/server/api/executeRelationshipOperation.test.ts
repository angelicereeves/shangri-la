import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  RelationshipApiOperation,
} from "@/types/relationship/api";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  parse: vi.fn(),
  resolveAccount: vi.fn(),

  createRecord: vi.fn(),
  updateRecord: vi.fn(),
  archiveRecord: vi.fn(),
  restoreRecord: vi.fn(),
  getRecord: vi.fn(),
  listRecords: vi.fn(),

  sendInvitation: vi.fn(),
  acceptInvitation: vi.fn(),
  declineInvitation: vi.fn(),
  cancelInvitation: vi.fn(),
  getInvitation: vi.fn(),
  listInvitations: vi.fn(),

  generateCode: vi.fn(),
  redeemCode: vi.fn(),
  revokeCode: vi.fn(),

  getConnection: vi.fn(),
  listConnections: vi.fn(),
  disconnect: vi.fn(),

  getReceipt: vi.fn(),
  listReceipts: vi.fn(),
  cancelReceipt: vi.fn(),

  listResourceDefinitions: vi.fn(),
  listOwnedResources: vi.fn(),
}));

vi.mock("@/lib/validation/relationship/api", () => ({
  relationshipApiRequestSchema: {
    parse: mocks.parse,
  },
}));

vi.mock("../identity/accountResolution", () => ({
  resolveRelationshipAccount: mocks.resolveAccount,
}));

vi.mock("../records/recordMutations", () => ({
  createRelationshipRecord: mocks.createRecord,
  updateOwnedRelationship: mocks.updateRecord,
  archiveOwnedRelationship: mocks.archiveRecord,
  restoreOwnedRelationship: mocks.restoreRecord,
}));

vi.mock("../records/recordQueries", () => ({
  getOwnedRelationship: mocks.getRecord,
  listOwnedRelationships: mocks.listRecords,
}));

vi.mock("../invitations/invitationMutations", () => ({
  sendEmailInvitation: mocks.sendInvitation,
  declineReceivedInvitation: mocks.declineInvitation,
  cancelOwnedInvitation: mocks.cancelInvitation,
}));

vi.mock("../invitations/invitationQueries", () => ({
  getOwnedInvitation: mocks.getInvitation,
  listOwnedInvitations: mocks.listInvitations,
}));

vi.mock("../invitations/connectionCodeMutations", () => ({
  generateOwnedConnectionCode: mocks.generateCode,
  redeemOwnedConnectionCode: mocks.redeemCode,
  revokeOwnedConnectionCode: mocks.revokeCode,
}));

vi.mock("../connections/acceptConnection", () => ({
  acceptReceivedInvitation: mocks.acceptInvitation,
}));

vi.mock("../connections/connectionQueries", () => ({
  getOwnedConnection: mocks.getConnection,
  listOwnedConnections: mocks.listConnections,
}));

vi.mock("../connections/disconnectConnection", () => ({
  disconnectOwnedConnection: mocks.disconnect,
}));

vi.mock("../invitations/emailInvitationReceiptQueries", () => ({
  getOwnedEmailInvitationReceipt: mocks.getReceipt,
  listOwnedEmailInvitationReceipts: mocks.listReceipts,
}));

vi.mock("../invitations/emailInvitationReceiptMutations", () => ({
  cancelOwnedEmailInvitationReceipt: mocks.cancelReceipt,
}));

vi.mock("../resources/resourceDiscoveryQueries", () => ({
  listResourceDefinitions: mocks.listResourceDefinitions,
  listOwnedResources: mocks.listOwnedResources,
}));

import {
  executeRelationshipOperation,
} from "./executeRelationshipOperation";

const actor = "authenticated-user";

const input = {
  relationshipId: "relationship-1",
  invitationId: "invitation-1",
  connectionId: "connection-1",
  receiptId: "receipt-1",
  code: "example-code",
  updates: {
    name: "Updated relationship",
  },
};

const cases = {
  "record.create": {
    handler: mocks.createRecord,
    args: [actor, input],
  },
  "record.update": {
    handler: mocks.updateRecord,
    args: [actor, input.relationshipId, input.updates],
  },
  "record.archive": {
    handler: mocks.archiveRecord,
    args: [actor, input.relationshipId],
  },
  "record.restore": {
    handler: mocks.restoreRecord,
    args: [actor, input.relationshipId],
  },
  "record.get": {
    handler: mocks.getRecord,
    args: [actor, input.relationshipId],
  },
  "record.list": {
    handler: mocks.listRecords,
    args: [actor, input],
  },
  "invitation.sendEmail": {
    handler: mocks.sendInvitation,
    args: [actor, input],
  },
  "invitation.accept": {
    handler: mocks.acceptInvitation,
    args: [actor, input],
  },
  "invitation.decline": {
    handler: mocks.declineInvitation,
    args: [actor, input],
  },
  "invitation.cancel": {
    handler: mocks.cancelInvitation,
    args: [actor, input],
  },
  "invitation.get": {
    handler: mocks.getInvitation,
    args: [actor, input],
  },
  "invitation.list": {
    handler: mocks.listInvitations,
    args: [actor, input],
  },
  "code.generate": {
    handler: mocks.generateCode,
    args: [actor, input],
  },
  "code.redeem": {
    handler: mocks.redeemCode,
    args: [actor, input],
  },
  "code.revoke": {
    handler: mocks.revokeCode,
    args: [actor, input.code],
  },
  "connection.get": {
    handler: mocks.getConnection,
    args: [actor, input],
  },
  "connection.list": {
    handler: mocks.listConnections,
    args: [actor, input],
  },
  "connection.disconnect": {
    handler: mocks.disconnect,
    args: [actor, input],
  },
  "emailReceipt.get": {
    handler: mocks.getReceipt,
    args: [actor, input],
  },
  "emailReceipt.list": {
    handler: mocks.listReceipts,
    args: [actor, input],
  },
  "emailReceipt.cancel": {
    handler: mocks.cancelReceipt,
    args: [actor, input],
  },
  "resource.definitions": {
    handler: mocks.listResourceDefinitions,
    args: [actor, input],
  },
  "resource.listOwned": {
    handler: mocks.listOwnedResources,
    args: [actor, input],
  },
} satisfies Record<
  RelationshipApiOperation,
  {
    handler: ReturnType<typeof vi.fn>;
    args: unknown[];
  }
>;

describe("Relationship operation dispatcher", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    mocks.resolveAccount.mockResolvedValue({
      userId: actor,
      emailVerified: true,
      disabled: false,
    });
  });

  it.each(Object.entries(cases))(
    "dispatches %s to the correct handler",
    async (operation, entry) => {
      const raw = {
        operation,
        input: {},
      };

      mocks.parse.mockReturnValue({
        operation,
        input,
      });

      const result = {
        operation,
        completed: true,
      };

      entry.handler.mockResolvedValue(result);

      await expect(
        executeRelationshipOperation(actor, raw),
      ).resolves.toBe(result);

      expect(mocks.parse)
        .toHaveBeenCalledExactlyOnceWith(raw);

      expect(entry.handler)
        .toHaveBeenCalledExactlyOnceWith(
          ...entry.args,
        );

      for (const candidate of Object.values(cases)) {
        if (candidate.handler !== entry.handler) {
          expect(candidate.handler)
            .not.toHaveBeenCalled();
        }
      }

      if (operation.startsWith("record.")) {
        expect(mocks.resolveAccount)
          .toHaveBeenCalledExactlyOnceWith(actor);

        expect(
          mocks.resolveAccount.mock.invocationCallOrder[0],
        ).toBeLessThan(
          entry.handler.mock.invocationCallOrder[0],
        );
      } else {
        expect(mocks.resolveAccount)
          .not.toHaveBeenCalled();
      }
    },
  );

  it("does not dispatch invalid requests", async () => {
    const failure = new Error("Invalid request");

    mocks.parse.mockImplementation(() => {
      throw failure;
    });

    await expect(
      executeRelationshipOperation(actor, {}),
    ).rejects.toBe(failure);

    expect(mocks.resolveAccount)
      .not.toHaveBeenCalled();

    for (const entry of Object.values(cases)) {
      expect(entry.handler)
        .not.toHaveBeenCalled();
    }
  });

  it("blocks record operations when eligibility fails", async () => {
    const failure = new Error("Account unavailable");

    mocks.parse.mockReturnValue({
      operation: "record.create",
      input,
    });

    mocks.resolveAccount.mockRejectedValue(failure);

    await expect(
      executeRelationshipOperation(actor, {}),
    ).rejects.toBe(failure);

    expect(mocks.createRecord)
      .not.toHaveBeenCalled();
  });

  it("preserves domain failures", async () => {
    const failure = new Error("Permission denied");

    mocks.parse.mockReturnValue({
      operation: "connection.disconnect",
      input,
    });

    mocks.disconnect.mockRejectedValue(failure);

    await expect(
      executeRelationshipOperation(actor, {}),
    ).rejects.toBe(failure);
  });
});
