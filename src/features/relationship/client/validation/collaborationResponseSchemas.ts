import {
  relationshipResponseSchemas,
} from "../relationshipResponseRegistry";

import type {
  RelationshipContextualResponseFactories,
} from "./contextualResponseTypes";

export const collaborationResponseFactories = Object.freeze({
  "collaboration.execute": (input, actorUserId) =>
    relationshipResponseSchemas["collaboration.execute"]
      .superRefine((result, context) => {
        if (result.mutationId !== input.mutationId) {
          context.addIssue({
            code: "custom",
            path: ["mutationId"],
            message: "Unexpected collaborative mutation identifier.",
          });
        }

        if (result.operation !== input.operation) {
          context.addIssue({
            code: "custom",
            path: ["operation"],
            message: "Unexpected collaborative operation.",
          });
        }

        const resourceFields = [
          "module",
          "resourceType",
          "resourceId",
          "ownerUserId",
        ] as const;

        for (const field of resourceFields) {
          if (
            result.resource[field] !==
            input.resource[field]
          ) {
            context.addIssue({
              code: "custom",
              path: ["resource", field],
              message: "Collaborative resource does not match the request.",
            });
          }
        }

        if (
          result.resource.ownerUserId === actorUserId
        ) {
          context.addIssue({
            code: "custom",
            path: ["resource", "ownerUserId"],
            message: "Collaborative mutations require distinct accounts.",
          });
        }
      }),
} satisfies Pick<
  RelationshipContextualResponseFactories,
  "collaboration.execute"
>);
