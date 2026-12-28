import {
  describe,
  expect,
  it,
} from "vitest";

import {
  RELATIONSHIP_RESOURCE_MODULES,
  type ResourceDefinition,
  type RelationshipResourceReference,
} from "@/types/relationship/resources";

import {
  relationshipResourceModuleSchema,
  relationshipResourceReferenceSchema,
  relationshipResourceSummarySchema,
  resourceDefinitionSchema,
} from "@/lib/validation/relationship/resources";

import {
  createResourceRegistry,
} from "./resourceRegistry";

/* =========================================================
   Journal privacy contract

   Journal is deliberately excluded from Relationship sharing.
   These tests prevent accidental registration or exposure.
========================================================= */

const journalReference = {
  module: "journal",
  resourceType: "entry",
  resourceId: "private-entry",
  ownerUserId: "owner-a",
};

const journalDefinition = {
  module: "journal",
  resourceType: "entry",
  singularLabel: "Journal entry",
  pluralLabel: "Journal entries",
  supportedModes: ["associated", "shared"],
  collaborativeCapabilities: [],
};

describe("Journal Relationship privacy contract", () => {
  it("excludes Journal from supported resource modules", () => {
    expect(RELATIONSHIP_RESOURCE_MODULES)
      .not.toContain("journal");

    expect(relationshipResourceModuleSchema.options)
      .not.toContain("journal");
  });

  it.each([
    "schedule",
    "habits",
    "goals",
    "growth",
    "wellness",
  ])("preserves supported module %s", (module) => {
    expect(
      relationshipResourceModuleSchema.safeParse(module)
        .success,
    ).toBe(true);
  });

  it.each([
    "journal",
    "Journal",
    "JOURNAL",
    "journalEntries",
    "journal-entries",
    "journal_entries",
    "journals",
    " journal",
    "journal ",
  ])("rejects unsupported module identifier %s", (module) => {
    expect(
      relationshipResourceModuleSchema.safeParse(module)
        .success,
    ).toBe(false);
  });

  it.each([
    "entry",
    "draft",
    "published-entry",
    "archived-entry",
    "history",
    "mood",
    "tag",
    "category",
    "statistics",
    "insights",
    "settings",
    "activity",
    "autosave",
  ])("rejects Journal resource type %s", (resourceType) => {
    expect(
      relationshipResourceReferenceSchema.safeParse({
        ...journalReference,
        resourceType,
      }).success,
    ).toBe(false);
  });

  it.each([
    "associated",
    "shared",
    "collaborative",
  ] as const)(
    "rejects Journal definitions in %s mode",
    (mode) => {
      const definition = {
        ...journalDefinition,
        supportedModes:
          mode === "collaborative"
            ? ["shared", "collaborative"]
            : [mode],
        collaborativeCapabilities:
          mode === "collaborative"
            ? [{
                id: "entry.edit",
                label: "Edit entry",
                description: "Attempted Journal capability.",
              }]
            : [],
      };

      expect(
        resourceDefinitionSchema.safeParse(definition)
          .success,
      ).toBe(false);
    },
  );

  it("rejects accidental Journal resource registration", () => {
    expect(() =>
      createResourceRegistry([
        journalDefinition as unknown as ResourceDefinition,
      ]),
    ).toThrow();
  });

  it("rejects Journal summaries containing private metadata", () => {
    expect(
      relationshipResourceSummarySchema.safeParse({
        reference: journalReference,
        title: "Private Journal title",
        description: "Private Journal content",
        categoryId: "private-category",
        categoryLabel: "Private category",
        archived: false,
        updatedAt: null,
      }).success,
    ).toBe(false);
  });

  it.each([
    "associated",
    "shared",
    "collaborative",
  ] as const)(
    "rejects forged Journal references in %s mode",
    (mode) => {
      const registry = createResourceRegistry([]);

      const forgedReference =
        journalReference as unknown as RelationshipResourceReference;

      expect(() =>
        registry.assertSupportedMode(
          forgedReference,
          mode,
        ),
      ).toThrow();
    },
  );

  it("rejects forged Journal collaboration capabilities", () => {
    const registry = createResourceRegistry([]);

    const forgedReference =
      journalReference as unknown as RelationshipResourceReference;

    expect(() =>
      registry.assertSupportedCapabilities(
        forgedReference,
        ["entry.edit"],
      ),
    ).toThrow();
  });
});
