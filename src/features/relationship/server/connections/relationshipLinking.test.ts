import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  buildRelationshipRecord,
  archiveRelationshipRecord,
} from "../../shared/connectionPolicy";

import {
  buildLinkedRelationshipCandidate,
} from "./relationshipLinking";

const NOW = "2026-12-28T10:00:00.000Z";
const LATER = "2026-12-28T11:00:00.000Z";

function record() {
  return buildRelationshipRecord({
    id: "relationship-a",
    ownerUserId: "user-a",
    presentation: {
      name: "My partner",
      category: "romantic",
      description: "Personal description",
      color: "#22aa66",
      icon: "heart",
      startDate: "2020-06-01",
      privateNotes: "Private information",
      importantDates: [
        {
          id: "anniversary-a",
          label: "Anniversary",
          date: "2020-06-01",
          repeatsAnnually: true,
        },
      ],
    },
    now: NOW,
  });
}

describe("private relationship linking", () => {
  it("links an independent relationship", () => {
    const result =
      buildLinkedRelationshipCandidate(
        record(),
        "connection-a",
        LATER,
      );

    expect(result.connectionId)
      .toBe("connection-a");

    expect(result.updatedAt)
      .toBe(LATER);
  });

  it("preserves all private presentation information", () => {
    const original = record();

    const linked =
      buildLinkedRelationshipCandidate(
        original,
        "connection-a",
        LATER,
      );

    expect(linked).toEqual({
      ...original,
      connectionId: "connection-a",
      updatedAt: LATER,
    });
  });

  it("preserves original ownership and creation date", () => {
    const linked =
      buildLinkedRelationshipCandidate(
        record(),
        "connection-a",
        LATER,
      );

    expect(linked.ownerUserId)
      .toBe("user-a");

    expect(linked.createdAt)
      .toBe(NOW);
  });

  it("rejects archived relationship candidates", () => {
    const archived =
      archiveRelationshipRecord(
        record(),
        "user-a",
        LATER,
      );

    expect(() =>
      buildLinkedRelationshipCandidate(
        archived,
        "connection-a",
        LATER,
      ),
    ).toThrow("CONFLICT");
  });

  it("preserves monotonic timestamps", () => {
    const linked =
      buildLinkedRelationshipCandidate(
        record(),
        "connection-a",
        "2026-01-01T00:00:00.000Z",
      );

    expect(linked.updatedAt).toBe(NOW);
  });

  it("supports a new connection identifier", () => {
    const previouslyLinked =
      buildLinkedRelationshipCandidate(
        record(),
        "connection-a",
        NOW,
      );

    const reconnected =
      buildLinkedRelationshipCandidate(
        previouslyLinked,
        "connection-b",
        LATER,
      );

    expect(reconnected.connectionId)
      .toBe("connection-b");

    expect(reconnected.privateNotes)
      .toBe(previouslyLinked.privateNotes);
  });
});
