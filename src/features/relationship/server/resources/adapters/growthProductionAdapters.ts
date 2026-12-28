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
 * Production Growth registration.
 *
 * Collaborative capabilities remain disabled until
 * their corresponding mutation services are implemented
 * and verified.
 *
 * Canonical Growth resource definitions retain the
 * intended collaboration policy.
 */
function createReadOnlyProductionAdapter(
  adapter: RelationshipResourceAdapter,
): RelationshipResourceAdapter {
  return Object.freeze({
    definition: Object.freeze({
      ...adapter.definition,

      supportedModes: Object.freeze(
        adapter.definition.supportedModes.filter(
          (mode) => mode !== "collaborative",
        ),
      ),

      collaborativeCapabilities: Object.freeze([]),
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
      ].map(createReadOnlyProductionAdapter),
    );
