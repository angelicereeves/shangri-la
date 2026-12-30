import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  buildInvitationCandidate,
} from "../../shared/invitationPolicy";

import {
  generateConnectionCodeCandidate,
} from "./connectionCodePolicy";

import {
  parseStoredInvitation,
  parseStoredConnectionCode,
  parseStoredInvitationPair,
} from "./invitationIntegrity";

const NOW = "2026-12-28T10:00:00.000Z";

function invitation() {
  return buildInvitationCandidate({
    id: "invitation-a",
    senderUserId: "user-a",
    recipientUserId: "user-b",
    senderRelationshipId: null,
    method: "email",
    now: NOW,
  });
}

describe("stored invitation integrity", () => {
  it("accepts a valid invitation", () => {
    const record = invitation();

    expect(
      parseStoredInvitation(record, record.id),
    ).toEqual(record);
  });

  it("rejects mismatched document identifiers", () => {
    expect(() =>
      parseStoredInvitation(
        invitation(),
        "invitation-b",
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects malformed invitation state", () => {
    expect(() =>
      parseStoredInvitation(
        {
          ...invitation(),
          status: "accepted",
        },
        "invitation-a",
      ),
    ).toThrow("INTEGRITY_ERROR");
  });
});

describe("stored connection code integrity", () => {
  it("accepts a valid stored code", () => {
    const { record } =
      generateConnectionCodeCandidate({
        creatorUserId: "user-a",
        creatorRelationshipId: null,
        now: NOW,
      });

    expect(
      parseStoredConnectionCode(
        record,
        record.id,
      ),
    ).toEqual(record);
  });

  it("rejects mismatched code identifiers", () => {
    const { record } =
      generateConnectionCodeCandidate({
        creatorUserId: "user-a",
        creatorRelationshipId: null,
        now: NOW,
      });

    expect(() =>
      parseStoredConnectionCode(
        record,
        "another-id",
      ),
    ).toThrow("INTEGRITY_ERROR");
  });
});

describe("invitation pair integrity", () => {
  const pair = {
    id: "pair-a",
    participantUserIds: ["user-a", "user-b"],
    pendingInvitationId: "invitation-a",
    updatedAt: NOW,
  };

  it("accepts the expected participant pair", () => {
    expect(
      parseStoredInvitationPair(
        pair,
        "pair-a",
        ["user-a", "user-b"],
      ),
    ).toEqual(pair);
  });

  it("rejects unrelated participants", () => {
    expect(() =>
      parseStoredInvitationPair(
        pair,
        "pair-a",
        ["user-a", "user-c"],
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects mismatched pair identifiers", () => {
    expect(() =>
      parseStoredInvitationPair(
        pair,
        "pair-b",
        ["user-a", "user-b"],
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects noncanonical participant ordering", () => {
    expect(() =>
      parseStoredInvitationPair(
        {
          ...pair,
          participantUserIds: [
            "user-b",
            "user-a",
          ],
        },
        "pair-a",
        ["user-b", "user-a"],
      ),
    ).toThrow("INTEGRITY_ERROR");
  });
});
