import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import type { Transaction } from "firebase-admin/firestore";

import type {
  RelationshipResourceReference,
} from "@/types/relationship/resources";

import {
  assertShareableGrantContent,
} from "./sharingGrantContext";

const resource: RelationshipResourceReference = {
  module: "growth",
  resourceType: "learning-item",
  resourceId: "learning-item-1",
  ownerUserId: "owner-1",
};

describe("shareable grant content validation", () => {
  it("does not read shared content for associated grants", async () => {
    const readSharedContent = vi.fn();

    await assertShareableGrantContent(
      {} as Transaction,
      resource,
      "associated",
      { readSharedContent } as never,
    );

    expect(readSharedContent).not.toHaveBeenCalled();
  });

  it.each(["shared", "collaborative"] as const)(
    "validates complete content for %s grants",
    async (mode) => {
      const readSharedContent = vi.fn().mockResolvedValue({});
      const transaction = {} as Transaction;
      const adapters = { readSharedContent } as never;

      await assertShareableGrantContent(
        transaction,
        resource,
        mode,
        adapters,
      );

      expect(readSharedContent).toHaveBeenCalledWith(
        transaction,
        resource,
      );
    },
  );

  it("propagates canonical integrity failures", async () => {
    const failure = new Error("invalid nested content");
    const readSharedContent = vi.fn().mockRejectedValue(failure);

    await expect(
      assertShareableGrantContent(
        {} as Transaction,
        resource,
        "shared",
        { readSharedContent } as never,
      ),
    ).rejects.toBe(failure);
  });
});
