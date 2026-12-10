import {
  describe,
  expect,
  it,
} from "vitest";

import {
  Timestamp,
  GeoPoint,
} from "firebase-admin/firestore";

import {
  serializeExportValue,
  serializeExportTimestamp,
} from "./dataExportSerialization";

describe("Firestore export serialization", () => {
  it.each([
    null,
    true,
    false,
    0,
    42,
    -17,
    1.25,
    "",
    "Shangri-La",
    "你好",
  ])("preserves primitive value %s", (value) => {
    expect(
      serializeExportValue(value)
    ).toEqual(value);
  });

  it("preserves nested objects", () => {
    const value = {
      name: "Shangri-La",
      preferences: {
        enabled: true,
        count: 12,
      },
    };

    expect(
      serializeExportValue(value)
    ).toEqual(value);
  });

  it("preserves array order", () => {
    const value = [
      "first",
      2,
      null,
      { enabled: true },
    ];

    expect(
      serializeExportValue(value)
    ).toEqual(value);
  });

  it("preserves timestamp nanoseconds", () => {
    const timestamp = new Timestamp(
      1700000000,
      123456789
    );

    expect(
      serializeExportTimestamp(timestamp)
    ).toEqual({
      seconds: 1700000000,
      nanoseconds: 123456789,
      iso: "2023-11-14T22:13:20.123Z",
    });
  });

  it("identifies serialized timestamps", () => {
    const timestamp = new Timestamp(100, 999);

    expect(
      serializeExportValue(timestamp)
    ).toEqual({
      $type: "timestamp",
      seconds: 100,
      nanoseconds: 999,
      iso: timestamp.toDate().toISOString(),
    });
  });

  it("serializes dates", () => {
    const date = new Date(
      "2026-01-01T12:00:00.000Z"
    );

    expect(
      serializeExportValue(date)
    ).toEqual({
      $type: "date",
      iso: "2026-01-01T12:00:00.000Z",
    });
  });

  it("serializes geographic coordinates", () => {
    expect(
      serializeExportValue(
        new GeoPoint(39.87, 20.01)
      )
    ).toEqual({
      $type: "geopoint",
      latitude: 39.87,
      longitude: 20.01,
    });
  });

  it("serializes binary data", () => {
    expect(
      serializeExportValue(
        Buffer.from("Shangri-La")
      )
    ).toEqual({
      $type: "bytes",
      encoding: "base64",
      value: Buffer.from(
        "Shangri-La"
      ).toString("base64"),
    });
  });

  it.each([
    NaN,
    Infinity,
    -Infinity,
  ])("preserves special numeric value %s", (value) => {
    expect(
      serializeExportValue(value)
    ).toEqual({
      $type: "number",
      value: String(value),
    });
  });

  it("preserves large integers", () => {
    expect(
      serializeExportValue(
        BigInt("9007199254740993")
      )
    ).toEqual({
      $type: "integer",
      value: "9007199254740993",
    });
  });

  it("preserves special object property names", () => {
    const input = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":"value"}'
    );

    const output = serializeExportValue(input);

    expect(
      JSON.parse(JSON.stringify(output))
    ).toEqual(input);

    expect(
      Object.getPrototypeOf(output)
    ).toBeNull();

    expect(
      Object.prototype
    ).not.toHaveProperty("polluted");
  });

  it("does not mutate source objects", () => {
    const input = Object.freeze({
      nested: Object.freeze({
        enabled: true,
      }),
    });

    expect(
      serializeExportValue(input)
    ).toEqual(input);
  });

  it("returns independent nested objects", () => {
    const input = {
      nested: {
        enabled: true,
      },
    };

    const result =
      serializeExportValue(input);

    expect(result).not.toBe(input);

    expect(result).toEqual(input);
  });

  it("produces JSON-compatible output", () => {
    const input = {
      timestamp: new Timestamp(100, 123),
      bytes: Buffer.from("test"),
      number: Infinity,
    };

    const output =
      serializeExportValue(input);

    expect(() =>
      JSON.stringify(output)
    ).not.toThrow();
  });

  it.each([
    undefined,
    Symbol("unsupported"),
    () => null,
    new Map(),
    new Set(),
    /unsupported/,
    new Date(NaN),
  ])("rejects unsupported value %#", (value) => {
    expect(() =>
      serializeExportValue(value)
    ).toThrow();
  });

  it("rejects excessive nesting", () => {
    let input: unknown = "leaf";

    for (let index = 0; index < 102; index++) {
      input = { child: input };
    }

    expect(() =>
      serializeExportValue(input)
    ).toThrow();
  });

  it("rejects circular structures", () => {
    const input: Record<string, unknown> = {};

    input.self = input;

    expect(() =>
      serializeExportValue(input)
    ).toThrow();
  });
});
