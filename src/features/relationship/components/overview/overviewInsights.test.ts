import { describe, expect, it, vi } from "vitest";

import {
  mapOverviewConcurrent,
  selectOverviewResources,
} from "./overviewInsights";

vi.mock("../../client/relationshipService", () => ({
  executeRelationshipRequest: vi.fn(),
}));

describe("Overview insight concurrency", () => {
  it("prioritizes the canonical daily-record resource id", () => {
    const resource = (resourceId: string, title: string) => ({
      grantId: resourceId,
      connectionId: "connection-a",
      resource: {
        module: "schedule" as const,
        resourceType: "daily-record" as const,
        resourceId,
        ownerUserId: "owner-a",
      },
      grantRevision: 1,
      permissions: {
        canView: true,
        canCollaborate: false,
        canManageSharing: false,
        capabilities: [],
      },
      summary: {
        reference: {
          module: "schedule" as const,
          resourceType: "daily-record" as const,
          resourceId,
          ownerUserId: "owner-a",
        },
        title,
        description: null,
        categoryId: null,
        categoryLabel: null,
        archived: false,
        updatedAt: null,
      },
    });

    expect(selectOverviewResources([
      resource("2026-12-29", "Today 2026-12-30"),
      resource("2026-12-30", "Yesterday"),
    ], "2026-12-30").map((item) => item.resource.resourceId))
      .toEqual(["2026-12-30", "2026-12-29"]);
  });

  it("preserves input ordering", async () => {
    const results = await mapOverviewConcurrent(
      [1, 2, 3],
      2,
      async (value) => value * 10,
      new AbortController().signal,
    );

    expect(results).toEqual([
      { status: "fulfilled", value: 10 },
      { status: "fulfilled", value: 20 },
      { status: "fulfilled", value: 30 },
    ]);
  });

  it("limits simultaneous requests", async () => {
    let active = 0;
    let peak = 0;

    await mapOverviewConcurrent(
      Array.from({ length: 20 }, (_, index) => index),
      4,
      async (value) => {
        active++;
        peak = Math.max(peak, active);

        await new Promise((resolve) =>
          setTimeout(resolve, 1),
        );

        active--;

        return value;
      },
      new AbortController().signal,
    );

    expect(peak).toBe(4);
    expect(active).toBe(0);
  });

  it("isolates individual failures", async () => {
    const results = await mapOverviewConcurrent(
      [1, 2, 3],
      2,
      async (value) => {
        if (value === 2) {
          throw new Error("Access unavailable");
        }

        return value;
      },
      new AbortController().signal,
    );

    expect(results.map((result) => result.status)).toEqual([
      "fulfilled",
      "rejected",
      "fulfilled",
    ]);
  });

  it("handles an empty collection", async () => {
    const load = vi.fn();

    expect(
      await mapOverviewConcurrent(
        [],
        4,
        load,
        new AbortController().signal,
      ),
    ).toEqual([]);

    expect(load).not.toHaveBeenCalled();
  });

  it("rejects invalid concurrency", async () => {
    await expect(
      mapOverviewConcurrent(
        [1],
        0,
        async (value) => value,
        new AbortController().signal,
      ),
    ).rejects.toThrow("Invalid overview concurrency");
  });

  it("does not start requests after cancellation", async () => {
    const controller = new AbortController();
    controller.abort();

    const load = vi.fn();

    await expect(
      mapOverviewConcurrent(
        [1, 2, 3],
        4,
        load,
        controller.signal,
      ),
    ).rejects.toThrow();

    expect(load).not.toHaveBeenCalled();
  });

  it("stops processing additional items after cancellation", async () => {
    const controller = new AbortController();

    const load = vi.fn(async (value: number) => {
      controller.abort();
      return value;
    });

    await expect(
      mapOverviewConcurrent(
        [1, 2, 3],
        1,
        load,
        controller.signal,
      ),
    ).rejects.toThrow();

    expect(load).toHaveBeenCalledTimes(1);
  });
});
