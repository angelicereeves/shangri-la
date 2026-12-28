import "server-only";

import type {
  RelationshipResourceReference,
} from "@/types/relationship/resources";

import {
  relationshipResourceReferenceSchema,
} from "@/lib/validation/relationship/resources";

import {
  collaborativeOperationDefinitionSchema,
  collaborativeOperationSchema,
} from "@/lib/validation/relationship/collaboration";

import type {
  ResourceRegistry,
} from "../../shared/resources/resourceRegistry";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import type {
  CollaborativeMutationAdapter,
  CollaborativeOperationDefinition,
} from "./collaborativeMutationAdapter";

function operationKey(
  module: string,
  resourceType: string,
  operation: string,
): string {
  return JSON.stringify([
    module,
    resourceType,
    operation,
  ]);
}

export function createCollaborativeOperationRegistry(
  resources: ResourceRegistry,
  adapters: readonly CollaborativeMutationAdapter[],
) {
  const registered =
    new Map<string, CollaborativeMutationAdapter>();

  for (const adapter of adapters) {
    const parsed =
      collaborativeOperationDefinitionSchema.safeParse(
        adapter.definition,
      );

    if (!parsed.success) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Invalid collaborative operation definition.",
      );
    }

    const definition =
      Object.freeze(parsed.data);

    try {
      const reference: RelationshipResourceReference = {
        module: definition.module,
        resourceType: definition.resourceType,
        resourceId: "registry-resource",
        ownerUserId: "registry-owner",
      };

      resources.assertSupportedMode(
        reference,
        "collaborative",
      );

      resources.assertSupportedCapabilities(
        reference,
        [definition.requiredCapability],
      );
    } catch (error) {
      if (
        !(error instanceof RelationshipDomainError)
      ) {
        throw error;
      }

      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Collaborative operation requires an unsupported resource capability.",
      );
    }

    if (
      typeof adapter.validatePayload !== "function" ||
      typeof adapter.prepareMutation !== "function"
    ) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Invalid collaborative operation adapter.",
      );
    }

    const key = operationKey(
      definition.module,
      definition.resourceType,
      definition.operation,
    );

    if (registered.has(key)) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Duplicate collaborative operation.",
      );
    }

    registered.set(
      key,
      Object.freeze({
        definition,

        validatePayload:
          adapter.validatePayload.bind(adapter),

        prepareMutation:
          adapter.prepareMutation.bind(adapter),
      }),
    );
  }

  function resolveOperation(
    input: RelationshipResourceReference,
    operation: string,
  ): CollaborativeMutationAdapter {
    const reference =
      relationshipResourceReferenceSchema.parse(
        input,
      );

    const validatedOperation =
      collaborativeOperationSchema.parse(
        operation,
      );

    const key = operationKey(
      reference.module,
      reference.resourceType,
      validatedOperation,
    );

    const adapter = registered.get(key);

    if (!adapter) {
      throw new RelationshipDomainError(
        "PERMISSION_DENIED",
        "Unsupported collaborative operation.",
      );
    }

    return adapter;
  }

  function listOperations():
    readonly CollaborativeOperationDefinition[] {
    return Object.freeze(
      [...registered.values()].map(
        (adapter) => adapter.definition,
      ),
    );
  }

  return Object.freeze({
    resolveOperation,
    listOperations,
  });
}

export type CollaborativeOperationRegistry =
  ReturnType<
    typeof createCollaborativeOperationRegistry
  >;
