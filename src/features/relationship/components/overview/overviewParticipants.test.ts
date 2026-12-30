import { describe, expect, it } from "vitest";

import type { OverviewData } from "./overviewData";

type RelationshipConnectionView =
  OverviewData["connections"][number];

import {
  filterOverviewParticipants,
  getOverviewParticipantName,
  isOverviewParticipant,
} from "./overviewParticipants";

function connection(
  overrides: Partial<RelationshipConnectionView> = {},
): RelationshipConnectionView {
  return {
    id: "connection-1",
    participant: {
      userId: "owner-1",
      displayName: "Participant One",
    },
    status: "connected",
    connectedAt: "2026-12-30T10:00:00.000Z",
    disconnectedAt: null,
    disconnectedBy: null,
    ...overrides,
  };
}

function resource(
  connectionId = "connection-1",
  ownerUserId = "owner-1",
) {
  return {
    connectionId,
    resource: {
      ownerUserId,
    },
  };
}

describe("Overview participant authorization consistency", () => {
  it("accepts the expected connected participant", () => {
    expect(
      isOverviewParticipant(
        [connection()],
        "connection-1",
        "owner-1",
      ),
    ).toBe(true);
  });

  it("rejects a different resource owner", () => {
    expect(
      isOverviewParticipant(
        [connection()],
        "connection-1",
        "owner-2",
      ),
    ).toBe(false);
  });

  it("rejects an unknown connection", () => {
    expect(
      isOverviewParticipant(
        [connection()],
        "unknown",
        "owner-1",
      ),
    ).toBe(false);
  });

  it("rejects disconnected participants", () => {
    expect(
      isOverviewParticipant(
        [connection({ status: "disconnected" })],
        "connection-1",
        "owner-1",
      ),
    ).toBe(false);
  });

  it("rejects unavailable participant identities", () => {
    expect(
      isOverviewParticipant(
        [connection({ participant: null })],
        "connection-1",
        "owner-1",
      ),
    ).toBe(false);
  });

  it("filters resources with mismatched identities", () => {
    const valid = resource();

    expect(
      filterOverviewParticipants(
        [
          valid,
          resource("connection-1", "owner-2"),
          resource("unknown", "owner-1"),
        ],
        [connection()],
      ),
    ).toEqual([valid]);
  });

  it("respects the selected connection", () => {
    const first = resource();
    const second = resource("connection-2", "owner-2");

    const connections = [
      connection(),
      connection({
        id: "connection-2",
        participant: {
          userId: "owner-2",
          displayName: "Participant Two",
        },
      }),
    ];

    expect(
      filterOverviewParticipants(
        [first, second],
        connections,
        "connection-2",
      ),
    ).toEqual([second]);
  });

  it("does not fall back to everyone for an unknown selection", () => {
    expect(
      filterOverviewParticipants(
        [resource()],
        [connection()],
        "unknown",
      ),
    ).toEqual([]);
  });

  it("returns the matching participant name", () => {
    expect(
      getOverviewParticipantName(
        [connection()],
        "connection-1",
        "owner-1",
      ),
    ).toBe("Participant One");
  });

  it("does not attribute resources to a mismatched participant", () => {
    expect(
      getOverviewParticipantName(
        [connection()],
        "connection-1",
        "owner-2",
      ),
    ).toBe("Connected participant");
  });

  it("handles an empty connection collection", () => {
    expect(
      filterOverviewParticipants(
        [resource()],
        [],
      ),
    ).toEqual([]);
  });
});
