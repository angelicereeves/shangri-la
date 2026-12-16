import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

const mocks = vi.hoisted(() => ({
  growthCollection: vi.fn(),
  getDocsFromServer: vi.fn(),
}));

vi.mock("@/lib/firebase/growthReferences", () => ({
  growthCollection: mocks.growthCollection,
}));

vi.mock("firebase/firestore", () => ({
  getDocsFromServer: mocks.getDocsFromServer,
}));

import {
  readGrowthOrganization,
} from "./organizationReadService";

const USER_ID = "user-001";

const TIMESTAMP =
  "2026-12-16T10:00:00.000Z";

const EMPTY_SNAPSHOT = {
  domains: [],
  categories: [],
  subcategories: [],
  tags: [],
};

const COLLECTION_NAMES = [
  COLLECTIONS.GROWTH_DOMAINS,
  COLLECTIONS.GROWTH_CATEGORIES,
  COLLECTIONS.GROWTH_TAGS,
] as const;

function metadata(id: string) {
  return {
    id,
    userId: USER_ID,
    schemaVersion: 1,
    version: 1,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  };
}

function document(
  id: string,
  data: Record<string, unknown>,
) {
  return {
    id,
    data: () => structuredClone(data),
  };
}

function domain(archived = false) {
  return document("domain-001", {
    ...metadata("domain-001"),
    kind: "domain",
    name: "Professional Development",
    normalizedName: "professional development",
    order: 0,
    ...(archived
      ? { archivedAt: TIMESTAMP }
      : {}),
  });
}

function category() {
  return document("category-001", {
    ...metadata("category-001"),
    kind: "category",
    domainId: "domain-001",
    name: "Software Development",
    normalizedName: "software development",
    order: 0,
  });
}

function subcategory() {
  return document("subcategory-001", {
    ...metadata("subcategory-001"),
    kind: "subcategory",
    categoryId: "category-001",
    name: "TypeScript",
    normalizedName: "typescript",
    order: 0,
  });
}

function tag() {
  return document("tag-001", {
    ...metadata("tag-001"),
    name: "Programming",
    normalizedName: "programming",
  });
}

function populate(archived = false) {
  mocks.getDocsFromServer
    .mockResolvedValueOnce({
      docs: [domain(archived)],
    })
    .mockResolvedValueOnce({
      docs: [category(), subcategory()],
    })
    .mockResolvedValueOnce({
      docs: [tag()],
    });
}

function expectNoReads() {
  expect(mocks.growthCollection)
    .not.toHaveBeenCalled();

  expect(mocks.getDocsFromServer)
    .not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();

  mocks.growthCollection.mockImplementation(
    (userId, collectionName) => ({
      userId,
      collectionName,
    }),
  );

  mocks.getDocsFromServer.mockResolvedValue({
    docs: [],
  });
});

describe("Growth organization read service", () => {
  it("retrieves exactly three owner-scoped collections", async () => {
    const result = await readGrowthOrganization(
      USER_ID,
    );

    expect(result).toStrictEqual(EMPTY_SNAPSHOT);

    expect(mocks.growthCollection.mock.calls)
      .toStrictEqual(
        COLLECTION_NAMES.map((name) => [
          USER_ID,
          name,
        ]),
      );

    expect(mocks.getDocsFromServer.mock.calls)
      .toStrictEqual(
        COLLECTION_NAMES.map((name) => [{
          userId: USER_ID,
          collectionName: name,
        }]),
      );
  });

  it("returns validated records for all four entity kinds", async () => {
    populate();

    const result = await readGrowthOrganization(
      USER_ID,
    );

    expect(result.domains[0]).toMatchObject({
      entity: {
        id: "domain-001",
        userId: USER_ID,
      },
      ownState: "active",
      effectiveState: "active",
    });

    expect(result.categories[0].entity.id)
      .toBe("category-001");

    expect(result.subcategories[0].entity.id)
      .toBe("subcategory-001");

    expect(result.tags[0].entity.id)
      .toBe("tag-001");
  });

  it("includes archived records by default", async () => {
    populate(true);

    const result = await readGrowthOrganization(
      USER_ID,
    );

    expect(result.domains).toHaveLength(1);
    expect(result.categories).toHaveLength(1);
    expect(result.subcategories).toHaveLength(1);
    expect(result.tags).toHaveLength(1);

    expect(result.categories[0].effectiveState)
      .toBe("archived");
  });

  it("supports active-only retrieval", async () => {
    populate(true);

    const result = await readGrowthOrganization(
      USER_ID,
      { archive: "active" },
    );

    expect(result.domains).toHaveLength(0);
    expect(result.categories).toHaveLength(0);
    expect(result.subcategories).toHaveLength(0);
    expect(result.tags).toHaveLength(1);
  });

  it("supports effectively archived retrieval", async () => {
    populate(true);

    const result = await readGrowthOrganization(
      USER_ID,
      { archive: "archived" },
    );

    expect(result.domains).toHaveLength(1);
    expect(result.categories).toHaveLength(1);
    expect(result.subcategories).toHaveLength(1);
    expect(result.tags).toHaveLength(0);
  });

  it("rejects an invalid user identifier before reading", async () => {
    await expect(
      readGrowthOrganization(""),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expectNoReads();
  });

  it("rejects an invalid archive filter before reading", async () => {
    await expect(
      readGrowthOrganization(USER_ID, {
        archive: "invalid" as GrowthArchiveFilter,
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expectNoReads();
  });

  it("rejects a request cancelled before retrieval", async () => {
    const controller = new AbortController();

    controller.abort();

    await expect(
      readGrowthOrganization(USER_ID, {
        signal: controller.signal,
      }),
    ).rejects.toBeDefined();

    expectNoReads();
  });

  it("does not return results cancelled during retrieval", async () => {
    const controller = new AbortController();

    let completeRead!: (
      value: { docs: [] },
    ) => void;

    mocks.getDocsFromServer.mockImplementationOnce(
      () => new Promise<{ docs: [] }>(
        (resolve) => {
          completeRead = resolve;
        },
      ),
    );

    const pending = readGrowthOrganization(
      USER_ID,
      { signal: controller.signal },
    );

    const assertion = expect(pending)
      .rejects.toBeDefined();

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(3);

    controller.abort();

    completeRead({ docs: [] });

    await assertion;
  });

  it("propagates Firestore failures without returning partial results", async () => {
    const failure = new Error(
      "Firestore unavailable",
    );

    mocks.getDocsFromServer
      .mockResolvedValueOnce({
        docs: [domain()],
      })
      .mockRejectedValueOnce(failure);

    await expect(
      readGrowthOrganization(USER_ID),
    ).rejects.toBe(failure);
  });

  it("rejects invalid stored documents returned by Firestore", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        document("domain-001", {
          id: "domain-001",
          userId: USER_ID,
        }),
      ],
    });

    await expect(
      readGrowthOrganization(USER_ID),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects an inconsistent hierarchy rather than returning incomplete data", async () => {
    mocks.getDocsFromServer
      .mockResolvedValueOnce({
        docs: [],
      })
      .mockResolvedValueOnce({
        docs: [category()],
      });

    await expect(
      readGrowthOrganization(USER_ID),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });
});
