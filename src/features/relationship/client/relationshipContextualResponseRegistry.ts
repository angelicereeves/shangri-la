import type {
  RelationshipApiOperation,
} from "@/lib/validation/relationship/api";

import type {
  RelationshipParsedOperationInput,
  RelationshipResponseRegistry,
} from "./relationshipResponseRegistry";

import type {
  RelationshipContextualResponseFactories,
} from "./validation/contextualResponseTypes";

import {
  recordResponseFactories,
} from "./validation/recordResponseSchemas";

import {
  connectionResponseFactories,
} from "./validation/connectionResponseSchemas";

import {
  resourceResponseFactories,
} from "./validation/resourceResponseSchemas";

import {
  collaborationResponseFactories,
} from "./validation/collaborationResponseSchemas";

export const relationshipContextualResponseFactories:
  RelationshipContextualResponseFactories =
    Object.freeze({
      ...recordResponseFactories,
      ...connectionResponseFactories,
      ...resourceResponseFactories,
      ...collaborationResponseFactories,
    } satisfies RelationshipContextualResponseFactories);

export function getRelationshipContextualResponseSchema<
  Operation extends RelationshipApiOperation,
>(
  operation: Operation,
  input: RelationshipParsedOperationInput<Operation>,
  actorUserId: string,
): RelationshipResponseRegistry[Operation] {
  return relationshipContextualResponseFactories[
    operation
  ](input, actorUserId);
}
