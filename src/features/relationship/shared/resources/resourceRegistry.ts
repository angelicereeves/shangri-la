import type {
  RelationshipResourceModule,
  RelationshipResourceReference,
  ResourceDefinition,
  ResourceSharingMode,
} from "@/types/relationship/resources";

import {
  resourceDefinitionSchema,
  relationshipResourceReferenceSchema,
} from "@/lib/validation/relationship/resources";

import {
  RelationshipDomainError,
} from "../relationshipError";

function registryKey(
  module: RelationshipResourceModule,
  resourceType: string,
): string {
  return `${module}:${resourceType}`;
}

export function createResourceRegistry(
  definitions: readonly ResourceDefinition[],
) {
  const entries =
    new Map<string, ResourceDefinition>();

  for (const input of definitions) {
    const parsed =
      resourceDefinitionSchema.parse(input);

    const key = registryKey(
      parsed.module,
      parsed.resourceType,
    );

    if (entries.has(key)) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Duplicate resource definition.",
      );
    }

    const definition: ResourceDefinition =
      Object.freeze({
        ...parsed,

        supportedModes:
          Object.freeze([
            ...parsed.supportedModes,
          ]),

        collaborativeCapabilities:
          Object.freeze(
            parsed.collaborativeCapabilities.map(
              (capability) =>
                Object.freeze({
                  ...capability,
                }),
            ),
          ),
      });

    entries.set(key, definition);
  }

  function getDefinition(
    module: RelationshipResourceModule,
    resourceType: string,
  ): ResourceDefinition {
    const definition = entries.get(
      registryKey(module, resourceType),
    );

    if (!definition) {
      throw new RelationshipDomainError(
        "VALIDATION_FAILED",
        "Unsupported resource type.",
      );
    }

    return definition;
  }

  function assertSupportedMode(
    reference: RelationshipResourceReference,
    mode: ResourceSharingMode,
  ): void {
    const resource =
      relationshipResourceReferenceSchema.parse(
        reference,
      );

    const definition = getDefinition(
      resource.module,
      resource.resourceType,
    );

    if (
      !definition.supportedModes.includes(mode)
    ) {
      throw new RelationshipDomainError(
        "PERMISSION_DENIED",
      );
    }
  }

  function assertSupportedCapabilities(
    reference: RelationshipResourceReference,
    capabilities: readonly string[],
  ): void {
    assertSupportedMode(
      reference,
      "collaborative",
    );

    const definition = getDefinition(
      reference.module,
      reference.resourceType,
    );

    const allowed = new Set(
      definition.collaborativeCapabilities.map(
        (capability) => capability.id,
      ),
    );

    if (
      !Array.isArray(capabilities) ||
      capabilities.length === 0 ||
      new Set(capabilities).size !==
        capabilities.length ||
      capabilities.some(
        (capability) => !allowed.has(capability),
      )
    ) {
      throw new RelationshipDomainError(
        "PERMISSION_DENIED",
      );
    }
  }

  return Object.freeze({
    getDefinition,

    assertSupportedMode,

    assertSupportedCapabilities,

    listDefinitions:
      (
        module?: RelationshipResourceModule,
      ): readonly ResourceDefinition[] =>
        Object.freeze(
          [...entries.values()].filter(
            (definition) =>
              module === undefined ||
              definition.module === module,
          ),
        ),
  });
}

export type ResourceRegistry =
  ReturnType<typeof createResourceRegistry>;
