import "server-only";

import {
  createResourceAdapterRegistry,
} from "./adapterRegistry";

import {
  createCollaborativeOperationRegistry,
} from "../collaboration/collaborativeOperationRegistry";

import {
  scheduleResourceAdapters,
} from "./adapters/scheduleAdapters";

import {
  scheduleProgressMutationAdapter,
} from "../collaboration/adapters/scheduleProgressAdapter";

export function createProductionRelationshipRegistries() {
  const resources = createResourceAdapterRegistry([
    ...scheduleResourceAdapters,
  ]);

  const operations = createCollaborativeOperationRegistry(
    resources.registry,
    [
      scheduleProgressMutationAdapter,
    ],
  );

  return Object.freeze({
    resources,
    operations,
  });
}
