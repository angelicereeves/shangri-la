import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  buildRelationshipRecord,
} from "../../shared/connectionPolicy";

import {
  parseStoredRelationshipRecord,
} from "./recordIntegrity";

const record = buildRelationshipRecord({
  id: "record-a",
  ownerUserId: "user-a",
  presentation: {
    name: "Partner",
    category: "romantic",
  },
  now: "2026-12-28T10:00:00.000Z",
});

describe("relationship persistence integrity", () => {
  it("accepts a valid owned record", () => {
    expect(
      parseStoredRelationshipRecord(
        record,
        "user-a",
        "record-a",
      ),
    ).toEqual(record);
  });

  it("rejects mismatched ownership", () => {
    expect(() =>
      parseStoredRelationshipRecord(
        record,
        "user-b",
        "record-a",
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects mismatched document identifiers", () => {
    expect(() =>
      parseStoredRelationshipRecord(
        record,
        "user-a",
        "record-b",
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects invalid stored lifecycle state", () => {
    expect(() =>
      parseStoredRelationshipRecord(
        {
          ...record,
          status: "archived",
        },
        "user-a",
        "record-a",
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it("rejects unexpected stored fields", () => {
    expect(() =>
      parseStoredRelationshipRecord(
        {
          ...record,
          unexpectedField: true,
        },
        "user-a",
        "record-a",
      ),
    ).toThrow("INTEGRITY_ERROR");
  });

  it.each([null, undefined, {}, []])(
    "rejects malformed stored data",
    (data) => {
      expect(() =>
        parseStoredRelationshipRecord(
          data,
          "user-a",
          "record-a",
        ),
      ).toThrow("INTEGRITY_ERROR");
    },
  );
});
