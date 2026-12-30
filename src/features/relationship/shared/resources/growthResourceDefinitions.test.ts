import { describe, expect, it } from "vitest";

import {
  GROWTH_RESOURCE_DEFINITIONS,
} from "./growthResourceDefinitions";

import {
  createResourceRegistry,
} from "./resourceRegistry";

const definitions = Object.values(
  GROWTH_RESOURCE_DEFINITIONS,
);

const registry = createResourceRegistry(definitions);

const expectedCapabilities = {
  skill: ["configuration.edit"],
  "learning-item": [
    "configuration.edit",
    "progress.edit",
    "children.manage",
    "children.progress",
  ],
  path: [
    "configuration.edit",
    "children.manage",
    "children.progress",
  ],
  interest: ["configuration.edit"],
  "development-area": ["configuration.edit"],
  "career-direction": ["configuration.edit"],
  "career-role": ["configuration.edit"],
} as const;

const privateResourceTypes = [
  "domain",
  "category",
  "subcategory",
  "tag",
  "skill-assessment",
  "learning-unit",
  "learning-progress-event",
  "practice-session",
  "practice-timer",
  "path-step",
  "path-event",
  "career-history",
  "record-revision",
  "operation-receipt",
  "unique-key",
  "company",
  "job-application",
  "interview",
  "application-task",
  "offer",
  "achievement",
  "credential",
  "project",
  "resource",
  "journal-entry",
] as const;

const forbiddenCapabilities = [
  "ownership.edit",
  "sharing.manage",
  "lifecycle.edit",
  "archive",
  "restore",
  "delete",
  "history.edit",
  "notes.edit",
  "associations.edit",
  "dependencies.edit",
  "organization.edit",
  "assessment.edit",
  "measurement.edit",
  "timer.edit",
] as const;

function reference(resourceType: string) {
  return {
    module: "growth" as const,
    resourceType,
    resourceId: "resource-1",
    ownerUserId: "owner-1",
  };
}

describe("Growth Relationship resource definitions", () => {
  it("registers exactly the seven supported resource types", () => {
    expect(
      registry
        .listDefinitions("growth")
        .map((definition) => definition.resourceType)
        .sort(),
    ).toEqual(
      Object.keys(expectedCapabilities).sort(),
    );
  });

  describe.each(definitions)(
    "$resourceType",
    (definition) => {
      const resource = reference(
        definition.resourceType,
      );

      const capabilities =
        expectedCapabilities[definition.resourceType];

      it("belongs to the Growth module", () => {
        expect(definition.module).toBe("growth");
      });

      it.each([
        "associated",
        "shared",
        "collaborative",
      ] as const)("supports %s mode", (mode) => {
        expect(() =>
          registry.assertSupportedMode(resource, mode),
        ).not.toThrow();
      });

      it("exposes exactly the approved capabilities", () => {
        expect(
          definition.collaborativeCapabilities.map(
            (capability) => capability.id,
          ),
        ).toEqual(capabilities);
      });

      it("accepts each approved capability independently", () => {
        for (const capability of capabilities) {
          expect(() =>
            registry.assertSupportedCapabilities(
              resource,
              [capability],
            ),
          ).not.toThrow();
        }
      });

      it("accepts the complete approved capability set", () => {
        expect(() =>
          registry.assertSupportedCapabilities(
            resource,
            capabilities,
          ),
        ).not.toThrow();
      });

      it("rejects empty collaborative capability sets", () => {
        expect(() =>
          registry.assertSupportedCapabilities(
            resource,
            [],
          ),
        ).toThrow();
      });

      it("rejects duplicate capabilities", () => {
        expect(() =>
          registry.assertSupportedCapabilities(
            resource,
            [
              "configuration.edit",
              "configuration.edit",
            ],
          ),
        ).toThrow();
      });

      it.each(forbiddenCapabilities)(
        "rejects protected capability %s",
        (capability) => {
          expect(() =>
            registry.assertSupportedCapabilities(
              resource,
              [capability],
            ),
          ).toThrow();

          expect(() =>
            registry.assertSupportedCapabilities(
              resource,
              ["configuration.edit", capability],
            ),
          ).toThrow();
        },
      );

      it("rejects capabilities belonging to other resources", () => {
        const allCapabilities = new Set(
          Object.values(expectedCapabilities).flat(),
        );

        const allowed = new Set<string>(capabilities);

        for (const capability of allCapabilities) {
          if (!allowed.has(capability)) {
            expect(() =>
              registry.assertSupportedCapabilities(
                resource,
                [capability],
              ),
            ).toThrow();
          }
        }
      });

      it("freezes registered permission definitions", () => {
        const registered = registry.getDefinition(
          "growth",
          definition.resourceType,
        );

        expect(Object.isFrozen(registered)).toBe(true);

        expect(
          Object.isFrozen(registered.supportedModes),
        ).toBe(true);

        expect(
          Object.isFrozen(
            registered.collaborativeCapabilities,
          ),
        ).toBe(true);

        for (const capability of
          registered.collaborativeCapabilities) {
          expect(Object.isFrozen(capability)).toBe(true);
        }
      });
    },
  );

  describe.each(privateResourceTypes)(
    "protected resource %s",
    (resourceType) => {
      it("cannot be registered through a resource lookup", () => {
        expect(() =>
          registry.getDefinition(
            "growth",
            resourceType,
          ),
        ).toThrow();
      });

      it.each([
        "associated",
        "shared",
        "collaborative",
      ] as const)("rejects %s mode", (mode) => {
        expect(() =>
          registry.assertSupportedMode(
            reference(resourceType),
            mode,
          ),
        ).toThrow();
      });

      it("rejects collaborative capabilities", () => {
        expect(() =>
          registry.assertSupportedCapabilities(
            reference(resourceType),
            ["configuration.edit"],
          ),
        ).toThrow();
      });
    },
  );
});
