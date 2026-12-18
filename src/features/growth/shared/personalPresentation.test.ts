import { describe, expect, it } from "vitest";

import type {
  GrowthDevelopmentArea,
} from "@/types/growth/personal";

import {
  filterPersonalEntities,
  getPersonalStatistics,
} from "./personalPresentation";

const active: GrowthDevelopmentArea = {
  id: "area-1",
  userId: "user-1",
  schemaVersion: 1,
  version: 1,
  createdAt: "2026-12-18T10:00:00.000Z",
  updatedAt: "2026-12-18T10:00:00.000Z",
  title: "Communication",
  normalizedTitle: "communication",
  desiredOutcome: "Speak confidently",
  motivation: "Build relationships",
  favorite: true,
  tagIds: [],
};

const archived: GrowthDevelopmentArea = {
  ...active,
  id: "area-2",
  favorite: false,
  archivedAt: "2026-12-18T10:00:00.000Z",
};

describe("personal presentation", () => {
  it("excludes archived entities from active libraries", () => {
    expect(
      filterPersonalEntities([active, archived], {
        search: "",
        archive: "active",
        favoritesOnly: false,
      }),
    ).toEqual([active]);
  });

  it("supports searching desired outcomes", () => {
    expect(
      filterPersonalEntities([active], {
        search: "CONFIDENTLY",
        archive: "all",
        favoritesOnly: false,
      }),
    ).toEqual([active]);
  });

  it("supports combined favorite and archive filters", () => {
    expect(
      filterPersonalEntities([active, archived], {
        search: "",
        archive: "all",
        favoritesOnly: true,
      }),
    ).toEqual([active]);
  });

  it("counts active entities and archived records separately", () => {
    expect(
      getPersonalStatistics({
        interests: [active],
        developmentAreas: [active, archived],
      }),
    ).toEqual({
      interests: 1,
      developmentAreas: 1,
      favorites: 2,
      archived: 1,
    });
  });

  it("handles an empty workspace", () => {
    expect(
      getPersonalStatistics({
        interests: [],
        developmentAreas: [],
      }),
    ).toEqual({
      interests: 0,
      developmentAreas: 0,
      favorites: 0,
      archived: 0,
    });
  });
});
