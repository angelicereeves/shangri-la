import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  RelationshipResourceModule,
  RelationshipResourceReference,
} from "@/types/relationship/resources";

import type {
  RelationshipResourceAdapter,
  ResourceDiscoveryRequest,
} from "./resourceAdapter";

import {
  relationshipResourceReferenceSchema,
  resourceDiscoveryRequestSchema,
} from "@/lib/validation/relationship/resources";

import {
  createResourceRegistry,
} from "../../shared/resources/resourceRegistry";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  validateAdapterSummary,
  validateAdapterDiscoveryPage,
} from "./adapterIntegrity";

export function createResourceAdapterRegistry(
  adapters:
    readonly RelationshipResourceAdapter[],
) {
  const registry =
    createResourceRegistry(
      adapters.map(
        (adapter) => adapter.definition,
      ),
    );

  const entries = new Map<
    string,
    RelationshipResourceAdapter
  >();

  function key(
    module: RelationshipResourceModule,
    resourceType: string,
  ): string {
    return `${module}:${resourceType}`;
  }

  for (const adapter of adapters) {
    const definition =
      registry.getDefinition(
        adapter.definition.module,
        adapter.definition.resourceType,
      );

    entries.set(
      key(
        definition.module,
        definition.resourceType,
      ),
      Object.freeze({
        definition,

        discoverOwnedResources:
          adapter.discoverOwnedResources.bind(
            adapter,
          ),

        readOwnedSummary:
          adapter.readOwnedSummary.bind(
            adapter,
          ),

        readSharedContent:
          adapter.readSharedContent.bind(
            adapter,
          ),
      }),
    );
  }

  function getAdapter(
    module: RelationshipResourceModule,
    resourceType: string,
  ): RelationshipResourceAdapter {
    registry.getDefinition(
      module,
      resourceType,
    );

    const adapter = entries.get(
      key(module, resourceType),
    );

    if (!adapter) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
      );
    }

    return adapter;
  }

  async function discoverOwnedResources(
    module: RelationshipResourceModule,
    resourceType: string,
    input: ResourceDiscoveryRequest,
  ) {
    const request =
      resourceDiscoveryRequestSchema.parse(
        input,
      );

    const adapter = getAdapter(
      module,
      resourceType,
    );

    const page =
      await adapter.discoverOwnedResources(
        request,
      );

    return validateAdapterDiscoveryPage(
      adapter.definition,
      request,
      page,
    );
  }

  async function readOwnedSummary(
    transaction: Transaction,
    input: RelationshipResourceReference,
  ) {
    const reference =
      relationshipResourceReferenceSchema.parse(
        input,
      );

    const adapter = getAdapter(
      reference.module,
      reference.resourceType,
    );

    const summary =
      await adapter.readOwnedSummary(
        transaction,
        reference,
      );

    return summary === null
      ? null
      : validateAdapterSummary(
          reference,
          summary,
        );
  }

  async function readSharedContent(
    transaction: Transaction,
    input: RelationshipResourceReference,
  ) {
    const reference =
      relationshipResourceReferenceSchema.parse(
        input,
      );

    registry.assertSupportedMode(
      reference,
      "shared",
    );

    const adapter = getAdapter(
      reference.module,
      reference.resourceType,
    );

    const result =
      await adapter.readSharedContent(
        transaction,
        reference,
      );

    if (result === null) {
      return null;
    }

    return {
      summary: validateAdapterSummary(
        reference,
        result.summary,
      ),

      content: result.content,
    };
  }

  return Object.freeze({
    registry,
    discoverOwnedResources,
    readOwnedSummary,
    readSharedContent,
  });
}

export type ResourceAdapterRegistry =
  ReturnType<
    typeof createResourceAdapterRegistry
  >;
