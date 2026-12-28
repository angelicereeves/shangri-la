import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  createConnectionPairId,
} from "./connectionPair";

describe("relationship connection pair identifiers", () => {
  it("is independent of participant order", () => {
    expect(
      createConnectionPairId("user-a", "user-b"),
    ).toBe(
      createConnectionPairId("user-b", "user-a"),
    );
  });

  it("distinguishes different participant pairs", () => {
    expect(
      createConnectionPairId("user-a", "user-b"),
    ).not.toBe(
      createConnectionPairId("user-a", "user-c"),
    );
  });

  it("produces a Firestore-safe identifier", () => {
    expect(
      createConnectionPairId("user-a", "user-b"),
    ).toMatch(/^[a-f0-9]{64}$/);
  });

  it("rejects self-connections", () => {
    expect(() =>
      createConnectionPairId("user-a", "user-a"),
    ).toThrow("SELF_CONNECTION");
  });

  it("avoids ambiguous participant concatenation", () => {
    expect(
      createConnectionPairId("a", "bc"),
    ).not.toBe(
      createConnectionPairId("ab", "c"),
    );
  });
});
