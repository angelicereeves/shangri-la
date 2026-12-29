import "server-only";

import type {
  RelationshipResourceAdapter,
} from "../resourceAdapter";

import {
  growthSimpleResourceAdapters,
} from "./growthAdapters";

import {
  growthLearningAdapter,
} from "./growthLearningAdapter";

import {
  growthPathAdapter,
} from "./growthPathAdapter";

/**
 * Explicit production capability allowlist.
 *
 * Only implemented and verified collaborative
 * capabilities may be enabled here.
 */
function isEnabledGrowthCapability(
  resourceType: string,
  capabilityId: string,
): boolean {
  return (
    [
      "skill",
      "interest",
      "development-area",
      "career-direction",
      "career-role",
    ].includes(resourceType) &&
    capabilityId === "configuration.edit"
  );
}

function createProductionGrowthAdapter(
  adapter: RelationshipResourceAdapter,
): RelationshipResourceAdapter {
  const collaborativeCapabilities =
    adapter.definition.collaborativeCapabilities.filter(
      (capability) =>
        isEnabledGrowthCapability(
          adapter.definition.resourceType,
          capability.id,
        ),
    );

  const collaborationEnabled =
    collaborativeCapabilities.length > 0;

  return Object.freeze({
    definition: Object.freeze({
      ...adapter.definition,

      supportedModes: Object.freeze(
        adapter.definition.supportedModes.filter(
          (mode) =>
            mode !== "collaborative" ||
            collaborationEnabled,
        ),
      ),

      collaborativeCapabilities: Object.freeze(
        collaborativeCapabilities.map(
          (capability) =>
            Object.freeze({ ...capability }),
        ),
      ),
    }),

    discoverOwnedResources:
      adapter.discoverOwnedResources.bind(adapter),

    readOwnedSummary:
      adapter.readOwnedSummary.bind(adapter),

    readSharedContent:
      adapter.readSharedContent.bind(adapter),
  });
}

export const growthResourceAdapters:
  readonly RelationshipResourceAdapter[] =
    Object.freeze(
      [
        ...growthSimpleResourceAdapters,
        growthLearningAdapter,
        growthPathAdapter,
      ].map(createProductionGrowthAdapter),
    );
