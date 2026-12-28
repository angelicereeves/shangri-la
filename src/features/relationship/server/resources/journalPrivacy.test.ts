import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  RelationshipResourceModule,
  RelationshipResourceReference,
} from "@/types/relationship/resources";

vi.mock("server-only", () => ({}));

import {
  createProductionRelationshipRegistries,
} from "./productionRegistry";

const journalModule =
  "journal" as unknown as RelationshipResourceModule;

const journalReference = {
  module: journalModule,
  resourceType: "entry",
  resourceId: "private-entry",
  ownerUserId: "owner-a",
} satisfies RelationshipResourceReference;

describe("production Journal privacy isolation", () => {
  it("registers no Journal resources", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    expect(
      resources.registry.listDefinitions()
        .map((definition) => definition.module),
    ).not.toContain("journal");
  });

  it("registers no Journal collaborative operations", () => {
    const { operations } =
      createProductionRelationshipRegistries();

    expect(
      operations.listOperations()
        .map((definition) => definition.module),
    ).not.toContain("journal");
  });

  it("rejects Journal discovery", async () => {
    const { resources } =
      createProductionRelationshipRegistries();

    await expect(
      resources.discoverOwnedResources(
        journalModule,
        "entry",
        {
          ownerUserId: "owner-a",
          limit: 10,
        },
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("rejects Journal summary retrieval before database access", async () => {
    const { resources } =
      createProductionRelationshipRegistries();

    const get = vi.fn();

    const transaction = {
      get,
    } as unknown as Transaction;

    await expect(
      resources.readOwnedSummary(
        transaction,
        journalReference,
      ),
    ).rejects.toThrow();

    expect(get).not.toHaveBeenCalled();
  });

  it("rejects Journal shared content before database access", async () => {
    const { resources } =
      createProductionRelationshipRegistries();

    const get = vi.fn();

    const transaction = {
      get,
    } as unknown as Transaction;

    await expect(
      resources.readSharedContent(
        transaction,
        journalReference,
      ),
    ).rejects.toThrow();

    expect(get).not.toHaveBeenCalled();
  });

  it.each([
    "entry.create",
    "entry.update",
    "entry.delete",
    "entry.publish",
    "entry.share",
    "draft.update",
    "mood.update",
    "statistics.read",
    "progress.update",
    "configuration.update",
  ])("rejects Journal operation %s", (operation) => {
    const { operations } =
      createProductionRelationshipRegistries();

    expect(() =>
      operations.resolveOperation(
        journalReference,
        operation,
      ),
    ).toThrow();
  });
});
