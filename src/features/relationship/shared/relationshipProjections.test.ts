import {
  describe,
  expect,
  it,
} from "vitest";

import {
  buildInvitationCandidate,
  acceptInvitationCandidate,
} from "./invitationPolicy";

import {
  buildAcceptedConnectionCandidate,
  disconnectConnection,
} from "./connectionPolicy";

import {
  projectInvitation,
  projectConnection,
  getOtherInvitationParticipant,
} from "./relationshipProjections";

const NOW = "2026-12-28T10:00:00.000Z";
const LATER = "2026-12-28T11:00:00.000Z";
const EXPIRED = "2027-01-05T10:00:00.000Z";

const profileA = {
  userId: "user-a",
  displayName: "Person A",
};

const profileB = {
  userId: "user-b",
  displayName: "Person B",
};

function invitation() {
  return buildInvitationCandidate({
    id: "invitation-a",

    senderUserId: "user-a",
    recipientUserId: "user-b",

    senderRelationshipId: "private-record-a",
    recipientRelationshipId: "private-record-b",

    method: "code",
    connectionCodeId: "private-code-digest",

    now: NOW,
  });
}

function connection() {
  return buildAcceptedConnectionCandidate({
    id: "connection-a",
    invitationId: "invitation-a",

    initiatedByUserId: "user-a",
    acceptedByUserId: "user-b",

    now: NOW,
  });
}

describe("privacy-safe invitation projections", () => {
  it("returns the sender's own relationship identifier", () => {
    const view = projectInvitation(
      invitation(),
      "user-a",
      profileB,
      NOW,
    );

    expect(view.direction).toBe("outgoing");

    expect(view.relationshipId)
      .toBe("private-record-a");

    expect(view.participant)
      .toEqual(profileB);
  });

  it("returns the recipient's own relationship identifier", () => {
    const view = projectInvitation(
      invitation(),
      "user-b",
      profileA,
      NOW,
    );

    expect(view.direction).toBe("incoming");

    expect(view.relationshipId)
      .toBe("private-record-b");
  });

  it("excludes the other person's private relationship identifier", () => {
    const view = projectInvitation(
      invitation(),
      "user-a",
      profileB,
      NOW,
    );

    expect(JSON.stringify(view))
      .not.toContain("private-record-b");
  });

  it("excludes connection code digests", () => {
    const view = projectInvitation(
      invitation(),
      "user-a",
      profileB,
      NOW,
    );

    expect(JSON.stringify(view))
      .not.toContain("private-code-digest");

    expect(view)
      .not.toHaveProperty("connectionCodeId");
  });

  it("rejects unrelated accounts", () => {
    expect(() =>
      projectInvitation(
        invitation(),
        "user-c",
        null,
        NOW,
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it("rejects mismatched participant profiles", () => {
    expect(() =>
      projectInvitation(
        invitation(),
        "user-a",
        profileA,
        NOW,
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("supports unavailable participant profiles", () => {
    const view = projectInvitation(
      invitation(),
      "user-a",
      null,
      NOW,
    );

    expect(view.participant).toBeNull();
  });

  it("reports effective expiration", () => {
    const view = projectInvitation(
      invitation(),
      "user-a",
      profileB,
      EXPIRED,
    );

    expect(view.status).toBe("expired");
  });

  it("preserves accepted connection identifiers", () => {
    const accepted =
      acceptInvitationCandidate(
        invitation(),
        "user-b",
        "connection-a",
        "private-record-b",
        LATER,
      );

    const view = projectInvitation(
      accepted,
      "user-b",
      profileA,
      LATER,
    );

    expect(view.connectionId)
      .toBe("connection-a");
  });

  it("conceals unaccepted outgoing email profiles", () => {
    const emailInvitation =
      buildInvitationCandidate({
        id: "email-invitation",
        senderUserId: "user-a",
        recipientUserId: "user-b",
        senderRelationshipId: null,
        method: "email",
        now: NOW,
      });

    const view = projectInvitation(
      emailInvitation,
      "user-a",
      profileB,
      NOW,
    );

    expect(view.participant).toBeNull();
  });

  it("resolves only the other participant", () => {
    expect(
      getOtherInvitationParticipant(
        invitation(),
        "user-a",
      ),
    ).toBe("user-b");

    expect(
      getOtherInvitationParticipant(
        invitation(),
        "user-b",
      ),
    ).toBe("user-a");
  });

  it("explicitly excludes unexpected profile fields", () => {
    const profile = {
      ...profileB,
      email: "private@example.com",
      privateNotes: "Secret",
    };

    const view = projectInvitation(
      invitation(),
      "user-a",
      profile,
      NOW,
    );

    expect(view.participant)
      .toEqual(profileB);
  });
});

describe("privacy-safe connection projections", () => {
  it("returns the other participant's restricted profile", () => {
    const view = projectConnection(
      connection(),
      "user-a",
      profileB,
    );

    expect(view.participant)
      .toEqual(profileB);

    expect(view.status).toBe("connected");
  });

  it("excludes internal connection metadata", () => {
    const view = projectConnection(
      connection(),
      "user-a",
      profileB,
    );

    expect(view)
      .not.toHaveProperty("participantUserIds");

    expect(view)
      .not.toHaveProperty("invitationId");

    expect(view)
      .not.toHaveProperty("initiatedByUserId");

    expect(view)
      .not.toHaveProperty("acceptedByUserId");
  });

  it("rejects unrelated accounts", () => {
    expect(() =>
      projectConnection(
        connection(),
        "user-c",
        null,
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it("rejects mismatched participant profiles", () => {
    expect(() =>
      projectConnection(
        connection(),
        "user-a",
        profileA,
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("reports self-initiated disconnection", () => {
    const disconnected =
      disconnectConnection(
        connection(),
        "user-a",
        LATER,
      );

    const view = projectConnection(
      disconnected,
      "user-a",
      null,
    );

    expect(view.disconnectedBy).toBe("self");
  });

  it("reports disconnection by the other participant", () => {
    const disconnected =
      disconnectConnection(
        connection(),
        "user-b",
        LATER,
      );

    const view = projectConnection(
      disconnected,
      "user-a",
      null,
    );

    expect(view.disconnectedBy).toBe("other");
  });

  it("supports unavailable historical participants", () => {
    const view = projectConnection(
      connection(),
      "user-a",
      null,
    );

    expect(view.participant).toBeNull();
  });
});
