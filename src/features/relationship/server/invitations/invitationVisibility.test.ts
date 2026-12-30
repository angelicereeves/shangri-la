import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: vi.fn(),
  getFirebaseAdminAuth: vi.fn(),
}));

import {
  buildInvitationCandidate,
  acceptInvitationCandidate,
  declineInvitation,
} from "../../shared/invitationPolicy";

import {
  isInvitationVisible,
} from "./invitationQueries";

import {
  listInvitationsSchema,
  listConnectionsSchema,
  getConnectionSchema,
} from "@/lib/validation/relationship/queries";

const NOW = "2026-12-28T10:00:00.000Z";
const LATER = "2026-12-28T11:00:00.000Z";

function emailInvitation() {
  return buildInvitationCandidate({
    id: "invitation-a",
    senderUserId: "user-a",
    recipientUserId: "user-b",
    senderRelationshipId: null,
    method: "email",
    now: NOW,
  });
}

describe("invitation visibility", () => {
  it("shows pending outgoing email invitations without a participant", () => {
    expect(
      isInvitationVisible(
        emailInvitation(),
        "user-a",
      ),
    ).toBe(true);
  });

  it("shows incoming email invitations", () => {
    expect(
      isInvitationVisible(
        emailInvitation(),
        "user-b",
      ),
    ).toBe(true);
  });

  it("shows accepted outgoing email invitations", () => {
    const accepted =
      acceptInvitationCandidate(
        emailInvitation(),
        "user-b",
        "connection-a",
        "record-b",
        LATER,
      );

    expect(
      isInvitationVisible(
        accepted,
        "user-a",
      ),
    ).toBe(true);
  });

  it("conceals declined outgoing email invitations", () => {
    const declined =
      declineInvitation(
        emailInvitation(),
        "user-b",
        LATER,
      );

    expect(
      isInvitationVisible(
        declined,
        "user-a",
      ),
    ).toBe(false);
  });

  it("shows outgoing code invitations", () => {
    const invitation =
      buildInvitationCandidate({
        id: "invitation-b",
        senderUserId: "user-a",
        recipientUserId: "user-b",
        senderRelationshipId: null,
        method: "code",
        connectionCodeId: "code-a",
        now: NOW,
      });

    expect(
      isInvitationVisible(
        invitation,
        "user-a",
      ),
    ).toBe(true);
  });

  it("conceals invitations from unrelated accounts", () => {
    expect(
      isInvitationVisible(
        emailInvitation(),
        "user-c",
      ),
    ).toBe(false);
  });
});

describe("bounded relationship query validation", () => {
  it("provides a default page size", () => {
    expect(
      listConnectionsSchema.parse({}).limit,
    ).toBe(25);
  });

  it.each([0, -1, 51, 1.5])(
    "rejects invalid page size %s",
    (limit) => {
      expect(
        listConnectionsSchema.safeParse({
          limit,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects invalid invitation directions", () => {
    expect(
      listInvitationsSchema.safeParse({
        direction: "all",
      }).success,
    ).toBe(false);
  });

  it("rejects injected actor identities", () => {
    expect(
      getConnectionSchema.safeParse({
        connectionId: "connection-a",
        actorUserId: "user-b",
      }).success,
    ).toBe(false);
  });

  it("rejects unsafe pagination cursors", () => {
    expect(
      listConnectionsSchema.safeParse({
        afterId: "invalid/path",
      }).success,
    ).toBe(false);
  });
});
