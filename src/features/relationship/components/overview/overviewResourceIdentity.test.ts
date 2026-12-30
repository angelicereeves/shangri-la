import { describe, expect, it, vi } from "vitest";

import type {
  SharedResourceListItem,
} from "@/types/relationship/sharedResources";

import type {
  SharedResourceViewResponse,
} from "@/lib/validation/relationship/sharedResourceResponses";

import {
  matchesOverviewResource,
} from "./overviewInsights";

vi.mock("../../client/relationshipService", () => ({
  executeRelationshipRequest: vi.fn(),
}));

const reference = {
  module: "goals",
  resourceType: "goal",
  resourceId: "goal-1",
  ownerUserId: "owner-1",
} as const;

const expected: SharedResourceListItem = {
  grantId: "grant-1",
  connectionId: "connection-1",
  resource: reference,
  grantRevision: 1,
  permissions: {
    canView: true,
    canCollaborate: false,
    canManageSharing: false,
    capabilities: [],
  },
  summary: {
    reference,
    title: "Shared goal",
    description: null,
    categoryId: null,
    categoryLabel: null,
    archived: false,
    updatedAt: "2026-12-30T10:00:00.000Z",
  },
};

function detail(
  overrides: Partial<SharedResourceViewResponse> = {},
): SharedResourceViewResponse {
  return {
    ...expected,
    permissions: {
      canView: true,
      canCollaborate: false,
      canManageSharing: false,
      capabilities: [],
    },
    content: {},
    ...overrides,
  } as SharedResourceViewResponse;
}

describe("Overview resource identity", () => {
  it("accepts the matching detail response", () => {
    expect(
      matchesOverviewResource(expected, detail()),
    ).toBe(true);
  });

  it("rejects another grant", () => {
    expect(
      matchesOverviewResource(
        expected,
        detail({ grantId: "grant-2" }),
      ),
    ).toBe(false);
  });

  it("rejects another connection", () => {
    expect(
      matchesOverviewResource(
        expected,
        detail({ connectionId: "connection-2" }),
      ),
    ).toBe(false);
  });

  it("rejects a changed grant revision", () => {
    expect(
      matchesOverviewResource(
        expected,
        detail({ grantRevision: 2 }),
      ),
    ).toBe(false);
  });

  it("rejects another resource owner", () => {
    expect(
      matchesOverviewResource(
        expected,
        detail({
          resource: {
            ...reference,
            ownerUserId: "owner-2",
          },
        }),
      ),
    ).toBe(false);
  });

  it("rejects another resource identifier", () => {
    expect(
      matchesOverviewResource(
        expected,
        detail({
          resource: {
            ...reference,
            resourceId: "goal-2",
          },
        }),
      ),
    ).toBe(false);
  });

  it("rejects archived resources", () => {
    expect(
      matchesOverviewResource(
        expected,
        detail({
          summary: {
            ...expected.summary,
            archived: true,
          },
        }),
      ),
    ).toBe(false);
  });
});
