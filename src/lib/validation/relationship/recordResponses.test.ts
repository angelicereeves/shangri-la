import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createRelationshipSchema,
} from "./connections";

import {
  activeRelationshipResultSchema,
  archivedRelationshipResultSchema,
  relationshipRecordResultSchema,
  relationshipListResultSchema,
} from "./recordResponses";

const createdAt = "2026-12-29T10:00:00.000Z";
const updatedAt = "2026-12-29T11:00:00.000Z";

const presentation = createRelationshipSchema.parse({
  name: "Test relationship",
  category: "custom",
  customCategory: "Test category",
});

const record = {
  ...presentation,

  id: "relationship-1",
  ownerUserId: "owner-1",
  connectionId: null,

  status: "active",

  createdAt,
  updatedAt,
  archivedAt: null,
};

const archivedRecord = {
  ...record,
  status: "archived",
  archivedAt: updatedAt,
};

describe("relationship record response contracts", () => {
  it("accepts an active relationship", () => {
    expect(
      relationshipRecordResultSchema.parse(record),
    ).toEqual(record);
  });

  it("accepts an archived relationship", () => {
    expect(
      relationshipRecordResultSchema.parse(
        archivedRecord,
      ),
    ).toEqual(archivedRecord);
  });

  it("accepts a connected relationship", () => {
    expect(
      relationshipRecordResultSchema.safeParse({
        ...record,
        connectionId: "connection-1",
      }).success,
    ).toBe(true);
  });

  it("rejects null record responses", () => {
    expect(
      relationshipRecordResultSchema.safeParse(null)
        .success,
    ).toBe(false);
  });

  it.each([
    "id",
    "ownerUserId",
    "connectionId",
    "status",
    "createdAt",
    "updatedAt",
    "archivedAt",
  ])("requires the %s field", (field) => {
    expect(
      relationshipRecordResultSchema.safeParse({
        ...record,
        [field]: undefined,
      }).success,
    ).toBe(false);
  });

  it.each([
    "password",
    "accessToken",
    "refreshToken",
    "connectionCode",
    "internalMetadata",
    "recipientPrivateNotes",
  ])("rejects unexpected response field %s", (field) => {
    expect(
      relationshipRecordResultSchema.safeParse({
        ...record,
        [field]: "unexpected-value",
      }).success,
    ).toBe(false);
  });

  it("rejects inconsistent archive state", () => {
    expect(
      relationshipRecordResultSchema.safeParse({
        ...record,
        archivedAt: updatedAt,
      }).success,
    ).toBe(false);
  });

  it("rejects invalid timestamp chronology", () => {
    expect(
      relationshipRecordResultSchema.safeParse({
        ...record,
        updatedAt: "2026-12-28T10:00:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("preserves the owner's private notes", () => {
    const value = {
      ...record,
      privateNotes: "Owner-only relationship notes",
    };

    expect(
      relationshipRecordResultSchema.parse(value),
    ).toEqual(value);
  });
});

describe("operation-specific relationship lifecycle responses", () => {
  it("accepts an archived result for archive operations", () => {
    expect(
      archivedRelationshipResultSchema.safeParse(
        archivedRecord,
      ).success,
    ).toBe(true);
  });

  it("rejects active results for archive operations", () => {
    expect(
      archivedRelationshipResultSchema.safeParse(
        record,
      ).success,
    ).toBe(false);
  });

  it("accepts active results for create and restore operations", () => {
    expect(
      activeRelationshipResultSchema.safeParse(
        record,
      ).success,
    ).toBe(true);
  });

  it("rejects archived results for create and restore operations", () => {
    expect(
      activeRelationshipResultSchema.safeParse(
        archivedRecord,
      ).success,
    ).toBe(false);
  });
});

describe("relationship list response contracts", () => {
  function records(count: number) {
    return Array.from(
      { length: count },
      (_, index) => ({
        ...record,
        id: `relationship-${index + 1}`,
      }),
    );
  }

  it("accepts an empty terminal page", () => {
    expect(
      relationshipListResultSchema.parse({
        records: [],
        nextCursor: null,
      }),
    ).toEqual({
      records: [],
      nextCursor: null,
    });
  });

  it("accepts a populated terminal page", () => {
    expect(
      relationshipListResultSchema.safeParse({
        records: [record],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("accepts a continuation cursor matching the last record", () => {
    const items = records(3);

    expect(
      relationshipListResultSchema.safeParse({
        records: items,
        nextCursor: items[2].id,
      }).success,
    ).toBe(true);
  });

  it("accepts the maximum public API page size", () => {
    expect(
      relationshipListResultSchema.safeParse({
        records: records(50),
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("rejects oversized response pages", () => {
    expect(
      relationshipListResultSchema.safeParse({
        records: records(51),
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate relationship identifiers", () => {
    expect(
      relationshipListResultSchema.safeParse({
        records: [record, record],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects continuation cursors on empty pages", () => {
    expect(
      relationshipListResultSchema.safeParse({
        records: [],
        nextCursor: "relationship-1",
      }).success,
    ).toBe(false);
  });

  it("rejects continuation cursors that do not match the last record", () => {
    expect(
      relationshipListResultSchema.safeParse({
        records: records(3),
        nextCursor: "relationship-1",
      }).success,
    ).toBe(false);
  });

  it("requires the continuation cursor field", () => {
    expect(
      relationshipListResultSchema.safeParse({
        records: [record],
      }).success,
    ).toBe(false);
  });

  it("rejects malformed records within a page", () => {
    expect(
      relationshipListResultSchema.safeParse({
        records: [
          record,
          {
            ...record,
            id: "relationship-2",
            ownerUserId: null,
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected pagination metadata", () => {
    expect(
      relationshipListResultSchema.safeParse({
        records: [record],
        nextCursor: null,
        internalQuery: "private-query",
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected fields inside listed records", () => {
    expect(
      relationshipListResultSchema.safeParse({
        records: [
          {
            ...record,
            accessToken: "private-token",
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });
});
