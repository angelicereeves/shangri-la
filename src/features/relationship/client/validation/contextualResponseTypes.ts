import type {
  RelationshipApiOperation,
} from "@/lib/validation/relationship/api";

import type {
  RelationshipParsedOperationInput,
  RelationshipResponseRegistry,
} from "../relationshipResponseRegistry";

export type RelationshipContextualResponseFactories = {
  readonly [Operation in RelationshipApiOperation]: (
    input: RelationshipParsedOperationInput<Operation>,
    actorUserId: string,
  ) => RelationshipResponseRegistry[Operation];
};
