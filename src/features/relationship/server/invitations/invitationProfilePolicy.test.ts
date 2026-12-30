import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  reference: vi.fn(),
}));

vi.mock("@/lib/firebase/relationshipAdminReferences", () => ({
  relationshipConnectionAdminRef: mocks.reference,
}));

import {
  canReadInvitationParticipantProfile,
} from "./invitationProfilePolicy";

import {
  buildInvitationCandidate,
  acceptInvitationCandidate,
  declineInvitation,
  cancelInvitation,
} from "../../shared/invitationPolicy";

import {
  buildAcceptedConnectionCandidate,
  disconnectConnection,
} from "../../shared/connectionPolicy";

const createdAt = "2026-12-01T10:00:00.000Z";
const now = "2026-12-01T11:00:00.000Z";
const expiredAt = "2026-12-09T10:00:00.000Z";

function pendingInvitation() {
  return buildInvitationCandidate({
    id: "invitation-a",
    senderUserId: "user-a",
    recipientUserId: "user-b",
    senderRelationshipId: "relationship-a",
    method: "email",
    now: createdAt,
  });
}

function acceptedInvitation() {
  return acceptInvitationCandidate(
    pendingInvitation(),
    "user-b",
    "connection-a",
    "relationship-b",
    now,
  );
}

function activeConnection() {
  return buildAcceptedConnectionCandidate({
    id: "connection-a",
    invitationId: "invitation-a",
    initiatedByUserId: "user-a",
    acceptedByUserId: "user-b",
    now,
  });
}

describe("invitation participant profile authorization", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    mocks.reference.mockReturnValue({
      get: mocks.get,
    });
  });

  it("allows the recipient of a pending invitation", async () => {
    expect(
      await canReadInvitationParticipantProfile(
        pendingInvitation(),
        "user-b",
        now,
      ),
    ).toBe(true);

    expect(mocks.get).not.toHaveBeenCalled();
  });

  it("conceals profiles from pending invitation senders", async () => {
    expect(
      await canReadInvitationParticipantProfile(
        pendingInvitation(),
        "user-a",
        now,
      ),
    ).toBe(false);

    expect(mocks.get).not.toHaveBeenCalled();
  });

  it("conceals profiles from unrelated accounts", async () => {
    expect(
      await canReadInvitationParticipantProfile(
        pendingInvitation(),
        "user-c",
        now,
      ),
    ).toBe(false);

    expect(mocks.get).not.toHaveBeenCalled();
  });

  it("conceals profiles after logical expiration", async () => {
    expect(
      await canReadInvitationParticipantProfile(
        pendingInvitation(),
        "user-b",
        expiredAt,
      ),
    ).toBe(false);

    expect(mocks.get).not.toHaveBeenCalled();
  });

  it("conceals profiles after decline", async () => {
    const invitation = declineInvitation(
      pendingInvitation(),
      "user-b",
      now,
    );

    expect(
      await canReadInvitationParticipantProfile(
        invitation,
        "user-b",
        now,
      ),
    ).toBe(false);
  });

  it("conceals profiles after cancellation", async () => {
    const invitation = cancelInvitation(
      pendingInvitation(),
      "user-a",
      now,
    );

    expect(
      await canReadInvitationParticipantProfile(
        invitation,
        "user-b",
        now,
      ),
    ).toBe(false);
  });

  it.each(["user-a", "user-b"])(
    "allows an active connection participant: %s",
    async (actorUserId) => {
      mocks.get.mockResolvedValue({
        exists: true,
        data: () => activeConnection(),
      });

      expect(
        await canReadInvitationParticipantProfile(
          acceptedInvitation(),
          actorUserId,
          now,
        ),
      ).toBe(true);
    },
  );

  it.each(["user-a", "user-b"])(
    "conceals profiles after disconnection: %s",
    async (actorUserId) => {
      const connection = disconnectConnection(
        activeConnection(),
        "user-a",
        now,
      );

      mocks.get.mockResolvedValue({
        exists: true,
        data: () => connection,
      });

      expect(
        await canReadInvitationParticipantProfile(
          acceptedInvitation(),
          actorUserId,
          now,
        ),
      ).toBe(false);
    },
  );

  it("conceals profiles when the connection is missing", async () => {
    mocks.get.mockResolvedValue({
      exists: false,
    });

    expect(
      await canReadInvitationParticipantProfile(
        acceptedInvitation(),
        "user-b",
        now,
      ),
    ).toBe(false);
  });

  it("rejects a connection linked to another invitation", async () => {
    mocks.get.mockResolvedValue({
      exists: true,
      data: () => ({
        ...activeConnection(),
        invitationId: "another-invitation",
      }),
    });

    expect(
      await canReadInvitationParticipantProfile(
        acceptedInvitation(),
        "user-b",
        now,
      ),
    ).toBe(false);
  });

  it("conceals accepted invitation profiles from outsiders", async () => {
    expect(
      await canReadInvitationParticipantProfile(
        acceptedInvitation(),
        "user-c",
        now,
      ),
    ).toBe(false);

    expect(mocks.get).not.toHaveBeenCalled();
  });
});
