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

import {
  scheduleTemplateMutationAdapters,
} from "../collaboration/adapters/scheduleTemplateAdapter";

export function createProductionRelationshipRegistries() {
  const resources = createResourceAdapterRegistry([
    ...scheduleResourceAdapters,
  ]);

  const operations = createCollaborativeOperationRegistry(
    resources.registry,
    [
      scheduleProgressMutationAdapter,
      ...scheduleTemplateMutationAdapters,
    ],
  );

  return Object.freeze({
    resources,
    operations,
  });
}
