import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  growthInterestConfigurationAdapter,
  growthDevelopmentAreaConfigurationAdapter,
  growthCareerDirectionConfigurationAdapter,
  growthCareerRoleConfigurationAdapter,
  growthSimpleConfigurationAdapters,
} from "./growthSimpleConfigurationAdapters";

type AdapterPayload = Parameters<
  typeof growthInterestConfigurationAdapter.validatePayload
>[0];

const adapters = [
  {
    resourceType: "interest",
    adapter: growthInterestConfigurationAdapter,
  },
  {
    resourceType: "development-area",
    adapter: growthDevelopmentAreaConfigurationAdapter,
  },
  {
    resourceType: "career-direction",
    adapter: growthCareerDirectionConfigurationAdapter,
  },
  {
    resourceType: "career-role",
    adapter: growthCareerRoleConfigurationAdapter,
  },
] as const;

describe("Growth simple configuration adapter registration", () => {
  it("exports exactly the four supported adapters", () => {
    expect(growthSimpleConfigurationAdapters).toEqual(
      adapters.map(({ adapter }) => adapter),
    );
  });

  it("freezes the adapter collection", () => {
    expect(
      Object.isFrozen(growthSimpleConfigurationAdapters),
    ).toBe(true);
  });

  it("does not register duplicate resource types", () => {
    const resourceTypes =
      growthSimpleConfigurationAdapters.map(
        (adapter) => adapter.definition.resourceType,
      );

    expect(new Set(resourceTypes).size).toBe(4);
  });

  it("does not include unsupported Growth resources", () => {
    const resourceTypes =
      growthSimpleConfigurationAdapters.map(
        (adapter) => adapter.definition.resourceType,
      );

    expect(resourceTypes).not.toContain("skill");
    expect(resourceTypes).not.toContain("learning-item");
    expect(resourceTypes).not.toContain("path");
    expect(resourceTypes).not.toContain("career-history");
  });
});

describe.each(adapters)(
  "Growth $resourceType configuration adapter",
  ({ resourceType, adapter }) => {
    describe("operation contract", () => {
      it("declares the exact collaborative operation", () => {
        expect(adapter.definition).toEqual({
          module: "growth",
          resourceType,
          operation: "configuration.update",
          requiredCapability: "configuration.edit",
        });
      });

      it("exposes payload validation and mutation preparation", () => {
        expect(adapter.validatePayload).toBeTypeOf("function");
        expect(adapter.prepareMutation).toBeTypeOf("function");
      });
    });

    describe("authorized configuration payloads", () => {
      it.each<AdapterPayload>([
        { title: "Updated title" },
        { description: "Updated description" },
        { description: null },
        { description: "" },
        {
          title: "Updated title",
          description: "Updated description",
        },
        {
          title: "Updated title",
          description: null,
        },
      ])("accepts authorized updates %j", (updates) => {
        const payload = {
          expectedVersion: 1,
          updates,
        };

        expect(
          adapter.validatePayload(payload),
        ).toEqual(payload);
      });

      it("normalizes presentation input", () => {
        expect(
          adapter.validatePayload({
            expectedVersion: 2,
            updates: {
              title: "  Updated title  ",
              description: "  Updated description  ",
            },
          }),
        ).toEqual({
          expectedVersion: 2,
          updates: {
            title: "Updated title",
            description: "Updated description",
          },
        });
      });

      it("accepts the maximum safe entity version", () => {
        expect(
          adapter.validatePayload({
            expectedVersion: Number.MAX_SAFE_INTEGER,
            updates: {
              title: "Updated title",
            },
          }),
        ).toEqual({
          expectedVersion: Number.MAX_SAFE_INTEGER,
          updates: {
            title: "Updated title",
          },
        });
      });
    });

    describe("protected configuration fields", () => {
      it.each([
        ["id", "another-entity"],
        ["userId", "another-owner"],
        ["ownerUserId", "another-owner"],
        ["schemaVersion", 2],
        ["version", 5],
        ["createdAt", "2026-01-01T00:00:00.000Z"],
        ["updatedAt", "2026-01-01T00:00:00.000Z"],
        ["archivedAt", null],
        ["normalizedTitle", "forged title"],
        ["favorite", false],
        ["notes", "Private notes"],
        ["motivation", "Private motivation"],
        ["desiredOutcome", "Private outcome"],
        ["organization", null],
        ["tagIds", ["tag-a"]],
        ["status", "completed"],
        ["targetDate", "2027-01-01"],
        ["skillIds", ["skill-a"]],
        ["pathIds", ["path-a"]],
        ["directionIds", ["direction-a"]],
        ["responsibilities", "Private responsibilities"],
        ["qualifications", "Private qualifications"],
        ["skillRequirements", []],
        ["currentProficiency", 5],
        ["targetProficiency", 5],
        ["dependencyIds", ["skill-a"]],
        ["progress", 100],
        ["permissions", ["configuration.edit"]],
        ["capabilities", ["configuration.edit"]],
      ] as const)(
        "rejects protected field %s",
        (field, value) => {
          expect(() =>
            adapter.validatePayload({
              expectedVersion: 1,
              updates: {
                title: "Authorized title",
                [field]: value,
              },
            }),
          ).toThrow();
        },
      );
    });

    describe("invalid configuration payloads", () => {
      it.each<AdapterPayload>([
        {},
        { title: "" },
        { title: "   " },
        { title: null },
        { title: 123 },
        { title: true },
        { title: [] },
        { title: {} },
        { title: "x".repeat(201) },
        { description: 123 },
        { description: true },
        { description: [] },
        { description: {} },
        { description: "x".repeat(5001) },
        { title: "Valid title", unexpected: true },
      ])("rejects invalid updates %j", (updates) => {
        expect(() =>
          adapter.validatePayload({
            expectedVersion: 1,
            updates,
          }),
        ).toThrow();
      });

      it.each([
        0,
        -1,
        1.5,
        Number.MAX_SAFE_INTEGER + 1,
        "1",
        null,
        true,
        [],
        {},
      ])("rejects invalid entity version %j", (expectedVersion) => {
        expect(() =>
          adapter.validatePayload({
            expectedVersion,
            updates: {
              title: "Updated title",
            },
          }),
        ).toThrow();
      });

      it("requires an expected entity version", () => {
        expect(() =>
          adapter.validatePayload({
            updates: {
              title: "Updated title",
            },
          }),
        ).toThrow();
      });

      it("requires configuration updates", () => {
        expect(() =>
          adapter.validatePayload({
            expectedVersion: 1,
          }),
        ).toThrow();
      });

      it("rejects unexpected top-level fields", () => {
        expect(() =>
          adapter.validatePayload({
            expectedVersion: 1,
            updates: {
              title: "Updated title",
            },
            entityId: "another-entity",
          }),
        ).toThrow();
      });
    });
  },
);
