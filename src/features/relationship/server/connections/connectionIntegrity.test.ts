import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  buildAcceptedConnectionCandidate,
} from "../../shared/connectionPolicy";

import {
  createConnectionPairId,
} from "./connectionPair";

import {
  parseStoredConnection,
  parseStoredConnectionPair,
} from "./connectionIntegrity";

const NOW = "2026-12-28T10:00:00.000Z";

function connection() {
  return buildAcceptedConnectionCandidate({
    id: "connection-a",
    invitationId: "invitation-a",
    initiatedByUserId: "user-a",
    acceptedByUserId: "user-b",
    now: NOW,
  });
}

const pairId =
  createConnectionPairId("user-a", "user-b");

function pair() {
  return {
    id: pairId,
    participantUserIds: ["user-a", "user-b"],
    activeConnectionId: "connection-a",
    updatedAt: NOW,
  };
}

describe("stored connection integrity", () => {
  it("accepts a valid connection", () => {
    expect(
      parseStoredConnection(
        connection(),
        "connection-a",
      ),
    ).toEqual(connection());
  });

  it("rejects mismatched document identifiers", () => {
    expect(() =>
      parseStoredConnection(
        connection(),
        "connection-b",
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects malformed connection states", () => {
    expect(() =>
      parseStoredConnection(
        {
          ...connection(),
          status: "disconnected",
        },
        "connection-a",
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects missing connection data", () => {
    expect(() =>
      parseStoredConnection(
        undefined,
        "connection-a",
      ),
    ).toThrow("INTEGRITY_ERROR");
  });
});

describe("stored connection pair integrity", () => {
  it("accepts a valid pair index", () => {
    expect(
      parseStoredConnectionPair(
        pair(),
        pairId,
        ["user-a", "user-b"],
      ),
    ).toEqual(pair());
  });

  it("rejects unrelated participants", () => {
    expect(() =>
      parseStoredConnectionPair(
        pair(),
        pairId,
        ["user-a", "user-c"],
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects incorrect pair identifiers", () => {
    expect(() =>
      parseStoredConnectionPair(
        pair(),
        "incorrect-pair",
        ["user-a", "user-b"],
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("accepts an inactive connection pair", () => {
    expect(
      parseStoredConnectionPair(
        {
          ...pair(),
          activeConnectionId: null,
        },
        pairId,
        ["user-a", "user-b"],
      ).activeConnectionId,
    ).toBeNull();
  });
});
