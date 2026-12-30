import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  digestConnectionCode,
  generateConnectionCodeCandidate,
  effectiveConnectionCodeStatus,
  redeemConnectionCodeCandidate,
  revokeConnectionCode,
  expireConnectionCode,
} from "./connectionCodePolicy";

import {
  relationshipConnectionCodeSchema,
} from "@/lib/validation/relationship/invitations";

const NOW = "2026-12-28T10:00:00.000Z";
const LATER = "2026-12-28T10:05:00.000Z";
const EXPIRED = "2026-12-28T10:15:00.000Z";

function code() {
  return generateConnectionCodeCandidate({
    creatorUserId: "user-a",
    creatorRelationshipId: "record-a",
    now: NOW,
  });
}

describe("secure connection code generation", () => {
  it("generates a 128-bit code", () => {
    expect(code().plaintext)
      .toMatch(/^[A-F0-9]{32}$/);
  });

  it("does not persist plaintext", () => {
    const result = code();

    expect(JSON.stringify(result.record))
      .not.toContain(result.plaintext);

    expect(result.record.codeDigest)
      .toBe(digestConnectionCode(result.plaintext));

    expect(result.record.id)
      .toBe(result.record.codeDigest);
  });

  it("generates distinct codes", () => {
    expect(code().plaintext)
      .not.toBe(code().plaintext);
  });

  it("normalizes code casing and whitespace", () => {
    const result = code();

    expect(
      digestConnectionCode(
        ` ${result.plaintext.toLowerCase()} `,
      ),
    ).toBe(result.record.codeDigest);
  });

  it("rejects malformed codes", () => {
    expect(() =>
      digestConnectionCode("invalid"),
    ).toThrow();
  });

  it("sets a fifteen-minute expiration", () => {
    expect(code().record.expiresAt)
      .toBe(EXPIRED);
  });
});

describe("connection code redemption", () => {
  it("allows another account to redeem", () => {
    const result = redeemConnectionCodeCandidate(
      code().record,
      "user-b",
      "invitation-a",
      LATER,
    );

    expect(result.status).toBe("redeemed");
    expect(result.redeemedByUserId).toBe("user-b");
    expect(result.invitationId).toBe("invitation-a");
  });

  it("rejects self-redemption", () => {
    expect(() =>
      redeemConnectionCodeCandidate(
        code().record,
        "user-a",
        "invitation-a",
        LATER,
      ),
    ).toThrow("SELF_CONNECTION");
  });

  it("rejects expired codes", () => {
    expect(() =>
      redeemConnectionCodeCandidate(
        code().record,
        "user-b",
        "invitation-a",
        EXPIRED,
      ),
    ).toThrow("CONNECTION_UNAVAILABLE");
  });

  it("rejects repeated redemption", () => {
    const redeemed = redeemConnectionCodeCandidate(
      code().record,
      "user-b",
      "invitation-a",
      LATER,
    );

    expect(() =>
      redeemConnectionCodeCandidate(
        redeemed,
        "user-c",
        "invitation-b",
        LATER,
      ),
    ).toThrow("CONNECTION_UNAVAILABLE");
  });
});

describe("connection code revocation", () => {
  it("allows the creator to revoke", () => {
    const result = revokeConnectionCode(
      code().record,
      "user-a",
      LATER,
    );

    expect(result.status).toBe("revoked");
    expect(result.revokedAt).toBe(LATER);
  });

  it("rejects revocation by another account", () => {
    expect(() =>
      revokeConnectionCode(
        code().record,
        "user-b",
        LATER,
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it("rejects redemption of revoked codes", () => {
    const revoked = revokeConnectionCode(
      code().record,
      "user-a",
      LATER,
    );

    expect(() =>
      redeemConnectionCodeCandidate(
        revoked,
        "user-b",
        "invitation-a",
        LATER,
      ),
    ).toThrow("CONNECTION_UNAVAILABLE");
  });
});

describe("connection code expiration and integrity", () => {
  it("recognizes expired codes", () => {
    expect(
      effectiveConnectionCodeStatus(
        code().record,
        EXPIRED,
      ),
    ).toBe("expired");
  });

  it("materializes expiration", () => {
    expect(
      expireConnectionCode(
        code().record,
        EXPIRED,
      ).status,
    ).toBe("expired");
  });

  it("rejects inconsistent stored redemption", () => {
    expect(
      relationshipConnectionCodeSchema.safeParse({
        ...code().record,
        status: "redeemed",
      }).success,
    ).toBe(false);
  });

  it("rejects mismatched code identifiers", () => {
    expect(
      relationshipConnectionCodeSchema.safeParse({
        ...code().record,
        id: "incorrect-id",
      }).success,
    ).toBe(false);
  });
});
