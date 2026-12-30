import { describe, expect, it } from "vitest";

import {
  sharedResourceViewSchema,
  createGetSharedResourceResponseSchema,
} from "@/lib/validation/relationship/sharedResourceResponses";

import {
  listSupportedSharedProjections,
} from "@/lib/validation/relationship/projections/registry";

import {
  sharedProjectionFixtures,
} from "@/features/relationship/testing/projectionFixtures";

import {
  relationshipApiRequestSchema,
} from "@/lib/validation/relationship/api";

import {
  getRelationshipContextualResponseSchema,
} from "../relationshipContextualResponseRegistry";

import type {
  RelationshipParsedOperationInput,
} from "../relationshipResponseRegistry";

const owner = "user-a";
const recipient = "user-b";

const grantId = "a".repeat(64);
const alternateGrantId = "b".repeat(64);

const projectionCases = Object.entries(
  sharedProjectionFixtures,
).flatMap(([module, resources]) =>
  Object.entries(resources).map(
    ([resourceType, factory]) => ({
      module,
      resourceType,
      factory,
    }),
  ),
);

type ProjectionCase =
  (typeof projectionCases)[number];

function createResponse(
  projection: ProjectionCase,
) {
  const resource = {
    module: projection.module,
    resourceType: projection.resourceType,
    resourceId: "resource-a",
    ownerUserId: owner,
  };

  return {
    grantId,
    connectionId: "connection-a",
    resource,
    grantRevision: 1,

    permissions: {
      canView: true,
      canCollaborate: false,
      canManageSharing: false,
      capabilities: [],
    },

    summary: {
      reference: { ...resource },
      title: "Shared resource",
      description: null,
      categoryId: null,
      categoryLabel: null,
      archived: false,
      updatedAt: "2026-12-29T12:00:00.000Z",
    },

    content: projection.factory(),
  };
}

function contextualSchema(
  requestedGrantId = grantId,
  actorUserId = recipient,
) {
  const request = relationshipApiRequestSchema.parse({
    operation: "sharedResource.get",
    input: {
      grantId: requestedGrantId,
    },
  });

  return getRelationshipContextualResponseSchema(
    "sharedResource.get",
    request.input as RelationshipParsedOperationInput<
      "sharedResource.get"
    >,
    actorUserId,
  );
}

const validationBoundaries = [
  {
    name: "standard response schema",
    createSchema: () => sharedResourceViewSchema,
  },
  {
    name: "request-aware response schema",
    createSchema: () =>
      createGetSharedResourceResponseSchema(
        { grantId },
        recipient,
      ),
  },
  {
    name: "client contextual response registry",
    createSchema: () => contextualSchema(),
  },
];

describe("frontend projection coverage completeness", () => {
  it("covers every canonical shared resource", () => {
    const expected = [
      "schedule/template",
      "schedule/assignment",
      "schedule/daily-record",
      "habits/habit",
      "goals/goal",
      "growth/skill",
      "growth/interest",
      "growth/development-area",
      "growth/career-direction",
      "growth/career-role",
      "growth/learning-item",
      "growth/path",
    ].sort();

    const actual = projectionCases.map(
      ({ module, resourceType }) =>
        `${module}/${resourceType}`,
    ).sort();

    expect(actual).toEqual(expected);
  });

  it("covers every registered projection exactly once", () => {
    const actual = projectionCases.map(
      ({ module, resourceType }) =>
        `${module}/${resourceType}`,
    ).sort();

    const registered =
      listSupportedSharedProjections().map(
        ({ module, resourceType }) =>
          `${module}/${resourceType}`,
      ).sort();

    expect(actual).toEqual(registered);
    expect(new Set(actual).size).toBe(actual.length);
    expect(actual).toHaveLength(12);
  });
});

describe.each(validationBoundaries)(
  "$name",
  ({ createSchema }) => {
    describe.each(projectionCases)(
      "$module/$resourceType",
      (projection) => {
        it("accepts a complete projection", () => {
          const input = createResponse(projection);

          expect(
            createSchema().parse(input),
          ).toEqual(input);
        });

        it("accepts a serialized projection", () => {
          const input = createResponse(projection);

          const serialized = JSON.parse(
            JSON.stringify(input),
          );

          expect(
            createSchema().parse(serialized),
          ).toEqual(input);
        });

        it("returns independent response content", () => {
          const input = createResponse(projection);

          const first = createSchema().parse(input);
          const second = createSchema().parse(input);

          expect(first.content).toEqual(input.content);
          expect(second.content).toEqual(input.content);

          expect(first.content).not.toBe(input.content);
          expect(second.content).not.toBe(input.content);
          expect(first.content).not.toBe(second.content);
        });

        it("preserves nested content isolation", () => {
          const input = createResponse(projection);
          const result = createSchema().parse(input);

          for (const [key, value] of Object.entries(
            input.content,
          )) {
            if (
              value !== null &&
              typeof value === "object"
            ) {
              expect(result.content[key]).toEqual(value);
              expect(result.content[key]).not.toBe(value);
            }
          }
        });

        it("rejects empty projections", () => {
          expect(
            createSchema().safeParse({
              ...createResponse(projection),
              content: {},
            }).success,
          ).toBe(false);
        });

        it("rejects missing required projection fields", () => {
          const input = createResponse(projection);
          const content = { ...input.content };

          const requiredField =
            Object.keys(content)[0]!;

          Reflect.deleteProperty(
            content,
            requiredField,
          );

          expect(
            createSchema().safeParse({
              ...input,
              content,
            }).success,
          ).toBe(false);
        });

        it("rejects unexpected private projection fields", () => {
          const input = createResponse(projection);

          expect(
            createSchema().safeParse({
              ...input,
              content: {
                ...input.content,
                ownerPrivateNotes: "Private information",
              },
            }).success,
          ).toBe(false);
        });

        it("rejects archived resources", () => {
          const input = createResponse(projection);

          expect(
            createSchema().safeParse({
              ...input,
              summary: {
                ...input.summary,
                archived: true,
              },
            }).success,
          ).toBe(false);
        });

        it("rejects mismatched summary references", () => {
          const input = createResponse(projection);

          expect(
            createSchema().safeParse({
              ...input,
              summary: {
                ...input.summary,
                reference: {
                  ...input.resource,
                  resourceId: "resource-b",
                },
              },
            }).success,
          ).toBe(false);
        });

        it("rejects inconsistent permissions", () => {
          const input = createResponse(projection);

          expect(
            createSchema().safeParse({
              ...input,
              permissions: {
                ...input.permissions,
                canCollaborate: true,
              },
            }).success,
          ).toBe(false);
        });

        it("does not retain failed validation state", () => {
          const schema = createSchema();
          const input = createResponse(projection);

          expect(
            schema.safeParse({
              ...input,
              content: {},
            }).success,
          ).toBe(false);

          expect(
            schema.safeParse(input).success,
          ).toBe(true);
        });
      },
    );
  },
);

describe.each(projectionCases)(
  "request isolation: $module/$resourceType",
  (projection) => {
    it("rejects an unexpected grant identifier", () => {
      const input = createResponse(projection);

      const directSchema =
        createGetSharedResourceResponseSchema(
          { grantId: alternateGrantId },
          recipient,
        );

      expect(
        directSchema.safeParse(input).success,
      ).toBe(false);

      expect(
        contextualSchema(alternateGrantId)
          .safeParse(input).success,
      ).toBe(false);
    });

    it("rejects resources owned by the recipient", () => {
      const input = createResponse(projection);

      const directSchema =
        createGetSharedResourceResponseSchema(
          { grantId },
          owner,
        );

      expect(
        directSchema.safeParse(input).success,
      ).toBe(false);

      expect(
        contextualSchema(grantId, owner)
          .safeParse(input).success,
      ).toBe(false);
    });
  },
);

describe.each(validationBoundaries)(
  "advanced integrity: $name",
  ({ createSchema }) => {
    const crossModuleCases = projectionCases.flatMap(
      (target) =>
        projectionCases
          .filter(
            (source) => source.module !== target.module,
          )
          .map((source) => ({
            target,
            source,
            label:
              `${source.module}/${source.resourceType}` +
              ` -> ${target.module}/${target.resourceType}`,
          })),
    );

    it.each(crossModuleCases)(
      "rejects cross-module substitution: $label",
      ({ target, source }) => {
        const input = createResponse(target);

        expect(
          createSchema().safeParse({
            ...input,
            content: source.factory(),
          }).success,
        ).toBe(false);
      },
    );

    it.each([
      {
        module: "growth",
        resourceType: "learning",
      },
      {
        module: "growth",
        resourceType: "development-path",
      },
      {
        module: "growth",
        resourceType: "unknown",
      },
      {
        module: "goals",
        resourceType: "milestone",
      },
      {
        module: "journal",
        resourceType: "entry",
      },
      {
        module: "wellness",
        resourceType: "record",
      },
      {
        module: "unknown",
        resourceType: "unknown",
      },
      {
        module: "growth",
        resourceType: "constructor",
      },
      {
        module: "growth",
        resourceType: "__proto__",
      },
    ])(
      "rejects unsupported resource $module/$resourceType",
      (reference) => {
        const input = createResponse(projectionCases[0]!);

        const resource = {
          ...input.resource,
          ...reference,
        };

        expect(
          createSchema().safeParse({
            ...input,
            resource,
            summary: {
              ...input.summary,
              reference: { ...resource },
            },
          }).success,
        ).toBe(false);
      },
    );

    it("rejects nested private Habit information", () => {
      const projection = projectionCases.find(
        ({ module }) => module === "habits",
      )!;

      const input = createResponse(projection);
      const content = sharedProjectionFixtures.habits.habit();

      expect(
        createSchema().safeParse({
          ...input,
          content: {
            ...content,
            habit: {
              ...content.habit,
              privateNotes: "Owner-only information",
            },
          },
        }).success,
      ).toBe(false);
    });

    it("rejects invalid Goal concurrency metadata", () => {
      const projection = projectionCases.find(
        ({ module }) => module === "goals",
      )!;

      const input = createResponse(projection);
      const content = sharedProjectionFixtures.goals.goal();

      expect(
        createSchema().safeParse({
          ...input,
          content: {
            ...content,
            concurrency: {
              ...content.concurrency,
              version: -1,
            },
          },
        }).success,
      ).toBe(false);
    });

    it("rejects private Schedule activity fields", () => {
      const projection = projectionCases.find(
        ({ module, resourceType }) =>
          module === "schedule" &&
          resourceType === "template",
      )!;

      const input = createResponse(projection);
      const content =
        sharedProjectionFixtures.schedule.template();

      expect(
        createSchema().safeParse({
          ...input,
          content: {
            ...content,
            activities: content.activities.map(
              (activity) => ({
                ...activity,
                privateOwnerData: "Private information",
              }),
            ),
          },
        }).success,
      ).toBe(false);
    });

    it("rejects invalid Learning progress", () => {
      const projection = projectionCases.find(
        ({ module, resourceType }) =>
          module === "growth" &&
          resourceType === "learning-item",
      )!;

      const input = createResponse(projection);
      const content =
        sharedProjectionFixtures.growth["learning-item"]();

      expect(
        createSchema().safeParse({
          ...input,
          content: {
            ...content,
            progress: {
              ...content.progress,
              progressBasisPoints: -1,
            },
          },
        }).success,
      ).toBe(false);
    });

    it("rejects invalid Development Path progress", () => {
      const projection = projectionCases.find(
        ({ module, resourceType }) =>
          module === "growth" &&
          resourceType === "path",
      )!;

      const input = createResponse(projection);
      const content = sharedProjectionFixtures.growth.path();

      expect(
        createSchema().safeParse({
          ...input,
          content: {
            ...content,
            progress: {
              ...content.progress,
              progressBasisPoints: 10001,
            },
          },
        }).success,
      ).toBe(false);
    });

    it("does not expose rejected private content in errors", () => {
      const input = createResponse(projectionCases[0]!);
      const privateValue = "PRIVATE_OWNER_INFORMATION";

      const result = createSchema().safeParse({
        ...input,
        content: {
          ...input.content,
          ownerPrivateNotes: privateValue,
        },
      });

      expect(result.success).toBe(false);

      if (!result.success) {
        expect(
          JSON.stringify(result.error.issues),
        ).not.toContain(privateValue);

        expect(
          result.error.issues,
        ).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              path: ["content"],
              message: "Invalid shared resource projection.",
            }),
          ]),
        );
      }
    });
  },
);
