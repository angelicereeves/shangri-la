import { describe, expect, it, vi } from "vitest";

import {
  collectOverviewPages,
  deduplicateOverviewResources,
} from "./overviewData";

vi.mock("../../client/relationshipService", () => ({
  executeRelationshipRequest: vi.fn(),
}));

interface Item {
  id: string;
  value?: string;
}

describe("Relationship overview pagination", () => {
  it("deduplicates the same resource and keeps the newest grant revision", () => {
    const base = {
      connectionId: "connection-a",
      resource: {
        module: "goals",
        resourceType: "goal",
        resourceId: "goal-a",
        ownerUserId: "owner-a",
      },
      permissions: {
        canView: true,
        canCollaborate: false,
        canManageSharing: false,
        capabilities: [],
      },
      summary: {
        reference: {
          module: "goals",
          resourceType: "goal",
          resourceId: "goal-a",
          ownerUserId: "owner-a",
        },
        title: "Goal",
        description: null,
        categoryId: null,
        categoryLabel: null,
        archived: false,
        updatedAt: null,
      },
    } as const;

    expect(deduplicateOverviewResources([
      { ...base, grantId: "old", grantRevision: 1 },
      { ...base, grantId: "new", grantRevision: 2 },
    ]).map((item) => item.grantId)).toEqual(["new"]);
  });

  it("collects a single page", async () => {
    const load = vi.fn().mockResolvedValue({
      items: [{ id: "a" }],
      nextCursor: null,
    });

    const result = await collectOverviewPages<Item>(
      load,
      (item) => item.id,
      new AbortController().signal,
    );

    expect(result).toEqual([{ id: "a" }]);
    expect(load).toHaveBeenCalledOnce();
  });

  it("collects every page", async () => {
    const load = vi.fn()
      .mockResolvedValueOnce({
        items: [{ id: "a" }],
        nextCursor: "cursor-a",
      })
      .mockResolvedValueOnce({
        items: [{ id: "b" }],
        nextCursor: "cursor-b",
      })
      .mockResolvedValueOnce({
        items: [{ id: "c" }],
        nextCursor: null,
      });

    const result = await collectOverviewPages<Item>(
      load,
      (item) => item.id,
      new AbortController().signal,
    );

    expect(result.map((item) => item.id)).toEqual([
      "a", "b", "c",
    ]);

    expect(load.mock.calls).toEqual([
      [undefined],
      ["cursor-a"],
      ["cursor-b"],
    ]);
  });

  it("deduplicates repeated items", async () => {
    const load = vi.fn()
      .mockResolvedValueOnce({
        items: [{ id: "a", value: "old" }],
        nextCursor: "next",
      })
      .mockResolvedValueOnce({
        items: [{ id: "a", value: "new" }],
        nextCursor: null,
      });

    expect(
      await collectOverviewPages<Item>(
        load,
        (item) => item.id,
        new AbortController().signal,
      ),
    ).toEqual([{ id: "a", value: "new" }]);
  });

  it("handles an empty collection", async () => {
    const load = vi.fn().mockResolvedValue({
      items: [],
      nextCursor: null,
    });

    expect(
      await collectOverviewPages<Item>(
        load,
        (item) => item.id,
        new AbortController().signal,
      ),
    ).toEqual([]);
  });

  it("rejects repeated pagination cursors", async () => {
    const load = vi.fn().mockResolvedValue({
      items: [],
      nextCursor: "repeated",
    });

    await expect(
      collectOverviewPages<Item>(
        load,
        (item) => item.id,
        new AbortController().signal,
      ),
    ).rejects.toThrow("Invalid overview pagination");

    expect(load).toHaveBeenCalledTimes(2);
  });

  it("rejects an already aborted request", async () => {
    const controller = new AbortController();
    controller.abort();

    const load = vi.fn();

    await expect(
      collectOverviewPages<Item>(
        load,
        (item) => item.id,
        controller.signal,
      ),
    ).rejects.toThrow();

    expect(load).not.toHaveBeenCalled();
  });

  it("rejects results received after cancellation", async () => {
    const controller = new AbortController();

    const load = vi.fn().mockImplementation(async () => {
      controller.abort();

      return {
        items: [{ id: "a" }],
        nextCursor: null,
      };
    });

    await expect(
      collectOverviewPages<Item>(
        load,
        (item) => item.id,
        controller.signal,
      ),
    ).rejects.toThrow();
  });

  it("does not return partial totals after a page failure", async () => {
    const load = vi.fn()
      .mockResolvedValueOnce({
        items: [{ id: "a" }],
        nextCursor: "next",
      })
      .mockRejectedValueOnce(
        new Error("Request failed"),
      );

    await expect(
      collectOverviewPages<Item>(
        load,
        (item) => item.id,
        new AbortController().signal,
      ),
    ).rejects.toThrow("Request failed");
  });
});
