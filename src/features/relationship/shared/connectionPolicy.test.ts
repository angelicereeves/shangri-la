import {
  describe,
  expect,
  it,
} from "vitest";

import {
  canonicalConnectionParticipants,
  assertActiveConnection,
  getOtherConnectionParticipant,
  buildRelationshipRecord,
  updateRelationshipPresentation,
  archiveRelationshipRecord,
  restoreRelationshipRecord,
  buildAcceptedConnectionCandidate,
  disconnectConnection,
} from "./connectionPolicy";

import {
  relationshipRecordSchema,
  relationshipConnectionSchema,
  relationshipDateSchema,
} from "@/lib/validation/relationship/connections";

import {
  relationshipRecordPath,
  relationshipConnectionPath,
  relationshipSharingGrantPath,
  userNotificationPath,
} from "@/lib/firebase/relationshipPaths";

const NOW = "2026-12-28T10:00:00.000Z";
const LATER = "2026-12-28T11:00:00.000Z";
const LAST = "2026-12-28T12:00:00.000Z";

function createRecord() {
  return buildRelationshipRecord({
    id: "relationship-a",
    ownerUserId: "user-a",
    presentation: {
      name: "Partner",
      category: "romantic",
    },
    now: NOW,
  });
}

function createConnection() {
  return buildAcceptedConnectionCandidate({
    id: "connection-a",
    invitationId: "invitation-a",
    initiatedByUserId: "user-a",
    acceptedByUserId: "user-b",
    now: NOW,
  });
}

describe("private relationship records", () => {
  it("creates an independent active relationship", () => {
    const record = createRecord();

    expect(record.ownerUserId).toBe("user-a");
    expect(record.connectionId).toBeNull();
    expect(record.status).toBe("active");
    expect(record.privateNotes).toBeNull();
    expect(record.importantDates).toEqual([]);
  });

  it("rejects ownership injection during creation", () => {
    expect(() =>
      buildRelationshipRecord({
        id: "relationship-a",
        ownerUserId: "user-a",
        presentation: {
          name: "Partner",
          category: "romantic",
          ownerUserId: "user-b",
        },
        now: NOW,
      }),
    ).toThrow();
  });

  it("updates owner-controlled presentation", () => {
    const updated =
      updateRelationshipPresentation(
        createRecord(),
        "user-a",
        {
          name: "My partner",
          color: "#AABBCC",
          privateNotes: "Private note",
        },
        LATER,
      );

    expect(updated.name).toBe("My partner");
    expect(updated.color).toBe("#aabbcc");
    expect(updated.ownerUserId).toBe("user-a");
    expect(updated.updatedAt).toBe(LATER);
  });

  it("preserves unchanged records", () => {
    const record = createRecord();

    expect(
      updateRelationshipPresentation(
        record,
        "user-a",
        { name: record.name },
        LATER,
      ),
    ).toBe(record);
  });

  it("rejects another account editing private presentation", () => {
    expect(() =>
      updateRelationshipPresentation(
        createRecord(),
        "user-b",
        { name: "Changed" },
        LATER,
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it.each([
    { ownerUserId: "user-b" },
    { connectionId: "connection-a" },
    { status: "archived" },
    { createdAt: LATER },
    { id: "another-id" },
  ])("rejects protected field updates", (patch) => {
    expect(() =>
      updateRelationshipPresentation(
        createRecord(),
        "user-a",
        patch,
        LATER,
      ),
    ).toThrow();
  });

  it("validates the complete category candidate", () => {
    expect(() =>
      updateRelationshipPresentation(
        createRecord(),
        "user-a",
        { category: "custom" },
        LATER,
      ),
    ).toThrow();

    const updated =
      updateRelationshipPresentation(
        createRecord(),
        "user-a",
        {
          category: "custom",
          customCategory: "Community",
        },
        LATER,
      );

    expect(updated.customCategory).toBe("Community");
  });

  it("rejects duplicate important date identifiers", () => {
    const date = {
      id: "date-a",
      label: "Anniversary",
      date: "2020-06-01",
      repeatsAnnually: true,
    };

    expect(() =>
      updateRelationshipPresentation(
        createRecord(),
        "user-a",
        { importantDates: [date, date] },
        LATER,
      ),
    ).toThrow();
  });

  it("rejects invalid calendar dates", () => {
    expect(
      relationshipDateSchema.safeParse("2026-02-30")
        .success,
    ).toBe(false);

    expect(
      relationshipDateSchema.safeParse("2024-02-29")
        .success,
    ).toBe(true);
  });
});

describe("relationship archive lifecycle", () => {
  it("archives and restores without losing information", () => {
    const record = createRecord();

    const archived = archiveRelationshipRecord(
      record,
      "user-a",
      LATER,
    );

    expect(archived.status).toBe("archived");
    expect(archived.archivedAt).toBe(LATER);

    const restored = restoreRelationshipRecord(
      archived,
      "user-a",
      LAST,
    );

    expect(restored.status).toBe("active");
    expect(restored.archivedAt).toBeNull();
    expect(restored.name).toBe(record.name);
    expect(restored.createdAt).toBe(NOW);
  });

  it("makes repeated archive operations idempotent", () => {
    const archived = archiveRelationshipRecord(
      createRecord(),
      "user-a",
      LATER,
    );

    expect(
      archiveRelationshipRecord(
        archived,
        "user-a",
        LAST,
      ),
    ).toBe(archived);
  });

  it("rejects unauthorized archive and restore", () => {
    const record = createRecord();

    expect(() =>
      archiveRelationshipRecord(
        record,
        "user-b",
        LATER,
      ),
    ).toThrow("PERMISSION_DENIED");

    expect(() =>
      restoreRelationshipRecord(
        record,
        "user-b",
        LATER,
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it("rejects edits to archived relationships", () => {
    const archived = archiveRelationshipRecord(
      createRecord(),
      "user-a",
      LATER,
    );

    expect(() =>
      updateRelationshipPresentation(
        archived,
        "user-a",
        { name: "Changed" },
        LAST,
      ),
    ).toThrow("CONFLICT");
  });

  it("rejects inconsistent archive metadata", () => {
    expect(
      relationshipRecordSchema.safeParse({
        ...createRecord(),
        status: "archived",
      }).success,
    ).toBe(false);
  });
});

describe("mutual connection lifecycle", () => {
  it("canonicalizes participant order", () => {
    expect(
      canonicalConnectionParticipants(
        "user-b",
        "user-a",
      ),
    ).toEqual(["user-a", "user-b"]);
  });

  it("rejects self-connections", () => {
    expect(() =>
      canonicalConnectionParticipants(
        "user-a",
        "user-a",
      ),
    ).toThrow("SELF_CONNECTION");
  });

  it("constructs a valid connection candidate", () => {
    const connection = createConnection();

    expect(connection.status).toBe("connected");
    expect(connection.participantUserIds)
      .toEqual(["user-a", "user-b"]);
    expect(connection.disconnectedAt).toBeNull();
  });

  it("resolves the other participant", () => {
    const connection = createConnection();

    expect(
      getOtherConnectionParticipant(
        connection,
        "user-a",
      ),
    ).toBe("user-b");

    expect(
      getOtherConnectionParticipant(
        connection,
        "user-b",
      ),
    ).toBe("user-a");
  });

  it("rejects unrelated accounts", () => {
    expect(() =>
      assertActiveConnection(
        createConnection(),
        "user-c",
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it.each(["user-a", "user-b"])(
    "allows participant %s to disconnect",
    (actor) => {
      const disconnected = disconnectConnection(
        createConnection(),
        actor,
        LATER,
      );

      expect(disconnected.status)
        .toBe("disconnected");

      expect(disconnected.disconnectedByUserId)
        .toBe(actor);

      expect(disconnected.disconnectedAt)
        .toBe(LATER);
    },
  );

  it("rejects unauthorized disconnection", () => {
    expect(() =>
      disconnectConnection(
        createConnection(),
        "user-c",
        LATER,
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it("rejects access through disconnected connections", () => {
    const disconnected = disconnectConnection(
      createConnection(),
      "user-a",
      LATER,
    );

    expect(() =>
      assertActiveConnection(
        disconnected,
        "user-b",
      ),
    ).toThrow("CONNECTION_UNAVAILABLE");
  });

  it("preserves the original disconnection event", () => {
    const disconnected = disconnectConnection(
      createConnection(),
      "user-a",
      LATER,
    );

    expect(
      disconnectConnection(
        disconnected,
        "user-b",
        LAST,
      ),
    ).toBe(disconnected);
  });

  it("rejects inconsistent participant identities", () => {
    expect(
      relationshipConnectionSchema.safeParse({
        ...createConnection(),
        acceptedByUserId: "user-c",
      }).success,
    ).toBe(false);
  });

  it("rejects backward lifecycle timestamps", () => {
    expect(() =>
      disconnectConnection(
        createConnection(),
        "user-a",
        "2026-01-01T00:00:00.000Z",
      ),
    ).toThrow("CONFLICT");
  });
});

describe("relationship database paths", () => {
  it("constructs canonical paths", () => {
    expect(
      relationshipRecordPath("user-a", "record-a"),
    ).toBe("users/user-a/relationships/record-a");

    expect(
      relationshipConnectionPath("connection-a"),
    ).toBe("relationshipConnections/connection-a");

    expect(
      relationshipSharingGrantPath("grant-a"),
    ).toBe("relationshipSharingGrants/grant-a");

    expect(
      userNotificationPath("user-a", "notice-a"),
    ).toBe("users/user-a/notifications/notice-a");
  });

  it.each(["", ".", "..", "a/b", " user-a "])(
    "rejects unsafe identifier %j",
    (identifier) => {
      expect(() =>
        relationshipRecordPath(
          identifier,
          "record-a",
        ),
      ).toThrow();
    },
  );
});
