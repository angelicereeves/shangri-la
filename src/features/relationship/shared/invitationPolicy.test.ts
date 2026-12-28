import {
  describe,
  expect,
  it,
} from "vitest";

import {
  buildInvitationCandidate,
  acceptInvitationCandidate,
  declineInvitation,
  cancelInvitation,
  expireInvitation,
  effectiveInvitationStatus,
  assertInvitationParticipant,
} from "./invitationPolicy";

import {
  relationshipInvitationSchema,
  sendEmailInvitationSchema,
  acceptInvitationSchema,
} from "@/lib/validation/relationship/invitations";

const NOW = "2026-12-28T10:00:00.000Z";
const LATER = "2026-12-28T11:00:00.000Z";
const EXPIRED = "2027-01-05T10:00:00.000Z";

function invitation() {
  return buildInvitationCandidate({
    id: "invitation-a",
    senderUserId: "user-a",
    recipientUserId: "user-b",
    senderRelationshipId: "record-a",
    method: "email",
    now: NOW,
  });
}

describe("invitation creation", () => {
  it("creates a pending invitation without a connection", () => {
    const result = invitation();

    expect(result.status).toBe("pending");
    expect(result.connectionId).toBeNull();
    expect(result.resolvedAt).toBeNull();

    expect(result.expiresAt)
      .toBe("2027-01-04T10:00:00.000Z");
  });

  it("rejects self-invitations", () => {
    expect(() =>
      buildInvitationCandidate({
        id: "invitation-a",
        senderUserId: "user-a",
        recipientUserId: "user-a",
        senderRelationshipId: null,
        method: "email",
        now: NOW,
      }),
    ).toThrow("SELF_CONNECTION");
  });

  it("supports code-based invitations", () => {
    const result = buildInvitationCandidate({
      id: "invitation-a",
      senderUserId: "user-b",
      recipientUserId: "user-a",
      senderRelationshipId: "record-b",
      recipientRelationshipId: "record-a",
      method: "code",
      connectionCodeId: "code-a",
      now: NOW,
    });

    expect(result.method).toBe("code");
    expect(result.connectionCodeId).toBe("code-a");
    expect(result.recipientUserId).toBe("user-a");
  });
});

describe("invitation acceptance", () => {
  it("allows the recipient to approve", () => {
    const result = acceptInvitationCandidate(
      invitation(),
      "user-b",
      "connection-a",
      "record-b",
      LATER,
    );

    expect(result.status).toBe("accepted");
    expect(result.connectionId).toBe("connection-a");
    expect(result.resolvedByUserId).toBe("user-b");
    expect(result.recipientRelationshipId)
      .toBe("record-b");
  });

  it.each(["user-a", "user-c"])(
    "rejects acceptance by %s",
    (actor) => {
      expect(() =>
        acceptInvitationCandidate(
          invitation(),
          actor,
          "connection-a",
          null,
          LATER,
        ),
      ).toThrow("PERMISSION_DENIED");
    },
  );

  it("rejects acceptance at expiration", () => {
    const current = invitation();

    expect(() =>
      acceptInvitationCandidate(
        current,
        "user-b",
        "connection-a",
        null,
        current.expiresAt,
      ),
    ).toThrow("CONNECTION_UNAVAILABLE");
  });

  it("rejects repeated acceptance", () => {
    const accepted = acceptInvitationCandidate(
      invitation(),
      "user-b",
      "connection-a",
      null,
      LATER,
    );

    expect(() =>
      acceptInvitationCandidate(
        accepted,
        "user-b",
        "connection-b",
        null,
        LATER,
      ),
    ).toThrow("CONNECTION_UNAVAILABLE");
  });
});

describe("invitation cancellation and decline", () => {
  it("allows the recipient to decline", () => {
    const result = declineInvitation(
      invitation(),
      "user-b",
      LATER,
    );

    expect(result.status).toBe("declined");
    expect(result.connectionId).toBeNull();
  });

  it("allows the sender to cancel", () => {
    const result = cancelInvitation(
      invitation(),
      "user-a",
      LATER,
    );

    expect(result.status).toBe("cancelled");
    expect(result.connectionId).toBeNull();
  });

  it("rejects cancellation by the recipient", () => {
    expect(() =>
      cancelInvitation(
        invitation(),
        "user-b",
        LATER,
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it("rejects decline by the sender", () => {
    expect(() =>
      declineInvitation(
        invitation(),
        "user-a",
        LATER,
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it("preserves repeated cancellation", () => {
    const cancelled = cancelInvitation(
      invitation(),
      "user-a",
      LATER,
    );

    expect(
      cancelInvitation(
        cancelled,
        "user-a",
        LATER,
      ),
    ).toBe(cancelled);
  });

  it("rejects acceptance after cancellation", () => {
    const cancelled = cancelInvitation(
      invitation(),
      "user-a",
      LATER,
    );

    expect(() =>
      acceptInvitationCandidate(
        cancelled,
        "user-b",
        "connection-a",
        null,
        LATER,
      ),
    ).toThrow("CONNECTION_UNAVAILABLE");
  });
});

describe("invitation expiration", () => {
  it("recognizes expiration without a database write", () => {
    expect(
      effectiveInvitationStatus(
        invitation(),
        EXPIRED,
      ),
    ).toBe("expired");
  });

  it("materializes an expired invitation", () => {
    const result = expireInvitation(
      invitation(),
      EXPIRED,
    );

    expect(result.status).toBe("expired");
    expect(result.resolvedByUserId).toBeNull();
  });

  it("preserves invitations before expiration", () => {
    const current = invitation();

    expect(
      expireInvitation(current, LATER),
    ).toBe(current);
  });

  it("preserves terminal invitation states", () => {
    const declined = declineInvitation(
      invitation(),
      "user-b",
      LATER,
    );

    expect(
      expireInvitation(declined, EXPIRED),
    ).toBe(declined);
  });
});

describe("invitation integrity", () => {
  it("rejects unrelated participants", () => {
    expect(() =>
      assertInvitationParticipant(
        invitation(),
        "user-c",
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it("rejects inconsistent acceptance metadata", () => {
    expect(
      relationshipInvitationSchema.safeParse({
        ...invitation(),
        status: "accepted",
      }).success,
    ).toBe(false);
  });

  it("rejects injected sender identity", () => {
    expect(
      sendEmailInvitationSchema.safeParse({
        email: "person@example.com",
        senderUserId: "another-user",
      }).success,
    ).toBe(false);
  });

  it("rejects injected connection identity", () => {
    expect(
      acceptInvitationSchema.safeParse({
        invitationId: "invitation-a",
        connectionId: "injected-connection",
      }).success,
    ).toBe(false);
  });
});
