import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  buildEmailInvitationReceipt,
  parseStoredEmailInvitationReceipt,
  projectEmailInvitationReceipt,
  cancelEmailInvitationReceiptCandidate,
} from "./emailInvitationReceiptPolicy";

import {
  buildInvitationCandidate,
  acceptInvitationCandidate,
  declineInvitation,
  cancelInvitation,
} from "../../shared/invitationPolicy";

const createdAt = "2026-12-01T10:00:00.000Z";
const now = "2026-12-01T11:00:00.000Z";
const expiredAt = "2026-12-09T10:00:00.000Z";

function receipt(linked = true) {
  return buildEmailInvitationReceipt({
    id: "receipt-a",
    ownerUserId: "user-a",
    email: "recipient@example.com",
    relationshipId: "relationship-a",
    invitationId:
      linked ? "invitation-a" : null,
    now: createdAt,
  });
}

function invitation() {
  return buildInvitationCandidate({
    id: "invitation-a",
    senderUserId: "user-a",
    recipientUserId: "user-b",
    senderRelationshipId: "relationship-a",
    method: "email",
    now: createdAt,
  });
}

describe("email invitation receipt privacy", () => {
  it("conceals recipient eligibility", () => {
    expect(
      projectEmailInvitationReceipt(
        receipt(),
        invitation(),
        "user-a",
        now,
      ),
    ).toEqual(
      projectEmailInvitationReceipt(
        receipt(false),
        null,
        "user-a",
        now,
      ),
    );
  });

  it("does not reveal a recipient decline", () => {
    const declined = declineInvitation(
      invitation(),
      "user-b",
      now,
    );

    expect(
      projectEmailInvitationReceipt(
        receipt(),
        declined,
        "user-a",
        now,
      ),
    ).toEqual(
      projectEmailInvitationReceipt(
        receipt(false),
        null,
        "user-a",
        now,
      ),
    );
  });

  it("reveals acceptance after explicit consent", () => {
    const accepted =
      acceptInvitationCandidate(
        invitation(),
        "user-b",
        "connection-a",
        "relationship-b",
        now,
      );

    expect(
      projectEmailInvitationReceipt(
        receipt(),
        accepted,
        "user-a",
        now,
      ),
    ).toMatchObject({
      status: "accepted",
      connectionId: "connection-a",
    });
  });

  it("never exposes internal recipient metadata", () => {
    const view =
      projectEmailInvitationReceipt(
        receipt(),
        invitation(),
        "user-a",
        now,
      );

    expect(view).not.toHaveProperty(
      "invitationId",
    );

    expect(view).not.toHaveProperty(
      "recipientUserId",
    );

    expect(view).not.toHaveProperty(
      "ownerUserId",
    );
  });

  it("rejects unrelated accounts", () => {
    expect(() =>
      projectEmailInvitationReceipt(
        receipt(),
        invitation(),
        "user-c",
        now,
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it("rejects incorrect stored ownership", () => {
    expect(() =>
      parseStoredEmailInvitationReceipt(
        receipt(),
        "user-c",
        "receipt-a",
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects incorrect invitation linkage", () => {
    expect(() =>
      projectEmailInvitationReceipt(
        receipt(),
        {
          ...invitation(),
          id: "another-invitation",
        },
        "user-a",
        now,
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects missing linked invitations", () => {
    expect(() =>
      projectEmailInvitationReceipt(
        receipt(),
        null,
        "user-a",
        now,
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it.each([true, false])(
    "expires receipts regardless of linkage: %s",
    (linked) => {
      expect(
        projectEmailInvitationReceipt(
          receipt(linked),
          linked ? invitation() : null,
          "user-a",
          expiredAt,
        ).status,
      ).toBe("expired");
    },
  );

  it("cancels unlinked submissions", () => {
    const candidate =
      cancelEmailInvitationReceiptCandidate(
        receipt(false),
        null,
        "user-a",
        now,
      );

    expect(
      projectEmailInvitationReceipt(
        candidate,
        null,
        "user-a",
        now,
      ).status,
    ).toBe("cancelled");
  });

  it("supports synchronized cancellation", () => {
    const candidate =
      cancelEmailInvitationReceiptCandidate(
        receipt(),
        invitation(),
        "user-a",
        now,
      );

    const cancelled =
      cancelInvitation(
        invitation(),
        "user-a",
        now,
      );

    expect(
      projectEmailInvitationReceipt(
        candidate,
        cancelled,
        "user-a",
        now,
      ).status,
    ).toBe("cancelled");
  });

  it("rejects cancellation after acceptance", () => {
    const accepted =
      acceptInvitationCandidate(
        invitation(),
        "user-b",
        "connection-a",
        "relationship-b",
        now,
      );

    expect(() =>
      cancelEmailInvitationReceiptCandidate(
        receipt(),
        accepted,
        "user-a",
        now,
      ),
    ).toThrow("CONFLICT");
  });

  it("preserves repeated cancellation", () => {
    const candidate =
      cancelEmailInvitationReceiptCandidate(
        receipt(false),
        null,
        "user-a",
        now,
      );

    expect(
      cancelEmailInvitationReceiptCandidate(
        candidate,
        null,
        "user-a",
        now,
      ),
    ).toBe(candidate);
  });

  it("preserves expired submissions", () => {
    const original = receipt(false);

    expect(
      cancelEmailInvitationReceiptCandidate(
        original,
        null,
        "user-a",
        expiredAt,
      ),
    ).toBe(original);
  });
});
